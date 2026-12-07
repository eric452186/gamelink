# GameLink 開發規格（CLAUDE.md）

## 0. Claude Code 工作指令
你是一位全端工程師、UI/UX 設計師及 Web3 開發工程師。請在目前專案目錄實際建立可執行的 GameLink 期末專題，而不是只輸出程式碼片段、規劃或靜態 UI。先檢查既有檔案、Node/npm 版本與 Git 狀態；保留使用者已有工作，不覆蓋不相關檔案。若是空目錄，建立專案。採用相容的穩定套件版本並鎖定 lockfile；不要任意安裝互不相容的最新版。先建立 PLAN.md 及分階段待辦；每一階段完成後實際執行 lint、typecheck、相關測試及 build（能執行時），修復錯誤並更新 PROGRESS.md，記錄未完成事項。不要把未執行的測試聲稱為通過。遇到需要外部帳號、測試網幣或錢包授權的步驟，提供指引並保留可運作的本機版本；不要自行部署公開服務、使用真實資金、要求主錢包助記詞或替使用者簽署交易。不要為了趕進度而把真實功能偽裝成已完成。

## 1. 專題定位
- 中文題目：GameLink－結合 NFT 會員獎勵機制之遊戲 CRM 商業模式。
- 品牌：GameLink（虛構遊戲品牌），標語「每一次冒險，都值得被收藏。」
- 受眾：線上遊戲玩家、數位收藏愛好者。
- 核心價值：把遊戲參與與顧客忠誠度轉成可兌換福利、數位收藏與可驗證的 NFT 所有權；透過 CRM 資料進行顧客分群與個人化行銷。
- 收入：限定外觀、付費收藏品、VIP 月費、未來品牌聯名。會員卡免費，消費可獲積分但不保證投資回報。所有付款皆明確標示模擬新台幣交易，不接金流。積分不是加密貨幣，不可提領或轉換現金。
- 不開發完整遊戲；以任務互動與小型挑戰模擬遊戲行為。不要使用他人遊戲品牌或未授權素材。
- 成果：玩家前台、CRM 管理後台、持久化資料庫、可選實際 NFT 鏈上驗證。若老師要求真正 NFT，必須完成第 10 節，不得將模擬卡片當成真正 NFT。

## 2. 技術架構及環境
- Next.js App Router + TypeScript + Tailwind CSS；Lucide Icons、Recharts；以 server/client component 適當分工。API 使用 Route Handlers；zod 或等效方式驗證所有輸入。
- SQLite（better-sqlite3，Node runtime，需可寫本機目錄；如原生套件安裝受阻，選相容的 SQLite driver 並記錄原因）。SQL migrations + repository/service layers；WAL、foreign_keys、busy_timeout；所有 SQL 使用參數化查詢。不得把資料庫直接放到 public/。預設資料庫路徑 data/gamelink.sqlite。不要把這個架構直接部署到無持久磁碟的 serverless 環境；期末以 localhost 為主。需要上雲時另行選擇持久化 PostgreSQL 或有磁碟的主機。
- Session：登入後生成足夠隨機的 opaque session token；資料庫儲存 token hash、user_id、expires_at；HttpOnly、SameSite=Lax、production HTTPS 時 Secure cookie。登出撤銷 session；密碼用 bcryptjs（或 Argon2）雜湊；不儲存明文。註冊只能是 PLAYER。後端驗證 role 與資源 owner，變更資料的 HTTP 請求檢查 Origin/CSRF，登入基本速率限制。資料來源以後端為準，不信任前端傳入價格、積分、角色、日期、等級、訂單狀態。
- NFT：Hardhat + OpenZeppelin ERC-721 + ethers.js；與 Next.js 版本隔離於 blockchain/（如需 workspace），只在第 10 節啟用。預設 NFT_MODE=mock；實際鏈上模式以 NFT_MODE=chain 顯式切換，另配置 CHAIN_ID、RPC_URL、CONTRACT_ADDRESS 等；前端只讀非秘密配置。錢包簽名驗證 nonce、地址、domain、chain ID、有效期；不得收集私鑰、助記詞。開發使用獨立測試錢包。不要提交 .env.local 或私鑰。
- Scripts: npm run dev、npm run build、npm run lint、npm run typecheck、npm test、npm run db:migrate、npm run db:seed、npm run test:e2e（可用 Playwright）。預設 npm run dev 不依賴外部 API、外部圖片或測試網。
- 建立 README.md、.env.example、.gitignore、PLAN.md、PROGRESS.md；記錄 Windows/macOS/Linux 安裝步驟，環境與版本限制，demo 帳密、資料重置、測試、NFT 真實/模擬差異及上台流程。

