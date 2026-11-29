import { db } from "@/lib/db";
import { handle } from "@/lib/api";

// shortcut: sends every expense row and aggregates in the browser; fine for years of personal data, move grouping into SQL if it gets slow.
export const GET = handle(async () => {
  const sql = await db();
  return sql.query(
    `SELECT t.id, to_char(t.date, 'YYYY-MM-DD') AS date, t.amount::float8 AS amount,
            COALESCE(c.name, '미분류') AS category, t.memo
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.kind = 'expense' ORDER BY t.date, t.id`,
  );
});
