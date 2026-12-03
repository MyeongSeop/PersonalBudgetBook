// Remote MCP server so the Claude app can read and add transactions as a custom connector.
// Minimal stateless Streamable HTTP: JSON responses only, no SSE stream, no sessions.
// Access control is the unguessable MCP_SECRET in the URL path.
import { db } from "@/lib/db";
import { amount, BadRequest, id, isDate, isMonth, secretOk, text } from "@/lib/api";
import { lookupRange, planInbox, type Existing, type Parsed } from "@/lib/inbox";
import { getMonth } from "@/lib/queries";
import { summarize } from "@/lib/calc";

type Ctx = { params: Promise<{ secret: string }> };
type Args = Record<string, unknown>;

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const kstToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

const INSTRUCTIONS = `개인 가계부(원화)예요. 사용자가 카드 승인 문자, 결제 내역 캡처, 메모를 주면:
1) list_categories로 카테고리 이름과 오늘 날짜를 확인해요.
2) 건마다 날짜, 금액, 가게 이름(메모), 카테고리를 정리해 표로 보여주고 사용자 확인을 받아요.
3) 확인을 받으면 add_transactions로 한 번에 추가하고, 결과(특히 중복 의심)를 알려줘요.
규칙: 승인 취소·환불 문자는 추가하지 말고 알려줘요. 연도가 없으면 오늘 기준 연도로 하되 미래 날짜가 되면 작년으로 해요.
할부는 승인 금액 전체를 한 건으로 넣어요. 잔액·누적 금액은 금액이 아니에요.
문자함(폰에서 자동으로 모인 결제 문자) 처리 요청이나 예약 작업이면: list_inbox로 읽고, 확인 없이 process_inbox로 모든 건을 한 번에 넘긴 뒤 결과를 짧게 요약해요.
중복 제거와 취소 처리는 서버가 하니 직접 판단하지 마세요.`;

