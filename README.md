# GameLink－結合 NFT 會員獎勵機制之遊戲 CRM 商業模式

> **每一次冒險，都值得被收藏。**

GameLink 是期末專題原型：**玩家前台**（會員卡、任務、積分、商城、收藏）＋**CRM 管理後台**（KPI、分群、行銷活動、訂單、NFT 發放）＋**持久化 SQLite**，並可選擇切換到**真正的 ERC-721 鏈上驗證**（本機 Hardhat）。

- GameLink 為虛構遊戲品牌；所有圖像（Logo、會員卡、武器、徽章）皆為自製 SVG，離線可見，不使用其他遊戲的品牌或素材。
- **所有付款都是模擬新台幣交易**，不接金流、不會實際扣款。**積分不是加密貨幣，不可提領或換現。**
- 預設 `NFT_MODE=mock`：收藏顯示「模擬 NFT／未上鏈」，不需要錢包、測試網或任何外部服務。
- 本專案以 localhost 展示為目標，**不可直接公開部署**（見〈安全與限制〉）。

---

## 目錄

1. [功能總覽](#1-功能總覽)
2. [環境需求與版本](#2-環境需求與版本)
3. [安裝與啟動（Windows／macOS／Linux）](#3-安裝與啟動windowsmacoslinux)
4. [Demo 帳號](#4-demo-帳號僅限本機)
5. [資料庫、seed 與重置](#5-資料庫seed-與重置)
6. [上台展示流程](#6-上台展示流程)
7. [商業規則摘要](#7-商業規則摘要)
8. [NFT：模擬模式與鏈上模式](#8-nft模擬模式與鏈上模式)
9. [測試](#9-測試)
10. [專案結構](#10-專案結構)
11. [安全與限制](#11-安全與限制)
12. [疑難排解](#12-疑難排解)

---

## 1. 功能總覽

| 區域 | 路徑 | 功能 |
|---|---|---|
| 品牌首頁 | `/` | Hero、會員權益、任務／商城／收藏介紹、商業模式亮點、開始冒險 CTA |
| 登入／註冊 | `/login`、`/register` | 帳密登入、註冊（只能是 PLAYER）、錯誤提示、demo 登入資訊、登出 |
| 玩家總覽 | `/dashboard` | 會員卡、等級與 XP 進度、積分、收藏數、每日任務、個人化推薦（含理由）、站內通知與優惠券 |
| 會員權益 | `/membership` | 等級條件與福利、NFT 會員卡狀態／編號、VIP 方案（NT$149／30 天，模擬付款）與到期日 |
| 任務挑戰 | `/tasks` | 每日登入、每日冒險（三題問答）、連續登入 7 天、進階挑戰（星門解謎）；完成條件由伺服器判定 |
| 商城 | `/shop`、`/shop/[sku]` | 積分兌換與模擬 NT$ 商品、分類／付款方式篩選、庫存、等級與 VIP 限制、購買確認、優惠券 |
| 收藏庫 | `/collection` | 會員卡、徽章、商城收藏；稀有度、來源、取得日期、NFT 狀態與鏈上資料 |
| 個人資料 | `/profile` | 暱稱與喜好分類、積分帳本（前後餘額）、訂單歷史、錢包綁定（鏈上模式） |
| CRM 總覽 | `/admin` | KPI、近 7 日營收 bar、近 7 日 DAU line、等級分布 donut、客群數量（可重疊）、熱銷商品、最近訂單、7 日回訪率；每張圖可切換表格檢視 |
| 會員管理 | `/admin/members`、`/admin/members/[id]` | 搜尋／分群／等級篩選與排序；詳情含等級、積分、XP、消費、任務、收藏、帳本、行銷互動、標籤 |
| 商品管理 | `/admin/products` | 新增、修改、上架／下架、價格與庫存；有交易紀錄的商品不可刪除 |
| 訂單管理 | `/admin/orders` | 會員、付款類型、原價／折扣／實付、回饋、狀態、時間；模擬交易標記 |
| 行銷活動 | `/admin/campaigns` | 選擇分群、預覽人數、建立草稿、送出（收件快照）、已讀／點擊／用券轉換 |
| NFT 發放 | `/admin/nfts` | 發放紀錄、模擬／鏈上狀態、鑄造嘗試紀錄、合約資訊 |

## 2. 環境需求與版本

| 項目 | 需求 | 實測環境 |
|---|---|---|
| Node.js | **22.12 以上**（建議 22 LTS 或 24 LTS） | v26.13.0 |
| npm | 10 以上 | 11.20.0 |
| 作業系統 | Windows 10/11、macOS、Linux（x64／arm64） | macOS（Apple Silicon） |
| 瀏覽器 | 近期版本的 Chrome／Edge／Firefox／Safari | Google Chrome |
| E2E 測試 | 本機安裝 **Google Chrome**（Playwright 以 `channel: "chrome"` 執行） | Chrome |

主要套件（`package.json` 精確鎖定，並保留 `package-lock.json`）：Next.js 16.5.0（App Router、Turbopack）、React 19.3.1、TypeScript 5.9.3、Tailwind CSS 4.3.5、better-sqlite3 13.2.0、zod 4.6.7、bcryptjs 3.0.3、Recharts 3.11.3、lucide-react、ethers 6.17.0、Vitest 5.1.2、Playwright 1.65.2。區塊鏈工作區（`blockchain/`）另有獨立的 `package.json`：Hardhat 2.30.0、OpenZeppelin Contracts 5.6.1、Solidity 0.8.28。

**better-sqlite3 是原生模組。**常見平台會自動下載預編譯檔；若安裝時出現編譯錯誤，請先安裝編譯工具：

- **Windows**：安裝「Visual Studio Build Tools」並勾選「使用 C++ 的桌面開發」，以及 Python 3。
- **macOS**：`xcode-select --install`
- **Debian／Ubuntu**：`sudo apt install build-essential python3`

## 3. 安裝與啟動（Windows／macOS／Linux）

程式碼放在公開 repo <https://github.com/eric452186/gamelink>（2026-12-07 起公開），不用登入就能取得：`git clone https://github.com/eric452186/gamelink.git`，或在 repo 頁面按「Code → Download ZIP」（解壓後的資料夾是 `gamelink-main`），再進入該資料夾執行下列步驟。注意不要下載成 `gamelink-nft-metadata`：那個 repo 只放 NFT 的 metadata 和圖片，沒有網站程式。私鑰設定檔（`.env.local` 等）不在 repo 裡，請依 `.env.example` 自行建立。

**macOS／Linux（bash／zsh）**

```bash
npm ci                      # 依 package-lock.json 安裝
cp .env.example .env.local  # 預設值即可離線執行（mock 模式）
npm run db:migrate          # 建立 data/gamelink.sqlite 並套用 migration
npm run db:seed             # 建立 demo 資料（30 名虛構玩家＋管理員）
npm run dev                 # http://localhost:3000
```

**Windows（PowerShell）**

```powershell
npm ci
Copy-Item .env.example .env.local
npm run db:migrate
npm run db:seed
npm run dev
```

**Windows（命令提示字元 cmd）**：把 `Copy-Item` 改成 `copy .env.example .env.local`。

開啟 <http://localhost:3000>。`npm run dev` 不依賴任何外部 API、外部圖片或測試網。

production 模式（選用）：`npm run build` 後 `npm run start`。注意 production 預設**不顯示** demo 帳密（`SHOW_DEMO_CREDENTIALS` 未設定時），也只有在 HTTPS 下才會加上 Secure cookie。

### 常用指令

| 指令 | 說明 |
|---|---|
| `npm run dev` | 開發伺服器 |
| `npm run build` / `npm run start` | production build／啟動 |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest 單元＋整合測試（記憶體 SQLite） |
| `npm run test:e2e` | production build ＋ Playwright E2E（模擬模式，暫存資料庫） |
| `npm run test:chain` | 鏈上整合測試（自動啟動臨時 Hardhat 節點，記憶體 SQLite） |
| `npm run test:e2e:chain` | 鏈上模式 Playwright E2E（臨時 Hardhat 節點＋暫存資料庫） |
| `npm run check:bundle` | build 後檢查 client bundle 沒有私鑰、demo 密碼與伺服器端資料 |
| `npm run db:migrate` / `npm run db:seed` / `npm run db:reset -- --yes` | 資料庫 |
| `npm run chain:install` / `chain:compile` / `chain:test` | 區塊鏈工作區：安裝、編譯、合約測試 |
| `npm run chain:node` / `chain:deploy` | 啟動本機 Hardhat 鏈／部署合約（見第 8 節） |
| `npm run nft:migrate-mock -- --yes` | 切換鏈上模式後，把模擬收藏明確遷移為「待鑄造」 |
| `npm run nft:export-metadata` | 匯出 NFT metadata JSON（靜態託管用，見 8.3） |
| `npm run nft:check-chain` | 鏈上設定健康檢查（唯讀，不顯示私鑰）：RPC 與 chainId、合約與 `MINTER_ROLE`、minter 餘額、事件查詢範圍、metadata 與圖片；加 `-- --env .env.sepolia.local` 只檢查指定設定檔 |

## 4. Demo 帳號（僅限本機）

| 角色 | Email | 密碼 | 展示用途 |
|---|---|---|---|
| 玩家 | `player@example.test` | `GameLinkDemo123!` | 主要展示玩家：起始 400 積分、400 XP、青銅會員、沒有商城收藏 |
| 玩家（流失風險） | `returning@example.test` | `GameLinkDemo123!` | 最近登入 20 天前，用來驗證回歸券活動 |
| 管理員 | `admin@example.test` | `GameLinkAdmin123!` | CRM 後台 |

- 其餘 28 名虛構玩家（皆為 `@example.test`）使用相同的玩家密碼，分布在不同等級、登入日期、消費、收藏、任務與 VIP 狀態。
- 這些帳密**只能用於本機展示**；密碼在資料庫中以 bcrypt 雜湊儲存。公開部署請勿 seed，並設定 `SHOW_DEMO_CREDENTIALS=false`（`npm run db:seed` 在 `NODE_ENV=production` 時會拒絕執行）。

## 5. 資料庫、seed 與重置

- 預設路徑 `data/gamelink.sqlite`（可用 `DATABASE_PATH` 修改；**不可放在 `public/`**，程式會拒絕啟動）。`data/*.sqlite*` 已列入 `.gitignore`。
- SQLite 設定：WAL、`foreign_keys=ON`、`busy_timeout=5000`；寫入交易使用 `BEGIN IMMEDIATE`；所有 SQL 皆為參數化查詢。
- `npm run db:migrate`：只套用尚未執行的 migration，**不會清除資料**。伺服器第一次連線時也會自動套用。
- `npm run db:seed`：所有 demo 帳本、訂單、積分與庫存都**透過正式的 service 依時間順序重播**產生，因此彼此一致（沒有硬編的 KPI）。已有 demo 資料時會略過，不會覆蓋。
- `npm run db:reset -- --yes`：**刪除本機資料庫檔案**後重新 migrate＋seed。請先停止 `npm run dev`。安全限制：沒有 `--yes` 不執行、`NODE_ENV=production` 拒絕、資料庫在專案目錄外需再加 `--force-path`。

> **上台當天請先重置。**seed 的日期相對於「執行 seed 的那一天」（例如「最近登入 20 天前」、近 7 日營收與 DAU），而且排練時領過的任務、買過的商品也會留在資料庫。請在上台當天執行 `npm run db:reset -- --yes`，讓主要玩家回到 400 積分／400 XP、今日尚未領取每日登入。
> 請避免在台北時間剛過午夜時 seed：部分「當天稍早」的模擬行為會因時間尚未到而略過（seed 會列出略過的項目）。

## 6. 上台展示流程

以 `npm run dev` 或 `npm run build && npm run start` 啟動，依規格第 13 節：

1. **首頁（約 30 秒）**：介紹玩家流失問題、GameLink 品牌定位與商業模式（限定外觀、付費收藏、VIP 月費、品牌聯名）。
2. **玩家登入（約 30 秒）**：`player@example.test` → 玩家總覽顯示青銅會員卡、400 積分、400 XP。
3. **任務與收藏（約 90 秒）**：
   - 任務挑戰 → 領取「每日登入」+100 → **500 積分，升級白銀**。
   - 每日冒險：閱讀冒險情報、三題全對後領取 +200 → **700 積分**。
   - 商城 → 「星夜騎士造型」（500 積分）兌換 → **200 積分，XP 仍為 700**（兌換不扣 XP）。
   - 收藏庫顯示新收藏（模擬模式為「模擬 NFT／未上鏈」；鏈上模式為「待鑄造」）。
4. **模擬購買（約 30 秒）**：「星際旅者造型」NT$199 → 模擬付款 → **+19 積分／XP（219 積分）**；個人資料可看到訂單與帳本。
5. **管理員（約 90 秒）**：登出後以 `admin@example.test` 登入。
   - CRM 總覽：累積模擬營收 **+NT$199**、圖表與分群。
   - 會員管理：搜尋 `player@example.test`，查看訂單與收藏。
   - 行銷活動：分群選「流失風險玩家」→ 預覽受眾 → 建立草稿 → 送出回歸券。
   - 登出，以 `returning@example.test` 登入：玩家總覽看到通知與九折券 → 前往商城用券購買（NT$199 → **NT$179**）。
   - 回到後台：活動顯示已讀、點擊與用券轉換。
6. **NFT（約 60 秒）**：
   - **已切換鏈上模式**（本專題上台採用 Sepolia，見 8.3；本機鏈見 8.1）：上台前先執行 `npm run nft:check-chain`，確認全部 ✔。個人資料 →「連接錢包並簽名綁定」（MetaMask 只簽文字訊息、不花 gas）→ 收藏庫按「鑄造 NFT」→ 約 10～60 秒後顯示「已上鏈確認」、Token ID、合約與交易雜湊（Sepolia 可點開 Etherscan）→「查看鏈上核對」逐項通過 → 終端機 `cd blockchain && CONTRACT=<會員卡合約地址> TOKEN_ID=<畫面上的 Token 編號> npm run check:owner:sepolia`（本機鏈用 `npm run check:owner`）直接向節點查 `ownerOf`／`tokenURI`。
   - 會員卡合約**每個錢包限一張**：排練用的玩家錢包 `0xB0c9…7e737` 已在 Sepolia 持有 token #1，上台鑄造請在 MetaMask 改用另一個沒有鑄造過的測試帳戶（不需要 ETH，gas 由伺服器 minter 支付）。
   - **沒有切換**：如實說明目前是「模擬 NFT／未上鏈」（MOCK 編號不是 tokenId），**不宣稱已上鏈**；可補充鏈上流程已由 `npm run test:chain`／`test:e2e:chain` 在本機鏈驗證。
7. **總結**：CRM 目標（獲客、維繫、提升忠誠、個人化推薦、挽回流失、收入）。目前為原型與虛構資料，實際效益需上線後驗證。

## 7. 商業規則摘要

所有規則集中在 `lib/services`（伺服器端），前端傳入的價格、積分、角色、日期、等級、付款結果、tokenId 一律不採信。

| 規則 | 內容 |
|---|---|
| 等級（依累積 XP） | 青銅 0–499、白銀 500–999、黃金 1000–1499、鑽石 ≥1500；兌換不扣 XP |
| 每日任務 | 依**台北日期**（UTC+8，00:00 換日）；同一任務每期只能領一次（UNIQUE＋交易，並行領取只成功一次） |
| 積分帳本 | 每筆加扣記錄變動前後餘額與來源；積分不可為負 |
| 積分兌換 | 扣積分、庫存 −1、建立訂單與收藏（同一交易）；餘額不足、已持有、售罄、等級不足皆拒絕且不留部分寫入 |
| 模擬 NT$ 購買 | 每實付 NT$10 回饋 1 積分＋1 XP（無條件捨去）；只有 NT$ 訂單計入營收 |
| VIP | NT$149／30 天（模擬付款，可續期）；NT$ 商品 9 折；VIP 方案本身不回饋積分 |
| 9 折計算 | `floor((價格 × 9 + 5) / 10)`（四捨五入到整數元），例如 199 → 179 |
| 優惠券 | 行銷活動附贈；只限 NT$ 商品、每張一次、有效期限內；**不可與 VIP 9 折疊加** |
| 冪等 | 訂單帶 `idempotencyKey`，重送回傳原訂單、不重複扣款 |
| 分群（可重疊） | 新會員：註冊未滿 7 天；活躍：最近 7 個台北日期內有登入；高價值：累計 NT$ 實付 ≥ 500；流失風險：最近登入距今 ≥ 14 天；VIP：VIP 生效中 |
| 行銷活動 | 送出時重算受眾並寫入收件快照（`UNIQUE(campaign_id, user_id)`），補發只送新符合者 |

KPI 與圖表的定義寫在 `/admin` 的說明區與 tooltip 中（例如 DAU＝該台北日期有登入的不重複玩家數；7 日回訪率只計算已滿 7 天觀察期的新註冊 cohort）。

## 8. NFT：模擬模式與鏈上模式

| | 模擬模式（預設 `NFT_MODE=mock`） | 鏈上模式（`NFT_MODE=chain`） |
|---|---|---|
| 收藏發放 | 資料庫建立資產，狀態「模擬 NFT／未上鏈」，編號為 `MOCK-…`（**不是 tokenId**） | 資料庫建立資產資格「待鑄造」，玩家綁定錢包後按「鑄造 NFT」 |
| 需要什麼 | 什麼都不需要（離線可用） | 本機 Hardhat 鏈或 Sepolia 測試網（本專題已部署，見 8.3）、合約地址、伺服器端 minter 測試金鑰、MetaMask |
| 「已上鏈確認」 | 不會出現 | 伺服器核對交易收據、`ClaimMinted` 事件、chainId、合約地址與 `ownerOf` 後才標示 |

合約位於 `blockchain/`（不可轉讓的 ERC-721：`GameLinkMembership` 會員卡、`GameLinkCollectibles` 徽章／收藏，實作 ERC-5192），設計與測試說明見 [`blockchain/README.md`](blockchain/README.md)。

### 8.1 本機鏈上展示（Hardhat，約 10 分鐘設定）

> 全程只用本機測試鏈與測試錢包：**不需要也不要使用任何真實資金、主錢包或助記詞**。GameLink 永遠不會要求私鑰或助記詞；網站只請你用錢包「簽一段文字訊息」證明擁有錢包。

1. 第一次使用先安裝區塊鏈工作區：`npm run chain:install`
2. **終端機 1**：`npm run chain:node`（保持開啟；http://127.0.0.1:8545、chain ID 31337）。畫面列出的 20 組帳戶與私鑰是 Hardhat **全世界公開**的測試金鑰，只能用在本機鏈。
3. **終端機 2**：`npm run chain:deploy`。把印出的區塊貼到專案根目錄的 `.env.local`，並把終端機 1 中 **Account #1** 的 Private Key 填入 `MINTER_PRIVATE_KEY`（只放伺服器端 `.env.local`：不可加 `NEXT_PUBLIC_`、不可提交 Git）：
   ```
   NFT_MODE=chain
   CHAIN_ID=31337
   RPC_URL=http://127.0.0.1:8545
   MEMBERSHIP_CONTRACT_ADDRESS=0x...
   COLLECTIBLES_CONTRACT_ADDRESS=0x...
   MINTER_PRIVATE_KEY=<Account #1 的私鑰，僅限本機鏈>
   ```
4. 資料庫裡原本的模擬收藏不會自動變成鏈上資格：先預覽 `npm run nft:migrate-mock`，確認後執行 `npm run nft:migrate-mock -- --yes`（改為「待鑄造」，MOCK 編號保留為歷史，不當作 tokenId）。之後新發放的收藏會直接是「待鑄造」。
5. 重新啟動 `npm run dev`（Next.js 只在啟動時讀取 `.env.local`）。頁首會顯示「鏈上模式：本機 Hardhat（chain ID 31337）」。
6. **MetaMask**：建議使用獨立的瀏覽器設定檔與測試專用錢包（可匯入 Hardhat Account #2 當玩家錢包——僅限本機鏈）。網站會在綁定時請 MetaMask 切換到 chain ID 31337，必要時自動新增網路（RPC `http://127.0.0.1:8545`、符號 ETH）；也可手動新增。實測：網站替 MetaMask 新增網路後，新版 MetaMask 可能拒絕在新網路上簽名（錯誤碼 4100），網站會自動中斷並重新連線一次，請在 MetaMask 再確認一次連線。
7. 玩家：「個人資料」→「錢包綁定」→「連接錢包並簽名綁定」→ 在 MetaMask 確認簽名。
8. 玩家：「收藏庫」→「鑄造 NFT」。伺服器以 minter 送出交易、等待收據並核對後顯示「已上鏈確認」。玩家錢包不需要 ETH，gas 由本機 minter 支付。
9. 「查看鏈上核對」：伺服器直接向節點查詢 chainId、合約程式碼、`tokenIdForClaim`、`ownerOf`、`tokenURI`、`locked` 與交易收據／`ClaimMinted` 事件，逐項和資料庫比對。後台「NFT 發放」每一列也有「核對」（失敗者為「重試／核對」）。
10. 終端機查證：`cd blockchain && CONTRACT=<MEMBERSHIP_CONTRACT_ADDRESS> TOKEN_ID=<Token 編號> npm run check:owner`（Windows PowerShell 寫法見 `blockchain/README.md`）。本機鏈沒有區塊瀏覽器，因此網站不提供 explorer 連結。

**注意**
- 重新啟動 `npm run chain:node` 會清空整條本機鏈：需重新部署並更新 `.env.local` 的合約地址；之前「已上鏈確認」的收藏按「核對鏈上狀態」後會改回「待鑄造」（保留歷史紀錄），可以再鑄造一次。MetaMask 可能需要「清除活動與 nonce 資料」。
- 會員卡合約每個錢包限一張；已有鑄造中或已上鏈的 NFT 後，原型版本不允許更換綁定錢包。
- 想回到離線展示：把 `NFT_MODE` 改回 `mock`（或刪除該行）並重新啟動。已上鏈的紀錄保留在資料庫，模擬模式不會送出任何交易。

### 8.2 鑄造與核對如何保證「真的上鏈」

| 環節 | 做法 |
|---|---|
| 錢包綁定 | 伺服器產生 EIP-4361（Sign-In with Ethereum）格式訊息：綁定網域（`APP_ORIGIN`）、URI、chain ID、地址、會員編號、一次性 nonce 與 5 分鐘有效期；資料庫只存 nonce 的 SHA-256。nonce 一經驗證嘗試即作廢、不能重放；以 `ecrecover` 確認簽名者＝要綁定的地址；同一錢包不能綁兩個帳號。 |
| 不信任前端 | 鑄造／核對 API **不接受任何參數**（帶 tokenId、交易雜湊、收件地址等一律 400）；收件錢包、tokenURI、claimId 全由伺服器決定。玩家只能操作自己的收藏。 |
| 送出交易 | 單一序列化佇列（避免 minter nonce 衝突）→ 先以 claimId 查鏈上是否已鑄造 → `staticCall` 預檢（合約拒絕時標示失敗、不花 gas）→ 簽好交易後**先寫入 PENDING＋交易雜湊**再廣播。 |
| 標示已上鏈 | 收據 `status=1`、交易對象是設定的合約、chainId 一致、收據中有對應 claimId 與錢包的 `ClaimMinted` 事件、`ownerOf(tokenId)` ＝綁定錢包，全部通過才標示 CONFIRMED。 |
| 失敗與重試 | 交易 revert、被節點丟棄 → 「鑄造失敗（可重試）」，資格保留；狀態不明時維持 PENDING、**不盲目重送**，改按「核對」。已完成的商品訂單不會因此二次扣費。 |
| 重啟／DB 崩潰 | 「核對」依 claimId（`tokenIdForClaim`）、`ClaimMinted` 事件與收據補記；即使先上鏈、資料庫沒記到交易，也不會重複鑄造。鏈上持有者不是綁定錢包時不會標示 CONFIRMED。 |
| metadata | tokenURI＝`NFT_METADATA_BASE_URL/<slug>.json`（預設 `${APP_ORIGIN}/api/nft/metadata`），內容只有名稱、說明、圖片與屬性，**不含 email、積分、消費等任何 CRM 個資**；tokenURI 鑄造後不可修改。 |
| 秘密 | minter 私鑰只在伺服器端環境變數；前端只拿得到鏈 ID、鏈名稱、合約地址（與本機鏈的 RPC 網址）。`npm run build && npm run check:bundle` 會掃描瀏覽器下載的檔案。 |

### 8.3 Sepolia 測試網（2026-12-07 已部署並實測）

兩份合約已部署到 Sepolia 測試網（chain ID 11155111），並用真實 MetaMask 完成錢包綁定與會員卡鑄造。全程只用專為本專題建立的測試錢包與沒有價值的 Sepolia 測試 ETH；部署步驟與 gas 實測見 [`blockchain/README.md` 第 7 節](blockchain/README.md)。

| 項目 | 內容 |
|---|---|
| GameLinkMembership（會員卡） | [`0xbdF6E144E4FC4FF7b7880A884587406034C1ed2a`](https://sepolia.etherscan.io/address/0xbdF6E144E4FC4FF7b7880A884587406034C1ed2a) |
| GameLinkCollectibles（徽章／收藏） | [`0xF870e64aa469162D1c333ee8D26FbbD6C6e50B67`](https://sepolia.etherscan.io/address/0xF870e64aa469162D1c333ee8D26FbbD6C6e50B67) |
| 部署區塊（`NFT_FROM_BLOCK`） | 12288043 |
| admin（部署者）／minter | `0xf0c7328669b16d885A3087b672d46192F4704746`／`0xc7F5e393a2B8aE587fa04d9cCCeEd91295d34B1F`（不同錢包，職責分離）；另一台電腦用的第二個 minter `0x93c5e894d3f42E98b2ae0A1652238ABfb823Dc56`（2026-12-07 21:08 授權，見 `blockchain/README.md` 7.1） |
| metadata（tokenURI） | `https://eric452186.github.io/gamelink-nft-metadata/<slug>.json`（GitHub Pages；repo [eric452186/gamelink-nft-metadata](https://github.com/eric452186/gamelink-nft-metadata)） |
| 實測鑄造 | 會員卡 token #1 → 玩家錢包 `0xB0c9CDAF2A7B75dD1C7Ac4118C34d0B3fCA7e737`，交易 [`0x863d3efe…af64`](https://sepolia.etherscan.io/tx/0x863d3efe69e9d37546a93e27683a47f01a5f374d7456676ee412cbbe9af4af64)（區塊 12288071）；資料庫、`check:owner:sepolia`（`ownerOf`、`locked`、`tokenURI`、claimId）與 Etherscan 三方核對一致 |

網站的 Sepolia 設定（伺服器端；含 minter 私鑰，不可提交 Git、不可加 `NEXT_PUBLIC_`）：

```
NFT_MODE=chain
CHAIN_ID=11155111
RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
MEMBERSHIP_CONTRACT_ADDRESS=0xbdF6E144E4FC4FF7b7880A884587406034C1ed2a
COLLECTIBLES_CONTRACT_ADDRESS=0xF870e64aa469162D1c333ee8D26FbbD6C6e50B67
NFT_FROM_BLOCK=12288043
MINTER_PRIVATE_KEY=<minter 測試錢包私鑰，需有少量 Sepolia ETH>
NFT_METADATA_BASE_URL=https://eric452186.github.io/gamelink-nft-metadata
EXPLORER_BASE_URL=https://sepolia.etherscan.io
MINT_RECEIPT_TIMEOUT_MS=90000
```

- **切換設定**：把本機鏈與 Sepolia 的設定分別存成 `.env.hardhat.local`、`.env.sepolia.local`（`.env.*.local` 已列入 .gitignore；Next.js 只讀 `.env.local`），要用哪一個就 `cp` 成 `.env.local`。切換後先停止 `npm run dev`，執行 `npm run db:reset -- --yes`（會清除資料，讓收藏資格符合新的模式），再重新啟動。臨時改回離線的模擬模式：把 `.env.local` 改名，同樣重置資料庫後重新啟動。
- **上台前**：`npm run nft:check-chain` 檢查 RPC、兩份合約與 `MINTER_ROLE`、minter 餘額、事件查詢與 metadata／圖片（唯讀，不顯示私鑰）。
- 綁定時網站會請 MetaMask 切換到 Sepolia；鑄造由伺服器 minter 付 gas，玩家錢包不需要 ETH。Sepolia 約 12 秒一個區塊，鑄造約需 10～60 秒；超過 `MINT_RECEIPT_TIMEOUT_MS` 時會維持「鑄造中」，按「核對鏈上狀態」即可補記，不會重複鑄造。
- 會員卡每個錢包限一張：`0xB0c9…7e737` 已持有 token #1，再次展示鑄造時請用另一個測試帳戶。
- **另一台電腦也要在 Sepolia 鑄造**：不要共用 minter 私鑰。請對方建立自己的 minter 測試帳戶，只把地址給你。你在 `blockchain/` 執行 `MINTER=0x… npm run minter:grant:sepolia` 先預覽，再加 `CONFIRM=yes` 送出，並轉一點 Sepolia ETH 給它。對方把自己的 minter 私鑰填進他的 `.env.local`。步驟見 `blockchain/README.md` 7.3。共用同一個 minter 的電腦不可以同時按鑄造（會搶同一個交易序號）。
- 已確認的收藏會連到 Etherscan 交易頁；本機鏈則永遠不顯示 explorer 連結。
- Sepolia 現行 gas 計價與本機 Hardhat 不同：部署約 1,016 萬 gas／份（本機約 148 萬），會員卡鑄造 1,022,913 gas（本機 214,170）；但費率很低，兩份合約部署合計只花約 0.0000001 Sepolia ETH。
- 更新 metadata：`npm run nft:export-metadata -- --out <資料夾> --image-base https://eric452186.github.io/gamelink-nft-metadata`，連同 `public/brand`、`public/items` 圖片推送到上述 repo。已鑄造 NFT 的 tokenURI 不會改變。
- 沒有做的事：Etherscan 原始碼驗證（需要 Etherscan API key）。收藏品合約已部署、minter 也有角色，但 Sepolia 上只實測了會員卡鑄造。

## 9. 測試

| 指令 | 範圍 | 資料庫 |
|---|---|---|
| `npm test` | Vitest 單元＋整合：台北日界、等級臨界值、9 折與回饋、認證與 session、權限（401／403／他人資料）、CSRF、任務重複與並行領取、商城交易一致性與回滾、冪等、VIP 與優惠券、CRM 分群臨界值、KPI、行銷快照、規格第 9 節展示情境 | 每個測試檔獨立的記憶體 SQLite |
| `npm run test:e2e` | `next build` 後以 Playwright（本機 Chrome）跑：完整玩家旅程、管理員行銷旅程、所有頁面在桌面與手機尺寸的巡覽（無整頁水平捲動、空狀態、403／404、無 console error） | 作業系統暫存目錄中**每次全新**的 SQLite（`<tmp>/gamelink-e2e/`），埠 3210 |
| `npm run chain:test` | Hardhat 合約測試（`blockchain/`）：未授權鑄造、重複 claimId、transferFrom／safeTransferFrom／approve 被拒、ownerOf／tokenURI、ERC-5192 | 無（Hardhat 內建鏈） |
| `npm run test:chain` | 鏈上整合測試：自動在隨機埠啟動臨時 Hardhat 節點並部署合約，驗證錢包簽名（nonce 不能重放、過期、網域／chain ID／簽名者不符）、鑄造後直接向節點核對 tokenId／txHash／ownerOf／tokenURI、重複與未授權 mint、轉移失敗、預檢拒絕與 revert 交易不標 CONFIRMED、重啟後 reconcile、交易被丟棄後重試、API 不接受參數、metadata 無個資、mock→chain 遷移、本機鏈重置 | 記憶體 SQLite |
| `npm run test:e2e:chain` | 鏈上模式 Playwright：註冊 → 以注入的測試錢包簽名綁定 → 鑄造 → 鏈上核對畫面 → 測試程序直接查節點 → 後台核對；以及沒有瀏覽器錢包時的提示 | 暫存 SQLite＋臨時 Hardhat 節點，埠 3211 |
| `npm run check:bundle` | 掃描 `.next/static`（瀏覽器會下載的檔案）：minter 私鑰值、Hardhat 公開私鑰、`MINTER_PRIVATE_KEY` 字樣、demo 密碼、問答答案模組、SQLite driver、含 API key 的 RPC 網址 | 無（需先 `npm run build`） |

- 測試**不會**讀寫或清空你的 `data/gamelink.sqlite`，也不會連線任何公開網路；鏈上測試使用的 Hardhat 帳戶是公開測試帳戶，只存在於測試期間的臨時本機鏈，玩家錢包為每次隨機產生。E2E 的暫存資料庫不會自動刪除，可自行清理 `<tmp>/gamelink-e2e/`（macOS 的 `<tmp>` 可用 `node -p "require('os').tmpdir()"` 查詢）。
- E2E 使用 production build 與獨立埠，可以和 `npm run dev` 同時存在。若電腦沒有安裝 Chrome，可執行 `npx playwright install chromium` 後移除 `playwright.config.ts` 中的 `channel: "chrome"`。
- 實際執行結果記錄在 [`PROGRESS.md`](PROGRESS.md)。

## 10. 專案結構

```
app/                  前台（(site)、(player)）、admin、api（Route Handlers）
components/           品牌 SVG、版面、UI 元件、圖表、玩家與後台互動元件
lib/                  config、db（連線、migration）、auth（session、CSRF、速率限制）、time（台北日界）、
                      validation（zod）、domain（等級、商品、題庫）、seed、client（前端 API／錢包 EIP-1193）
lib/nft/              伺服器端鏈上存取（ethers：連線、預檢、簽署廣播、收據核對）與合約 ABI
lib/services/         users、members、tasks、ledger、shop、assets、crm、campaigns、admin、
                      wallet（簽名綁定）、nft（鑄造／核對）、nft-metadata
migrations/           SQL migrations（只套用新版本，不清資料）
scripts/              migrate、seed、reset（需 --yes）、migrate-mock-assets、export-metadata、
                      check-client-bundle、e2e-server、e2e-chain-server
public/               自製 SVG（Logo、會員卡、商品、徽章）
blockchain/           Hardhat 工作區：合約、合約測試、部署與查證腳本（獨立 package.json）
tests/                unit、integration（Vitest）、chain（鏈上整合）、e2e、e2e-chain（Playwright）
PLAN.md / PROGRESS.md 實作計畫與每階段實際測試紀錄
```

## 11. 安全與限制

- **不可直接公開部署**：demo 帳密、`db:reset` 只供本機展示；SQLite 需要可寫的本機磁碟，不適合無持久磁碟的 serverless 平台（需要上雲時請改用 PostgreSQL 或有磁碟的主機）。
- 認證：opaque session token（資料庫只存 SHA-256 雜湊）、HttpOnly＋SameSite=Lax cookie（production HTTPS 時加 Secure）、登出即撤銷；密碼以 bcrypt 雜湊；登入失敗速率限制；變更資料的請求檢查 Origin（CSRF）。
- 權限：後台頁面與 API 都在伺服器端檢查 `role=ADMIN`；玩家只能讀寫自己的資料。API 回應統一為 `{ data, error }`，不回傳密碼雜湊或堆疊。
- 不提交秘密：`.env.local`、`.env`、私鑰皆已列入 `.gitignore`；前端只取得非秘密設定（不使用 `NEXT_PUBLIC_` 傳遞任何秘密）。
- 不使用真實資金：所有付款為模擬；鏈上資產僅限本機或測試網、沒有任何兌現功能；不使用主網。

## 12. 疑難排解

| 狀況 | 處理方式 |
|---|---|
| `npm ci` 編譯 better-sqlite3 失敗 | 依第 2 節安裝編譯工具；確認 Node.js ≥ 22.12 |
| 埠 3000 已被占用 | `npm run dev -- -p 3001`，並把 `.env.local` 的 `APP_ORIGIN` 改成 `http://localhost:3001`：錢包簽名訊息綁定這個網域、NFT metadata 網址也以它為準，不一致時綁定錢包會被拒絕 |
| 綁定錢包時提示「請使用 http://localhost:3000 開啟網站」 | 以 `APP_ORIGIN` 的網址開啟網站（例如不要改用 `127.0.0.1`） |
| 鑄造時「無法連線到區塊鏈節點」 | 確認 `npm run chain:node` 仍在執行、`RPC_URL` 正確 |
| 「合約地址上沒有合約」 | 本機鏈重新啟動過：重新 `npm run chain:deploy` 並更新 `.env.local`，再重新啟動 `npm run dev` |
| 「此錢包已持有 GameLink 會員卡 NFT」 | 會員卡合約每個錢包限一張（例如本機鏈未重啟而換了資料庫）：改用另一個測試錢包，或重啟本機鏈並重新部署 |
| MetaMask 交易／簽名卡住、nonce 錯誤 | 本機鏈重啟後 MetaMask 仍記得舊狀態：設定 → 進階 →「清除活動與 nonce 資料」 |
| 綁定錢包時 MetaMask 回「未授權」（錯誤碼 4100） | 實測：網站替 MetaMask 新增網路後，新版 MetaMask 仍列出帳戶，卻拒絕在新網路上簽名。網站會自動中斷連線、重新連線一次（請在 MetaMask 再確認一次連線）；仍失敗時在 MetaMask「已連線的網站」把本網站中斷連線，再按一次綁定 |
| 另一個 `next dev` 已在執行 | Next.js 16 不允許同一專案同時啟動兩個 `next dev`，請先關閉另一個 |
| 主要玩家數字和腳本不同 | 排練時已改變資料；執行 `npm run db:reset -- --yes` 重置 |
| 登入頁沒有 demo 帳密 | production 模式預設隱藏；本機展示可設定 `SHOW_DEMO_CREDENTIALS=true` |
| 重置提示資料庫在專案外 | `DATABASE_PATH` 指向專案目錄外時需加上 `--force-path` 再次確認 |
