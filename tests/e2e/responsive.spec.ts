import { DEMO, expect, expectNoPageOverflow, login, test, unexpected, watchConsole } from "./fixtures";

/**
 * 頁面巡覽（桌面與手機兩種尺寸各跑一次）：所有規格路由可開啟、沒有整頁水平捲動、
 * 空狀態與權限頁面正確、沒有 console error。只建立新的測試帳號，不改動 demo 旅程用的資料。
 */
const PUBLIC_PAGES = ["/", "/login", "/register"];
const PLAYER_PAGES = ["/dashboard", "/membership", "/tasks", "/shop", "/shop/SKN-STARNIGHT-001", "/collection", "/profile"];
const ADMIN_PAGES = ["/admin", "/admin/members", "/admin/products", "/admin/orders", "/admin/campaigns", "/admin/nfts"];

test("公開頁面", async ({ page }) => {
  for (const path of PUBLIC_PAGES) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectNoPageOverflow(page);
  }
  await expect(page.getByText("期末專題展示").first()).toBeVisible();
});

test("新註冊玩家：所有前台頁面、空狀態、手機選單與登出", async ({ page }, testInfo) => {
  const email = `e2e-${testInfo.project.name}-${Date.now()}@example.test`;
  await page.goto("/register");
  await page.locator("#displayName").fill("E2E 新玩家");
  await page.locator("#reg-email").fill(email);
  await page.locator("#reg-password").fill("E2eTest2026");
  await page.getByRole("button", { name: /註冊並領取免費會員卡/ }).click();
  await page.waitForURL(/\/dashboard/);
  await expect(page.getByTestId("player-points")).toHaveText("0");
  await expect(page.getByTestId("player-level")).toHaveText("青銅會員");
  await expect(page.getByText("目前沒有通知")).toBeVisible();

  for (const path of PLAYER_PAGES) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectNoPageOverflow(page);
  }
  await page.goto("/profile");
  await expect(page.getByText("還沒有訂單")).toBeVisible();
  await page.goto("/collection");
  await expect(page.getByText("還沒有商城收藏")).toBeVisible();

  // 手機版：收合選單可開啟並導覽
  if (testInfo.project.name.startsWith("mobile")) {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "選單" }).click();
    await page.locator("#mobile-nav").getByRole("link", { name: "商城", exact: true }).click();
    await expect(page).toHaveURL(/\/shop$/);
    await page.getByRole("button", { name: "選單" }).click();
    await page.locator("#mobile-nav").getByRole("button", { name: /登出/ }).click();
  } else {
    await page.getByRole("button", { name: /登出/ }).first().click();
  }
  await page.waitForURL(/\/login/);

  // 登出後 session 失效：前台頁面導回登入
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test("權限與錯誤頁：玩家不能進後台、404 頁", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = watchConsole(page);
  await login(page, DEMO.player);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/forbidden/);
  await expect(page.getByRole("heading", { name: "權限不足" })).toBeVisible();

  const api = await page.request.get("/api/admin/metrics");
  expect(api.status()).toBe(403);

  const res = await page.goto("/no-such-route");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "這條路線不在地圖上" })).toBeVisible();
  await expectNoPageOverflow(page);

  // 刻意造訪的 404 頁會讓瀏覽器記錄一筆資源載入失敗，其餘錯誤都不允許
  expect(unexpected(errors, [/status of 404/])).toEqual([]);
  await context.close();
});

test("後台頁面（管理員）", async ({ page }) => {
  await login(page, DEMO.admin);
  for (const path of ADMIN_PAGES) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    await expectNoPageOverflow(page);
  }
  // 圖表可切換為表格檢視（無障礙替代）
  await page.goto("/admin");
  const toggle = page.getByRole("button", { name: "表格" }).first();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("table").first()).toBeVisible();

  // 篩選條件不合法時不報錯，改用預設並提示
  await page.goto("/admin/members?sort=password_hash");
  await expect(page.getByText("篩選條件格式不正確")).toBeVisible();
});
