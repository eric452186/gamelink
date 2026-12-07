# GameLink 期末專題｜進度紀錄（PROGRESS.md）

> 每一階段完成後記錄：變更內容、**實際執行**的命令與結果、可驗收操作、未完成事項。
> 沒有執行過的測試不會寫成「通過」。日期以 Asia/Taipei 計。

---

## Phase 1：環境、骨架、品牌視覺、所有路由（2026-12-07）

**完成內容**
- Next.js 16.5.0（App Router、Turbopack）+ React 19.3.1 + TypeScript 5.9.3 + Tailwind CSS 4.3.5；依賴版本精確鎖定並保留 `package-lock.json`。
- 品牌色票（深藍黑 #080D1B、卡片 #121B2E、紫 #8B5CF6、青 #22D3EE、金 #F5C76A）、焦點樣式、減少動態偏好。
- 自製 SVG：Logo（手把＋鏈結）、會員卡、6 項商品、冒險者徽章（`public/brand`、`public/items`），離線可見。
- 前台 layout（側欄＋手機收合選單）、後台 layout（獨立導覽）；規格表中所有路由皆已建立。
- 全站「期末專題展示｜模擬交易」標示與 NFT 模式標記。

**實際執行**
| 命令 | 結果 |
|---|---|
| `npx tsc --noEmit` | 通過（0 錯誤） |
| `npm run lint` | 通過（ESLint 9 flat config） |
| `npm run build` | 成功；修正 Turbopack「動態檔案存取追蹤整個專案」警告後重建無警告 |

---

## Phase 2：資料庫、migration、seed、認證與權限（2026-12-07）

**完成內容**
- `migrations/001_init.sql`：16 張表，含 NOT NULL / CHECK / FK / UNIQUE / 索引；`002_reference_data.sql`：4 項任務、6 項商品。
- `lib/db`：WAL、foreign_keys、busy_timeout；migration 只套用未執行版本、絕不清資料；寫入交易一律 `BEGIN IMMEDIATE`。
- 認證：bcryptjs、opaque session token（DB 只存 SHA-256）、HttpOnly + SameSite=Lax（production HTTPS 才加 Secure）、登出撤銷、Origin 檢查、SQLite 登入速率限制。
- 服務層（`lib/services`）：會員、任務、帳本、商城、資產、CRM、行銷活動、後台；所有商業規則集中並可注入 `now` 測試。
- 全部 API Route Handlers（`{data,error}` 格式、zod strict 驗證）。
- Demo seed：30 名虛構玩家＋1 名管理員，**全部透過正式 service 依時間順序重播**產生，帳本／訂單／庫存一致。
- `npm run db:reset` 需 `--yes` 明確確認、拒絕 production、DB 在專案外需再加 `--force-path`。

**實際執行**
| 命令 | 結果 |
|---|---|
| `npm run db:migrate` | 套用 001、002 到 `data/gamelink.sqlite` |
| `npm run db:seed` | 30 名玩家、48 筆訂單、模擬營收 NT$6,650、78 項資產、3 個活動；帳本＝積分、庫存＝已售、`foreign_key_check` 空、`integrity_check` ok |
| `npx tsc --noEmit` | 通過 |
| `npm run lint` | 通過 |
| `npm test`（Vitest 5.1.2） | **10 個檔案、123 個測試全部通過**（約 1.3 秒；每個測試檔使用獨立的記憶體 SQLite，不碰 `data/gamelink.sqlite`） |
| `npm --prefix blockchain test` | **57 passing**（合約工作區由子代理建立，本人重新執行確認） |

**測試涵蓋（tests/）**
- unit：台北日界、跨月跨年、連續登入、等級臨界值（含 SQL 版一致性）、九折四捨五入、消費回饋、問答與星門解謎。
- auth：註冊預設值與會員卡、重複 email 409、夾帶 role/points 400、弱密碼 400、錯誤密碼 401（訊息不洩漏帳號存在）、登出後 401、速率限制 429、Origin 檢查、production HTTPS 的 Secure cookie、**關閉再開啟檔案型 DB 後資料與 session 仍在**。
- permissions：未登入 401、PLAYER 呼叫後台 API 403、ADMIN 不能用玩家功能、只能讀自己的訂單/收藏、他人通知 404、CSRF、前端夾帶價格/付款結果/tokenId 400 且無寫入。
- tasks：每日登入只領一次、並行領取只成功一次、跨台北日期可再領、400→500 升白銀、XP 不因兌換降低、問答與進階挑戰、徽章同一交易發放、連續 7 天。
- shop：兌換扣款／庫存／訂單／收藏、餘額不足、已持有、等級不足、售罄與並行最後一件、下架、**交易中途失敗整筆回滾**、idempotency 重送不重扣、VIP 續期與 9 折、VIP 限定、優惠券（本人/一次/有效期/不疊加/不適用積分商品）。
- crm：分群臨界值、KPI 隨訂單/活躍變化、積分訂單不算營收、7 日回訪率 cohort、活動快照不重送、流失風險回歸券、0 分母 N/A、推薦理由、後台會員/商品/活動 API。
- seed、demo-flow：規格第 9 節展示情境逐步重現（400→500→700→200→219、營收 +199、回歸券）。

**本階段發現並修正**
- seed 同一天內「連續登入 7 天」獎勵比「冒險」晚寫入卻使用較早時間戳 → 依時間排序時餘額不連續。已調整 seed 順序，並讓帳本一律依寫入順序（id）顯示。
  - 用舊版 seed 建立的 `data/gamelink.sqlite` 中，少數重度玩家同一天的帳本時間戳有幾分鐘的先後差異（餘額本身正確）。2026-12-07 16:13 經你同意後已執行 `npm run db:reset -- --yes` 重建，結果見文末「資料庫重建」。

