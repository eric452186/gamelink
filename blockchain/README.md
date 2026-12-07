# GameLink 區塊鏈工作區（`blockchain/`）

> **目前狀態**：已在本機 Hardhat 鏈實測編譯、測試（57 passing）、部署、鑄造與鏈上查詢。
> **2026-12-07 已部署到 Sepolia 測試網**，並以真實 MetaMask 完成會員卡鑄造與鏈上核對；合約地址、交易雜湊與 gas 實測見第 7 節。

本資料夾是 GameLink 期末專題第 10 節「真正 NFT 階段」的 Hardhat 2 工作區，包含兩份**不可轉讓（Soulbound）**的 ERC-721 合約：

| 合約 | 名稱 / 代號 | 用途 | 每個錢包上限 |
|---|---|---|---|
| `GameLinkMembership` | GameLink Membership / `GLMEM` | NFT 會員卡（只證明會員資格） | **1 張** |
| `GameLinkCollectibles` | GameLink Collectibles / `GLCOL` | 成就徽章、商品收藏 | 不限（每個資格一枚） |

本工作區與根目錄的 Next.js 專案**完全隔離**：有自己的 `package.json`、`node_modules` 與 `package-lock.json`。Next.js 後端只透過環境變數（合約地址、RPC）與 ethers human-readable ABI 呼叫合約，不需要 import 這裡的任何檔案。

---

## 1. 版本與環境

| 項目 | 版本 | 說明 |
|---|---|---|
| Hardhat | 2.30.0 | npm dist-tag `hh2`（Hardhat 2 系列） |
| @nomicfoundation/hardhat-toolbox | 6.1.2 | Hardhat 2 相容版（peer：`hardhat ^2.28.0`） |
| ethers | 6.17.0 | |
| @openzeppelin/contracts | 5.6.1 | ERC721、ERC721URIStorage、AccessControl |
| Solidity | 0.8.28 | `evmVersion: cancun`、optimizer 200 runs；OZ 5.6.1 最高需要 `^0.8.24` |
| TypeScript | 5.9.3 | ts-node 10.9.2 無法使用 TypeScript 7（原生版），故固定 5.x |
| chai | 4.5.0 | toolbox 6 需要 chai 4 |

- **Node.js**：Hardhat 2.30 官方支援 Node 22、24。本機以 **Node 26.13.0（macOS arm64）實測可正常執行，且不會出現不支援警告**（Hardhat 對較新的偶數版本不警告）。建議使用 Node 22 / 24 / 26。
- 所有套件在 `package.json` 以**精確版本**鎖定，並提交 `package-lock.json`；`.npmrc` 設定 `save-exact=true`。
- 第一次 `npm run compile` 會從 `binaries.soliditylang.org` 下載 solc 0.8.28（需要網路一次）。

## 2. 目錄結構

```
blockchain/
├── contracts/
│   ├── GameLinkSoulbound721.sol        # 抽象共用基底：mint、claimId、Soulbound、ERC-5192
│   ├── GameLinkMembership.sol          # 會員卡 GLMEM：每個錢包最多一張
│   ├── GameLinkCollectibles.sol        # 徽章 / 收藏 GLCOL：不限張數
│   ├── interfaces/IERC5192.sol         # EIP-5192 介面（OpenZeppelin 未提供）
│   └── test/ClaimObserverReceiver.sol  # 僅供測試的 IERC721Receiver（不會被部署）
├── test/GameLinkSoulbound.test.ts      # 合約測試（mocha + chai + loadFixture）
├── scripts/deploy.ts                   # 部署兩份合約、輸出 JSON 與 .env.local 範本
├── scripts/check-owner.ts              # 上台展示：查詢 ownerOf / tokenURI / locked / claimIdOf
├── hardhat.config.ts
├── .env.example                        # 只提供範例，真正的 .env 不提交
└── deployments/                        # 部署後自動產生（localhost.json、hardhat.json 不提交）
```

## 3. 快速開始

```bash
cd blockchain
npm install
npm run compile
npm test
npm run typecheck   # 選用：TypeScript 型別檢查（config、tests、scripts）
```

---

## 4. 合約設計

### 4.1 共用基底 `GameLinkSoulbound721`

兩份合約繼承同一個抽象基底，ERC-721 本體完全使用 OpenZeppelin（`ERC721` + `ERC721URIStorage` + `AccessControl`），**沒有手寫 ERC-721**。差異只有名稱、代號，以及會員卡的「每錢包一張」檢查（透過 `_validateRecipient` hook 覆寫）。