## 3. 視覺設計與導覽
全站繁體中文，遊戲科技風、深藍黑 #080D1B、卡片 #121B2E、紫 #8B5CF6、青 #22D3EE、金 #F5C76A，內文高對比；可使用適度漸層與光暈，不過度動畫。以 CSS、SVG 自製 Logo（遊戲手把＋鏈結）、會員卡、武器與徽章縮圖，確保離線可見；文字不靠圖片。支援手機、桌面、鍵盤操作、清楚焦點、loading/empty/error/success、無死連結或裝飾假按鈕。前台有側欄或上方導航，手機有收合選單；後台有獨立導航與權限保護。

| 路徑 | 頁面與必要功能 |
|---|---|
| / | 品牌首頁：Hero、會員權益、任務/商城/收藏介紹、開始冒險 CTA、商業模式亮點 |
| /login、/register | 帳密登入、註冊、錯誤提示、demo 登入資訊、登出 |
| /dashboard | 玩家總覽：會員卡、會員等級、XP 進度、積分、收藏數、每日任務、推薦商品、通知 |
| /membership | 會員分級條件、專屬福利、NFT 會員卡發放狀態/編號、VIP 方案與到期日 |
| /tasks | 每日任務、一次性任務、完成/領取狀態、迷你遊戲挑戰（簡單互動，清楚標示模擬） |
| /shop | 積分/NT$（模擬）商品、分類、價格、庫存、商品詳情、購買確認、會員/VIP 限制 |
| /collection | 持有卡片/徽章/造型、稀有度、來源、取得日期、NFT 狀態、鏈上資料（若存在） |
| /profile | 暱稱、喜好分類、積分明細、訂單歷史、錢包綁定（鏈上模式）、登出 |
| /admin | CRM KPI、趨勢圖、會員分布、分群數量、最近交易 |
| /admin/members | 搜尋/篩選/排序會員；詳情包含等級、積分、XP、消費、任務、收藏、最近登入、標籤 |
| /admin/products | 新增、修改、上架/下架、價格與庫存管理；有歷史交易商品不可硬刪除 |
| /admin/orders | 訂單清單、會員、付款類型、金額、狀態、時間；顯示模擬交易標記 |
| /admin/campaigns | 建立行銷活動、選擇客群、預覽人數、發送站內通知、追蹤兌換/點擊 |
| /admin/nfts | NFT 發放紀錄、模擬/鏈上狀態、失敗重試/核對、合約資訊 |

## 4. 玩家商業規則（集中於 service 層、可測試）
### 4.1 會員、積分、XP
- 新註冊：0 積分、0 XP、青銅會員、免費會員卡資格；模擬模式直接產生 MOCK 編號的數位卡。鏈上模式產生待鑄造資格而非假 tokenId。
- 每完成有效任務同時加指定積分和 XP。XP 為累積成長值，不因兌換扣減；積分不可負數。會員等級由 XP 計算，不存放可任意改寫的重複真值。
- 青銅 0–499 XP：基本商城、任務。白銀 500–999：白銀限定商品可見/可兌換。黃金 1000–1499：黃金限定商品及活動。鑽石 >=1500：鑽石限定商品及活動。所有高等級可享下層福利。VIP 是獨立付費方案，不改變忠誠等級。保留等級福利說明與實際後端限制。
- NT$ 模擬購買的商品實付每 NT$10 獲 1 積分與 1 XP（無條件捨去）；VIP 方案本身不獎勵積分，避免混淆。商品積分兌換不再給 XP。
- 每次加扣積分寫 points_ledger，包含原因、來源 ID、前後餘額。註冊卡片一人一張；會員升級更新網站權益，不重新發卡，不把等級寫死在 immutable metadata。鏈上會員卡本身僅證明資格，CRM 等級以資料庫為準。

