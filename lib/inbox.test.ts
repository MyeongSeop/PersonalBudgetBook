// Run: node lib/inbox.test.ts
import assert from "node:assert/strict";
import { lookupRange, planInbox, type Existing, type Parsed } from "./inbox.ts";

const add = (inboxId: number, date: string, amount: number): Parsed => ({ inboxId, action: "add", date, kind: "expense", amount, categoryId: 1, memo: "가게" });
const cancel = (inboxId: number, date: string, amount: number): Parsed => ({ inboxId, action: "cancel", date, amount, memo: "" });
const tx = (id: number, date: string, amount: number, linked = false): Existing => ({ id, date, kind: "expense", amount, linked });
const types = (items: Parsed[], existing: Existing[]) => planInbox(items, existing).map((s) => s.type);

// New purchase is added.
assert.deepEqual(types([add(1, "2026-12-03", 5600)], []), ["add"]);

// Same date+amount typed in by hand: skipped and linked to that entry.
const dup = planInbox([add(1, "2026-12-03", 5600)], [tx(10, "2026-12-03", 5600)]);
assert.deepEqual(dup, [{ inboxId: 1, type: "duplicate", txId: 10, note: "직접 입력한 내역과 같아서 건너뜀" }]);

// Different date or amount is not a duplicate.
assert.deepEqual(types([add(1, "2026-12-03", 5600)], [tx(10, "2026-12-02", 5600), tx(11, "2026-12-03", 5700)]), ["add"]);

// Entry already matched to an earlier message doesn't swallow a new one.
assert.deepEqual(types([add(1, "2026-12-03", 5600)], [tx(10, "2026-12-03", 5600, true)]), ["add"]);

// Two coffees, one typed by hand: one duplicate, one added.
assert.deepEqual(types([add(1, "2026-12-03", 4500), add(2, "2026-12-03", 4500)], [tx(10, "2026-12-03", 4500)]), ["duplicate", "add"]);

// Cancel deletes the most recent matching expense within 31 days.
const c = planInbox([cancel(1, "2026-12-03", 30000)], [tx(10, "2026-11-20", 30000), tx(11, "2026-12-01", 30000), tx(12, "2026-12-02", 9000)]);
assert.equal(c[0].type, "cancel");
assert.equal(c[0].type === "cancel" && c[0].txId, 11);

// Cancel ignores future-dated and too-old entries.
assert.deepEqual(types([cancel(1, "2026-12-03", 30000)], [tx(10, "2026-10-01", 30000), tx(11, "2026-12-04", 30000)]), ["skip"]);

// Two cancels don't delete the same entry.
assert.deepEqual(types([cancel(1, "2026-12-03", 100), cancel(2, "2026-12-03", 100)], [tx(10, "2026-12-01", 100)]), ["cancel", "skip"]);

// Purchase and cancel in the same run: both skipped, nothing deleted.
assert.deepEqual(types([add(1, "2026-12-03", 8000), cancel(2, "2026-12-03", 8000)], [tx(10, "2026-12-01", 8000)]), ["skip", "skip"]);

// Lookup range covers the cancel window; null when everything is skipped.
assert.deepEqual(lookupRange([add(1, "2026-12-03", 1), cancel(2, "2026-12-05", 1)]), { from: "2026-11-02", to: "2026-12-05" });
assert.equal(lookupRange([{ inboxId: 1, action: "skip", memo: "" }]), null);

console.log("inbox ok");
