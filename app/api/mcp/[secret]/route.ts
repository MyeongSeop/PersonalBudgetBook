// Remote MCP server so the Claude app can read and add transactions as a custom connector.
// Minimal stateless Streamable HTTP: JSON responses only, no SSE stream, no sessions.
// Access control is the unguessable MCP_SECRET in the URL path.
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { amount, BadRequest, id, isDate, isMonth, text } from "@/lib/api";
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
할부는 승인 금액 전체를 한 건으로 넣어요. 잔액·누적 금액은 금액이 아니에요.`;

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

const RUN: Record<string, (a: Args) => Promise<unknown>> = {
  list_categories: listCategories,
  add_transactions: addTransactions,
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

function authorized(secret: string) {
  const want = process.env.MCP_SECRET;
  if (!want || want.length < 32) return false; // feature is off until a long secret is configured
  const a = Buffer.from(secret);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

const rpc = (id: unknown, body: object) => Response.json({ jsonrpc: "2.0", id, ...body });
const notFound = () => new Response("Not found", { status: 404 });

export async function POST(req: Request, ctx: Ctx) {
  if (!authorized((await ctx.params).secret)) return notFound();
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
  if (!authorized((await ctx.params).secret)) return notFound();
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