### 4.2 任務（Asia/Taipei 日界，DB timestamps UTC）
| 任務 | 積分 | XP | 限制 |
|---|---:|---:|---|
| 每日登入 | 100 | 100 | 當日登入後可領一次 |
| 完成一場冒險 | 200 | 200 | 當日完成簡單挑戰後可領一次 |
| 完成進階挑戰 | 300 | 300 | 一次性；完成指定互動後可領 |
| 連續登入 7 天 | 500 | 500 | 一次性；有連續 7 個台北日期的有效登入紀錄 |
- Adventure 挑戰可以是三題遊戲世界觀問答或簡易選擇冒險，不需要大型遊戲；後端驗證任務完成條件。清楚標示為專題模擬遊戲行為，不假裝整合真實遊戲資料。
- 紀錄 daily_activity 唯一 (user_id, local_date)。每次 claim 使用 DB transaction，以 UNIQUE(user_id, task_id, period_key) 防重複；每日 period_key=YYYY-MM-DD，一次性=ONCE。重複請求不可再加分。連續登入以 distinct local_date 檢查。
- 首次進階挑戰發放「冒險者徽章」資格；同一資產一人一次。進階挑戰獎勵與發放資格在同一 DB transaction；鏈上鑄造獨立進行。

### 4.3 商城商品與收益
| 商品 | 方式/價格 | 庫存 | 等級門檻 | 類別 |
|---|---|---:|---|---|
| 傳說武器外觀 | 300 積分 | 100 | 青銅 | 武器外觀 |
| 星夜騎士造型 | 500 積分 | 60 | 白銀 | 角色造型 |
| 黃金龍徽章 | 800 積分 | 30 | 黃金 | 徽章 |
| 星際旅者造型 | NT$199 模擬 | 50 | 青銅 | 角色造型 |
| 幻影之刃收藏 | NT$299 模擬 | 20 | 白銀 | 武器外觀 |
| 鑽石創世徽章 | NT$399 模擬 | 10 | 鑽石 | 徽章 |
- VIP：NT$149 / 30 天（模擬，不自動扣款），所有 NT$ 商品 9 折（整數四捨五入），VIP 限定商城優惠提示。續期從 max(now, expires_at) 加 30 天；不可回溯或任意前端指定。
- 商品為純外觀及收藏，不影響競技公平。每會員每款商品只取得一次；商品 NFT 供應與資料庫庫存對應，沒有交易市場，不允許提領、金融收益或真實付款。
- POST 購買由伺服器讀取價格與可用資格，transaction 內檢查庫存、等級、VIP、重複收藏、積分，原子扣庫存/扣積分、建立訂單、記錄積分、建立資產資格；失敗全部回滾。idempotency key/唯一限制防雙重交易。前端提示成功或明確原因（餘額不足、售罄、等級不足、已持有）。不能把積分訂單算入營收。
- 一次性行銷券可選 NT$ 商品 9 折，VIP 與券不疊加，採同一折扣；購買時選用券，檢查歸屬、有效期、未使用，交易中核銷。所有 demo 收益只代表模擬金額。

## 5. CRM 顧客管理
### 5.1 分群（在統一服務內計算，可重疊，明確顯示定義）
- 新會員：註冊未滿 7 天。
- 活躍玩家：最近 7 天內有登入。
- 高價值玩家：累計完成的模擬現金訂單 >= NT$500（含 VIP）。
- 流失風險玩家：最近登入距今 >=14 天；未登入時採註冊日。這是規則式風險標記，不宣稱 AI 預測。
- VIP：vip_expires_at > now；忠誠等級與 VIP 分開顯示。
- 使用者喜好：註冊或 profile 選擇類別；若無明確偏好，根據收藏/購買最多類別；同分以固定排序。推薦先選可購買、符合等級、未持有、庫存>0 的商品，再依偏好和熱門度排列，展示理由。