const TOOLS = [
  {
    name: "list_categories",
    description: "가계부의 지출 카테고리 이름 목록과 오늘 날짜(한국 시간)를 돌려줘요. 내역을 추가하기 전에 호출하세요.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "add_transactions",
    description:
      "가계부에 지출/수입 내역을 한 번에 추가해요(최대 50건, 전부 성공하거나 전부 실패). 사용자에게 내용을 보여주고 확인받은 뒤 호출하세요. 추가된 id와 중복 의심 건을 돌려줘요.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              date: { type: "string", description: "YYYY-MM-DD" },
              kind: { type: "string", enum: ["expense", "income"] },
              amount: { type: "integer", minimum: 1, description: "원 단위 정수" },
              category: { type: "string", description: "지출이면 list_categories의 이름 그대로. 수입이면 생략" },
              memo: { type: "string", description: "가게 이름 등 짧은 메모" },
            },
            required: ["date", "kind", "amount"],
          },
        },
      },
      required: ["items"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "list_inbox",
    description: "폰에서 자동으로 모인, 아직 처리하지 않은 결제 문자 목록(최대 100건, 오래된 순)과 카테고리, 오늘 날짜를 돌려줘요.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "process_inbox",
    description:
      "list_inbox의 문자를 읽은 결과를 넘겨 가계부에 반영해요. 문자마다 action을 정해요: add(결제/입금), cancel(승인 취소·환불), skip(결제 문자가 아님). 직접 입력한 내역과 같은 날짜·금액이면 서버가 중복으로 건너뛰고, cancel은 최근 31일 안의 같은 금액 지출을 지워요. 사용자 확인 없이 호출해도 돼요.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 100,
          items: {
            type: "object",
            properties: {
              inboxId: { type: "integer" },
              action: { type: "string", enum: ["add", "cancel", "skip"] },
              date: { type: "string", description: "YYYY-MM-DD. add는 결제일, cancel은 원래 결제일(모르면 취소일)" },
              kind: { type: "string", enum: ["expense", "income"], description: "add일 때만. 기본 expense" },
              amount: { type: "integer", minimum: 1, description: "원 단위 정수 (add, cancel)" },
              category: { type: "string", description: "add 지출이면 카테고리 이름 그대로. 애매하면 기타" },
              memo: { type: "string", description: "가게 이름. skip이면 이유" },
            },
            required: ["inboxId", "action"],
          },
        },
      },
      required: ["items"],
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
  {
    name: "get_month_summary",
    description: "한 달의 예산 현황(월 수입, 목표 저축, 지출, 남은 금액, 카테고리별 목표 대비 사용액)과 내역 목록을 돌려줘요.",
    inputSchema: { type: "object", properties: { month: { type: "string", description: "YYYY-MM. 생략하면 이번 달" } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "delete_transaction",
    description: "내역 하나를 id로 삭제해요. 되돌릴 수 없으니 사용자가 요청했을 때만 쓰세요.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
];

async function listCategories() {
  const sql = await db();
  const rows = await sql.query(`SELECT name FROM categories WHERE NOT archived ORDER BY sort, id`);
  return { today: kstToday(), categories: rows.map((r) => r.name) };
}

async function addTransactions(args: Args) {
  if (!Array.isArray(args.items) || args.items.length < 1 || args.items.length > 50) throw new BadRequest("items는 1~50건이어야 해요");
  const sql = await db();
  const cats = await sql.query(`SELECT id, name FROM categories WHERE NOT archived`);
  const catId = new Map(cats.map((c) => [c.name as string, c.id as number]));

  const items = args.items.map((raw: unknown, i: number) => {
    const it = (raw ?? {}) as Args;
    const where = `${i + 1}번째 항목: `;
    if (it.kind !== "expense" && it.kind !== "income") throw new BadRequest(`${where}kind는 expense 또는 income이에요`);
    if (!isDate(it.date)) throw new BadRequest(`${where}날짜는 YYYY-MM-DD 형식이어야 해요`);
    let category: number | null = null;
    if (it.kind === "expense") {
      category = catId.get(String(it.category ?? "")) ?? null;
      if (category == null) throw new BadRequest(`${where}카테고리 '${it.category ?? ""}'가 없어요. 가능한 값: ${[...catId.keys()].join(", ")}`);
    }
    return { date: it.date, kind: it.kind, amount: amount(it.amount), category, memo: text(it.memo, 200, "메모") };
  });

  // Same date + amount + kind already in the book: likely the same SMS pasted twice. Still added, but reported.
  const existing = await sql.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, amount::float8 AS amount, kind, memo FROM transactions WHERE date = ANY($1::date[])`,
    [[...new Set(items.map((i) => i.date))]],
  );
  const possibleDuplicates = items
    .filter((i) => existing.some((e) => e.date === i.date && e.amount === i.amount && e.kind === i.kind))
    .map((i) => `${i.date} ${i.amount.toLocaleString("ko-KR")}원 ${i.memo}`);

  const results = await sql.transaction(
    items.map((i) =>
      sql.query(`INSERT INTO transactions (date, kind, amount, category_id, memo) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [
        i.date,
        i.kind,
        i.amount,
        i.category,
        i.memo,
      ]),
    ),
  );
  const added = items.map((i, n) => ({ id: (results[n] as { id: number }[])[0].id, date: i.date, kind: i.kind, amount: i.amount, memo: i.memo }));
  return { added, possibleDuplicates };
}

async function monthSummary(args: Args) {
  const m = args.month == null ? kstToday().slice(0, 7) : args.month;
  if (!isMonth(m)) throw new BadRequest("month는 YYYY-MM 형식이어야 해요");
  const data = await getMonth(await db(), m);
  const s = summarize(data);
  const name = new Map(data.categories.map((c) => [c.id, c.name]));
  return {
    month: m,
    income: data.income,
    savingGoal: data.savingGoal,
    extraIncome: s.extraIncome,
    budget: s.budget,
    spent: s.spent,
    available: s.available,
    categories: s.categories.map((c) => ({ name: c.name, goal: c.goal, spent: c.spent, remaining: c.goal ? c.remaining : null })),
    transactions: data.transactions.map((t) => ({
      id: t.id,
      date: t.date,
      kind: t.kind,
      amount: t.amount,
      category: t.categoryId ? name.get(t.categoryId) : null,
      memo: t.memo,
    })),
  };
}

