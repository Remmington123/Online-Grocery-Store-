import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { SEED_PRODUCTS } from "./catalogue";

/**
 * Database layer.
 *
 * Uses Node's built-in SQLite (node:sqlite) so there is nothing extra to install.
 * The file lives in web/data/groceryy.db. When you go live, swap this for
 * Postgres (e.g. Supabase / Neon) — the SQL below is almost identical.
 */

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "groceryy.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,
  unit        TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  emoji       TEXT NOT NULL DEFAULT '🛒',
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  code               TEXT NOT NULL UNIQUE,
  user_id            INTEGER NOT NULL REFERENCES users(id),
  status             TEXT NOT NULL DEFAULT 'placed',
  recipient_name     TEXT NOT NULL,
  recipient_phone    TEXT NOT NULL,
  suburb             TEXT NOT NULL,
  address            TEXT NOT NULL,
  delivery_date      TEXT NOT NULL,
  delivery_slot      TEXT NOT NULL,
  preferred_store    TEXT,
  substitution_pref  TEXT NOT NULL,
  special_requests   TEXT,
  notes              TEXT,
  payment_method     TEXT NOT NULL,
  payment_status     TEXT NOT NULL DEFAULT 'pending',
  subtotal_cents     INTEGER NOT NULL,
  service_fee_cents  INTEGER NOT NULL,
  delivery_fee_cents INTEGER NOT NULL,
  total_cents        INTEGER NOT NULL,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  INTEGER REFERENCES products(id),
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  qty         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL,
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);
`;

function open(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);

  const { n } = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (n === 0) {
    const insert = db.prepare(
      "INSERT INTO products (name, category, unit, price_cents, emoji) VALUES (?, ?, ?, ?, ?)",
    );
    for (const p of SEED_PRODUCTS) insert.run(p.name, p.category, p.unit, p.priceCents, p.emoji);
  }
  return db;
}

// Re-use one connection across hot reloads in development.
const g = globalThis as unknown as { __groceryyDb?: DatabaseSync };
export const db: DatabaseSync = g.__groceryyDb ?? (g.__groceryyDb = open());