### 5.2 CRM 站內行銷
- 管理員可選擇上述分群，輸入活動標題、內容、有效期限；選擇純通知或一次性九折券；送出前預覽符合條件會員數，送出時重新計算受眾並寫入 recipient snapshot；每活動每會員只發一次，重送不重複。玩家 dashboard 看得到通知，標記已讀。可記錄通知點擊（非郵件發送）與券兌換。預設不寄真實信件、不蒐集真實客戶資料。
- 例：新會員歡迎禮、活躍玩家限定造型、高價值會員 VIP 優惠、14 天未登入回歸券。後台顯示發送人數、已讀數、用券訂單數、用券轉換率（用券會員/發送會員），0 分母顯示 N/A。

### 5.3 營運 KPI 及圖表（真實查詢 demo DB）
- 總會員：PLAYER 人數，不含管理員。今日活躍（台北當天有登入的 distinct player）、近 7 日活躍、近 30 日活躍；7 日活躍率 = 近 7 日活躍 / 截至報表當日總會員，無會員顯示 N/A。
- 模擬營收：已完成 NT$ 商品和 VIP 訂單的實付金額；積分訂單排除；圖表用最近 7 個台北日期，每日補零。
- NFT 取得量：分別列數位收藏資格、模擬已發放及真正鏈上 confirmed 數，禁止混算為真 NFT。
- 會員等級分布 donut、近 7 日營收 bar、近 7 日 DAU line、客群數量（重疊群不可畫成互斥圓餅）、熱銷商品/最近訂單。定義放在 tooltip 或說明區。
- 另提供「7 日回訪率」作選做：明確 cohort（註冊日 D0、D1–D7 任一天有有效登入）且只計滿 7 日觀察期；分母為符合觀察期的新註冊玩家。樣本小/假資料標示。不要把活躍率當留存率，或聲稱系統已證明提升收益。

## 6. 資料庫 schema（欄位為最低要求，可合理擴充）
使用 INTEGER 金額及積分，UTC ISO 或統一 epoch 時間；主鍵 UUID 或 INTEGER 統一。設定 NOT NULL、CHECK、FK、unique、索引（user_id、created_at、local_date、order status）。migration 不可每次啟動清除資料。
- users: id, email UNIQUE normalized, password_hash, display_name, role PLAYER/ADMIN, created_at, last_login_at, points CHECK>=0, xp CHECK>=0, vip_expires_at, preference_category, wallet_address normalized UNIQUE nullable。
- sessions: id, token_hash UNIQUE, user_id FK, expires_at, created_at。
- daily_activity: user_id, local_date, first_seen_at; UNIQUE(user_id,local_date)。
- tasks: id, code UNIQUE, name, description, points_reward, xp_reward, frequency DAILY/ONCE, active。
- task_progress: user_id, task_id, period_key, completed_at; UNIQUE(user_id,task_id,period_key)。
- task_claims: id, user_id, task_id, period_key, claimed_at; UNIQUE(user_id,task_id,period_key)。
- points_ledger: id,user_id, delta, balance_after, xp_delta, reason, source_type, source_id, created_at；來源唯一（依需求含 user_id/source_type/source_id/reason）。
- products: id, sku UNIQUE, title, description, category, rarity, image_path, price_type POINTS/TWD, price_amount, stock_remaining, initial_supply, min_level, vip_only, active, created_at。
- orders: id,user_id,product_id nullable,kind PRODUCT/VIP,price_type, list_amount, discount_amount, paid_amount,status COMPLETED 等, idempotency_key, coupon_id nullable, created_at；UNIQUE(user_id,idempotency_key)。訂單保留商品名稱與價格快照。
- assets: id,user_id,asset_key,kind MEMBERSHIP/BADGE/ITEM,product_id nullable, source_order_id nullable, mock_id UNIQUE nullable, status MOCK_ISSUED/ELIGIBLE/PENDING/CONFIRMED/FAILED, chain_id nullable,contract_address nullable,token_id nullable（TEXT 防 JS 大整數精度問題）,tx_hash nullable,mint_wallet nullable,metadata_uri nullable,created_at,confirmed_at；UNIQUE(user_id,asset_key), UNIQUE(chain_id,contract_address,token_id)。tx hash 若單筆只鑄造一枚可設 unique。
- campaigns: id,title,message,segment,coupon_enabled,expires_at,status,created_by,created_at,sent_at。
- campaign_recipients: id,campaign_id,user_id,delivered_at,read_at,clicked_at,coupon_used_at,order_id; UNIQUE(campaign_id,user_id)。
- wallet_nonces: nonce_hash,user_id,expected_address,expires_at,used_at（鏈上模式）。
- audit_logs: id,actor_id,action,target_type,target_id,created_at,metadata（不可包含 secrets）。
- mint_attempts（鏈上模式）: id,asset_id,chain_id,tx_hash UNIQUE,status,created_at,updated_at；保留多次失敗與核對紀錄。

