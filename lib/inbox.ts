// Decides what to do with payment messages Claude has read, before touching the DB.
// Pure so the duplicate/cancel rules can be tested without a database.
import type { Kind } from "./calc.ts";

export type Parsed =
  | { inboxId: number; action: "add"; date: string; kind: Kind; amount: number; categoryId: number | null; memo: string }
  | { inboxId: number; action: "cancel"; date: string; amount: number; memo: string }
  | { inboxId: number; action: "skip"; memo: string };

// An existing transaction; linked = already matched to an earlier message.
export type Existing = { id: number; date: string; kind: Kind; amount: number; linked: boolean };

export type Step =
  | { inboxId: number; type: "add"; item: Extract<Parsed, { action: "add" }> }
  | { inboxId: number; type: "duplicate"; txId: number; note: string }
  | { inboxId: number; type: "cancel"; txId: number; note: string }
  | { inboxId: number; type: "skip"; note: string };

const CANCEL_LOOKBACK_DAYS = 31;

const daysBefore = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

export function planInbox(items: Parsed[], existing: Existing[]): Step[] {
  const pool = existing.map((e) => ({ ...e })); // copies: `linked`/removal is tracked per plan
  const removed = new Set<number>();
  const steps: Step[] = [];

  for (const it of items) {
    if (it.action === "skip") {
      steps.push({ inboxId: it.inboxId, type: "skip", note: it.memo || "결제 문자가 아님" });
    } else if (it.action === "add") {
      // An unlinked entry with the same date/kind/amount is one the user typed in by hand.
      const manual = pool.find((e) => !e.linked && !removed.has(e.id) && e.date === it.date && e.kind === it.kind && e.amount === it.amount);
      if (manual) {
        manual.linked = true; // a second identical message must not match the same entry
        steps.push({ inboxId: it.inboxId, type: "duplicate", txId: manual.id, note: "직접 입력한 내역과 같아서 건너뜀" });
      } else {
        steps.push({ inboxId: it.inboxId, type: "add", item: it });
      }
    } else {
      const from = daysBefore(it.date, CANCEL_LOOKBACK_DAYS);
      const inRange = (date: string, kind: Kind, amount: number) => kind === "expense" && amount === it.amount && date >= from && date <= it.date;
      // A purchase and its cancellation in the same run: drop both, nothing reaches the book.
      const sameRun = steps.findLastIndex((s) => s.type === "add" && inRange(s.item.date, s.item.kind, s.item.amount));
      if (sameRun >= 0) {
        steps[sameRun] = { inboxId: steps[sameRun].inboxId, type: "skip", note: "승인 후 바로 취소됨" };
        steps.push({ inboxId: it.inboxId, type: "skip", note: "같은 묶음의 결제를 취소함" });
        continue;
      }
      const target = pool
        .filter((e) => !removed.has(e.id) && inRange(e.date, e.kind, e.amount))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
      if (target) {
        removed.add(target.id);
        steps.push({ inboxId: it.inboxId, type: "cancel", txId: target.id, note: `${target.date} ${it.amount.toLocaleString("ko-KR")}원 내역 삭제` });
      } else {
        steps.push({ inboxId: it.inboxId, type: "skip", note: "취소할 내역을 못 찾음" });
      }
    }
  }
  return steps;
}

// Date window of existing transactions planInbox needs to see.
export function lookupRange(items: Parsed[]) {
  const dates = items.flatMap((i) => (i.action === "skip" ? [] : [i.date])).sort();
  if (!dates.length) return null;
  return { from: daysBefore(dates[0], CANCEL_LOOKBACK_DAYS), to: dates[dates.length - 1] };
}