### 4.2 不可轉讓（Soulbound）

- 覆寫 OpenZeppelin 的 `_update`（所有 mint / transfer / burn 都會經過）：**代幣已存在就 revert `SoulboundTokenNonTransferable(tokenId)`**，只允許從零地址鑄造。
- 因此 `transferFrom`、`safeTransferFrom(address,address,uint256)`、`safeTransferFrom(address,address,uint256,bytes)` 不論由誰呼叫（擁有者、admin、minter 皆同）都會失敗。（`transferFrom` 的收件地址若是零地址，OpenZeppelin 會先回 `ERC721InvalidReceiver(0x0)`，同樣無法轉移。）
- `approve`、`setApprovalForAll` 一律 revert `ApprovalsDisabled()`；`getApproved` 永遠回傳零地址、`isApprovedForAll` 永遠是 `false`。
- 收藏品合約同樣鎖定轉讓，避免外部轉移造成鏈上持有者與 CRM 權益不一致（未來若要開放轉讓，需要額外的所有權同步設計）。

### 4.3 角色（AccessControl）

| 角色 | 預設持有者 | 權限 |
|---|---|---|
| `DEFAULT_ADMIN_ROLE`（`0x00…00`） | 部署者 | `grantRole` / `revokeRole`（含 `MINTER_ROLE`） |
| `MINTER_ROLE`（`keccak256("MINTER_ROLE")`） | 部署時指定的 minter | 唯一可以 `mint` 的角色 |

- `constructor(address admin, address minter)`：任一為零地址即 revert `ZeroAddress()`。
- admin 預設**沒有** `MINTER_ROLE`（職責分離）；minter 也不能授予角色。
- 若 minter 私鑰外洩：admin 以 `revokeRole(MINTER_ROLE, 舊地址)` 撤銷，再 `grantRole` 給新的 minter。
- 讓另一台電腦用自己的 minter（不共用私鑰）：`npm run minter:grant:sepolia`；不再需要時 `npm run minter:revoke:sepolia`（見 7.3）。

### 4.4 claimId（資格 ID）

- `mint` 必須帶入後端產生的 `bytes32 claimId`，**不可含 email、姓名等個資**，也不要用 email 的雜湊（可被字典攻擊反推）。
- 建議：建立資產資格（assets）時就以 `crypto.randomBytes(32)` 產生 claimId 存進資料庫（UNIQUE），**之後每次重試都沿用同一個值**，鏈上就能擋下重複發放。
- 規則：不可為 `bytes32(0)`（`InvalidClaimId()`）；同一份合約內只能鑄造一次（`ClaimAlreadyUsed(claimId, tokenId)`，會附上既有 tokenId）。唯一性以「單一合約」為範圍，但後端仍應讓每個資產有自己的 claimId。
- 核對（reconcile）：`tokenIdForClaim(claimId)` 回傳 `0` 代表尚未鑄造；`claimIdOf(tokenId)` 反查；`ClaimMinted(claimId, to, tokenId)` 三個欄位都是 indexed，可直接以 claimId 過濾事件。

### 4.5 鑄造流程（checks-effects-interactions）

`mint(bytes32 claimId, address to, string uri)` 依序：

1. **檢查**：`InvalidClaimId` → 收件地址非零（`ERC721InvalidReceiver`）→ `EmptyTokenURI` → `ClaimAlreadyUsed` →（會員卡）`MembershipAlreadyOwned`。
2. **寫入**：`tokenId = ++_lastTokenId`，記錄 claimId ↔ tokenId。
3. **外部互動**：`_safeMint`（收件者若是合約，會呼叫其 `onERC721Received`；未實作則 revert）。因為 claimId 對應已先寫入，回呼期間即使重入也無法重複使用同一 claimId（測試已驗證）。
4. 設定 tokenURI，並發出事件。

每次鑄造會發出：`Transfer(0x0, to, tokenId)`、`MetadataUpdate(tokenId)`（ERC-4906）、`Locked(tokenId)`（ERC-5192）、`ClaimMinted(claimId, to, tokenId)`。tokenId **從 1 開始**遞增，`totalMinted()` 為累計鑄造數。

### 4.6 為什麼沒有 burn

- 規格預設不提供使用者 burn；若允許 burn 就必須另外定義 CRM 如何處理。本專題選擇**完全不提供 burn**：沒有任何 burn 函式，且 `_update` 也擋下內部銷毀。
- 資格撤銷（例如客服判定異常）在 CRM 資料庫處理即可；鏈上代幣保留為歷史證明。
- 附帶好處：沒有 burn，tokenId `1..totalMinted()` 必定全部存在，核對更簡單。