async function deleteTransaction(args: Args) {
  const sql = await db();
  const rows = await sql.query(
    `DELETE FROM transactions WHERE id = $1 RETURNING to_char(date, 'YYYY-MM-DD') AS date, amount::float8 AS amount, memo`,
    [id(args.id)],
  );
  if (!rows.length) throw new BadRequest("그 id의 내역이 없어요");
  return { deleted: rows[0] };
}

async function categoryNames(sql: Awaited<ReturnType<typeof db>>) {
  const cats = await sql.query(`SELECT id, name FROM categories WHERE NOT archived ORDER BY sort, id`);
  return new Map(cats.map((c) => [c.name as string, c.id as number]));
}

async function listInbox() {
  const sql = await db();
  const [cats, rows] = await Promise.all([
    categoryNames(sql),
    sql.query(
      `SELECT id, to_char(received_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') AS "receivedAt", body AS text
       FROM inbox WHERE status = 'pending' ORDER BY id LIMIT 100`,
    ),
  ]);
  return { today: kstToday(), categories: [...cats.keys()], pending: rows };
}

async function processInbox(args: Args) {
  if (!Array.isArray(args.items) || args.items.length < 1 || args.items.length > 100) throw new BadRequest("items는 1~100건이어야 해요");
  const sql = await db();
  const catId = await categoryNames(sql);

  const items: Parsed[] = args.items.map((raw: unknown, i: number) => {
    const it = (raw ?? {}) as Args;
    const where = `${i + 1}번째 항목: `;
    const inboxId = id(it.inboxId);
    const memo = text(it.memo, 200, "메모");
    if (it.action === "skip") return { inboxId, action: "skip", memo };
    if (!isDate(it.date)) throw new BadRequest(`${where}날짜는 YYYY-MM-DD 형식이어야 해요`);
    if (it.action === "cancel") return { inboxId, action: "cancel", date: it.date, amount: amount(it.amount), memo };
    if (it.action !== "add") throw new BadRequest(`${where}action은 add, cancel, skip 중 하나예요`);
    const kind = it.kind === "income" ? "income" : "expense";
    let categoryId: number | null = null;
    if (kind === "expense") {
      categoryId = catId.get(String(it.category ?? "")) ?? catId.get("기타") ?? null;
      if (categoryId == null) throw new BadRequest(`${where}카테고리 '${it.category ?? ""}'가 없어요. 가능한 값: ${[...catId.keys()].join(", ")}`);
    }
    return { inboxId, action: "add", date: it.date, kind, amount: amount(it.amount), categoryId, memo };
  });

  const ids = items.map((i) => i.inboxId);
  if (new Set(ids).size !== ids.length) throw new BadRequest("같은 inboxId가 두 번 있어요");
  const pending = await sql.query(`SELECT id FROM inbox WHERE id = ANY($1::int[]) AND status = 'pending'`, [ids]);
  if (pending.length !== ids.length) throw new BadRequest("이미 처리했거나 없는 문자가 있어요. list_inbox를 다시 불러오세요");

  const range = lookupRange(items);
  const existing = (range
    ? await sql.query(
        `SELECT t.id, to_char(t.date, 'YYYY-MM-DD') AS date, t.kind, t.amount::float8 AS amount,
                EXISTS (SELECT 1 FROM inbox m WHERE m.tx_id = t.id) AS linked
         FROM transactions t WHERE t.date BETWEEN $1::date AND $2::date`,
        [range.from, range.to],
      )
    : []) as Existing[];

  const steps = planInbox(items, existing);
  const mark = (inboxId: number, status: string, note: string, txId: number | null) =>
    sql.query(`UPDATE inbox SET status = $2, note = $3, tx_id = $4 WHERE id = $1`, [inboxId, status, note, txId]);
  const queries = steps.flatMap((s) => {
    if (s.type === "add") {
      const t = s.item;
      return [
        sql.query(
          `WITH t AS (INSERT INTO transactions (date, kind, amount, category_id, memo) VALUES ($2, $3, $4, $5, $6) RETURNING id)
           UPDATE inbox SET status = 'done', note = '', tx_id = (SELECT id FROM t) WHERE id = $1`,
          [s.inboxId, t.date, t.kind, t.amount, t.categoryId, t.memo],
        ),
      ];
    }
    if (s.type === "duplicate") return [mark(s.inboxId, "duplicate", s.note, s.txId)];
    // Unlink before deleting so the FK's SET NULL doesn't race the status update.
    if (s.type === "cancel") return [mark(s.inboxId, "cancelled", s.note, null), sql.query(`DELETE FROM transactions WHERE id = $1`, [s.txId])];
    return [mark(s.inboxId, "skipped", s.note, null)];
  });
  await sql.transaction(queries);

  const byId = new Map(items.map((i) => [i.inboxId, i]));
  const line = (inboxId: number) => {
    const i = byId.get(inboxId)!;
    return i.action === "skip" ? i.memo : `${i.date} ${i.amount.toLocaleString("ko-KR")}원 ${i.memo}`.trim();
  };
  const pick = (type: string) => steps.filter((s) => s.type === type).map((s) => ("note" in s ? `${line(s.inboxId)} (${s.note})` : line(s.inboxId)));
  return { added: pick("add"), duplicates: pick("duplicate"), cancelled: pick("cancel"), skipped: pick("skip") };
}

