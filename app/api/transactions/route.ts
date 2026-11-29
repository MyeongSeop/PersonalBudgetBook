import { db } from "@/lib/db";
import { amount, BadRequest, body, handle, id, isDate, text } from "@/lib/api";

async function parse(req: Request) {
  const b = await body(req);
  if (b.kind !== "expense" && b.kind !== "income") throw new BadRequest("지출/수입 구분이 올바르지 않아요");
  if (!isDate(b.date)) throw new BadRequest("날짜가 올바르지 않아요");
  return {
    b,
    values: [b.date, b.kind, amount(b.amount), b.kind === "expense" ? id(b.categoryId) : null, text(b.memo, 200, "메모")],
  };
}

export const POST = handle(async (req: Request) => {
  const { values } = await parse(req);
  const sql = await db();
  const [row] = await sql.query(
    `INSERT INTO transactions (date, kind, amount, category_id, memo) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    values,
  );
  return row;
});

export const PUT = handle(async (req: Request) => {
  const { b, values } = await parse(req);
  const sql = await db();
  const rows = await sql.query(
    `UPDATE transactions SET date = $1, kind = $2, amount = $3, category_id = $4, memo = $5 WHERE id = $6 RETURNING id`,
    [...values, id(b.id)],
  );
  if (!rows.length) throw new BadRequest("내역을 찾을 수 없어요");
});

export const DELETE = handle(async (req: Request) => {
  const txId = id(new URL(req.url).searchParams.get("id"));
  const sql = await db();
  await sql.query(`DELETE FROM transactions WHERE id = $1`, [txId]);
});
