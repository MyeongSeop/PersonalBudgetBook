// Input validation for route handlers: everything from the request is untrusted.
import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";

// URL-path secret for the phone and Claude endpoints. Off until a long MCP_SECRET is configured.
export function secretOk(secret: string) {
  const want = process.env.MCP_SECRET;
  if (!want || want.length < 32) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class BadRequest extends Error {}

export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function amount(v: unknown, { allowZero = false } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < (allowZero ? 0 : 1) || n > 1_000_000_000_000) throw new BadRequest("금액이 올바르지 않아요");
  return n;
}

export function id(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new BadRequest("잘못된 ID예요");
  return n;
}

export function text(v: unknown, max: number, field: string) {
  if (v == null) return "";
  if (typeof v !== "string" || v.length > max) throw new BadRequest(`${field}이(가) 너무 길어요`);
  return v.trim();
}

export async function body(req: Request) {
  try {
    const b = await req.json();
    if (b && typeof b === "object") return b as Record<string, unknown>;
  } catch {}
  throw new BadRequest("요청 형식이 올바르지 않아요");
}

// Wraps a handler so validation errors become 400 and everything else 500, always as JSON.
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    await connection(); // always run at request time; outside the try so Next's prerender signal isn't swallowed
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof BadRequest) return Response.json({ error: e.message }, { status: 400 });
      console.error(e);
      return Response.json({ error: "서버 오류가 발생했어요" }, { status: 500 });
    }
  };
}
