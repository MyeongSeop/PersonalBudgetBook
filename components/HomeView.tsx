"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/client";
import {
  addMonths,
  dailyTotals,
  dayLabel,
  groupByDate,
  monthLabel,
  pace,
  shortWon,
  summarize,
  thisMonth,
  today,
  won,
  type MonthData,
  type Tx,
} from "@/lib/calc";
import { Bar, Card, CardTitle, ErrorCard, Sheet, Skeleton } from "@/components/ui";
import TxForm, { type TxInput } from "@/components/TxForm";

export default function HomeView() {
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<MonthData | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Tx | null>(null);

  const latest = useRef(month);
  const load = useCallback(async (m: string) => {
    latest.current = m;
    try {
      const d = await api<MonthData>(`/api/month?m=${m}`);
      if (latest.current !== m) return; // drop responses for a month the user already left
      setData(d);
      setError("");
    } catch (e) {
      if (latest.current === m) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the fetch resolves
    load(month);
  }, [month, load]);

  async function add(tx: TxInput) {
    await api("/api/transactions", "POST", tx);
    const m = tx.date.slice(0, 7);
    if (m !== month) setMonth(m);
    else await load(month);
  }
  async function save(tx: TxInput) {
    await api("/api/transactions", "PUT", { ...tx, id: editing!.id });
    setEditing(null);
    await load(month);
  }
  async function remove() {
    await api(`/api/transactions?id=${editing!.id}`, "DELETE");
    setEditing(null);
    await load(month);
  }

  const isCurrent = month === thisMonth();
  const ready = data?.month === month ? data : null;

  return (
    <main className="mx-auto max-w-lg space-y-3 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-6xl lg:space-y-4 lg:px-8 lg:pb-12 lg:pt-8">
      <header className="flex items-center justify-between py-1">
        <div className="flex items-center gap-1">
          <MonthButton dir={-1} onClick={() => setMonth(addMonths(month, -1))} />
          <h1 className="num min-w-[7.5rem] text-center text-xl font-bold lg:text-2xl">{monthLabel(month)}</h1>
          <MonthButton dir={1} onClick={() => setMonth(addMonths(month, 1))} />
        </div>
        {!isCurrent && (
          <button onClick={() => setMonth(thisMonth())} className="rounded-full bg-card px-3 py-1.5 text-sm font-semibold text-primary">
            이번 달
          </button>
        )}
      </header>

      {error ? (
        <ErrorCard message={error} onRetry={() => load(month)} />
      ) : !ready ? (
        <>
          <Skeleton className="h-44" />
          <Skeleton className="h-72" />
          <Skeleton className="h-48" />
        </>
      ) : (
        <Month data={ready} isCurrent={isCurrent} onAdd={add} onEdit={setEditing} />
      )}

      {ready && editing && (
        <Sheet open onClose={() => setEditing(null)} title="내역 수정">
          <TxForm
            categories={ready.categories.filter((c) => !c.archived || c.id === editing.categoryId)}
            initial={editing}
            submitLabel="수정하기"
            onSubmit={save}
            onDelete={remove}
          />
        </Sheet>
      )}
    </main>
  );
}

function MonthButton({ dir, onClick }: { dir: 1 | -1; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={dir < 0 ? "이전 달" : "다음 달"} className="rounded-full p-2 text-sub hover:bg-card">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d={dir < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </button>
  );
}

function Month({
  data,
  isCurrent,
  onAdd,
  onEdit,
}: {
  data: MonthData;
  isCurrent: boolean;
  onAdd: (tx: TxInput) => Promise<void>;
  onEdit: (tx: Tx) => void;
}) {
  const s = summarize(data);
  const noSettings = data.income === 0 && data.savingGoal === 0;
  const over = !noSettings && s.available < 0; // without a budget set, spending isn't "over" anything
  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const active = data.categories.filter((c) => !c.archived);
  const p = pace(data.month, s.spent, s.available, today());

  // Phone: one column in source order. Desktop: the two wrapper divs become left/right columns
  // (`contents` keeps them out of the layout on phones).
  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-4">
      <section className={`rounded-3xl p-6 text-white lg:self-stretch ${over ? "bg-danger" : "bg-primary"}`}>
        <p className="text-[15px] font-semibold opacity-85">
          {noSettings ? "이번 달 지출" : over ? "예산을 넘었어요" : "이번 달 쓸 수 있는 돈"}
        </p>
        <p className="num mt-1 text-[34px] font-extrabold leading-tight">{won(noSettings ? s.spent : Math.abs(s.available))}</p>
        {!noSettings && (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-white"
                style={{ width: `${s.budget > 0 ? Math.min(100, (s.spent / s.budget) * 100) : over ? 100 : 0}%` }}
              />
            </div>
            <p className="num mt-2 text-sm opacity-85">
              예산 {won(s.budget)} 중 {won(s.spent)} 사용
            </p>
          </>
        )}
      </section>

      <Card className="grid grid-cols-3 divide-x divide-line p-0 py-4 lg:grid-cols-5 lg:items-center lg:self-stretch lg:py-6">
        <Stat label="월 수입" value={won(data.income)} extra={s.extraIncome > 0 ? `+${won(s.extraIncome)}` : undefined} />
        <Stat label="목표 저축" value={won(data.savingGoal)} />
        <Stat label="지출" value={won(s.spent)} />
        <Stat desktop label="하루 평균 지출" value={won(p.dailyAvg)} />
        <Stat
          desktop
          label="하루 쓸 수 있는 돈"
          value={noSettings || p.dailyAllowance == null ? "-" : won(p.dailyAllowance)}
          extra={p.daysLeft && !noSettings ? `남은 ${p.daysLeft}일 기준` : undefined}
        />
      </Card>

      {noSettings && (
        <Link
          href="/settings"
          className="flex items-center justify-between rounded-3xl bg-primary-soft px-5 py-4 font-semibold text-primary lg:col-span-2"
        >
          설정에서 월 수입과 목표를 입력해 주세요
          <span aria-hidden>›</span>
        </Link>
      )}

      <div className="contents lg:sticky lg:top-8 lg:flex lg:flex-col lg:gap-4">
        <Card>
          <CardTitle>빠른 입력</CardTitle>
          <TxForm
            key={data.month}
            categories={active}
            initial={{ kind: "expense", amount: 0, categoryId: null, memo: "", date: isCurrent ? today() : `${data.month}-01` }}
            submitLabel="추가하기"
            onSubmit={onAdd}
          />
        </Card>

        <Card>
          <CardTitle>카테고리별 예산</CardTitle>
          <ul className="space-y-4">
            {s.categories.map((c) => (
              <li key={c.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{c.name}</span>
                  <span className="num text-sm text-sub">
                    <b className="text-ink">{won(c.spent)}</b>
                    {c.goal > 0 && ` / ${won(c.goal)}`}
                  </span>
                </div>
                {c.goal > 0 ? (
                  <>
                    <Bar ratio={c.spent / c.goal} over={c.remaining < 0} />
                    <p className={`num mt-1 text-right text-xs font-semibold ${c.remaining < 0 ? "text-danger" : "text-primary"}`}>
                      {c.remaining < 0 ? `${won(-c.remaining)} 초과` : `${won(c.remaining)} 남음`}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-faint">목표 없음</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <DailyChart data={data} budget={noSettings ? 0 : s.budget} />
        <Card>
          <TxList data={data} catName={catName} onEdit={onEdit} />
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, extra, desktop = false }: { label: string; value: string; extra?: string; desktop?: boolean }) {
  return (
    <div className={`px-3 text-center lg:px-2 ${desktop ? "hidden lg:block" : ""}`}>
      <p className="text-xs font-semibold text-sub lg:text-[13px]">{label}</p>
      <p className="num mt-1 text-[15px] font-bold lg:whitespace-nowrap lg:text-base xl:text-lg">{value}</p>
      {extra && <p className="num text-[11px] font-semibold text-primary lg:text-xs">{extra}</p>}
    </div>
  );
}

// Desktop only: daily spending against the even-pace line (monthly budget / days).
function DailyChart({ data, budget }: { data: MonthData; budget: number }) {
  const days = dailyTotals(data.month, data.transactions);
  const perDay = budget > 0 ? Math.round(budget / days.length) : 0;
  const m = Number(data.month.slice(5, 7));
  return (
    <Card className="hidden lg:block">
      <CardTitle right={perDay > 0 && <span className="num text-sm font-semibold text-sub">하루 예산 {won(perDay)} (점선)</span>}>
        일별 지출
      </CardTitle>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="day" tickLine={false} axisLine={false} interval={4} tick={{ fill: "var(--sub)", fontSize: 12 }} />
            <YAxis tickFormatter={shortWon} tickLine={false} axisLine={false} width={44} tick={{ fill: "var(--sub)", fontSize: 12 }} />
            <Tooltip
              cursor={{ fill: "var(--field)" }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <div className="rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-card shadow-lg">
                    <p className="opacity-70">
                      {m}월 {payload[0].payload.day}일
                    </p>
                    <p className="num text-sm">{won(payload[0].payload.total)}</p>
                  </div>
                ) : null
              }
            />
            {perDay > 0 && <ReferenceLine y={perDay} ifOverflow="extendDomain" stroke="var(--faint)" strokeDasharray="4 4" />}
            <RBar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={18}>
              {days.map((d) => (
                <Cell key={d.day} fill={perDay > 0 && d.total > perDay ? "var(--danger)" : "var(--primary)"} />
              ))}
            </RBar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

type Filter = "all" | "income" | number;

// Phone: day-grouped list. Desktop: filterable table.
function TxList({ data, catName, onEdit }: { data: MonthData; catName: Map<number, string>; onEdit: (tx: Tx) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const days = groupByDate(data.transactions);
  const rows = days
    .flatMap((d) => d.items)
    .filter((t) => filter === "all" || (filter === "income" ? t.kind === "income" : t.categoryId === filter));
  const rowsExpense = rows.reduce((a, t) => a + (t.kind === "expense" ? t.amount : 0), 0);
  const label = (t: Tx) => (t.kind === "income" ? "수입" : (catName.get(t.categoryId!) ?? "미분류"));
  const usedCats = [...new Set(data.transactions.filter((t) => t.kind === "expense").map((t) => t.categoryId!))];

  if (days.length === 0)
    return (
      <>
        <CardTitle>내역</CardTitle>
        <p className="py-6 text-center text-sub">아직 내역이 없어요</p>
      </>
    );

  return (
    <>
      <CardTitle
        right={
          <select
            value={String(filter)}
            onChange={(e) => setFilter(e.target.value === "all" || e.target.value === "income" ? e.target.value : Number(e.target.value))}
            aria-label="내역 필터"
            className="hidden rounded-xl bg-field px-3 py-2 text-sm font-semibold outline-none lg:block"
          >
            <option value="all">전체</option>
            {usedCats.map((id) => (
              <option key={id} value={id}>
                {catName.get(id) ?? "미분류"}
              </option>
            ))}
            {data.transactions.some((t) => t.kind === "income") && <option value="income">수입</option>}
          </select>
        }
      >
        내역
        <span className="num ml-2 hidden text-sm font-semibold text-sub lg:inline">
          {rows.length}건{rowsExpense > 0 && ` · 지출 ${won(rowsExpense)}`}
        </span>
      </CardTitle>

      <div className="space-y-5 lg:hidden">
        {days.map((d) => (
          <div key={d.date}>
            <div className="mb-1 flex justify-between text-[13px] font-semibold text-sub">
              <span>{dayLabel(d.date)}</span>
              {d.expense > 0 && <span className="num">-{won(d.expense)}</span>}
            </div>
            <ul>
              {d.items.map((t) => (
                <li key={t.id}>
                  <button onClick={() => onEdit(t)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-field">
                    <span
                      className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${
                        t.kind === "income" ? "bg-primary-soft text-primary" : "bg-field text-sub"
                      }`}
                    >
                      {label(t)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{t.memo || <span className="text-faint">메모 없음</span>}</span>
                    <span className={`num shrink-0 font-bold ${t.kind === "income" ? "text-primary" : ""}`}>
                      {t.kind === "income" ? "+" : "-"}
                      {won(t.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <table className="hidden w-full text-left lg:table">
        <thead>
          <tr className="border-b border-line text-[13px] text-sub">
            <th className="py-2 pr-4 font-semibold">날짜</th>
            <th className="py-2 pr-4 font-semibold">분류</th>
            <th className="w-full py-2 pr-4 font-semibold">메모</th>
            <th className="py-2 text-right font-semibold">금액</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr
              key={t.id}
              tabIndex={0}
              onClick={() => onEdit(t)}
              onKeyDown={(e) => e.key === "Enter" && onEdit(t)}
              className="cursor-pointer border-b border-line outline-none last:border-0 hover:bg-field focus-visible:bg-field"
            >
              <td className="whitespace-nowrap py-3 pr-4 text-sm text-sub">{dayLabel(t.date)}</td>
              <td className="py-3 pr-4">
                <span
                  className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold ${
                    t.kind === "income" ? "bg-primary-soft text-primary" : "bg-field text-sub"
                  }`}
                >
                  {label(t)}
                </span>
              </td>
              <td className="max-w-0 truncate py-3 pr-4">{t.memo || <span className="text-faint">메모 없음</span>}</td>
              <td className={`num whitespace-nowrap py-3 text-right font-bold ${t.kind === "income" ? "text-primary" : ""}`}>
                {t.kind === "income" ? "+" : "-"}
                {won(t.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