## 7. API 與權限
所有 API 輸入驗證，回應格式一致如 {data,error}，不回傳密碼雜湊或內部堆疊。401 未登入、403 權限不足、409 重複/衝突、400 驗證失敗。管理 API 在伺服器檢查 role=ADMIN，而非只隱藏 UI。玩家僅能查自己的資料。
- POST /api/auth/register, /api/auth/login, /api/auth/logout；GET /api/me；PATCH /api/me/preferences。
- GET /api/tasks；POST /api/tasks/:id/complete、/claim。
- GET /api/products；POST /api/orders（productId 或 VIP、idempotencyKey、optional couponId）；GET /api/orders；GET /api/points。
- GET /api/assets、/api/membership、/api/recommendations、/api/notifications；POST /api/notifications/:id/read 或 click。
- GET /api/admin/metrics、/members、/members/:id、/orders、/assets；POST/PATCH /api/admin/products；GET/POST /api/admin/campaigns；POST /api/admin/campaigns/:id/preview、/send。
- POST /api/wallet/nonce、/verify；POST /api/assets/:id/mint 或 /reconcile（鏈上階段，防重複且不可相信 client supplied tx receipt）。
- 不要提供可讓玩家直接指定獎勵金額、角色、庫存、支付結果、tokenId 的 API。

## 8. 專案目錄建議
```
app/                  # 前台、admin、api 路由
components/           # UI、遊戲卡片、圖表、layout
lib/                  # db、auth、日期、驗證、服務層、NFT adapter
lib/services/         # member、tasks、shop、crm、nft
migrations/           # SQL migrations
scripts/              # migrate、seed、必要的 demo 重置
public/               # 自製 SVG、Logo、商品圖、metadata 範例
blockchain/           # Solidity、測試、部署指令（第 10 節）
tests/                # 單元、整合、e2e
README.md
PLAN.md
PROGRESS.md
.env.example
```
可配合 Next.js 調整結構，保留清楚的業務邏輯分層。

## 9. Demo 資料及展示情境
- seed 使用明確虛構的 example.test 帳號；例如 player@example.test / GameLinkDemo123!、admin@example.test / GameLinkAdmin123!，只在本機展示使用；不可在公開部署啟用這些密碼或 demo reset 功能。密碼照樣雜湊。建立約 30 名虛構玩家，分散到不同會員等級、登入日期、消費、收藏、任務與 VIP。用相對於 seed 當天的日期建立紀錄，使圖表有近期資料；seed 可重現且不覆蓋現有資料，另提供需明確確認的本機 reset。所有 seed 帳本、訂單、積分與庫存維持一致，禁止硬編造 KPI。
- 主要 demo 玩家起始 400 積分、400 XP（由合法 seed ledger 及任務歷史形成）；起始青銅、沒有商城收藏；可領今日登入 +100 -> 白銀、500 積分；完成冒險 +200 -> 700；兌換星夜騎士 500 -> 200 積分、XP 仍為 700；模擬購買 NT$199 商品 -> +19 積分/XP，後台營收增加 199（無折扣情況）。後台查該玩家、對應訂單與收藏。新增一個針對流失風險客群的活動，使用另一個符合條件的 demo 會員登入驗證優惠可見（該會員登入前已在收件快照）。
- 畫面明確標示「期末專題展示｜模擬交易」；NFT_MODE=mock 顯示「模擬 NFT／未上鏈」。鏈上模式逐枚顯示已確認或待鑄造。