### 4.7 ERC-5192 合規說明

本合約完整實作 [EIP-5192](https://eips.ethereum.org/EIPS/eip-5192)，因此可以宣稱符合 ERC-5192：

| EIP-5192 要求 | 實作 |
|---|---|
| 代幣鑄造即鎖定時發出 `Locked(tokenId)` | 每次 `mint` 都發出 `Locked` |
| `locked(tokenId)` 回傳鎖定狀態 | 已存在代幣永遠回傳 `true` |
| 查詢不存在（歸屬零地址）的代幣必須 throw | revert `ERC721NonexistentToken(tokenId)` |
| `supportsInterface(0xb45a3c0e)` 回傳 `true` | 已實作（`type(IERC5192).interfaceId`） |
| 鎖定時所有 ERC-721 轉移函式必須 throw | `transferFrom` 與兩個 `safeTransferFrom` 皆 revert |

`Unlocked` 事件屬於標準介面宣告的一部分，會出現在 ABI 中，但本合約**永遠不會**發出（代幣不會解鎖）。

### 4.8 會員卡每個錢包一張

- `GameLinkMembership` 在鑄造前檢查 `balanceOf(to) > 0` → revert `MembershipAlreadyOwned(wallet)`。由於代幣不可轉移，這個檢查足以維持「一錢包一張」。
- 檢查順序中 `ClaimAlreadyUsed` 先於 `MembershipAlreadyOwned`：以相同 claimId 重試時會得到 `ClaimAlreadyUsed`（代表「已經完成」），方便後端做冪等核對。
- 會員卡只證明會員資格；會員等級、積分、VIP 等權益一律以 CRM 資料庫為準，不寫上鏈。

### 4.9 tokenURI 與 metadata

- tokenURI 在鑄造時設定，**之後無法修改**（合約沒有 setter），因此 metadata 不要放會員等級等會變動的資料，也不要放任何 CRM 個資。
- Sepolia 展示請使用公開可存取的 IPFS 或 HTTPS URI；本機開發可用 `http://localhost:3000/...`，但只有自己的電腦看得到。

### 4.10 ERC-165 介面支援

| 介面 | interfaceId | `supportsInterface` |
|---|---|---|
| ERC-165 | `0x01ffc9a7` | true |
| ERC-721 | `0x80ac58cd` | true |
| ERC-721 Metadata | `0x5b5e139f` | true |
| AccessControl | `0x7965db0b` | true |
| ERC-4906（MetadataUpdate，來自 ERC721URIStorage） | `0x49064906` | true |
| ERC-5192 | `0xb45a3c0e` | true |
| ERC-721 Enumerable（未實作） | `0x780e9d63` | false |
| 無效 ID | `0xffffffff` | false |

---

## 5. Next.js 後端串接重點

部署腳本會印出可貼到 Next.js `.env.local` 的設定（`NFT_MODE`、`CHAIN_ID`、`RPC_URL`、`MEMBERSHIP_CONTRACT_ADDRESS`、`COLLECTIBLES_CONTRACT_ADDRESS`），另需自行填入伺服器端的 `MINTER_PRIVATE_KEY`。

ethers v6 human-readable ABI（測試會檢查編譯後 ABI 與此清單完全相容）：

```ts
const GAMELINK_NFT_ABI = [
  "function MINTER_ROLE() view returns (bytes32)",
  "function mint(bytes32 claimId, address to, string uri) returns (uint256 tokenId)",
  "function tokenIdForClaim(bytes32 claimId) view returns (uint256)",
  "function claimIdOf(uint256 tokenId) view returns (bytes32)",
  "function locked(uint256 tokenId) view returns (bool)",
  "function totalMinted() view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function balanceOf(address owner) view returns (uint256)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function supportsInterface(bytes4 interfaceId) view returns (bool)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "event ClaimMinted(bytes32 indexed claimId, address indexed to, uint256 indexed tokenId)",
  "event Locked(uint256 tokenId)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  "error ZeroAddress()",
  "error InvalidClaimId()",
  "error EmptyTokenURI()",
  "error ClaimAlreadyUsed(bytes32 claimId, uint256 tokenId)",
  "error SoulboundTokenNonTransferable(uint256 tokenId)",
  "error ApprovalsDisabled()",
  "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721InvalidReceiver(address receiver)",
  "error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)",
];
// 會員卡合約另外加上：
const MEMBERSHIP_EXTRA_ABI = ["error MembershipAlreadyOwned(address wallet)"];
```

實測過的串接細節：

- **解讀 revert 原因**：`contract.mint.staticCall(...)` 失敗時，ethers 會把錯誤解析在 `error.revert`（例如 `ClaimAlreadyUsed`）。直接送交易（`contract.mint(...)`）在 estimateGas 階段失敗時，`error.code === "CALL_EXCEPTION"`，原始資料在 `error.data`，需以 `contract.interface.parseError(error.data)` 解析（`error.revert` 不會自動填入）。建議送交易前先做一次 `staticCall` 預檢。
- **核對**：以 `tokenIdForClaim(claimId)` 判斷是否已鑄造（非 0 即已鑄造），再用 `ownerOf(tokenId)` 確認收件錢包；或以 `ClaimMinted(claimId)` 事件過濾（`fromBlock` 可用部署 JSON 的 `blockNumber`）。只有在交易收據 `status === 1`、事件來自正確合約地址且 `ownerOf` 相符時，才標記 CONFIRMED。
- tokenId 是 `bigint`，存資料庫時請轉成字串（TEXT）。
- minter 交易請用單一序列化 worker 或鎖，避免 nonce 衝突。

---

## 6. 本機流程（建議的展示方式）

1. **終端機 1**：啟動本機鏈（保持開啟）
   ```bash
   cd blockchain
   npm run node        # http://127.0.0.1:8545，chainId 31337
   ```
   畫面會列出 20 個預設帳戶與私鑰——**這些私鑰全世界公開，只能在本機鏈使用**。
2. **終端機 2**：部署
   ```bash
   cd blockchain
   npm run deploy:local
   ```
   - admin = Account #0（部署者），minter = Account #1（可用 `MINTER_ADDRESS` 改成其他地址）。
   - 部署結果寫入 `deployments/localhost.json`（不提交 Git），內容：`network`、`chainId`、`membershipAddress`、`collectiblesAddress`、`admin`、`minter`、`deployedAt`、`blockNumber`，以及兩筆部署交易雜湊。
3. 把終端機印出的區塊貼到**根目錄 Next.js 專案的 `.env.local`**：
   ```
   NFT_MODE=chain
   CHAIN_ID=31337
   RPC_URL=http://127.0.0.1:8545
   MEMBERSHIP_CONTRACT_ADDRESS=0x...
   COLLECTIBLES_CONTRACT_ADDRESS=0x...
   ```
   並把終端機 1 中 **Account #1 的 Private Key** 填入 `MINTER_PRIVATE_KEY`（只放伺服器端 `.env.local`，不可加 `NEXT_PUBLIC_`）。
4. 啟動 Next.js，由網站完成錢包綁定與鑄造。
5. 上台查證某一枚 NFT（以會員卡 tokenId 1 為例）：
   ```bash
   CONTRACT=<MEMBERSHIP_CONTRACT_ADDRESS> TOKEN_ID=1 npm run check:owner
   ```
   會印出 `ownerOf`、`tokenURI`、`locked`、`claimIdOf` 與 `tokenIdForClaim` 一致性檢查；本機鏈沒有區塊瀏覽器，因此不提供連結。
6. **MetaMask（選用）**：建議用獨立的瀏覽器設定檔與測試專用錢包。新增網路：RPC `http://127.0.0.1:8545`、Chain ID `31337`、貨幣符號 `ETH`；可匯入 Hardhat 測試帳戶（例如 Account #2）當玩家錢包——僅限本機，絕不可匯入主錢包設定檔或轉入真實資產。

**重新啟動 `npm run node` 會清空整條本機鏈**：需要重新 `npm run deploy:local`（全新節點上的第一次部署通常會得到相同地址，但先前鑄造的代幣都已不存在），資料庫中舊的鏈上紀錄也需要重新核對或重置；MetaMask 可能需要「清除活動與 nonce 資料」。

**Windows（PowerShell）設定環境變數**：
```powershell
$env:CONTRACT="0x..."; $env:TOKEN_ID="1"; npm run check:owner
$env:LOCAL_RPC_URL="http://127.0.0.1:8546"; npm run deploy:local
```

---

## 7. Sepolia 部署（2026-12-07 已執行）

> 全程只使用**專為本專題建立的測試錢包**；不要使用主錢包、不要輸入或分享任何助記詞，也不要把私鑰交給任何人或任何網站。私鑰只放在已列入 .gitignore、權限 600 的設定檔中。

### 7.1 部署結果

| 項目 | 值 |
|---|---|
| 網路 | Sepolia（chainId 11155111）；RPC `https://ethereum-sepolia-rpc.publicnode.com`（公開、不需 API key） |
| `GameLinkMembership` | `0xbdF6E144E4FC4FF7b7880A884587406034C1ed2a`；部署交易 `0x408ba04b9d9b61630985b447d7044983cb57ae3840b3781ac9ba3523331a8d8e`（區塊 12288043，gasUsed 10,157,908） |
| `GameLinkCollectibles` | `0xF870e64aa469162D1c333ee8D26FbbD6C6e50B67`；部署交易 `0xc6f39d46102d4b29764d81ad5862ca5780359b41af40a31e47c067c3e95ac227`（區塊 12288044，gasUsed 10,063,596） |
| admin（`DEFAULT_ADMIN_ROLE`） | `0xf0c7328669b16d885A3087b672d46192F4704746` |
| minter（`MINTER_ROLE`） | `0xc7F5e393a2B8aE587fa04d9cCCeEd91295d34B1F` |
| 第二個 minter（另一台電腦用；2026-12-07 21:08 以 `minter:grant:sepolia` 授權，見 7.3） | `0x93c5e894d3f42E98b2ae0A1652238ABfb823Dc56`；授權交易：會員卡 `0x94ad972dabb2372fca80cfbbd99982898c6b1454edf33037a8b81d678eefbbf4`（區塊 12288863）、收藏品 `0x6cbab3fe36d313956af2596eb64602537271653f9b6401c34acdad727513c5dd`（區塊 12288864） |
| 部署紀錄 | `deployments/sepolia.json`（地址是公開資訊，可以提交） |
| 實測鑄造 | 會員卡 token #1 → `0xB0c9CDAF2A7B75dD1C7Ac4118C34d0B3fCA7e737`；交易 `0x863d3efe69e9d37546a93e27683a47f01a5f374d7456676ee412cbbe9af4af64`（區塊 12288071，gasUsed 1,022,913）。`check:owner:sepolia`：`ownerOf` 正確、`locked`＝true、`tokenIdForClaim` 與 tokenId 一致 |
| 費用 | 兩份合約部署合計約 0.0000001 Sepolia ETH；一次鑄造約 0.000000004 Sepolia ETH（當時費率約 0.000004～0.000005 gwei） |

**gas 實測：Sepolia 與本機 Hardhat 不同。** Sepolia 現行的 gas 計價（當時區塊 gas 上限 2 億）讓新增合約程式碼與新增儲存的成本高很多，Hardhat 2.30 的本機鏈沒有這些規則：

| | 本機 Hardhat | Sepolia | 約略倍數 |
|---|---|---|---|
| 部署 `GameLinkMembership` | 1,489,196（估計） | 10,157,908 | 6.8× |
| 部署 `GameLinkCollectibles` | 1,476,026（估計） | 10,063,596 | 6.8× |
| 鑄造會員卡 | 214,170 | 1,022,913 | 4.8× |

單筆交易仍低於單筆 gas 上限 16,777,216；因為費率很低，實際費用依然極少。`sepolia:preflight` 與根目錄 `nft:check-chain` 估算鑄造費用時已改用 1,100,000 gas。費率會變動，部署前請以 `npm run sepolia:preflight` 的估算為準。

### 7.2 部署步驟（實際操作順序）

1. 在 MetaMask 建立兩個測試帳戶：部署者（admin）與 minter。兩者必須不同（職責分離），所屬的助記詞也不能有任何真實資產。
2. `blockchain/.env`（已列入 .gitignore；參考 `.env.example`）：
   ```
   SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
   SEPOLIA_DEPLOYER_PRIVATE_KEY=<部署者測試錢包私鑰，可含或不含 0x>
   SEPOLIA_MINTER_ADDRESS=<minter 測試錢包的地址，不是私鑰>
   ```
   兩個 `SEPOLIA_RPC_URL`、`SEPOLIA_DEPLOYER_PRIVATE_KEY` 都設定且格式正確時，`hardhat.config.ts` 才會加入 `sepolia` 網路。根目錄 `.env.sepolia.local` 的 `MINTER_PRIVATE_KEY` 填**同一個** minter 的私鑰（網站伺服器用它支付鑄造 gas）。
3. 取得 Sepolia 測試 ETH：可用水龍頭（例如 [Google Cloud Web3 faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia)），或由自己既有的測試錢包轉入。本次 Google 水龍頭沒有到帳，改由玩家測試錢包各轉 0.05 Sepolia ETH 給部署者與 minter。
4. 部署前檢查：`npm run sepolia:preflight`（唯讀，只顯示地址、餘額與預估費用；也會確認 `.env.sepolia.local` 的 minter 私鑰對應同一個地址），全部 ✔ 才繼續。
5. 部署：
   ```bash
   npm run compile && npm test
   npm run deploy:sepolia
   ```
   部署腳本的保護：chainId 不是 31337／11155111 就拒絕；部署者或 minter 是 Hardhat 公開帳戶（20 組）就拒絕；部署者餘額為 0 就停止；沒有設定 minter 地址時改用部署者並顯示警告。
6. 把 `deployments/sepolia.json` 的兩個合約地址與 `blockNumber` 填入根目錄的 `.env.sepolia.local`（`MEMBERSHIP_CONTRACT_ADDRESS`、`COLLECTIBLES_CONTRACT_ADDRESS`、`NFT_FROM_BLOCK`），再執行 `npm run nft:check-chain -- --env .env.sepolia.local`。
7. metadata 放到公開的 HTTPS 位置（本專題用 GitHub Pages：`https://eric452186.github.io/gamelink-nft-metadata`），設為 `NFT_METADATA_BASE_URL`。
8. 網站切換到 Sepolia（`cp .env.sepolia.local .env.local`、重置資料庫、重新啟動），玩家綁定錢包並鑄造（根目錄 README 8.3）。
9. 查證：
   ```bash
   CONTRACT=0xbdF6E144E4FC4FF7b7880A884587406034C1ed2a TOKEN_ID=1 npm run check:owner:sepolia
   ```
   會額外印出 `https://sepolia.etherscan.io/nft/<合約>/<tokenId>` 連結。
10. （未做）Etherscan 原始碼驗證：toolbox 已內含 `hardhat-verify`，但需另外設定 Etherscan API key；本專題**未設定、未實測**此步驟。

### 7.3 讓另一台電腦用自己的 minter（授予／撤銷 `MINTER_ROLE`）

多台電腦都要在 Sepolia 鑄造時，不要共用同一把 minter 私鑰：

- 私鑰交出去就收不回來。
- 同一個 minter 從兩台電腦同時送交易，會搶同一個 nonce。網站的 `runMintExclusive()` 只能讓同一台電腦內的鑄造排隊。

所以改成每台電腦各用一個 minter 測試錢包，再由 admin 授權：

1. 對方在 MetaMask 建立一個只當 minter 用的新測試帳戶（所屬錢包不可以有真實資產），只把**地址**傳過來。
2. 在 admin 這台（有 `blockchain/.env`）先預覽，再加 `CONFIRM=yes` 送出：
   ```bash
   MINTER=0x對方的地址 npm run minter:grant:sepolia
   MINTER=0x對方的地址 CONFIRM=yes npm run minter:grant:sepolia
   ```
   兩份合約各送一筆 `grantRole`，送出後再用 `hasRole` 核對一次。
3. 轉一點 Sepolia ETH 給新 minter 支付鑄造 gas。一次鑄造目前不到 0.0000001 ETH，給 0.01 就夠用很久。
4. 對方在自己的 `.env.local` 填根目錄 README 8.3 的設定，`MINTER_PRIVATE_KEY` 填他自己那個 minter 帳戶的私鑰（只留在他的電腦）。再執行 `npm run nft:check-chain`，確認出現「minter 有 MINTER_ROLE」。
5. 不再需要時撤銷：`MINTER=0x對方的地址 CONFIRM=yes npm run minter:revoke:sepolia`。

腳本（`scripts/lib/minter-role.ts`）的保護：

- 沒加 `CONFIRM=yes` 時只預覽（目前角色、要送幾筆交易、預估費用），不送交易。
- 只接受 chainId 31337／11155111。合約地址讀 `deployments/<network>.json`，並核對 chainId。
- `MINTER` 不是有效地址就停止，而且不把輸入印出來。看起來像私鑰（64 個十六進位字元）時，會特別提醒並停止。
- 拒絕把 admin 自己設為 minter（職責分離）。非本機網路拒絕授權給 Hardhat 公開帳戶。
- 撤銷部署紀錄裡的主要 minter 時，必須另外加 `ALLOW_PRIMARY=yes`，避免誤撤自己網站正在用的 minter。
- 送出前確認執行者在兩份合約都有 `DEFAULT_ADMIN_ROLE`，而且餘額夠付 gas。

本機實測（2026-12-07，臨時 Hardhat 節點）：

- 4 項防呆都正確停止；預覽沒有送出交易。
- 授權後，帳戶 #5 在兩份合約都實際鑄造成功（會員卡 token #2、收藏品 token #1）。
- 重複授權時顯示不需要變更；撤銷主要 minter 被擋下。
- 撤銷 #5 後再鑄造，被合約以 `AccessControlUnauthorizedAccount` 拒絕。

---

## 8. 安全注意事項

- **Hardhat 預設帳戶（`npm run node` 印出的 20 組私鑰）是全世界公開的測試金鑰**，任何人都能拿走轉入這些地址的資產。只能用在本機鏈（chainId 31337），絕不可用在 Sepolia、主網或任何有真實資產的網路；部署腳本在非本機網路遇到前 3 個預設帳戶會直接拒絕。
- 不提交任何秘密：`.gitignore` 已排除 `.env`、`.env.*`（保留 `.env.example`）；Next.js 的 `.env.local` 也不可提交。
- `MINTER_PRIVATE_KEY` 只能存在 Next.js 伺服器端環境變數：不可使用 `NEXT_PUBLIC_` 前綴、不可出現在前端 bundle 或 log。
- admin 與 minter 分開；minter 外洩時由 admin 撤銷角色。多台電腦各用自己的 minter，不共用私鑰（見 7.3）。
- 永遠不要向玩家索取私鑰或助記詞；綁定錢包只用 nonce 簽名驗證。
- 鏈上不放個資：claimId 為隨機值，metadata 不含 email、登入、消費、積分等 CRM 資料。
- 不使用主網：部署腳本只允許 chainId 31337 與 11155111。本專題的鏈上資產沒有任何兌現功能。
- 真實上線的金鑰管理（KMS、多簽等）不在本期末專題範圍內。

## 9. 測試涵蓋範圍

`npm test` 實測結果：**57 passing**。兩份合約各自執行共用測試，另有會員卡 / 收藏品專屬測試：

- 部署：name / symbol、`MINTER_ROLE` 值、admin / minter 角色分配與互不重疊、建構子零地址 revert。
- 鑄造：ownerOf / tokenURI / balanceOf / tokenIdForClaim / claimIdOf / locked / totalMinted、tokenId 從 1 開始、`mint` 回傳值；`ClaimMinted`、`Locked`、`Transfer`、`MetadataUpdate` 事件參數，且不發出 `Unlocked`。
- 拒絕：未授權鑄造（含 admin）、重複 claimId（同一 / 不同收件人）、claimId 為 0、空 tokenURI、零地址收件者、未實作 IERC721Receiver 的合約收件者。
- 重入：claimId 對應在 `onERC721Received` 回呼前已寫入，回呼中以同一 claimId 重入鑄造會失敗。
- 不可轉讓：擁有者呼叫 `transferFrom` 與兩個 `safeTransferFrom` 多載皆 revert；admin / minter / 其他帳戶也一樣；`approve`、`setApprovalForAll` revert；合約沒有 burn 函式。
- 不存在的 token：`locked`、`claimIdOf`、`ownerOf`、`tokenURI` revert `ERC721NonexistentToken`。
- `supportsInterface`：上表所有 ID（含 `0xffffffff` 為 false）。
- 角色管理：admin 授予 / 撤銷 `MINTER_ROLE`，被撤銷的 minter 無法再鑄造；非 admin 無法授予或撤銷。
- ABI 相容性：編譯後 ABI 與第 5 節後端 human-readable ABI 完全相容。
- 會員卡：同錢包第二張 revert `MembershipAlreadyOwned`、不同錢包各一張；收藏品：同錢包多枚；兩份合約 claimId 與 tokenId 計數彼此獨立。

需要 gas 報表時：`REPORT_GAS=true npm test`。

## 10. npm scripts

| 指令 | 說明 |
|---|---|
| `npm run compile` | 編譯合約並產生 TypeChain 型別 |
| `npm test` | 執行合約測試 |
| `npm run typecheck` | 編譯後以 `tsc --noEmit` 檢查 TypeScript 型別 |
| `npm run node` | 啟動本機 Hardhat 節點 `127.0.0.1:8545`（chainId 31337） |
| `npm run deploy:local` | 部署到 `localhost` 網路 |
| `npm run sepolia:preflight` | Sepolia 部署前檢查（唯讀，不送交易、不顯示私鑰）：chainId、部署者／minter 地址與職責分離、`.env.sepolia.local` 的 minter 私鑰是否對應同一地址、預估部署費用與餘額 |
| `npm run deploy:sepolia` | 部署到 Sepolia（需先設定 `.env`） |
| `npm run check:owner` | 以 `CONTRACT`、`TOKEN_ID` 查詢鏈上資料（`localhost`） |
| `npm run check:owner:sepolia` | 同上，查詢 Sepolia，並印出 Etherscan NFT 連結 |
| `npm run minter:grant:sepolia` | 授予 `MINTER` 指定的地址 `MINTER_ROLE`（兩份合約）；沒加 `CONFIRM=yes` 只預覽（見 7.3） |
| `npm run minter:revoke:sepolia` | 撤銷 `MINTER_ROLE`；撤銷主要 minter 另外需要 `ALLOW_PRIMARY=yes` |
| `npm run minter:grant:local`、`npm run minter:revoke:local` | 同上，對本機節點 |
| `npm run clean` | 清除 `artifacts`、`cache` 與 TypeChain 產物 |

## 11. 環境變數

| 變數 | 用途 | 預設 |
|---|---|---|
| `LOCAL_RPC_URL` | `localhost` 網路的 RPC | `http://127.0.0.1:8545` |
| `MINTER_ADDRESS` | 部署時授予 `MINTER_ROLE` 的地址（任何網路；優先於下一項） | 本機：Account #1；Sepolia：見下一項 |
| `SEPOLIA_MINTER_ADDRESS` | 只在非本機網路使用的 minter 地址（不是私鑰） | 未設定時改用部署者並顯示警告 |
| `DEPLOYMENTS_FILE` | 部署結果 JSON 路徑（`minter:*` 也從這裡讀合約地址） | `deployments/<network>.json` |
| `MINTER` | `minter:grant`／`minter:revoke` 的對象地址（不是私鑰） | 無（必填） |
| `CONFIRM` | 設為 `yes` 才會真的送出授權／撤銷交易 | 只預覽 |
| `ALLOW_PRIMARY` | 撤銷部署紀錄裡的主要 minter 時必須設為 `yes` | 拒絕撤銷 |
| `SEPOLIA_RPC_URL` | Sepolia RPC（與下一項同時設定才啟用） | 無 |
| `SEPOLIA_DEPLOYER_PRIVATE_KEY` | Sepolia 部署者「測試錢包」私鑰 | 無 |
| `CONTRACT`、`TOKEN_ID` | `check-owner` 查詢對象 | 無 |
| `REPORT_GAS` | 設為 `true` 時輸出 gas 報表 | 關閉 |

可寫在 `blockchain/.env`（參考 `.env.example`），命令列設定的值優先。

## 12. 疑難排解

| 狀況 | 處理方式 |
|---|---|
| `HH100: Network sepolia doesn't exist` | 尚未同時設定 `SEPOLIA_RPC_URL` 與 `SEPOLIA_DEPLOYER_PRIVATE_KEY` |
| `HH108: Cannot connect to the network localhost` | 先在另一個終端機執行 `npm run node`，或確認 `LOCAL_RPC_URL` |
| `HH101`（chainId 不符） | `LOCAL_RPC_URL` 指向的不是 Hardhat 本機鏈（chainId 31337） |
| 8545 連接埠被占用 | `npx hardhat node --port 8546`，並設定 `LOCAL_RPC_URL=http://127.0.0.1:8546` |
| `check:owner` 顯示「沒有合約程式碼」 | 本機節點重啟過，請重新部署並更新地址 |
| MetaMask 交易 nonce 錯誤 | 節點重啟後在 MetaMask「清除活動與 nonce 資料」 |
| npm 11 顯示 `install-scripts` 警告（keccak、secp256k1） | 可忽略：這兩個套件會載入隨附的預建二進位檔；編譯、測試與節點皆已實測正常 |
| `npm audit` 回報弱點 | 皆位於 Hardhat 2 開發工具鏈的相依套件；`npm audit --omit=dev` 為 0。請勿執行 `npm audit fix --force`（會強制更換為不相容版本） |

> 給根目錄 Next.js 專案：請在根目錄的 `tsconfig.json`（`exclude`）與 ESLint 設定中排除 `blockchain/`，避免 Next.js 的型別檢查與 lint 掃到 Hardhat 檔案。

授權：合約與 `package.json` 目前標示 `UNLICENSED`（保留所有權利）；若要開源，請自行更換 SPDX 標頭與 `license` 欄位。
