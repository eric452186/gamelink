import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { getDatabasePath } from "@/lib/config";
import { runMigrations } from "./migrate";

export type DB = Database.Database;

type DbCache = { path: string; db: DB };
const globalForDb = globalThis as unknown as { __gamelinkDb?: DbCache };

/** 開啟 SQLite 並設定 WAL、外鍵、busy_timeout；預設自動套用尚未執行的 migration（不會清除資料）。 */
export function openDatabase(filePath: string, options: { migrate?: boolean } = {}): DB {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = NORMAL");
  if (options.migrate !== false) {
    runMigrations(db);
  }
  return db;
}

/** 取得共用連線（開發模式熱更新時沿用 globalThis 快取）。 */
export function getDb(): DB {
  const filePath = getDatabasePath();
  const cached = globalForDb.__gamelinkDb;
  if (cached && cached.path === filePath && cached.db.open) {
    return cached.db;
  }
  if (cached?.db.open) {
    cached.db.close();
  }
  const db = openDatabase(filePath);
  globalForDb.__gamelinkDb = { path: filePath, db };
  return db;
}

export function closeDb(): void {
  const cached = globalForDb.__gamelinkDb;
  if (cached?.db.open) {
    cached.db.close();
  }
  globalForDb.__gamelinkDb = undefined;
}

/**
 * 以 BEGIN IMMEDIATE 執行寫入交易：先取得寫鎖，避免並行請求的讀後寫競爭。
 * 巢狀呼叫時 better-sqlite3 會自動改用 SAVEPOINT。
 */
export function writeTx<T>(db: DB, fn: () => T): T {
  if (db.inTransaction) {
    return db.transaction(fn)();
  }
  return db.transaction(fn).immediate();
}
