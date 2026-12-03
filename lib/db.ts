import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

const DEFAULT_CATEGORIES = ["식비", "카페/간식", "교통", "쇼핑", "주거/통신", "의료", "문화/여가", "경조사", "기타"];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    sort INT NOT NULL DEFAULT 0,
    archived BOOLEAN NOT NULL DEFAULT FALSE)`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id SERIAL PRIMARY KEY,
    date DATE NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
    amount BIGINT NOT NULL CHECK (amount > 0),
    category_id INT REFERENCES categories(id),
    memo TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions (date)`,
  // Settings rows are keyed by the month they start applying; a month uses the latest row at or before it.
  `CREATE TABLE IF NOT EXISTS month_settings (
    month TEXT PRIMARY KEY,
    income BIGINT NOT NULL DEFAULT 0,
    saving_goal BIGINT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS category_goals (
    month TEXT NOT NULL,
    category_id INT NOT NULL REFERENCES categories(id),
    amount BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (month, category_id))`,
  // Payment messages forwarded from the phone, waiting for Claude to read them.
  // status: pending → done | duplicate | cancelled | skipped. tx_id = the entry it produced or matched.
  `CREATE TABLE IF NOT EXISTS inbox (
    id SERIAL PRIMARY KEY,
    body TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'pending',
    note TEXT NOT NULL DEFAULT '',
    tx_id INT REFERENCES transactions(id) ON DELETE SET NULL)`,
  `CREATE INDEX IF NOT EXISTS inbox_status_idx ON inbox (status)`,
];

let client: NeonQueryFunction<false, false> | undefined;
let ready: Promise<void> | undefined;

// Returns a query client after making sure tables exist (once per server instance).
export async function db() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL 환경변수가 없어요");
    client = neon(url);
  }
  const sql = client;
  ready ??= (async () => {
    for (const stmt of SCHEMA) await sql.query(stmt);
    const [{ n }] = await sql.query("SELECT count(*)::int AS n FROM categories");
    if (n === 0) {
      await sql.query(
        `INSERT INTO categories (name, sort) SELECT name, ord FROM unnest($1::text[]) WITH ORDINALITY AS t(name, ord)
         ON CONFLICT (name) DO NOTHING`,
        [DEFAULT_CATEGORIES],
      );
    }
  })().catch((e) => {
    ready = undefined; // retry on next request instead of caching the failure
    throw e;
  });
  await ready;
  return sql;
}
