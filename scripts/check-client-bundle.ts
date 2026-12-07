import "./_env";
import fs from "node:fs";
import path from "node:path";

/**
 * 檢查瀏覽器會下載的 client bundle（.next/static）沒有夾帶秘密或伺服器端資料：
 * minter 私鑰（目前環境變數的值與 Hardhat 公開測試私鑰）、私鑰環境變數名稱、demo 密碼、
 * 問答答案模組、SQLite driver、含 API key 的 RPC 網址。請在 npm run build 之後執行。
 */

// Hardhat 預設帳戶 #0～#2 的私鑰：公開且不安全，只用來確認沒有被打包進前端
const HARDHAT_PUBLIC_TEST_KEYS = [
  "ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
];

type Needle = { label: string; value: string; caseInsensitive?: boolean };

function needles(): Needle[] {
  const list: Needle[] = [];
  const key = process.env.MINTER_PRIVATE_KEY?.trim().replace(/^0x/i, "");
  if (key) list.push({ label: "MINTER_PRIVATE_KEY 的值", value: key.toLowerCase(), caseInsensitive: true });
  HARDHAT_PUBLIC_TEST_KEYS.forEach((k, i) => list.push({ label: `Hardhat 測試帳戶 #${i} 私鑰`, value: k, caseInsensitive: true }));
  list.push({ label: "私鑰環境變數名稱 MINTER_PRIVATE_KEY", value: "MINTER_PRIVATE_KEY" });
  list.push({ label: "管理員 demo 密碼", value: "GameLinkAdmin123!" });
  list.push({ label: "玩家 demo 密碼", value: "GameLinkDemo123!" });
  list.push({ label: "每日問答題庫／答案（lib/domain/challenges）", value: "q-capital" });
  list.push({ label: "SQLite driver（伺服器端模組）", value: "better-sqlite3" });
  list.push({ label: "session 雜湊表名稱（伺服器端模組）", value: "token_hash" });
  const rpc = process.env.RPC_URL?.trim();
  if (rpc && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(rpc)) list.push({ label: "RPC_URL 的值（可能含 API key）", value: rpc });
  return list;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|mjs|cjs|css|json|txt|html|map)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function main() {
  const root = path.join(process.cwd(), ".next", "static");
  if (!fs.existsSync(root)) {
    console.error("✖ 找不到 .next/static，請先執行 npm run build。");
    process.exit(1);
  }
  const problems: string[] = [];

  for (const name of Object.keys(process.env)) {
    if (name.startsWith("NEXT_PUBLIC_") && /KEY|SECRET|PRIVATE|MNEMONIC|PASSWORD/i.test(name)) {
      problems.push(`環境變數 ${name}：NEXT_PUBLIC_ 變數會被打包進前端，不可存放秘密`);
    }
  }

  const files = walk(root);
  const list = needles();
  let bytes = 0;
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    bytes += text.length;
    const lower = text.toLowerCase();
    for (const n of list) {
      const hit = n.caseInsensitive ? lower.includes(n.value.toLowerCase()) : text.includes(n.value);
      if (hit) problems.push(`${path.relative(process.cwd(), file)}：含有 ${n.label}`);
    }
  }
  if (files.length === 0 || !files.some((f) => f.endsWith(".js"))) {
    console.error("✖ .next/static 裡沒有任何 JS 檔，無法檢查（build 是否完成？）");
    process.exit(1);
  }
  console.log(`已掃描 ${files.length} 個 client 檔案（${(bytes / 1024 / 1024).toFixed(2)} MB），比對 ${list.length} 種秘密／伺服器端標記。`);
  if (problems.length) {
    console.error(`✖ 發現 ${problems.length} 個問題：`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log("✔ client bundle 沒有發現私鑰、demo 密碼、問答答案或伺服器端模組。");
}

main();
