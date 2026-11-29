"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/client";
import {
  categoryTotals,
  dayLabel,
  inPeriod,
  periodLabel,
  periodTotals,
  shortWon,
  sortTx,
  thisMonth,
  won,
  type Mode,
  type SortOrder,
  type StatTx,
} from "@/lib/calc";
import { Bar, Card, CardTitle, ErrorCard, Segmented, Skeleton } from "@/components/ui";

export default function StatsView() {
  const [txs, setTxs] = useState<StatTx[] | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>("month");
  const [period, setPeriod] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [order, setOrder] = useState<SortOrder>("desc");

  const load = useCallback(async () => {
    try {
      setTxs(await api<StatTx[]>("/api/stats"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the fetch resolves
    load();
  }, [load]);

  const series = useMemo(() => (txs ? periodTotals(txs, mode, thisMonth()) : []), [txs, mode]);
  const periodTxs = useMemo(() => (txs && period ? inPeriod(txs, period) : []), [txs, period]);
  const cats = useMemo(() => categoryTotals(periodTxs), [periodTxs]);
  const periodTotal = cats.reduce((s, c) => s + c.total, 0);
  const detail = useMemo(
    () =>
      category
        ? sortTx(
            periodTxs.filter((t) => t.category === category),
            order,
          )
        : [],
    [periodTxs, category, order],
  );

  function pick(key: string) {
    setPeriod(key);
    setCategory(null);
  }

  // Desktop-only summary numbers.
  const withSpend = series.filter((p) => p.total > 0);
  const avg = withSpend.length ? Math.round(withSpend.reduce((a, p) => a + p.total, 0) / withSpend.length) : 0;
  const peak = withSpend.reduce<(typeof series)[number] | null>((a, p) => (!a || p.total > a.total ? p : a), null);
  const idx = series.findIndex((p) => p.key === period);
  const prevTotal = idx > 0 ? series[idx - 1].total : null;
  const change = prevTotal ? Math.round(((periodTotal - prevTotal) / prevTotal) * 100) : null;

  return (
    <main className="mx-auto max-w-lg space-y-3 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-6xl lg:space-y-4 lg:px-8 lg:pb-12 lg:pt-8">
      <h1 className="py-2 text-xl font-bold lg:text-2xl">통계</h1>

      {error ? (
        <ErrorCard message={error} onRetry={load} />
      ) : !txs ? (
        <Skeleton className="h-80" />
      ) : (
        <>
          <Card>
            <Segmented
              className="mb-5 lg:max-w-xs"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setPeriod(null);
                setCategory(null);
              }}
              options={[
                { value: "month", label: "월별" },
                { value: "year", label: "연별" },
              ]}
            />
            <CardTitle
              right={
                avg > 0 && (
                  <span className="num hidden text-sm font-semibold text-sub lg:inline">
                    {mode === "month" ? "월" : "연"} 평균 {won(avg)}
                    {peak && ` · 최고 ${periodLabel(peak.key)} ${won(peak.total)}`}
                  </span>
                )
              }
            >
              {mode === "month" ? "최근 12개월 지출" : "연도별 지출"}
            </CardTitle>
            <div className="-ml-2 h-56 cursor-pointer lg:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={series}
                  margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
                  onClick={(s) => {
                    const i = Number(s.activeTooltipIndex);
                    if (Number.isInteger(i) && series[i]) pick(series[i].key);
                  }}
                >
                  <defs>
                    <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--sub)", fontSize: 12 }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickFormatter={shortWon}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    tick={{ fill: "var(--sub)", fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ stroke: "var(--faint)", strokeDasharray: "3 3" }}
                    content={({ active, payload }) =>
                      active && payload?.[0] ? (
                        <div className="rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-card shadow-lg">
                          <p className="opacity-70">{periodLabel(payload[0].payload.key)}</p>
                          <p className="num text-sm">{won(payload[0].payload.total)}</p>
                        </div>
                      ) : null
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    fill="url(#fill)"
                    dot={(p: { cx?: number; cy?: number; index?: number }) => {
                      const sel = series[p.index ?? -1]?.key === period;
                      return (
                        <circle
                          key={p.index}
                          cx={p.cx}
                          cy={p.cy}
                          r={sel ? 6 : 4}
                          fill={sel ? "var(--primary)" : "var(--card)"}
                          stroke="var(--primary)"
                          strokeWidth={2}
                        />
                      );
                    }}
                    activeDot={{ r: 6, stroke: "var(--card)", strokeWidth: 2, fill: "var(--primary)" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {/* Tappable list doubles as the chart's table view and a big touch target on phones. */}
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-wrap">
              {[...series].reverse().map((p) => (
                <button
                  key={p.key}
                  onClick={() => pick(p.key)}
                  className={`shrink-0 rounded-2xl px-3.5 py-2 text-left transition ${period === p.key ? "bg-primary text-white" : "bg-field"}`}
                >
                  <p className={`text-xs font-semibold ${period === p.key ? "opacity-85" : "text-sub"}`}>{periodLabel(p.key)}</p>
                  <p className="num text-sm font-bold">{won(p.total)}</p>
                </button>
              ))}
            </div>
            {!period && <p className="mt-3 text-center text-sm text-sub">그래프나 기간을 누르면 카테고리별 내역을 볼 수 있어요</p>}
          </Card>

          {/* Phone: category list, then detail replaces it. Desktop: both side by side. */}
          {period && (
            <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
              <Card className={category ? "hidden lg:block" : ""}>
                <CardTitle
                  right={
                    <span className="text-right">
                      <b className="num">{won(periodTotal)}</b>
                      {change != null && (
                        <span className={`num ml-2 hidden text-sm font-semibold lg:inline ${change > 0 ? "text-danger" : "text-primary"}`}>
                          {mode === "month" ? "전월" : "전년"} 대비 {change > 0 ? "+" : ""}
                          {change}%
                        </span>
                      )}
                    </span>
                  }
                >
                  {periodLabel(period)} 카테고리별
                </CardTitle>
                {cats.length === 0 ? (
                  <p className="py-6 text-center text-sub">이 기간에는 지출이 없어요</p>
                ) : (
                  <ul className="space-y-1">
                    {cats.map((c) => (
                      <li key={c.category}>
                        <button
                          onClick={() => setCategory(c.category)}
                          aria-pressed={category === c.category}
                          className={`-mx-2 w-[calc(100%+1rem)] rounded-xl px-2 py-2.5 text-left hover:bg-field ${category === c.category ? "bg-field" : ""}`}
                        >
                          <div className="mb-1.5 flex items-baseline justify-between gap-2">
                            <span className="font-semibold">
                              {c.category} <span className="text-xs font-medium text-sub">{c.count}건</span>
                            </span>
                            <span className="num">
                              <b>{won(c.total)}</b>
                              <span className="ml-1.5 text-sm text-sub">{Math.round((c.total / periodTotal) * 100)}%</span>
                            </span>
                          </div>
                          <Bar ratio={c.total / cats[0].total} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {category ? (
                <Card>
                  <button
                    onClick={() => setCategory(null)}
                    className="mb-3 flex items-center gap-1 text-sm font-semibold text-sub lg:hidden"
                  >
                    <span aria-hidden>‹</span> 카테고리 목록
                  </button>
                  <CardTitle right={<span className="num font-bold">{won(detail.reduce((s, t) => s + t.amount, 0))}</span>}>
                    {category} · {periodLabel(period)}
                  </CardTitle>
                  <Segmented
                    className="mb-3"
                    value={order}
                    onChange={setOrder}
                    options={[
                      { value: "desc", label: "높은 순" },
                      { value: "asc", label: "낮은 순" },
                      { value: "time", label: "최신 순" },
                    ]}
                  />
                  <ul className="divide-y divide-line">
                    {detail.map((t) => (
                      <li key={t.id} className="flex items-center gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{t.memo || <span className="text-faint">메모 없음</span>}</p>
                          <p className="text-xs text-sub">
                            {mode === "year" ? `${t.date.slice(0, 4)}년 ` : ""}
                            {dayLabel(t.date)}
                          </p>
                        </div>
                        <span className="num shrink-0 font-bold">{won(t.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : (
                cats.length > 0 && (
                  <Card className="hidden py-16 text-center text-sub lg:block">왼쪽에서 카테고리를 고르면 상세 내역이 보여요</Card>
                )
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
