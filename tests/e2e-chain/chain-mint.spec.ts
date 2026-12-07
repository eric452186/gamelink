import fs from "node:fs";
import type { Page } from "@playwright/test";
import { Contract, JsonRpcProvider, Network, Wallet, getBytes, type HDNodeWallet } from "ethers";
import { DEMO, expect, expectNoPageOverflow, login, test } from "../e2e/fixtures";
import { CHAIN_E2E_INFO_FILE, type ChainE2EInfo } from "./paths";

/**
 * 鏈上模式完整旅程：註冊 → 以錢包簽名綁定 → 鑄造會員卡 → 鏈上核對畫面 → 測試程序直接向節點核對 ownerOf／tokenURI／收據
 * → 管理員後台核對。瀏覽器錢包是注入的 EIP-1193 測試物件，由測試程序用隨機產生的錢包簽名。
 */

function readInfo(): ChainE2EInfo {
  return JSON.parse(fs.readFileSync(CHAIN_E2E_INFO_FILE, "utf8")) as ChainE2EInfo;
}

/** 注入只支援連線、查 chainId 與 personal_sign 的測試錢包（不會送交易、沒有私鑰進到頁面）。 */
async function injectTestWallet(page: Page, wallet: HDNodeWallet): Promise<void> {
  await page.exposeFunction("__gamelinkTestSign", (hexMessage: string) => wallet.signMessage(getBytes(hexMessage)));
  await page.addInitScript(
    ({ address }) => {
      const w = window as unknown as { ethereum?: unknown; __gamelinkTestSign: (hex: string) => Promise<string> };
      w.ethereum = {
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          switch (method) {
            case "eth_requestAccounts":
            case "eth_accounts":
              return [address];
            case "eth_chainId":
              return "0x7a69";
            case "personal_sign":
              return w.__gamelinkTestSign(String(params?.[0]));
            default:
              throw Object.assign(new Error(`測試錢包不支援 ${method}`), { code: 4200 });
          }
        },
        on: () => undefined,
        removeListener: () => undefined,
      };
    },
    { address: wallet.address.toLowerCase() },
  );
}

