import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * 鏈上整合測試（npm run test:chain）：測試會自行在隨機埠啟動一個 Hardhat 本機節點並部署合約，
 * 使用記憶體 SQLite，不碰 data/gamelink.sqlite，也不連線任何公開網路。
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": root,
      "server-only": path.join(root, "tests/helpers/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/chain/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    env: { TEST_NFT_MODE: "chain" },
    pool: "forks",
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
