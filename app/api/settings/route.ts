import { db } from "@/lib/db";
import { amount, BadRequest, body, handle, id, isMonth } from "@/lib/api";

// Saves income, saving goal and per-category goals as applying from `month` onward.
export const PUT = handle(async (req: Request) => {
  const b = await body(req);
  if (!isMonth(b.month)) throw new BadRequest("월 형식이 올바르지 않아요");
  const income = amount(b.income, { allowZero: true });
  const saving = amount(b.savingGoal, { allowZero: true });
  if (!b.goals || typeof b.goals !== "object") throw new BadRequest("카테고리 목표가 올바르지 않아요");
  const goals = Object.entries(b.goals).map(([k, v]) => [id(k), amount(v, { allowZero: true })]);

  const sql = await db();
  await sql.transaction([
    sql.query(
      `INSERT INTO month_settings (month, income, saving_goal) VALUES ($1, $2, $3)
       ON CONFLICT (month) DO UPDATE SET income = EXCLUDED.income, saving_goal = EXCLUDED.saving_goal`,
      [b.month, income, saving],
    ),
    ...goals.map(([catId, goal]) =>
      sql.query(
        `INSERT INTO category_goals (month, category_id, amount) VALUES ($1, $2, $3)
         ON CONFLICT (month, category_id) DO UPDATE SET amount = EXCLUDED.amount`,
        [b.month, catId, goal],
      ),
    ),
  ]);
});