**未完成**
- 玩家前台與後台頁面（Phase 3–5 的 UI）。

---

## Phase 3：玩家前台（會員中心、任務、商城、收藏、個人資料）（2026-12-07）

**完成內容**
- 共用元件：原生 `<dialog>` 對話框（Esc 關閉、焦點管理、`size` 寬度）、表單元件、狀態標籤、表格捲動容器。
- `/dashboard`、`/membership`、`/tasks`（每日登入、三題問答、星門解謎、連續 7 天）、`/shop`（分類、詳情、購買確認：積分兌換／NT$ 模擬付款／VIP）、`/collection`、`/profile`（積分明細、訂單、通知）。
- 所有寫入都走 `/api/*`；頁面只顯示伺服器端計算的結果。

**實際執行與驗收**
- 為了不碰 `data/gamelink.sqlite`，另開 dev server 指向 scratch SQLite（重新 seed），在瀏覽器逐步操作規格第 9 節步驟 1–5，畫面結果與規格一致：
  - 每日登入 +100 → 500 積分並升白銀。
  - 問答先答錯一題，顯示「答對 2／3 題」；更正後領取 → 700。
  - 兌換星夜騎士（−500）→ 200，XP 仍是 700。
  - NT$199 購買 → +19，共 219 積分／719 XP；收藏庫顯示訂單編號與「模擬 NFT／未上鏈」。
  - 星門解謎 +300 → 黃金，並發放冒險者徽章。
- 手機 375px：整頁沒有水平捲動，表格在自己的容器內捲動，手機選單與對話框正常。
- `npx tsc --noEmit`、`npm run lint`：通過。

**本階段發現並修正**
- **Hydration 錯誤**：Node（ICU 79.1）在日期與時間之間輸出 U+2009 細空白，Chrome 輸出一般空白。改成固定 UTC+8 的自製 `formatDateTime`，並加上與 `Intl` 交叉比對 8 年時間戳的測試（`tests/unit/time.test.ts` 8 passed）。
- 會員卡在儀表板卡片內被擠壓裁切：改為只在 2xl 寬度並排。
- 積分明細與訂單表格溢出：調整欄寬，商品欄最小寬度 6rem。
- 手機版商品圖過高：限制寬度。

---

## Phase 4–5：商城營運與 CRM 後台（2026-12-07）

**完成內容**
- `/admin`：KPI（總會員、DAU、7／30 日活躍、7 日活躍率、模擬營收、NFT 三種狀態數量、7 日回訪率）。
  - 圖表使用 Recharts 3.11.3：等級分布、近 7 日營收、DAU、客群數量、熱銷商品、最近訂單。
  - 每張圖都有「表格」檢視；配色以 dataviz 色盤檢查腳本在深色背景驗證。
- `/admin/members`：搜尋、篩選、排序，詳情頁含訂單、帳本、收藏、任務、活動互動。
- `/admin/products`：新增、修改、上下架；有訂單的商品不可刪除。
- `/admin/orders`、`/admin/campaigns`：預覽受眾 → 草稿 → 確認送出（送出時重算並寫入收件快照），並統計已讀、點擊與用券轉換。
- `/admin/nfts`：狀態統計與發放紀錄。
- 後台查詢參數的 zod schema 集中在 `lib/validation.ts`，API 與頁面共用；新增 `tests/unit/search-params.test.ts`（5 passed）。

**實際執行與驗收（scratch DB）**
- 後台營收 NT$6,849，等於 seed 的 NT$6,650 加上步驟 4 的 NT$199。
- 步驟 6：搜尋玩家，查看訂單與收藏。
- 步驟 7：
  - 流失風險分群預覽 7 人，含回歸玩家；建立草稿並送出。
  - 回歸玩家看到通知，用九折券購買 NT$199 → NT$179（+17）。
  - 後台活動顯示 7 名收件者、1 已讀、1 點擊、轉換率 14.3%。
- 商品新增 → 改價 NT$249 → 下架 → 刪除成功；有訂單的商品刪除被拒。
- 以上操作全程沒有 console error。
- 命令：`npx tsc --noEmit`、`npm run lint` 通過；`npx vitest run` **125 passed**，加上 search-params 的 5 個測試後全套 **130 passed（11 個檔案）**。

**本階段發現並修正**
- 1280px 下表格溢出（最近交易、會員、訂單、活動、NFT 紀錄）：email 允許斷行、調整最小欄寬、合併價格欄。
- NFT 狀態磚的長標籤被裁切。
- 確認對話框文字繼承表格右對齊：Dialog 加上 `text-left`。
- 圖表容器原本設 `aria-hidden`，但 Recharts 的鍵盤操作層可取得焦點，因此移除；「表格／圖表」切換鈕改為固定標籤加 `aria-pressed`。
- 首頁最近訂單補上會員 id，可連到會員詳情。

---

## Phase 6：整合測試、E2E、RWD 與文件（2026-12-07）

**完成內容**
- Playwright 1.65.2（`channel: "chrome"`，不另外下載瀏覽器）。
  - `scripts/e2e-server.ts` 在系統暫存資料夾 `gamelink-e2e/` 建立暫存 DB 並 seed，再以 `next start` 在埠 3210 啟動。
  - desktop-chrome 跑全部 spec；mobile-chrome 只跑 RWD spec。
  - 每個頁面自動收集 console error 與未捕捉例外，有就判定失敗。
- `01-player-journey`：規格第 9 節步驟 1–6。
- `02-admin-campaign`：步驟 7。
- `responsive`：
  - 公開頁。
  - 新玩家的所有前台頁面、空狀態、手機選單與登出。
  - 權限不足頁與 404。
  - 後台各頁，並檢查整頁沒有水平捲動。
