// Pure logic shared by UI and tests. No imports so `node lib/calc.test.ts` runs it directly.

export type Kind = "expense" | "income";
export type Tx = { id: number; date: string; kind: Kind; amount: number; categoryId: number | null; memo: string };
export type Category = { id: number; name: string; archived: boolean; goal: number };
export type MonthData = { month: string; income: number; savingGoal: number; categories: Category[]; transactions: Tx[] };
export type StatTx = { id: number; date: string; amount: number; category: string; memo: string };
export type Mode = "month" | "year";
export type SortOrder = "desc" | "asc" | "time";

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
export const withCommas = (n: number) => (n ? n.toLocaleString("ko-KR") : "");
export const parseAmount = (s: string) => Number(s.replace(/[^\d]/g, "").slice(0, 13)) || 0;

const pad = (n: number) => String(n).padStart(2, "0");
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const thisMonth = (d = new Date()) => today(d).slice(0, 7);
export function addMonths(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}
export const monthLabel = (month: string) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월`;
export const periodLabel = (key: string) => (key.length === 4 ? `${key}년` : monthLabel(key));
export function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${"일월화수목금토"[d.getDay()]})`;
}

export function summarize(d: MonthData) {
  let spent = 0;
  let extraIncome = 0;
  const byCat = new Map<number, number>();
  for (const t of d.transactions) {
    if (t.kind === "income") {
      extraIncome += t.amount;
      continue;
    }
    spent += t.amount;
    if (t.categoryId != null) byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount);
  }
  const budget = d.income + extraIncome - d.savingGoal;
  const categories = d.categories
    .filter((c) => !c.archived || byCat.has(c.id))
    .map((c) => {
      const s = byCat.get(c.id) ?? 0;
      return { ...c, spent: s, remaining: c.goal - s };
    });
  return { spent, extraIncome, budget, available: budget - spent, categories };
}

export function groupByDate(txs: Tx[]) {
  const groups = new Map<string, Tx[]>();
  for (const t of [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)) {
    groups.set(t.date, [...(groups.get(t.date) ?? []), t]);
  }
  return [...groups].map(([date, items]) => ({
    date,
    items,
    expense: items.reduce((s, t) => s + (t.kind === "expense" ? t.amount : 0), 0),
  }));
}

const keyOf = (date: string, mode: Mode) => date.slice(0, mode === "month" ? 7 : 4);

// Monthly view: the 12 months ending at `nowMonth`. Yearly view: first year with data through this year.
export function periodTotals(txs: StatTx[], mode: Mode, nowMonth: string) {
  let keys: string[];
  if (mode === "month") {
    keys = Array.from({ length: 12 }, (_, i) => addMonths(nowMonth, i - 11));
  } else {
    const nowYear = Number(nowMonth.slice(0, 4));
    const first = Math.min(nowYear, ...txs.map((t) => Number(t.date.slice(0, 4))));
    keys = Array.from({ length: nowYear - first + 1 }, (_, i) => String(first + i));
  }
  const sums = new Map<string, number>();
  for (const t of txs) sums.set(keyOf(t.date, mode), (sums.get(keyOf(t.date, mode)) ?? 0) + t.amount);
  return keys.map((key) => ({
    key,
    label: mode === "month" ? `${Number(key.slice(5))}월` : key,
    total: sums.get(key) ?? 0,
  }));
}

export const inPeriod = (txs: StatTx[], key: string) => txs.filter((t) => t.date.startsWith(key));

export function categoryTotals(txs: StatTx[]) {
  const m = new Map<string, { category: string; total: number; count: number }>();
  for (const t of txs) {
    const row = m.get(t.category) ?? { category: t.category, total: 0, count: 0 };
    row.total += t.amount;
    row.count += 1;
    m.set(t.category, row);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export function sortTx<T extends { id: number; date: string; amount: number }>(txs: T[], order: SortOrder) {
  const byTime = (a: T, b: T) => b.date.localeCompare(a.date) || b.id - a.id;
  return [...txs].sort((a, b) =>
    order === "desc" ? b.amount - a.amount || byTime(a, b) : order === "asc" ? a.amount - b.amount || byTime(a, b) : byTime(a, b),
  );
}
