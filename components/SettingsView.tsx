"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { monthLabel, thisMonth, won, type Category, type MonthData } from "@/lib/calc";
import { Card, CardTitle, ErrorCard, MoneyInput, Skeleton } from "@/components/ui";

export default function SettingsView() {
  const month = thisMonth();
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [income, setIncome] = useState(0);
  const [saving, setSaving] = useState(0);
  const [goals, setGoals] = useState<Record<number, number>>({});
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const [saveError, setSaveError] = useState("");

  // `resetForm` false keeps unsaved edits when only the category list changed.
  const load = useCallback(
    async (resetForm: boolean) => {
      try {
        const d = await api<MonthData>(`/api/month?m=${month}`);
        setError("");
        const active = d.categories.filter((c) => !c.archived);
        setCategories(active);
        if (resetForm) {
          setIncome(d.income);
          setSaving(d.savingGoal);
        }
        setGoals((g) => Object.fromEntries(active.map((c) => [c.id, resetForm ? c.goal : (g[c.id] ?? c.goal)])));
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [month],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set after the fetch resolves
    load(true);
  }, [load]);

  async function save() {
    setStatus("saving");
    setSaveError("");
    try {
      await api("/api/settings", "PUT", { month, income, savingGoal: saving, goals });
      setStatus("saved");
      setTimeout(() => setStatus((s) => (s === "saved" ? "" : s)), 2000);
    } catch (e) {
      setStatus("");
      setSaveError((e as Error).message);
    }
  }

  const goalSum = Object.values(goals).reduce((a, b) => a + b, 0);
  const spendable = income - saving;

  return (
    <main className="mx-auto max-w-lg space-y-3 px-4 pb-32 pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-5xl lg:space-y-4 lg:px-8 lg:pb-12 lg:pt-8">
      <h1 className="py-2 text-xl font-bold lg:text-2xl">설정</h1>

      {error ? (
        <ErrorCard message={error} onRetry={() => load(true)} />
      ) : !categories ? (
        <>
          <Skeleton className="h-48" />
          <Skeleton className="h-96" />
        </>
      ) : (
        // Desktop: goals form on the left, category management and backup on the right.
        <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
          <div className="space-y-3 lg:space-y-4">
            <p className="rounded-2xl bg-primary-soft px-4 py-3 text-sm font-semibold text-primary">
              저장하면 {monthLabel(month)}부터 적용돼요. 지난달 기록은 바뀌지 않아요.
            </p>

            <Card>
              <CardTitle>월 설정</CardTitle>
              <div className="space-y-3">
                <Field label="월 수입">
                  <MoneyInput value={income} onChange={setIncome} label="월 수입" />
                </Field>
                <Field label="목표 저축 금액">
                  <MoneyInput value={saving} onChange={setSaving} label="목표 저축 금액" />
                </Field>
                <div className="flex justify-between rounded-2xl border border-line px-4 py-3 text-sm">
                  <span className="text-sub">쓸 수 있는 돈</span>
                  <b className={`num ${spendable < 0 ? "text-danger" : ""}`}>{won(spendable)}</b>
                </div>
              </div>
            </Card>

            <Card>
              <CardTitle
                right={
                  <span className={`num text-sm font-semibold ${goalSum > spendable ? "text-danger" : "text-sub"}`}>
                    합계 {won(goalSum)}
                  </span>
                }
              >
                카테고리별 소비 목표
              </CardTitle>
              {goalSum > spendable && (
                <p className="-mt-2 mb-3 text-xs font-semibold text-danger">
                  목표 합계가 쓸 수 있는 돈보다 {won(goalSum - spendable)} 많아요
                </p>
              )}
              <ul className="space-y-2">
                {categories.map((c) => (
                  <li key={c.id} className="grid grid-cols-[6rem_1fr] items-center gap-3">
                    <span className="truncate font-semibold">{c.name}</span>
                    <MoneyInput
                      value={goals[c.id] ?? 0}
                      onChange={(n) => setGoals((g) => ({ ...g, [c.id]: n }))}
                      label={`${c.name} 목표`}
                    />
                  </li>
                ))}
              </ul>
            </Card>

            <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 lg:bottom-6">
              {saveError && <p className="mb-2 rounded-xl bg-danger-soft px-4 py-2 text-sm font-semibold text-danger">{saveError}</p>}
              <button
                onClick={save}
                disabled={status === "saving"}
                className="w-full rounded-2xl bg-primary py-4 text-[17px] font-bold text-white shadow-lg shadow-primary/20 disabled:opacity-50"
              >
                {status === "saving" ? "저장 중…" : status === "saved" ? "저장했어요 ✓" : "설정 저장"}
              </button>
            </div>
          </div>

          <div className="space-y-3 lg:space-y-4">
            <CategoryManager categories={categories} onChange={() => load(false)} />

            <Card>
              <CardTitle>백업</CardTitle>
              <p className="mb-3 text-sm text-sub">모든 내역을 엑셀에서 열 수 있는 CSV 파일로 받아요.</p>
              <a href="/api/export" className="block rounded-2xl bg-field py-3.5 text-center font-bold">
                CSV 내보내기
              </a>
            </Card>
          </div>
        </div>
      )}
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-sub">{label}</p>
      {children}
    </div>
  );
}

function CategoryManager({ categories, onChange }: { categories: Category[]; onChange: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await onChange();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>카테고리 관리</CardTitle>
      <ul className="divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            {editId === c.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await run(() => api("/api/categories", "PUT", { id: c.id, name: editName }))) setEditId(null);
                }}
              >
                <input
                  autoFocus
                  value={editName}
                  maxLength={20}
                  onChange={(e) => setEditName(e.target.value)}
                  aria-label="카테고리 이름"
                  className="min-w-0 flex-1 rounded-xl bg-field px-3 py-2 outline-none"
                />
                <button disabled={busy} className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-white">
                  저장
                </button>
                <button type="button" onClick={() => setEditId(null)} className="rounded-xl px-3 py-2 text-sm font-semibold text-sub">
                  취소
                </button>
              </form>
            ) : (
              <>
                <span className="flex-1 font-semibold">{c.name}</span>
                <button
                  onClick={() => {
                    setEditId(c.id);
                    setEditName(c.name);
                  }}
                  className="rounded-xl px-3 py-2 text-sm font-semibold text-sub hover:bg-field"
                >
                  이름 변경
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm(`'${c.name}' 카테고리를 삭제할까요?\n지난 내역은 그대로 남아요.`) &&
                    run(() => api(`/api/categories?id=${c.id}`, "DELETE"))
                  }
                  className="rounded-xl px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-soft"
                >
                  삭제
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim() && (await run(() => api("/api/categories", "POST", { name })))) setName("");
        }}
      >
        <input
          value={name}
          maxLength={20}
          onChange={(e) => setName(e.target.value)}
          placeholder="새 카테고리 이름"
          className="min-w-0 flex-1 rounded-2xl bg-field px-4 py-3 outline-none placeholder:text-faint"
        />
        <button disabled={busy || !name.trim()} className="rounded-2xl bg-ink px-5 font-bold text-card disabled:opacity-40">
          추가
        </button>
      </form>
      {error && <p className="mt-2 text-sm font-semibold text-danger">{error}</p>}
    </Card>
  );
}