- 已有 `loading.tsx`（前台／後台）、`error.tsx`、`not-found.tsx`。
- README（各 OS 安裝、demo 帳號、重置、測試、模式差異、上台流程、疑難排解）、`.env.example`、`.gitignore`。

**實際執行**
| 時間 | 命令 | 結果 |
|---|---|---|
| 15:20 | `npm run test:e2e` | **8 passed、2 failed**（npm wrapper 回 0，但 Playwright 本身回 1，以 Playwright 結果為準） |
| 15:22 | `npm run test:e2e`（修正後） | **10 passed** |

**第一次 E2E 失敗的原因與修正**
1. 測試寫錯：對話框內有兩個名為「關閉」的按鈕，改為精確比對。
2. **真實 RWD 錯誤**：
   - 手機寬度的 `/admin` 整頁溢出 168px：響應式 grid 少了基礎 `grid-cols-1`，格子無法縮小。已在 38 處補上。
   - `/admin/members` 溢出 520px：表格捲動容器加上 `relative`，避免內部絕對定位元素撐寬整頁。

---

## Phase 7：真實 NFT（本機 Hardhat 鏈上驗證）（2026-12-07）

**完成內容**

錢包綁定
- `/api/wallet/nonce` → 錢包 `personal_sign` → `/api/wallet/verify`。
- 簽名訊息為 EIP-4361 格式，綁定網域（`APP_ORIGIN`）、URI、chain ID、地址、會員編號、5 分鐘有效期。
- nonce 一次性，DB 只存 SHA-256；產生新 challenge 會讓舊的失效；以 `verifyMessage` 還原簽名者。
- 同一錢包不能綁定兩個帳號；不收集私鑰或助記詞。

鑄造（`lib/nft/chain.ts`、`lib/services/nft.ts`，皆為 server-only）
- 單一序列化佇列 → 先依 claimId 查鏈上 → `staticCall` 預檢 → 簽好交易後**先寫 PENDING＋tx hash** → 廣播。
- 等待收據後全部核對：status、交易對象是設定的合約、chainId、`ClaimMinted`（claimId＋錢包）、`ownerOf`，通過才標 CONFIRMED。
- revert 或被丟棄 → FAILED，可重試；狀態不明 → 維持 PENDING，不盲目重送。

核對（reconcile）與遷移
- 伺服器重啟、或 DB 沒記到交易時，依 claimId、事件與收據補記；不重複鑄造。
- 鏈上持有者不是綁定錢包時不標 CONFIRMED。
- 本機鏈重置後，CONFIRMED 會改回 ELIGIBLE（保留紀錄）。
- `npm run nft:migrate-mock`：先預覽，加 `--yes` 才把 MOCK_ISSUED 明確遷移為 ELIGIBLE（保留 MOCK 編號，不當作 tokenId）。

API 與 metadata
- 鑄造／核對 API **不接受任何參數**（`rejectAnyBody`）；玩家只能操作自己的收藏，後台路由需管理員。
- `/api/nft/metadata/<slug>.json` 只含名稱、說明、圖片、屬性，不含 CRM 個資。
- `npm run nft:export-metadata` 可匯出成靜態 JSON。

畫面
- 個人資料的錢包卡：連線、切換鏈、簽名綁定；已有鑄造中或已上鏈的 NFT 時鎖定。
- 收藏庫：鑄造、重新鑄造、核對按鈕。
- **鏈上核對畫面**：玩家 `/collection/[id]`、後台 `/admin/nfts/[id]`，逐項比對 chain、合約程式碼、claim、owner、tokenURI、locked、收據／事件，並附嘗試紀錄。
- 頁首標示「鏈上模式：本機 Hardhat（chain ID 31337）」或「模擬 NFT／未上鏈」。

秘密與文件
- `npm run check:bundle` 掃描 `.next/static`：minter 私鑰值、Hardhat 公開私鑰、`MINTER_PRIVATE_KEY` 字樣、demo 密碼、問答答案模組、SQLite driver、含 key 的 RPC、敏感的 `NEXT_PUBLIC_` 變數名。
- README 第 8 節：本機鏈上展示步驟、鑄造與核對設計、Sepolia 手動指引（**未部署**；當晚已部署，見 Phase 8）。

測試
- `tests/chain/nft-chain.test.ts`（22 項）：每次在隨機埠啟動臨時 Hardhat 節點並部署合約，使用記憶體 SQLite。
- `tests/integration/nft-mock.test.ts`（7 項）：模擬模式下的 API 拒絕、公開設定、metadata。
- `tests/e2e-chain/chain-mint.spec.ts`（2 項）：注入測試用 EIP-1193 錢包，由測試程序以隨機錢包簽名；頁面拿不到私鑰。

**實際執行**
| 時間 | 命令 | 結果 |
|---|---|---|
| 15:46 | `npm run test:chain`（第 1 次） | 檔案失敗，22 skipped：部署第二個合約時 `nonce too low` |
| 15:47 | 同上（第 2 次） | 4 failed、18 passed |
| 15:48 | 同上（第 3 次） | 3 failed、19 passed |
| 15:49 | 同上（第 4 次） | **22 passed** |
| 15:49 | `npx vitest run` | 11 個檔案 **130 passed** |
| 15:50 | `npx vitest run tests/integration/nft-mock.test.ts` | **7 passed** |
| 15:50 | `npx next build` → `npx tsx scripts/check-client-bundle.ts` | build 成功；掃描 28 個檔案（1.27 MB）未發現秘密 |
| 15:50 | 同一掃描，另設鏈上私鑰與類 Sepolia RPC 環境變數 | 未發現秘密 |
| 15:50 | 在**專案外**的 scratch 副本植入 demo 密碼後掃描 | 正確偵測，exit 1（確認掃描器有效） |
| 15:50 | `npx playwright test` | **10 passed** |
| 15:53 | `npx playwright test --config playwright.chain.config.ts` | **2 passed**；結束後沒有殘留的 Hardhat 或 next 程序 |

