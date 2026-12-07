import fs from "node:fs";
import path from "node:path";

/** 讓 CLI 腳本讀取與 Next.js 相同的 .env.local / .env（已存在的環境變數優先）。 */
for (const name of [".env.local", ".env"]) {
  const file = path.join(process.cwd(), name);
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
