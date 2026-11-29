import { db } from "@/lib/db";
import { handle } from "@/lib/api";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  // Quote for CSV, and neutralise leading =+-@ so Excel doesn't run a memo as a formula.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export const GET = handle(async () => {
  const sql = await db();
  const rows = await sql.query(
    `SELECT to_char(t.date, 'YYYY-MM-DD') AS date, t.kind, t.amount::float8 AS amount, c.name AS category, t.memo
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id ORDER BY t.date, t.id`,
  );
  const lines = [
    ["날짜", "구분", "금액", "카테고리", "메모"],
    ...rows.map((r) => [r.date, r.kind === "income" ? "수입" : "지출", r.amount, r.category, r.memo]),
  ].map((r) => r.map(cell).join(","));
  // BOM so Excel reads Korean as UTF-8.
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="budget-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});