**本階段發現並修正**
1. **ethers v6 會快取相同的 RPC 請求約 250ms**，連續送交易可能拿到過期的 pending nonce（`nonce too low`）。這也會影響正式的連續鑄造，已在 `lib/nft/chain.ts` 與測試 provider 設 `cacheTimeout: -1`。
2. **安全性修正（`confirmFromChain`）**：原本只要鏈上已有同一 claimId 的 NFT 就可能補記 CONFIRMED，即使持有者不是綁定錢包。現在持有者必須是會員綁定的錢包，否則標示 FAILED 並請管理員調查、不重送；已加入測試。
3. 測試本身的修正：
   - Hardhat automine 遇到 revert 交易會直接拋錯，強制上鏈的 revert 測試改用手動挖礦（`evm_setAutomine false`＋`evm_mine`）。
   - 轉移測試的錢包先以 `hardhat_setBalance` 補 gas。
   - 合約 send 錯誤不會以 ABI 解碼，改由 `staticCall` 或 `interface.parseError` 取得錯誤名稱。
4. 交易被丟棄後重試：相同 nonce 與內容的重簽會得到相同 tx hash，斷言改為核對收據、`ownerOf`、嘗試紀錄與稽核順序。
5. `server-only` 模組無法在 tsx 腳本中載入：metadata 與 mock 遷移已拆出鏈上模組。
6. 畫面檢查（臨時鏈上模式伺服器：暫存 DB＋本機 Hardhat，埠 3212）：
   - 錢包卡、鑄造（Token #1、已上鏈確認）、核對畫面、後台列表與詳情皆正確。
   - 窄螢幕的核對畫面圖片過大：改為圖片限寬、與資料並排。
   - 最後一次 build 後，在 375／800／1280px 重新確認：沒有水平捲動，圖片寬 141／176／205px。

---

## 最終驗證（2026-12-07 16:01–16:03，全部實際執行，exit code 皆為 0）

| 命令 | 結果 |
|---|---|
| `npm run lint` | 通過 |
| `npm run typecheck` | 通過 |
| `npm --prefix blockchain run typecheck` | 通過 |
| `npm test` | **12 個檔案、137 passed** |
| `npm run chain:test` | **57 passing**（合約測試） |
| `npm run test:chain` | **22 passed**（臨時 Hardhat 節點） |
| `npm run test:e2e` | build 成功；**10 passed**（desktop 6＋mobile 4） |
| `npm run check:bundle` | 28 個 client 檔案（1.27 MB）未發現秘密 |
| `npm run test:e2e:chain` | 合約編譯＋build 成功；**2 passed**；結束後沒有殘留程序 |

**規格第 12 節鏈上驗收對照**

| 驗收項目 | 由哪個測試涵蓋 |
|---|---|
| 未授權 mint 失敗 | `chain:test`、`test:chain` |
| 重複 claim 失敗 | `chain:test`、`test:chain` |
| 轉移失敗（transferFrom／safeTransferFrom／approve） | `chain:test`、`test:chain` |
| ownerOf／tokenURI 成功 | `chain:test`、`test:chain`、`test:e2e:chain`（直接查詢節點） |
| 錢包簽名 nonce 不能重放 | `test:chain`（另含過期、網域／chain ID／簽名者不符） |
| 失敗交易不標 confirmed | `test:chain`（預檢拒絕、revert 上鏈、交易被丟棄） |
| 重啟後 reconcile | `test:chain` |
| 沒有秘密出現在 client bundle | `check:bundle` |
| 真實 tokenId／txHash 可核對 | `test:chain`、`test:e2e:chain` |

**未完成／限制（如實說明）**
- **沒有部署到 Sepolia**：只有手動指引（README 8.3、`blockchain/README.md` 第 7 節），不宣稱測試網已部署。→ 當晚已部署並實測，見 Phase 8。
- 鏈上流程只在本機 Hardhat 驗證。瀏覽器 E2E 使用注入的測試錢包；**沒有**用真正的 MetaMask 擴充功能做自動化測試，請依 README 8.1 手動操作一次。→ 當晚已用真實 MetaMask 手動完成（本機鏈與 Sepolia），見 Phase 8。
- 原型不支援在已有鑄造中或已上鏈的 NFT 後更換綁定錢包。
- `data/gamelink.sqlite` 已於 16:13 經你同意後重建（見文末「資料庫重建」），Phase 2 記載的帳本時間戳差異已消除。
- 專案目錄不是 Git repo，未 init、未 commit。→ 當晚經你同意建立私人 repo，見文末「GitHub 私人 repo」。

**附註**
- **未經詢問下載了套件（我的疏失）**：Phase 7 一度執行 `npx prettier --write "app/(player)/collection/[id]/page.tsx"`。prettier 不是專案依賴，因此 npx 從 npm 下載了 prettier 3.10.2 到 `~/.npm/_npx/b388654678d519d9/`（約 11 MB，專案外的 npm 快取）。
  - 該檔案已依專案原本風格重寫，專案依賴與 lockfile 沒有變更。
  - 經你同意後，該快取資料夾已於 2026-12-07 刪除。
- E2E 在系統暫存資料夾 `$TMPDIR/gamelink-e2e/` 建立的暫存 DB 與鏈上 E2E 資訊檔（約 7.8 MB、23 個檔案）：經你同意後已於 2026-12-07 刪除。之後再跑 E2E 仍會在此建立新的暫存檔，不會自動清除。
- `.claude/launch.json`：Claude 桌面版內建瀏覽器預覽用的設定，現在指向一般的 `npm run dev`（埠 3000）。不需要時可刪除。

