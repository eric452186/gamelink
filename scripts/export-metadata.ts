import "./_env";
import fs from "node:fs";
import path from "node:path";
import { getAppOrigin } from "@/lib/config";
import { closeDb } from "@/lib/db";
import { allMetadataSlugs, nftMetadata } from "@/lib/services/nft-metadata";

/**
 * 匯出所有收藏的 ERC-721 metadata JSON（不含任何會員資料），給需要靜態託管 metadata 的情境（例如 Sepolia 展示）。
 *
 *   npm run nft:export-metadata -- [--out metadata-export] [--image-base https://你的網站]
 *
 * 上傳到 https://example.com/gamelink-metadata/ 之後，設定
 * NFT_METADATA_BASE_URL=https://example.com/gamelink-metadata（tokenURI = <base>/<slug>.json）。
 */
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const outDir = path.resolve(process.cwd(), arg("--out") ?? "metadata-export");
  const imageBase = (arg("--image-base") ?? getAppOrigin()).replace(/\/+$/, "");
  if (!/^https?:\/\//.test(imageBase)) {
    console.error("✖ --image-base 必須是 http(s) 網址");
    process.exit(1);
  }
  fs.mkdirSync(outDir, { recursive: true });
  const slugs = allMetadataSlugs();
  let written = 0;
  for (const slug of slugs) {
    const meta = nftMetadata(slug, imageBase);
    if (!meta) continue;
    fs.writeFileSync(path.join(outDir, `${slug}.json`), `${JSON.stringify(meta, null, 2)}\n`);
    written += 1;
  }
  closeDb();
  console.log(`✔ 已匯出 ${written} 份 metadata 到 ${outDir}`);
  console.log(`  圖片網址前綴：${imageBase}（圖片檔在 public/ 底下，需一併可公開存取）`);
  console.log("  上傳後請設定 NFT_METADATA_BASE_URL=<上傳位置>，再重新啟動伺服器；已鑄造的 NFT tokenURI 不會改變。");
}

main();
