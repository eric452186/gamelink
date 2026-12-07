# GameLink 期末專題｜實作計畫（PLAN.md）

> 依據 `GameLink_CLAUDE.md` 規格書分階段實作。每一階段完成後實際執行 lint、typecheck、test、build，並把結果寫入 `PROGRESS.md`。未執行的測試不會被標示為通過。

## 1. 環境盤點（2026-12-07）

| 項目 | 狀態 |
|---|---|
| 作業系統 | macOS（Apple Silicon arm64） |
| Node.js / npm | v26.13.0 / 11.20.0 |
| Git | 已安裝 2.39.5；專案目錄**尚未**初始化 Git（不擅自 init / commit）。2026-12-07 晚間依你的要求初始化，推送到 GitHub repo `eric452186/gamelink`（先設為私人，當晚依你的要求改為公開） |
| 既有檔案 | 僅 `GameLink_CLAUDE.md`（保留不動） |
| 瀏覽器 | 本機 Google Chrome（Playwright 以 `channel: "chrome"` 執行，免下載瀏覽器） |

## 2. 版本選擇（彼此相容的穩定版本，精確鎖定並保留 lockfile）

| 套件 | 版本 | 說明 |
|---|---|---|
| next | 16.5.0 | App Router、Route Handlers；Turbopack 預設 |
| react / react-dom | 19.3.1 | Next 16 支援 React 19 |
| typescript | 5.9.3 | `eslint-config-next@16.5` 要求 `<6.1`；TS 7（原生版）不與 Next 型別檢查相容，故不採用 |
| tailwindcss / @tailwindcss/postcss | 4.3.5 | CSS-first `@theme` 設定 |
| eslint / eslint-config-next | 9.39.5 / 16.5.0 | ESLint 10 與 react/import 外掛 peer 不相容，採 9.x 維護版 |
| better-sqlite3 | 13.2.0 | 同步 API、WAL、交易；Node runtime |
| bcryptjs | 3.0.3 | 純 JS 密碼雜湊 |
| zod | 4.6.7 | 所有 API 輸入驗證 |
| recharts / lucide-react | 3.11.3 / 1.88.0 | 圖表、圖示 |
| ethers | 6.17.0 | 錢包簽名驗證、鏈上鑄造（僅 chain 模式） |
| vitest / tsx / @playwright/test | 5.1.2 / 4.23.15 / 1.65.2 | 單元/整合測試、腳本、E2E |
| Hardhat workspace | 見 `blockchain/package.json` | 與 Next.js 依賴完全隔離 |

## 3. 架構

```
app/            前台（/、/login、/register、/dashboard…）、/admin/*、/api/*（Route Handlers）
components/     品牌 SVG、版面（玩家/後台）、UI 元件、圖表
lib/            db（連線、migration）、auth（session、密碼、CSRF、速率限制）、http（{data,error}）、
                time（Asia/Taipei 日界）、validation（zod）、domain（等級/商品規則常數）、client（前端 API／EIP-1193）
lib/nft/        server-only 鏈上存取（ethers：預檢、簽署廣播、收據／事件／ownerOf 核對）與合約 ABI
lib/services/   users、members、tasks、ledger、shop、assets、crm、campaigns、admin、wallet、nft、nft-metadata
migrations/     SQL migrations（不清除資料、只套用未執行版本）
scripts/        migrate、seed、reset（需 --yes 明確確認）、migrate-mock-assets、export-metadata、
                check-client-bundle、e2e-server、e2e-chain-server
public/         自製 SVG（Logo、會員卡、商品、徽章）；NFT metadata 由 /api/nft/metadata 提供，可匯出為靜態 JSON
blockchain/     Hardhat + OpenZeppelin ERC-721（不可轉讓會員卡、收藏品）
tests/          unit / integration（記憶體 DB）/ chain（臨時 Hardhat 節點）/ e2e、e2e-chain（Playwright，暫存 DB）
```

- 讀取：Server Component 直接呼叫 service 層（伺服器端權限檢查）。
- 寫入：Client Component 呼叫 `/api/*` Route Handler → zod 驗證 → Origin 檢查 → service（DB transaction）→ `{data,error}`。
- 商業規則集中在 `lib/services`，接受 `now` 參數以便測試日界與臨界值。鑄造與核對要等區塊確認，所以改收時鐘函式（`clock`），每次寫入時才取時間；`confirmed_at` 記區塊時間。
- 時間：DB 一律存 UTC ISO 字串；台北日期（`YYYY-MM-DD`）由 `lib/time.ts` 計算。

## 4. 分階段待辦

### Phase 1：骨架與視覺
- [x] package.json（scripts：dev/build/start/lint/typecheck/test/test:e2e/db:migrate/db:seed/db:reset）、tsconfig、eslint、postcss、next.config
- [x] 品牌色票與 Tailwind theme、全域樣式、焦點樣式
- [x] 自製 SVG：Logo（手把＋鏈結）、會員卡、6 項商品、冒險者徽章
- [x] 前台 layout（側欄＋手機收合選單）、後台 layout（獨立導覽）
- [x] 所有規格路由建立（無死連結）
- [x] lint / typecheck / build 通過