---

## 資料庫重建（2026-12-07 16:13，經你同意後執行）

`npm run db:reset -- --yes`：刪除 `data/gamelink.sqlite`，重新 migrate 與 seed；輸出「玩家 30 人、訂單 48 筆、模擬營收 NT$6650」，exit 0。執行前確認沒有 `.env.local`（使用預設路徑），也沒有程序開著這個資料庫。

| 檢查（以唯讀方式查詢） | 重建前 | 重建後 |
|---|---|---|
| 會員／玩家 | 31／30 | 31／30 |
| 訂單、帳本列數 | 48、451 | 48、451 |
| 收藏 | MOCK_ISSUED 78 | MOCK_ISSUED 78 |
| 帳本時間戳與寫入順序不一致的列 | **3 列（3 名玩家）** | **0** |
| 帳本最後餘額 ≠ 玩家積分 | 0 | 0 |
| demo 玩家起始狀態 | player 400 積分／400 XP；returning 500／800 | 相同 |
| `integrity_check`／`foreign_key_check` | — | ok／0 列 |

上台前若排練過展示流程，可再執行一次 `npm run db:reset -- --yes` 回到初始狀態（請先停止 `npm run dev`）。

---

## Phase 8：真實 MetaMask、GitHub Pages metadata 與 Sepolia 部署（2026-12-07 晚間）

前一版留下的三件事都已完成：真實 MetaMask 測試、Sepolia 部署、資料庫重建。測試錢包由你在 MetaMask 自行建立，私鑰也由你自己貼進設定檔。Claude 沒有產生、讀取或顯示任何私鑰，只用腳本印出由私鑰算出的地址。

### 1. 本機鏈＋真實 MetaMask（README 8.1）

- 設定檔分成 `.env.hardhat.local`（本機鏈）與 `.env.sepolia.local`（Sepolia），用 `cp` 成 `.env.local` 切換。兩個檔案權限都是 600，也都已列入 .gitignore。
- 玩家錢包 `0xB0c9CDAF2A7B75dD1C7Ac4118C34d0B3fCA7e737` 在 chain 31337 完成綁定，接著鑄造會員卡：
  - token #1，合約 `0x5FbDB2315678afecb367f032d93F642f64180aa3`
  - 交易 `0x67f2fef331486c3ec9a2fd06fffe4624717e5ec1d24f9c0022637774f7c7b02c`
  - 區塊 3，gasUsed 214,170
  - `check:owner`：`ownerOf` 正確、`locked`＝true
- **發現的問題**：網站用 `wallet_addEthereumChain` 替 MetaMask 新增本機網路後，`eth_accounts` 仍列出帳戶，但 `personal_sign` 回 4100（未授權）。先前加的「簽名前檢查 `eth_accounts`」沒有用。你在 MetaMask 把網站中斷連線、再重新連線後才成功。
- **修正**（`lib/client/eip1193.ts`、`components/player/WalletPanel.tsx`）：
  - 新增 `signWithReconnect`。簽名或簽名前的準備回 4100 時，依序執行：
    1. `wallet_revokePermissions` 撤銷授權；錢包不支援這個方法時，改用 `wallet_requestPermissions`。
    2. `eth_requestAccounts` 重新連線。
    3. 重新確認鏈。
    4. 向伺服器取得綁定新帳戶的簽名訊息。
    5. 再簽一次。
  - 只重試一次；仍失敗時，提示使用者手動中斷連線。
  - 錯誤代碼改為優先讀 `data.originalError.code`，因為 MetaMask Mobile 會把 4100、4902 包成 -32603。
  - 移除無效的 `ensureAccountAuthorized`。
- **限制**：後來在 Sepolia 綁定時，MetaMask 第一次簽名就成功（只產生 1 個 nonce）。**自動重連還沒在真實 MetaMask 觸發過**，目前只有單元測試證明它的行為。

### 2. metadata 公開託管（GitHub Pages）

- repo：https://github.com/eric452186/gamelink-nft-metadata（公開）
- 網站：https://eric452186.github.io/gamelink-nft-metadata/
- 內容：8 份 metadata JSON、9 個 SVG（`brand/`、`items/`）、索引頁與 README。不含任何會員資料；發布前掃描過私鑰、助記詞、email、密碼字樣。commit 作者為 GitHub noreply 信箱。
- JSON、SVG、索引頁都回 HTTP 200，Content-Type 正確；索引頁的畫面也確認過。

### 3. Sepolia 部署

- 帳戶：admin `0xf0c7328669b16d885A3087b672d46192F4704746`，minter `0xc7F5e393a2B8aE587fa04d9cCCeEd91295d34B1F`，兩者是不同錢包。
- admin 和玩家錢包屬於同一組助記詞（36 天前曾從玩家錢包收到 ERC-20 測試代幣）。你已確認這組助記詞只用於測試。
- 測試 ETH：Google 水龍頭沒有到帳，改由玩家測試錢包各轉 0.05 Sepolia ETH 給兩個帳戶。
- 合約地址、部署交易與 gas 見 `blockchain/README.md` 7.1。兩份合約的收據都是 status 1。

### 4. Sepolia 綁定與鑄造（真實 MetaMask）

流程：用 Sepolia 設定重置資料庫（資格為「待鑄造」）→ `player@example.test` 綁定 `0xb0c9…`（簽名訊息的 Chain ID 是 11155111）→ 鑄造會員卡。結果由三方核對：

- **資料庫**：資產 #60 CONFIRMED、token #1，交易 `0x863d3efe69e9d37546a93e27683a47f01a5f374d7456676ee412cbbe9af4af64`，tokenURI 指向 GitHub Pages。
- **鏈上**（`check:owner:sepolia`）：
  - `ownerOf`＝玩家錢包，`locked`＝true，`tokenIdForClaim` 與 tokenId 一致。
  - 收據 status 1，區塊 12288071，gasUsed 1,022,913。
