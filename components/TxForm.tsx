"use client";

import { useRef, useState } from "react";
import type { Category, Kind, Tx } from "@/lib/calc";
import { MoneyInput, Segmented } from "@/components/ui";

export type TxInput = Omit<Tx, "id">;

const QUICK = [1_000, 10_000, 50_000, 100_000];
const quickLabel = (n: number) => (n >= 10_000 ? `+${n / 10_000}만` : `+${n / 1_000}천`);

// Used for both quick add (keeps kind/category/date after saving) and editing.
export default function TxForm({
  categories,
  initial,
  submitLabel,
  onSubmit,
  onDelete,
}: {
  categories: Category[];
  initial: TxInput;
  submitLabel: string;
  onSubmit: (tx: TxInput) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>(initial.kind);
  const [amount, setAmount] = useState(initial.amount);
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? categories[0]?.id ?? null);
  const [memo, setMemo] = useState(initial.memo);
  const [date, setDate] = useState(initial.date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!amount) return setError("금액을 입력해 주세요");
    if (kind === "expense" && categoryId == null) return setError("카테고리를 선택해 주세요");
    run(async () => {
      await onSubmit({ kind, amount, categoryId: kind === "expense" ? categoryId : null, memo: memo.trim(), date });
      setAmount(0);
      setMemo("");
      amountRef.current?.focus();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: "expense", label: "지출" },
          { value: "income", label: "수입" },
        ]}
      />

      <MoneyInput big value={amount} onChange={setAmount} label="금액" inputRef={amountRef} />
      <div className="flex gap-2">
        {QUICK.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAmount((a) => a + n)}
            className="flex-1 rounded-xl border border-line py-2 text-sm font-semibold text-sub active:bg-field"
          >
            {quickLabel(n)}
          </button>
        ))}
      </div>

      {kind === "expense" && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="카테고리">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={categoryId === c.id}
              onClick={() => setCategoryId(c.id)}
              className={`rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                categoryId === c.id ? "bg-primary text-white" : "bg-field text-sub"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          maxLength={200}
          placeholder={kind === "expense" ? "메모 (어디에 썼나요?)" : "메모 (보너스, 용돈 등)"}
          enterKeyHint="done"
          className="min-w-0 flex-1 rounded-2xl bg-field px-4 py-3 outline-none placeholder:text-faint"
        />
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          aria-label="날짜"
          className="w-[8.5rem] shrink-0 rounded-2xl bg-field px-3 py-3 text-sm outline-none"
        />
      </div>

      {error && <p className="text-sm font-semibold text-danger">{error}</p>}

      <div className="flex gap-2">
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => confirm("이 내역을 삭제할까요?") && run(onDelete)}
            className="rounded-2xl bg-danger-soft px-5 py-4 font-bold text-danger disabled:opacity-50"
          >
            삭제
          </button>
        )}
        <button type="submit" disabled={busy} className="flex-1 rounded-2xl bg-primary py-4 text-[17px] font-bold text-white disabled:opacity-50">
          {busy ? "저장 중…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
