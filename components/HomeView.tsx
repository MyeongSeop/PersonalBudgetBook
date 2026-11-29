"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { addMonths, dayLabel, groupByDate, monthLabel, summarize, thisMonth, today, won, type MonthData, type Tx } from "@/lib/calc";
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
    <main className="mx-auto max-w-lg space-y-3 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between py-1">
        <div className="flex items-center gap-1">
          <MonthButton dir={-1} onClick={() => setMonth(addMonths(month, -1))} />
          <h1 className="num min-w-[7.5rem] text-center text-xl font-bold">{monthLabel(month)}</h1>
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
  const days = groupByDate(data.transactions);

  return (
    <>
      <section className={`rounded-3xl p-6 text-white ${over ? "bg-danger" : "bg-primary"}`}>
        <p className="text-[15px] font-semibold opacity-85">
          {noSettings ? "이번 달 지출" : over ? "예산을 넘었어요" : "이번 달 쓸 수 있는 돈"}
        </p>
        <p className="num mt-1 text-[34px] font-extrabold leading-tight">{won(noSettings ? s.spent : Math.abs(s.available))}</p>
        {!noSettings && (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-white" style={{ width: `${s.budget > 0 ? Math.min(100, (s.spent / s.budget) * 100) : over ? 100 : 0}%` }} />
            </div>
            <p className="num mt-2 text-sm opacity-85">
              예산 {won(s.budget)} 중 {won(s.spent)} 사용
            </p>
          </>
        )}
      </section>

      <Card className="grid grid-cols-3 divide-x divide-line p-0 py-4">
        <Stat label="월 수입" value={data.income} extra={s.extraIncome} />
        <Stat label="목표 저축" value={data.savingGoal} />
        <Stat label="지출" value={s.spent} />
      </Card>

      {noSettings && (
        <Link href="/settings" className="flex items-center justify-between rounded-3xl bg-primary-soft px-5 py-4 font-semibold text-primary">
          설정에서 월 수입과 목표를 입력해 주세요
          <span aria-hidden>›</span>
        </Link>
      )}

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

      <Card>
        <CardTitle>내역</CardTitle>
        {days.length === 0 ? (
          <p className="py-6 text-center text-sub">아직 내역이 없어요</p>
        ) : (
          <div className="space-y-5">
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
                          {t.kind === "income" ? "수입" : (catName.get(t.categoryId!) ?? "미분류")}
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
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, extra = 0 }: { label: string; value: number; extra?: number }) {
  return (
    <div className="px-3 text-center">
      <p className="text-xs font-semibold text-sub">{label}</p>
      <p className="num mt-1 text-[15px] font-bold">{won(value)}</p>
      {extra > 0 && <p className="num text-[11px] font-semibold text-primary">+{won(extra)}</p>}
    </div>
  );
}