- **Etherscan**：交易頁顯示已收進區塊 12288071，方向是 minter → 會員卡合約。NFT 頁面有 Cloudflare 機器人驗證，沒有自動開啟。

### 5. 發現：Sepolia 的 gas 與本機不同

| | 本機 Hardhat | Sepolia |
|---|---|---|
| 部署 GameLinkMembership | 1,489,196（估計） | 10,157,908 |
| 部署 GameLinkCollectibles | 1,476,026（估計） | 10,063,596 |
| 會員卡鑄造 | 214,170 | 1,022,913 |

- Sepolia 現行的 gas 計價下（當時區塊 gas 上限 2 億），新增程式碼與儲存的成本高很多；但費率很低，兩份合約部署合計只花約 0.0000001 Sepolia ETH。
- `sepolia:preflight` 與 `nft:check-chain` 原本用 25 萬 gas 估算一次鑄造，在 Sepolia 會把「可鑄造次數」高估約 4 倍。已改用實測值，估算改為 1,100,000 gas。

### 6. 修正：確認時間改記區塊時間（排練後，經你同意）

- **原本**：`mintAsset`／`reconcileAsset` 在收到請求時取一次時間，PENDING、確認、稽核紀錄全都用它，所以 `confirmed_at` 比區塊時間早幾秒（Sepolia 排練：18:11:08.8，區塊 18:11:12）。
- **現在**：
  - `confirmed_at`＝交易所在區塊的時間，與 Etherscan 一致。核對補記時，也是當初上鏈那個區塊的時間，不是補記的時間。
  - 查不到區塊時（RPC 暫時失敗），改記伺服器確認當下的時間；核對結果不受影響。
  - 鑄造嘗試（`created_at`／`updated_at`）與稽核紀錄改成每次寫入時才取時間，所以送出、確認、失敗各記各自的實際時間。
  - 收藏詳情頁的「確認時間」只顯示到分鐘，畫面上通常看不出差別；資料庫記到秒。
- **本機 Hardhat 的注意事項**：每個區塊的時間至少比前一塊多 1 秒，短時間內連續出塊時，區塊時間會比實際時間快。鏈上測試裡最多快了約 6 秒；平常一次一次手動操作時幾乎沒有差距。Sepolia 的區塊時間就是實際出塊時間。
- **順帶修正鏈上 E2E 的環境隔離**：
  - 問題：測試伺服器原本是「刪除」`NFT_METADATA_BASE_URL` 與 `EXPLORER_BASE_URL`。我用 `@next/env` 確認過，被刪除的變數會由 `next start` 從 `.env.local` 補回，也就是 Sepolia 設定的 GitHub Pages 與 Etherscan 網址。
  - 影響：只要 `.env.local` 是 Sepolia 設定，E2E 的 tokenURI 檢查就會失敗。實測過：暫時改回舊寫法重跑，收到的 tokenURI 是 GitHub Pages 網址，測試失敗。17:29 那次能通過，是因為當時 `.env.local` 還是本機設定。
  - 修正：改成把這兩個變數設為空字串。空字串不會被 `.env.local` 補回，程式也把它當成未設定。修正後在同樣的 Sepolia `.env.local` 下通過。

### 實際執行

| 時間 | 命令／操作 | 結果 |
|---|---|---|
| 17:28 | `npx vitest run tests/unit/eip1193.test.ts`（新增） | **17 passed** |
| 17:28 | `npm test` | **13 個檔案、154 passed** |
| 17:28 | `tsc --noEmit`、ESLint（變更的檔案） | 通過 |
| 17:29 | `npm run test:e2e:chain` | 合約編譯＋build 成功；**2 passed** |
| 17:41 | 匯出 metadata → 建立公開 repo、推送 → 啟用 Pages | 約 30 秒後上線，所有檔案 HTTP 200 |
| 17:53 | `npm run sepolia:preflight`（貼上金鑰後） | 地址與職責分離 ✔；兩個帳戶餘額 0 ✖ |
| 18:02 | `npm run sepolia:preflight`（轉帳後） | **全部 ✔**，兩個帳戶各 0.05 ETH |
| 18:03 | `npm run compile`、`npm test`（blockchain） | 已是最新；**57 passing** |
| 18:04 | `npm run deploy:sepolia` | 兩份合約部署成功（區塊 12288043、12288044） |
| 18:05 | `npm run nft:check-chain -- --env .env.sepolia.local` | **全部 ✔**（RPC、角色、餘額、事件查詢、metadata 與圖片） |
| 18:05 | `cp .env.sepolia.local .env.local` → `npm run db:reset -- --yes` → 重新啟動網站 | 頁首顯示「鏈上模式：Sepolia 測試網」 |
| 18:09 | 玩家以 MetaMask 綁定錢包 | 成功；只產生 1 個 nonce，使用時間在 nonce 有效期內 |
| 18:11 | 玩家按「鑄造 NFT」 | 已上鏈確認，token #1 |
| 18:13 | `check:owner:sepolia`、收據查詢、Etherscan | 三方一致 |
| 18:14 | 調整鑄造 gas 估計後：`tsc`（根目錄與 blockchain）、ESLint、`npm run nft:check-chain` | 通過；全部 ✔ |
| 18:15 | 備份排練資料庫 → `npm run db:reset -- --yes` | 見下方「資料」 |
| 18:43 | 確認時間修正後：`npm run typecheck`、`npm run lint` | 通過 |
| 18:43 | `npm test` | **13 個檔案、154 passed** |
| 18:43 | `npm run test:chain`（新增 2 項，另有 3 項加上確認時間的檢查） | **24 passed** |
| 18:43 | 反向檢查：暫時把 `confirmed_at` 改回伺服器時間 | 預期中的 **4 項失敗**（伺服器時間與區塊時間不同）；已還原 |
| 18:46 | `npm run test:e2e:chain`（`.env.local`＝Sepolia 設定） | 合約編譯＋build 成功；**2 passed** |
| 18:47 | 反向檢查：暫時改回 E2E 伺服器的舊寫法 | 預期中的 **1 項失敗**（tokenURI 是 GitHub Pages 網址）；已還原，重跑 **2 passed** |

