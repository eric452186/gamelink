import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";

export function migrationsDir(): string {
  return process.env.MIGRATIONS_DIR?.trim() || path.join(/*turbopackIgnore: true*/ process.cwd(), "migrations");
}

/**
 * 依檔名順序套用 migrations/NNN_name.sql。
 * - 已套用的版本記錄在 schema_migrations，不會重跑、不會清除資料。
 * - 每個 migration 在 BEGIN IMMEDIATE 交易中執行；交易內再確認一次，避免多個行程同時套用。
 */
export function runMigrations(db: Database.Database, dir: string = migrationsDir()): string[] {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const files = fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/i.test(f))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    const version = file.replace(/\.sql$/i, "");
    const exists = db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version);
    if (exists) continue;
    const sql = fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, file), "utf8");
    const apply = db.transaction(() => {
      const again = db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version);
      if (again) return false;
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        version,
        new Date().toISOString(),
      );
      return true;
    });
    if (apply.immediate()) applied.push(version);
  }
  return applied;
}
