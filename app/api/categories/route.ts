import { db } from "@/lib/db";
import { BadRequest, body, handle, id, text } from "@/lib/api";

function name(v: unknown) {
  const n = text(v, 20, "카테고리 이름");
  if (!n) throw new BadRequest("카테고리 이름을 입력해 주세요");
  return n;
}

export const POST = handle(async (req: Request) => {
  const n = name((await body(req)).name);
  const sql = await db();
  // Re-adding a deleted category's name brings the old one back, keeping its history.
  const [row] = await sql.query(
    `INSERT INTO categories (name, sort) VALUES ($1, (SELECT COALESCE(max(sort), 0) + 1 FROM categories))
     ON CONFLICT (name) DO UPDATE SET archived = FALSE RETURNING id`,
    [n],
  );
  return row;
});

export const PUT = handle(async (req: Request) => {
  const b = await body(req);
  const sql = await db();
  try {
    await sql.query(`UPDATE categories SET name = $1 WHERE id = $2`, [name(b.name), id(b.id)]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new BadRequest("이미 있는 카테고리 이름이에요");
    throw e;
  }
});

// Soft delete: past transactions keep their category.
export const DELETE = handle(async (req: Request) => {
  const catId = id(new URL(req.url).searchParams.get("id"));
  const sql = await db();
  await sql.query(`UPDATE categories SET archived = TRUE WHERE id = $1`, [catId]);
});
