import { QUIZ_BANK } from "../../lib/domain/challenges";
import { DEMO, expect, login, parseTwd, test, watchConsole } from "./fixtures";

/**
 * 規格第 9／13 節的玩家展示情境（完整玩家旅程）：
 * 400 積分／400 XP 青銅 → 領每日登入 +100 升白銀 → 完成冒險 +200 → 兌換星夜騎士 −500（XP 不變）
 * → 模擬購買 NT$199 +19 → 後台營收 +199，並可查到該玩家的訂單與收藏。
 */
test("完整玩家旅程與後台查詢", async ({ browser, page }) => {
  // 管理員（另一個瀏覽器情境）先記下累積模擬營收
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  const adminErrors = watchConsole(admin);
  await login(admin, DEMO.admin);
  await expect(admin).toHaveURL(/\/admin$/);
  const revenueBefore = parseTwd(await admin.getByTestId("kpi-revenue").textContent());

  await test.step("1. 玩家登入：400 積分／400 XP、青銅會員、沒有商城收藏", async () => {
    await login(page, DEMO.player);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId("player-points")).toHaveText("400");
    await expect(page.getByTestId("player-xp")).toHaveText("400");
    await expect(page.getByTestId("player-level")).toHaveText("青銅會員");
    await page.goto("/collection");
    await expect(page.locator('[data-testid^="asset-"]').filter({ hasText: "星夜騎士造型" })).toHaveCount(0);
  });

  await test.step("2. 領取每日登入 +100 → 500 積分、升級白銀", async () => {
    await page.goto("/tasks");
    const row = page.getByTestId("task-DAILY_LOGIN");
    await row.getByTestId("claim-DAILY_LOGIN").click();
    await expect(row).toContainText("目前 500 積分");
    await expect(row).toContainText("恭喜升級為「白銀會員」");
    await expect(row).toContainText("已領取");
  });

  await test.step("3. 完成每日冒險（三題全對）並領取 +200 → 700", async () => {
    const quiz = page.getByRole("form", { name: "每日冒險問答" });
    const fieldsets = quiz.locator("fieldset");
    await expect(fieldsets).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const fs = fieldsets.nth(i);
      const legend = (await fs.locator("legend").textContent()) ?? "";
      const q = QUIZ_BANK.find((item) => legend.includes(item.prompt));
      expect(q, `找不到題目：${legend}`).toBeTruthy();
      const answer = q!.options.find((o) => o.id === q!.answer)!;
      await fs.getByLabel(answer.label, { exact: true }).check();
    }
    await quiz.getByRole("button", { name: "送出答案" }).click();
    // 伺服器評分通過後頁面重新整理為「可領取」狀態
    await expect(page.getByText("今日冒險已完成！記得領取獎勵。")).toBeVisible();
    const row = page.getByTestId("task-DAILY_ADVENTURE");
    await row.getByTestId("claim-DAILY_ADVENTURE").click();
    await expect(row).toContainText("目前 700 積分");
  });

  await test.step("4. 兌換星夜騎士造型 −500 → 200 積分，XP 仍為 700", async () => {
    await page.goto("/shop/SKN-STARNIGHT-001");
    await page.getByTestId("open-purchase").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("兌換後餘額");
    await expect(dialog).toContainText("200 積分");
    await dialog.getByTestId("confirm-purchase").click();
    await expect(dialog).toContainText("兌換成功");
    await expect(dialog.locator("dd").nth(1)).toHaveText("200");
    await expect(dialog.locator("dd").nth(2)).toHaveText("700");
    await dialog.getByRole("button", { name: "關閉", exact: true }).click();
  });

  await test.step("5. 模擬購買 NT$199 星際旅者造型 → +19 積分／XP", async () => {
    await page.goto("/shop/SKN-STARTRAVELER-001");
    await page.getByTestId("open-purchase").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("此為模擬新台幣交易");
    await expect(dialog).toContainText("+19 積分／XP");
    await dialog.getByTestId("confirm-purchase").click();
    await expect(dialog).toContainText("模擬付款成功");
    await expect(dialog).toContainText("NT$199");
    await expect(dialog).toContainText("+19 積分／XP");

    await page.goto("/dashboard");
    await expect(page.getByTestId("player-points")).toHaveText("219");
    await expect(page.getByTestId("player-xp")).toHaveText("719");
    await expect(page.getByTestId("player-level")).toHaveText("白銀會員");

    await page.goto("/collection");
    const assets = page.locator('[data-testid^="asset-"]');
    await expect(assets.filter({ hasText: "星夜騎士造型" })).toContainText("模擬 NFT／未上鏈");
    await expect(assets.filter({ hasText: "星際旅者造型" })).toContainText("模擬 NFT／未上鏈");

    await page.goto("/profile");
    await expect(page.getByText("星際旅者造型").first()).toBeVisible();
  });

  await test.step("6. 後台：累積營收 +199，可查到該玩家的訂單與收藏", async () => {
    await admin.reload();
    await expect.poll(async () => parseTwd(await admin.getByTestId("kpi-revenue").textContent())).toBe(revenueBefore + 199);

    await admin.goto(`/admin/members?q=${encodeURIComponent(DEMO.player.email)}`);
    const memberRow = admin.locator(`[data-testid="member-row"][data-email="${DEMO.player.email}"]`);
    await expect(memberRow).toHaveCount(1);
    await memberRow.getByRole("link").first().click();
    await expect(admin.getByTestId("member-email")).toHaveText(DEMO.player.email);
    const orders = admin.getByTestId("member-order");
    await expect(orders.filter({ hasText: "星夜騎士造型" })).toHaveCount(1);
    await expect(orders.filter({ hasText: "星際旅者造型" })).toHaveCount(1);
    await expect(admin.getByTestId("member-assets")).toContainText("星夜騎士造型");
    await expect(admin.getByTestId("member-assets")).toContainText("星際旅者造型");

    await admin.goto(`/admin/orders?q=${encodeURIComponent(DEMO.player.email)}`);
    await expect(admin.getByTestId("admin-order-row").filter({ hasText: "星際旅者造型" })).toContainText("NT$199");
  });

  expect(adminErrors, "後台頁面不應出現 console error").toEqual([]);
  await adminContext.close();
});