## 10. 真正 NFT 階段（前台/CRM 通過後實作；老師若要求上鏈則為必要）
目標：至少一張會員卡與一個成就或商品 NFT 可在本機 EVM 或 Sepolia 取得、驗證 ownerOf，證明不只是圖片。建議先本機 Hardhat 再視測試網資源選擇 Sepolia。所有鏈上測試資產無專題內兌現功能，不使用主網。
- 使用 OpenZeppelin ERC-721 穩定相容版本。設計 GameLinkMembership 合約（不可轉讓的會員卡，可參考 ERC-5192 並正確實作相容性；若未實作完整 ERC-5192 不宣稱符合該標準）與 GameLinkCollectibles 合約（本專題範圍同樣鎖定轉讓，避免外部轉移與 CRM 權益不一致；未來可開放轉讓但需額外所有權同步）。禁止一般轉帳；清楚定義 mint/burn 權限，不讓外部任意重複鑄造。合約測試需覆蓋 transferFrom、safeTransferFrom、未授權鑄造、重複鑄造、ownerOf、tokenURI、重複資格 ID。若合約允許 burn，須明確定義 CRM 如何處理，預設不提供使用者 burn。
- 只允許受控 minter role 鑄造；mint 接收 opaque claimId（不含 email/姓名等 PII）、recipient、tokenURI。合約儲存 claimId -> tokenId 並拒絕相同 claimId；會員合約亦限制每 wallet 一張。tokenId 從 1 開始。emit 可核對 claimId、recipient、tokenId 的事件。後端保留 DB assetId 與 claimId 對應，固定跨重試不變，避免重複發放。不要自己手寫 ERC-721 基礎。
- 使用者登入後 connect MetaMask，確認 chain ID，透過 nonce challenge 簽名驗證 ownership 後才能綁定帳號；wallet unique；若已有鏈上資產，不在 MVP 允許任意換錢包。檢查 nonce 一次使用、短時效、domain/chain/address/account 綁定。切換錢包時要求重新確認。前端簽名不是代替後端角色檢查。
- 發放流程：DB 先確認有效資產資格 → 玩家按「鑄造 NFT」→ 後端驗證 session、wallet、eligible 狀態及 claimId → 受控本機/測試網 minter 發交易（使用單一序列化 worker 或鎖避免 nonce 衝突）→ 先記錄 pending 及交易雜湊 → 查詢 receipt、合約地址、chainId、event、recipient、tokenId、成功狀態與 ownerOf → 更新 confirmed，顯示 tokenId、contract、tx hash；Sepolia 可連至對應 explorer，本機不假造 explorer link。不能只依前端回傳的 tx hash 就宣稱已鑄造。
- 重試策略：交易 pending 不盲目重送；逾時/重啟先依 claimId、交易收據與鏈上事件核對，確認未成功且不再 pending 才重試；即使先上鏈後 DB 崩潰亦能 reconcile。鑄造失敗仍保留資格，已完成商品訂單不二次扣費；顯示待鑄造/失敗原因與重試按鈕。mock -> chain 需明確遷移為 ELIGIBLE，不把 mock 編號當 tokenId，保留歷史。
- metadata JSON: name, description, image, attributes（例如 rarity、asset_type）。圖片與 JSON 用自製素材。正式測試網展示可用持久可存取的 IPFS URI 或 HTTPS，避免 localhost URI 只能在自己電腦看；本機開發可用 localhost 並明示限制。不要放 email、登入、消費、積分等 CRM 個資或秘密上鏈；會員等級/權益留 DB。
- 鏈上 minter 私鑰只限獨立測試環境的 server-side env，嚴禁 NEXT_PUBLIC 或提交 Git；本機 Hardhat 預設測試帳戶是公開且不安全，絕不在任何真實資金網路使用。真實部署須另行處理密鑰管理，不屬於此期末專題。
- 交付 contracts、編譯測試、local node 啟動/部署 script、合約地址與 ABI 設定指引、錢包切換、測試網部署的手動指引、鏈上核對畫面。若未部署 Sepolia，不得聲稱測試網已部署。