### 資料

- **本機鑄造後的資料庫沒有保留**（我的疏失）：備份時只複製了 `gamelink.sqlite` 主檔、漏了 WAL 檔，所以備份不含本機綁定與鑄造的紀錄，已刪除。本機鏈之後也已停止，本機實測的證據只剩第 1 節記錄的交易雜湊與數字。
- **Sepolia 排練的資料庫**：改用 SQLite 線上備份 API 完整備份到 `data/rehearsal-sepolia-2026-12-07.sqlite`（含綁定與已上鏈紀錄，integrity ok；已列入 .gitignore）。
- **最後重置**（18:15，Sepolia 設定）：
  - 玩家 30 人、訂單 48 筆、模擬營收 NT$6650；`integrity_check` ok、`foreign_key_check` 0 列。
  - player 400 積分／400 XP，沒有綁定錢包；78 筆資格都是「待鑄造」；nonce、鑄造紀錄都是 0。
  - 帳本時間戳與餘額的一致性檢查都是 0 列。
- **目前狀態**：`.env.local`＝Sepolia 設定（上台採用）。本機 Hardhat 節點與開發伺服器都已停止；上台前執行 `npm run dev`。

### 限制（如實說明）

- 會員卡每個錢包限一張：`0xB0c9…` 已在 Sepolia 持有 token #1，上台鑄造需要另一個 MetaMask 測試帳戶（不需要 ETH）。
- 收藏品合約已部署，minter 也有角色，但 Sepolia 上只實測了會員卡鑄造。
- 沒有做 Etherscan 原始碼驗證（需要 Etherscan API key）。
- 排練備份 `data/rehearsal-sepolia-2026-12-07.sqlite` 是修正前的資料：資產 #60 的 `confirmed_at` 仍是 18:11:08.8（區塊時間 18:11:12）。修正後新鑄造的資產會記區塊時間（見第 6 節）。
- 臨時改回模擬模式：把 `.env.local` 改名，執行 `npm run db:reset -- --yes` 再重新啟動（見 README 8.3）。

---

## GitHub 私人 repo（2026-12-07 18:55，經你同意）

- **位置**：<https://github.com/eric452186/gamelink>，私人 repo，預設分支 `main`。沒登入時打開會得到 404。
- **第一次提交** `6c6ef8c`：
  - 208 個檔案、1.44 MB。
  - 作者是 `eric452186 <189153012+eric452186@users.noreply.github.com>`，用 GitHub 的 noreply 信箱，不是學校信箱。
- **沒有上傳**（依 `.gitignore`）：
  - 有私鑰的設定檔：`.env.local`、`.env.sepolia.local`、`.env.hardhat.local`、`blockchain/.env`。
  - 資料庫與排練備份：`data/*.sqlite`。
  - 可重新產生的東西：`node_modules`、`.next`、Hardhat 產物（artifacts、cache、typechain-types）、測試報告。
  - 本機鏈的部署紀錄 `blockchain/deployments/localhost.json`。
  - `.claude/`：Claude 桌面版的本機設定，這次新增到 `.gitignore`。
- **上傳前的檢查**：
  - 用不印出任何數值的腳本比對：Sepolia minter 與部署者的私鑰都沒有出現在要提交的檔案裡。
  - 唯一出現的金鑰是 Hardhat 公開測試帳戶 #1，在 `scripts/check-client-bundle.ts` 裡，用來檢查前端 bundle 有沒有夾帶私鑰。
  - 設定檔裡的網址都不含 API 金鑰；專案檔案裡也沒有學校信箱。
- **推送後核對**：遠端最新提交與本機一致，遠端檔案數 208，設定檔只有 `.env.example` 與 `blockchain/.env.example` 兩個範本。
- **之後更新**：`git add -A` → `git commit -m "說明"` → `git push`。

---

## 第二個 minter：授予／撤銷 MINTER_ROLE（2026-12-07 20:40–21:02，依你的選擇）

**起因**

- 20:40 左右兩台 Windows 同時按了鑄造。我在 20:42、20:43 直接查 Sepolia：
  - 會員卡合約只有預演的 token #1，收藏品合約 0 枚。
  - minter `0xc7F5…4B1F` 的 nonce 仍是 1，沒有等待中的交易。
  - 結論：兩台的交易都沒有上鏈，沒有重複鑄造。兩台 Windows 各自資料庫裡的狀態，要看各自的畫面。
- Mac 這台的資料庫沒有綁定錢包，也沒有鑄造紀錄。
- 網站的 `runMintExclusive()` 只能讓同一台電腦內的鑄造排隊。不同電腦共用同一個 minter 時，會搶同一個 nonce。
- 另一位使用者也想在 Sepolia 鑄造。你選擇「給他自己的 minter」，不共用私鑰。

**新增**

- `blockchain/scripts/lib/minter-role.ts`（共用邏輯）、`scripts/minter-grant.ts`、`scripts/minter-revoke.ts`。
- `blockchain/package.json`：`minter:grant:local`、`minter:grant:sepolia`、`minter:revoke:local`、`minter:revoke:sepolia`。
- 文件：`blockchain/README.md` 4.3、7.3、第 8、10、11 節；根目錄 README 8.3。