### Phase 2：資料庫與認證
- [x] migrations：users、sessions、daily_activity、tasks、task_progress、task_claims、points_ledger、products、orders、assets、campaigns、campaign_recipients、wallet_nonces、audit_logs、mint_attempts、login_attempts
- [x] DB 連線（WAL、foreign_keys、busy_timeout）、migration runner、`npm run db:migrate`
- [x] 註冊（僅 PLAYER）、登入（bcrypt、速率限制）、登出（撤銷 session）、`/api/me`
- [x] opaque session token（DB 存 hash）、HttpOnly/SameSite=Lax/HTTPS 時 Secure
- [x] 頁面與 API 的 PLAYER/ADMIN 權限保護、Origin 檢查
- [x] seed（約 30 名虛構玩家、經由 service 產生一致的帳本/訂單/庫存）、reset 需明確確認

### Phase 3：會員中心與任務
- [x] 等級由 XP 計算（青銅/白銀/黃金/鑽石），VIP 與等級分開
- [x] 每日登入、每日冒險（三題問答）、進階挑戰（星門解謎）、連續 7 天登入
- [x] complete/claim 以 transaction + UNIQUE(user,task,period) 防重複
- [x] points_ledger 記錄前後餘額；mock 會員卡、冒險者徽章
- [x] /dashboard、/membership、/tasks、/profile（積分明細）

### Phase 4：商城與收藏
- [x] 商品列表/分類/詳情/購買確認、等級與 VIP 限制
- [x] 積分兌換、NT$ 模擬購買（每 NT$10 → 1 積分/XP）、VIP NT$149/30 天、VIP 9 折
- [x] 行銷券 9 折（不與 VIP 疊加、一次性、有效期）
- [x] transaction：庫存、扣積分、訂單、帳本、資產資格；idempotency key
- [x] /collection 收藏庫、NFT 狀態

### Phase 5：CRM 後台
- [x] KPI（總會員、DAU、7/30 日活躍、7 日活躍率、模擬營收、NFT 三種數量、7 日回訪率選做）
- [x] 圖表：等級分布 donut、近 7 日營收 bar、DAU line、客群數量 bar、熱銷商品、最近訂單
- [x] 會員搜尋/篩選/排序與詳情；商品新增/修改/上下架（有交易不可硬刪）；訂單管理
- [x] 分群（新會員/活躍/高價值/流失風險/VIP，可重疊）、個人化推薦含理由
- [x] 行銷活動：預覽人數、送出時重算並寫入收件快照、通知已讀/點擊、券兌換與轉換率

### Phase 6：整合與文件
- [x] Vitest：認證、權限、任務、商城、折扣、CRM 臨界值、行銷活動、API 狀態碼
- [x] Playwright：完整玩家旅程、管理員行銷旅程（暫存 DB）
- [x] RWD、loading/empty/error/success 狀態、無 console error
- [x] README（安裝/demo 帳密/重置/測試/模式差異/上台流程）、.env.example、.gitignore

### Phase 7：真實 NFT（第 10 節）
- [x] blockchain/：GameLinkMembership、GameLinkCollectibles（不可轉讓、MINTER_ROLE、claimId 防重複）
- [x] 合約測試（轉移、未授權鑄造、重複 claim、ownerOf、tokenURI、supportsInterface）
- [x] 錢包綁定（nonce challenge：一次性、5 分鐘、domain/chain/address/account 綁定）
- [x] 鑄造流程：先簽交易並記錄 PENDING + tx hash → 廣播 → receipt/event/ownerOf 核對 → CONFIRMED
- [x] reconcile／失敗重試（不盲目重送）、mock → chain 明確遷移為 ELIGIBLE
- [x] 鏈上整合測試（本機 Hardhat 節點）、client bundle 秘密檢查
- [x] Sepolia：2026-12-07 已部署，並以真實 MetaMask 完成綁定與會員卡鑄造（合約地址見 README 8.3；部署步驟與 gas 實測見 `blockchain/README.md` 第 7 節）
- [x] 鏈上模式 Playwright E2E（臨時 Hardhat 節點＋暫存 DB）、鏈上核對畫面（玩家／後台）、離線 mock 模式保留並清楚標示

## 5. 不做的事（依規格）
- 不接真實金流、不寄真實 email、不蒐集真實客戶資料、不使用他人遊戲品牌素材。
- 不部署公開服務、不使用主網或真實資金、不要求助記詞、不代替使用者簽署交易。
  - 實際情形：網站只在本機執行；只有 NFT metadata 與圖片依使用者決定公開放在 GitHub Pages。玩家錢包只簽綁定訊息；Sepolia 部署交易由 `npm run deploy:sepolia` 以使用者自建的部署者測試錢包簽署，鑄造交易由伺服器端的測試 minter 簽署（使用者授權；私鑰由使用者自行貼入設定檔，Claude 沒有讀取或顯示）。
- 不把模擬卡片宣稱為真正 NFT；鏈上狀態僅在核對 receipt＋ownerOf 後才標示 CONFIRMED。

## 6. 狀態（2026-12-07）

Phase 1–7 皆已實作。最終一輪實際執行的 lint、typecheck、單元／整合、合約、鏈上整合、E2E（模擬與鏈上）與 client bundle 檢查結果記錄在 `PROGRESS.md`「最終驗證」。原本尚未做的兩件事已於 2026-12-07 晚間完成：以真正的 MetaMask 擴充功能走完 README 8.1（本機鏈），以及部署到 Sepolia 並完成綁定與鑄造實測（見 `PROGRESS.md` Phase 8）。程式碼已推送到 GitHub repo `eric452186/gamelink`，當晚依你的要求改為公開；私鑰設定檔與資料庫不納入版本控制。
