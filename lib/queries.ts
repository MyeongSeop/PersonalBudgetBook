import type { db } from "@/lib/db";
import type { MonthData } from "@/lib/calc";

type Sql = Awaited<ReturnType<typeof db>>;

// One month with settings/goals resolved to the latest values at or before that month.
export async function getMonth(sql: Sql, m: string): Promise<MonthData> {
  const [settings, categories, transactions] = await Promise.all([
    sql.query(
      `SELECT income::float8 AS income, saving_goal::float8 AS "savingGoal"
       FROM month_settings WHERE month <= $1 ORDER BY month DESC LIMIT 1`,
      [m],
    ),
    sql.query(
      `SELECT c.id, c.name, c.archived, COALESCE(g.amount, 0)::float8 AS goal
       FROM categories c
       LEFT JOIN (SELECT DISTINCT ON (category_id) category_id, amount FROM category_goals
                  WHERE month <= $1 ORDER BY category_id, month DESC) g ON g.category_id = c.id
       ORDER BY c.sort, c.id`,
      [m],
    ),
    sql.query(
      `SELECT id, to_char(date, 'YYYY-MM-DD') AS date, kind, amount::float8 AS amount,
              category_id AS "categoryId", memo
       FROM transactions WHERE date >= $1::date AND date < ($1::date + interval '1 month')
       ORDER BY date DESC, id DESC`,
      [`${m}-01`],
    ),
  ]);
  return {
    month: m,
    income: settings[0]?.income ?? 0,
    savingGoal: settings[0]?.savingGoal ?? 0,
    categories: categories as MonthData["categories"],
    transactions: transactions as MonthData["transactions"],
  };
}
