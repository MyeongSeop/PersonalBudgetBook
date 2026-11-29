"use client";

import { useEffect, type ReactNode, type Ref } from "react";
import { parseAmount, withCommas } from "@/lib/calc";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-card p-5 ${className}`}>{children}</section>;
}

export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 className="text-[17px] font-bold">{children}</h2>
      {right}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={`flex rounded-xl bg-field p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            value === o.value ? "bg-card text-ink shadow-sm" : "text-sub"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function MoneyInput({
  value,
  onChange,
  label,
  big = false,
  inputRef,
  id,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  big?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  id?: string;
}) {
  return (
    <label className={`flex items-baseline gap-1 rounded-2xl bg-field px-4 ${big ? "py-4" : "py-3"}`}>
      <span className="sr-only">{label}</span>
      <input
        id={id}
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={withCommas(value)}
        onChange={(e) => onChange(parseAmount(e.target.value))}
        className={`num w-full min-w-0 bg-transparent text-right font-bold outline-none placeholder:text-faint ${
          big ? "text-[28px]" : "text-[17px]"
        }`}
      />
      <span className={`shrink-0 font-semibold text-sub ${big ? "text-xl" : "text-base"}`}>원</span>
    </label>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="닫기" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-2 text-sub hover:bg-field" aria-label="닫기">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-3xl bg-card ${className}`} />;
}

export function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="text-center">
      <p className="mb-3 font-semibold text-danger">{message}</p>
      <button onClick={onRetry} className="rounded-xl bg-field px-4 py-2 text-sm font-semibold">
        다시 시도
      </button>
    </Card>
  );
}

export function Bar({ ratio, over = false }: { ratio: number; over?: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-field">
      <div
        className={`h-full rounded-full transition-all ${over ? "bg-danger" : "bg-primary"}`}
        style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }}
      />
    </div>
  );
}