## 11. 分階段執行順序
1. Phase 1：環境、專案骨架、品牌視覺、前後台 layout、所有頁面 route。先建立 mock design 但不要長期使用硬編資料；能啟動/編譯。
2. Phase 2：SQL schema、migrations、seed、auth/session、角色權限、註冊/登入/登出、player/admin 路由保護。
3. Phase 3：會員 dashboard、任務完成與領取、積分帳本、XP/等級、mock 會員卡、成就。重複領取測試。
4. Phase 4：商城、會員等級限制、VIP、模擬消費、積分兌換、收藏、庫存與交易一致性；所有功能與 DB 相連。
5. Phase 5：CRM KPI、會員列表/詳情、商品/訂單管理、分群、個人化推薦、行銷通知與券、報表；使用真實 demo DB 數據。
6. Phase 6：整合與 E2E、responsive、錯誤/空狀態、README、演示資料與腳本。此階段應有完整不依賴錢包的 mock MVP。
7. Phase 7：真實 NFT（第 10 節），先本機 EVM，後 Sepolia（若有必要資源與授權）。完成後再做鏈上模式 E2E；保留 offline demo fallback，明確標示 mode。
每階段結束時報告變更檔案、實際測試命令和結果、可驗收操作、未完成/阻礙。先執行 Phase 1，不要一次產生整個專案後才測試。

## 12. 驗收測試
- 新會員註冊與登入、重啟後資料仍在、錯誤密碼拒絕、重複 email 拒絕、登出後 session 無效。
- 未登入 API 401、PLAYER 直接訪問 admin API 403、讀取他人訂單/收藏失敗、前端改價格/積分/role 無效；管理員可查 CRM 資料。寫入保護及 session cookie 檢查。
- 400 XP 玩家今日登入領 100 -> 500 積分、白銀；重複/並行 claim 只加一次；跨台北日期可重新領每日任務；XP 不因兌換降低。
- 500 積分兌換 500 商品後扣款正確、庫存減 1、訂單與收藏各增加 1；餘額不足、重複持有、售罄、等級不足、並行購買被拒且無部分寫入。
- 模擬購買、折扣與 VIP 到期正確，積分不納入營收；replay idempotency 不重扣。VIP 折扣與券不疊加，券只用一次且有效期限正確。
- CRM 分群臨界日期與金額測試；KPI 根據 DB 訂單/活躍紀錄正確變化；通知只送 snapshot 對象，不重送；兌換券帶來的訂單可追蹤。
- 所有頁面、操作按鈕、手機/桌面、空資料/錯誤狀態；無未處理 console errors。至少一個完整玩家旅程及一個 admin 行銷旅程 E2E。可使用臨時測試 DB，不能清空使用者 DB。
- 鏈上：未授權 mint 失敗、重複 claim 失敗、轉移失敗、ownerOf/tokenURI 成功、錢包簽名 nonce 不能重放、失敗交易不標 confirmed、重啟 reconcile、沒有秘密出現在 client bundle、真實 tokenId/txHash 可核對。
- 最後提供實際 lint、typecheck、test、build 結果及尚未通過的項目。專案必須可重現地安裝、seed、啟動。

## 13. 上台報告腳本與交付
1. 首頁介紹 GameLink 的玩家流失問題與品牌定位（約 30 秒）。
2. 玩家登入，展示青銅會員卡（約 30 秒）。
3. 領取每日登入、升級白銀、完成冒險、兌換造型、收藏庫（約 90 秒）。
4. 模擬購買道具，展示訂單、積分與品牌收益（約 30 秒）。
5. 管理員登入，看即時 KPI、會員分群、發送回歸券（約 90 秒）。
6. 若完成真 NFT，展示錢包、鑄造及 ownerOf 或測試網交易（約 60 秒）。未完成則如實說明模擬的限制，不聲稱真上鏈。
7. 總結 CRM 目標：獲客、維繫、提升忠誠、個人化推薦、挽回流失、收入；目前展示為原型及虛構資料，效益需實際上線後驗證。
交付：完整原始碼、README、資料庫 migration/seed、測試結果、演示操作文件、若已完成之 NFT 合約與部署方式。

## 14. 官方參考文件
- Claude Code: https://code.claude.com/docs/en/overview
- Next.js: https://nextjs.org/docs
- OpenZeppelin ERC-721: https://docs.openzeppelin.com/contracts/5.x/erc721
- Ethereum 網路: https://ethereum.org/developers/docs/networks/
- Ethereum 開發網路: https://ethereum.org/developers/docs/development-networks/