test("鏈上模式：綁定錢包 → 鑄造會員卡 → 鏈上核對（含直接查詢節點）→ 後台核對", async ({ page, browser }) => {
  const info = readInfo();
  const wallet = Wallet.createRandom();
  const email = `e2e-chain-${Date.now()}@example.test`;
  await injectTestWallet(page, wallet);

  await page.goto("/register");
  await page.locator("#displayName").fill("E2E 鏈上玩家");
  await page.locator("#reg-email").fill(email);
  await page.locator("#reg-password").fill("E2eChain2026");
  await page.getByRole("button", { name: /註冊並領取免費會員卡/ }).click();
  await page.waitForURL(/\/dashboard/);
  await expect(page.getByText("鏈上模式：本機 Hardhat（chain ID 31337）").first()).toBeVisible();

  // 1. 尚未綁定錢包：收藏庫提示先綁定
  await page.goto("/collection");
  const card = page.getByTestId("asset-MEMBERSHIP_CARD");
  await expect(card.getByText("待鑄造（已具資格）")).toBeVisible();
  await expect(card.getByRole("link", { name: "先綁定錢包" })).toBeVisible();

  // 2. 個人資料：連接錢包並簽名綁定
  await card.getByRole("link", { name: "先綁定錢包" }).click();
  await page.waitForURL(/\/profile/);
  await page.getByTestId("bind-wallet").click();
  await expect(page.getByText(`已綁定 ${wallet.address.toLowerCase()}`)).toBeVisible();
  await expect(page.getByTestId("bound-wallet")).toHaveText(wallet.address.toLowerCase());

  // 3. 收藏庫：鑄造（伺服器送交易並核對收據、事件與 ownerOf）
  await page.goto("/collection");
  await card.getByRole("button", { name: "鑄造 NFT" }).click();
  await expect(card.getByText(/鑄造成功：Token #\d+/)).toBeVisible({ timeout: 45_000 });
  await expect(card.getByText("已上鏈確認")).toBeVisible();
  await expectNoPageOverflow(page);

  // 4. 鏈上核對畫面：7 項檢查全部通過
  await card.getByRole("link", { name: "查看鏈上核對" }).click();
  await page.waitForURL(/\/collection\/\d+$/);
  await expect(page.getByText("鏈上核對一致")).toBeVisible();
  for (const key of ["chain", "code", "claim", "owner", "uri", "locked", "receipt"]) {
    await expect(page.getByTestId(`check-${key}`)).toHaveAttribute("data-state", "pass");
  }
  await expectNoPageOverflow(page);
  const tokenId = (await page.getByTestId("inspection-token").textContent())!.replace("#", "").trim();
  const txHash = (await page.getByTestId("inspection-tx").textContent())!.trim();
  expect(tokenId).toMatch(/^\d+$/);
  expect(txHash).toMatch(/^0x[0-9a-f]{64}$/);

  // 5. 不經過網站，直接向本機節點核對
  const provider = new JsonRpcProvider(info.rpcUrl, Network.from(info.chainId), { staticNetwork: true });
  try {
    const nft = new Contract(info.membership, ["function ownerOf(uint256) view returns (address)", "function tokenURI(uint256) view returns (string)"], provider);
    expect(String(await nft.ownerOf(tokenId)).toLowerCase()).toBe(wallet.address.toLowerCase());
    const uri = String(await nft.tokenURI(tokenId));
    expect(uri).toBe(`${info.origin}/api/nft/metadata/membership-card.json`);
    const receipt = await provider.getTransactionReceipt(txHash);
    expect(receipt?.status).toBe(1);
    expect(receipt?.to?.toLowerCase()).toBe(info.membership.toLowerCase());
    // tokenURI 指向的 metadata 可以公開讀取，且不含會員資料
    const meta = await page.request.get(uri);
    expect(meta.ok()).toBe(true);
    const body = await meta.text();
    expect(JSON.parse(body).name).toBe("GameLink 數位會員卡");
    expect(body).not.toContain(email);
  } finally {
    provider.destroy();
  }

  // 6. 已有上鏈 NFT 後不能更換錢包
  await page.goto("/profile");
  await expect(page.getByText("你已有鑄造中或已上鏈的 NFT，原型版本不提供更換綁定錢包。")).toBeVisible();

  // 7. 管理員後台：發放紀錄 → 核對
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await login(admin, DEMO.admin);
  await admin.goto("/admin/nfts?status=CONFIRMED");
  const row = admin.getByTestId("admin-asset-row").filter({ hasText: email });
  await expect(row).toHaveCount(1);
  await expect(row.getByText(`Token #${tokenId}`)).toBeVisible();
  await row.getByRole("link", { name: /鏈上核對$/ }).click();
  await admin.waitForURL(/\/admin\/nfts\/\d+$/);
  await expect(admin.getByText("鏈上核對一致")).toBeVisible();
  await expect(admin.getByText(wallet.address.toLowerCase(), { exact: true })).toBeVisible();
  await adminContext.close();
});

test("鏈上模式：沒有瀏覽器錢包時清楚提示，不會要求私鑰或助記詞", async ({ page }) => {
  await login(page, DEMO.player);
  await page.goto("/profile#wallet");
  await expect(page.getByText("沒有偵測到瀏覽器錢包")).toBeVisible();
  await expect(page.getByTestId("bind-wallet")).toHaveCount(0);
  await expect(page.getByText(/不會要求私鑰或助記詞/)).toBeVisible();
  await expect(page.locator("input[type=password], textarea")).toHaveCount(0);

  // demo 玩家的收藏在鏈上模式都是「待鑄造」，提示先綁定錢包
  await page.goto("/collection");
  await expect(page.getByText("待鑄造（已具資格）").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "先綁定錢包" }).first()).toBeVisible();
});