const RUN: Record<string, (a: Args) => Promise<unknown>> = {
  list_categories: listCategories,
  add_transactions: addTransactions,
  list_inbox: listInbox,
  process_inbox: processInbox,
  get_month_summary: monthSummary,
  delete_transaction: deleteTransaction,
};

async function callTool(params: Args) {
  const run = RUN[String(params.name)];
  if (!run) return { content: [{ type: "text", text: `알 수 없는 도구: ${params.name}` }], isError: true };
  try {
    const out = await run((params.arguments ?? {}) as Args);
    return { content: [{ type: "text", text: JSON.stringify(out) }] };
  } catch (e) {
    if (!(e instanceof BadRequest)) console.error(e);
    return { content: [{ type: "text", text: e instanceof BadRequest ? e.message : "서버 오류가 발생했어요" }], isError: true };
  }
}

const rpc = (id: unknown, body: object) => Response.json({ jsonrpc: "2.0", id, ...body });
const notFound = () => new Response("Not found", { status: 404 });

export async function POST(req: Request, ctx: Ctx) {
  if (!secretOk((await ctx.params).secret)) return notFound();
  let msg: Args;
  try {
    msg = await req.json();
  } catch {
    return rpc(null, { error: { code: -32700, message: "Parse error" } });
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return rpc(null, { error: { code: -32600, message: "Invalid Request" } });
  if (msg.id === undefined) return new Response(null, { status: 202 }); // notification: nothing to answer

  const params = (msg.params ?? {}) as Args;
  switch (msg.method) {
    case "initialize":
      return rpc(msg.id, {
        result: {
          protocolVersion: VERSIONS.includes(String(params.protocolVersion)) ? params.protocolVersion : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: "budget-book", version: "1.0.0" },
          instructions: INSTRUCTIONS,
        },
      });
    case "ping":
      return rpc(msg.id, { result: {} });
    case "tools/list":
      return rpc(msg.id, { result: { tools: TOOLS } });
    case "tools/call":
      return rpc(msg.id, { result: await callTool(params) });
    default:
      return rpc(msg.id, { error: { code: -32601, message: `Method not found: ${msg.method}` } });
  }
}

// No server-initiated stream; clients fall back to plain POST.
export async function GET(_req: Request, ctx: Ctx) {
  if (!secretOk((await ctx.params).secret)) return notFound();
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