**實際執行**（臨時 Hardhat 節點；部署紀錄寫到暫存資料夾，沒有動到 `deployments/`；測完已停止節點）

| 項目 | 結果 |
|---|---|
| `npm run typecheck`（blockchain） | 通過 |
| 防呆：沒給 `MINTER`、貼成私鑰格式、地址格式錯誤、`MINTER` 是 admin | 4 項都停止（exit 1）；私鑰格式的輸入沒有被印出來 |
| 預覽授權（沒加 `CONFIRM`） | 列出「需要授予」、2 筆交易與預估費用；沒有送交易，帳戶 #5 鑄造仍被拒絕 |
| `CONFIRM=yes` 授權帳戶 #5 | 2 筆交易確認，兩份合約 `hasRole` 都是 ✔ |
| 再授權一次 | 顯示不需要變更，沒有送交易 |
| 帳戶 #5 實際鑄造 | 會員卡 token #2、收藏品 token #1 都成功 |
| 撤銷主要 minter（沒加 `ALLOW_PRIMARY`） | 拒絕（exit 1） |
| 預覽撤銷，再 `CONFIRM=yes` 撤銷 | 2 筆交易確認，兩份合約都沒有角色 |
| 撤銷後帳戶 #5 鑄造 | 被合約拒絕（`AccessControlUnauthorizedAccount`） |

- 第一次實測鑄造時，我的暫時測試程式沿用了 ethers 快取的 nonce，第二筆失敗。改成和網站一樣關閉快取（`cacheTimeout: -1`）後重跑，兩份合約都成功。這是測試程式的問題，不是授權腳本的問題。
- **Sepolia 預覽**（沒有送交易）：
  - 對方的 minter 是 `0x93c5e894d3f42E98b2ae0A1652238ABfb823Dc56`。它是一般錢包帳號，從沒送過交易，已經有 0.05 SepoliaETH。
  - 兩份合約都還沒有給它角色。授權要送 2 筆交易，預估 269,290 gas，費用上限約 0.00000001 ETH。
- **Sepolia 授權**（21:08，你確認地址後執行 `MINTER=0x93c5… CONFIRM=yes npm run minter:grant:sepolia`）：
  - 會員卡合約：交易 `0x94ad972dabb2372fca80cfbbd99982898c6b1454edf33037a8b81d678eefbbf4`，區塊 12288863（21:08:36）。
  - 收藏品合約：交易 `0x6cbab3fe36d313956af2596eb64602537271653f9b6401c34acdad727513c5dd`，區塊 12288864（21:08:48）。
  - 兩筆都由 admin `0xf0c7…4746` 送出，執行成功。
- **另外用獨立連線核對**：
  - 新 minter `0x93c5…Dc56` 在兩份合約都有 `MINTER_ROLE`。
  - 原本的 minter `0xc7F5…4B1F` 仍然有 `MINTER_ROLE`。
  - admin 仍然沒有 `MINTER_ROLE`（職責分離沒變）。
- **同學的電腦設定完成**：`.env.local` 改用他自己 minter 的私鑰，`npm run nft:check-chain` 全部正常（依你回報）。新 minter 本來就有 0.05 SepoliaETH，沒有另外轉。
- **同學實際鑄造（鏈上核對）**：
  - 會員卡 Token #2，持有者 `0x5682aAa4DC762e09c4570C81547c4929d064A285`，由新 minter `0x93c5…Dc56` 鑄造。
  - 交易 `0xd5c60db876b6d6246ad47bb8298e18a4e328dbb3b6382bf900284badfd00870e`，區塊時間 21:19:12。
  - `locked` 是 true（不可轉讓）；tokenURI 指向 GitHub Pages（`…/gamelink-nft-metadata/membership-card.json`），不是 localhost。
  - 目前會員卡合約共 2 枚，收藏品合約 0 枚。
- **同學從 GitHub 下載的內容不對**：網站程式的 repo `gamelink` 當時是私人的（沒權限會看到 404；之後已改為公開，見下一節），他看得到的只有公開的 `gamelink-nft-metadata`（只有 NFT 的 JSON 和圖片）。改用 `gamelink.zip`，裡面和 GitHub 上 `f19e8fc` 的 208 個檔案完全相同。

---

## repo 改為公開（2026-12-07 約 21:28，依你的要求）

**公開前的檢查**：公開後整段 Git 歷史都看得到，所以不只檢查最新版本。

- 用不印出任何數值的腳本，掃描所有分支的 3 個提交、216 個檔案版本（包含還沒推送的 `minter-role-scripts`）：
  - 3 把非公開私鑰（`.env.local` 和 `.env.sepolia.local` 的 minter、`blockchain/.env` 的部署者）都沒有出現。
  - 沒有學校信箱網域、學號、電腦使用者名稱或本機家目錄路徑。
  - 歷史中從來沒有提交過 `.env`（範本除外）或 `.sqlite` 檔。
  - 所有提交的作者都是 noreply 信箱。
- 在 GitHub 上的 `main`（`f19e8fc`）再找一次姓名、學號、email：只找到規格書與說明文字裡的一般用語；email 只有 `example.test`。
- 會公開的只有 GitHub 上的 `main`（`f19e8fc`）。`minter-role-scripts` 分支還沒推送。

**執行**：`gh repo edit eric452186/gamelink --visibility public --accept-visibility-change-consequences`

**公開後核對**（都是沒有登入的狀態）：

- GitHub 顯示 PUBLIC。
- repo 頁面與「Download ZIP」連結都回應 200（只看標頭，沒有下載）。
- `git ls-remote` 不用帳號就能列出 `main`。

**文件**：README 第 3 節改成公開 repo 的取得方式，並提醒不要下載成 `gamelink-nft-metadata`；PLAN 第 1、6 節改成「已改為公開」。
