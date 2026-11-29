// Run: node lib/calc.test.ts
import assert from "node:assert/strict";
import { addMonths, categoryTotals, dailyTotals, daysInMonth, pace, parseAmount, periodTotals, sortTx, summarize, withCommas } from "./calc.ts";

assert.equal(addMonths("2026-01", -1), "2025-12");
assert.equal(addMonths("2026-12", 1), "2027-01");
assert.equal(addMonths("2026-11", -11), "2025-12");

assert.equal(parseAmount("1,250,000원"), 1250000);
assert.equal(parseAmount(""), 0);
assert.equal(withCommas(1250000), "1,250,000");

const s = summarize({
  month: "2026-11",
  income: 3_000_000,
  savingGoal: 1_000_000,
  categories: [
    { id: 1, name: "식비", archived: false, goal: 400_000 },
    { id: 2, name: "옛날", archived: true, goal: 0 },
    { id: 3, name: "숨김", archived: true, goal: 0 },
  ],
  transactions: [
    { id: 1, date: "2026-11-01", kind: "expense", amount: 450_000, categoryId: 1, memo: "" },
    { id: 2, date: "2026-11-02", kind: "expense", amount: 10_000, categoryId: 2, memo: "" },
    { id: 3, date: "2026-11-03", kind: "income", amount: 50_000, categoryId: null, memo: "보너스" },
  ],
});
assert.equal(s.spent, 460_000);
assert.equal(s.budget, 2_050_000);
assert.equal(s.available, 1_590_000);
assert.deepEqual(s.categories.map((c) => [c.name, c.remaining]), [["식비", -50_000], ["옛날", -10_000]]);

const stx = [
  { id: 1, date: "2025-03-05", amount: 5000, category: "식비", memo: "" },
  { id: 2, date: "2026-11-01", amount: 3000, category: "교통", memo: "" },
  { id: 3, date: "2026-11-20", amount: 3000, category: "식비", memo: "" },
];
const months = periodTotals(stx, "month", "2026-11");
assert.equal(months.length, 12);
assert.deepEqual(months.at(-1), { key: "2026-11", label: "11월", total: 6000 });
assert.deepEqual(periodTotals(stx, "year", "2026-11").map((p) => [p.key, p.total]), [["2025", 5000], ["2026", 6000]]);
assert.deepEqual(categoryTotals(stx).map((c) => c.category), ["식비", "교통"]);
assert.deepEqual(sortTx(stx, "desc").map((t) => t.id), [1, 3, 2]);
assert.deepEqual(sortTx(stx, "asc").map((t) => t.id), [3, 2, 1]);
assert.deepEqual(sortTx(stx, "time").map((t) => t.id), [3, 2, 1]);

assert.equal(daysInMonth("2028-02"), 29);
assert.deepEqual(pace("2026-11", 290_000, 210_000, "2026-11-29"), { dailyAvg: 10_000, dailyAllowance: 105_000, daysLeft: 2 });
assert.deepEqual(pace("2026-10", 310_000, 0, "2026-11-29"), { dailyAvg: 10_000, dailyAllowance: null, daysLeft: 0 });
assert.deepEqual(pace("2026-12", 0, 100, "2026-11-29"), { dailyAvg: 0, dailyAllowance: 3, daysLeft: 31 });
assert.equal(pace("2026-11", 0, -5, "2026-11-29").dailyAllowance, 0);
const daily = dailyTotals("2026-11", [
  { id: 1, date: "2026-11-30", kind: "expense", amount: 7, categoryId: 1, memo: "" },
  { id: 2, date: "2026-11-30", kind: "income", amount: 99, categoryId: null, memo: "" },
]);
assert.equal(daily.length, 30);
assert.equal(daily[29].total, 7);

console.log("calc ok");
