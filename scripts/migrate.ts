import "./_env";
import { getDatabasePath } from "@/lib/config";
import { openDatabase } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";

const file = getDatabasePath();
const db = openDatabase(file, { migrate: false });
const applied = runMigrations(db);
const all = db.prepare("SELECT version FROM schema_migrations ORDER BY version").pluck().all() as string[];
db.close();
console.log(`資料庫：${file}`);
console.log(applied.length ? `✔ 已套用 migration：${applied.join(", ")}` : "✔ 資料庫已是最新版本（沒有新的 migration）");
console.log(`目前版本：${all.join(", ")}`);
