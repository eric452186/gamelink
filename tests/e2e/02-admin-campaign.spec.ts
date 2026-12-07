import { DEMO, expect, login, test, watchConsole } from "./fixtures";

/**
 * 規格第 9／13 節的管理員行銷旅程：
 * 建立「流失風險」回歸券活動 → 預覽受眾 → 送出（寫入收件快照）→
 * 另一位符合條件的 demo 會員（登入前已在快照中）登入後看到優惠並用券購買 →
 * 後台看到已讀、點擊與用券轉換；補發不會重複發送。
 */
test("管理員行銷旅程：流失風險回歸券", async ({ browser, page }) => {
  const title = `E2E 回歸券 ${Date.now()}`;
  await login(page, DEMO.admin, "/admin/campaigns");
  await expect(page).toHaveURL(/\/admin\/campaigns/);

  let audience = 0;

  await test.step("回歸玩家登入前屬於「流失風險」分群", async () => {
    await page.goto("/admin/members?segment=AT_RISK");
    await expect(page.locator(`[data-testid="member-row"][data-email="${DEMO.returning.email}"]`)).toHaveCount(1);
  });

  await test.step("建立草稿並預覽受眾", async () => {
    await page.goto("/admin/campaigns");
    await page.locator("#c-title").fill(title);
    await expect(page.locator("#c-segment")).toHaveValue("AT_RISK");
    await expect(page.locator("#c-coupon")).toBeChecked();
    await page.getByTestId("preview-audience").click();
    const preview = page.getByTestId("preview-count");
    await expect(preview).toContainText("流失風險");
    audience = Number(/：\s*(\d+)\s*位/.exec((await preview.textContent()) ?? "")?.[1] ?? 0);
    expect(audience).toBeGreaterThan(0);
    await page.getByTestId("create-campaign").click();
    await expect(page.getByText(`已建立草稿「${title}」`)).toBeVisible();
  });

  const row = page.locator('[data-testid^="campaign-row-"]').filter({ hasText: title });

  await test.step("送出：伺服器重算受眾並寫入收件快照", async () => {
    await expect(row).toContainText("草稿");
    await row.locator('[data-testid^="send-campaign-"]').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(`目前符合條件：${audience} 位`);
    await dialog.getByTestId("confirm-send-campaign").click();
    await expect(row).toContainText(`新送達 ${audience} 位，累計 ${audience} 位`);
    await expect(row).toContainText("已送出");
    await expect(row.getByTestId("recipients")).toHaveText(String(audience));
  });

  await test.step("回歸玩家登入：看到通知與九折券，用券購買 NT$199 → 實付 NT$179", async () => {
    const context = await browser.newContext();
    const player = await context.newPage();
    const errors = watchConsole(player);
    await login(player, DEMO.returning);
    await expect(player).toHaveURL(/\/dashboard/);
    const note = player.getByTestId("notification").filter({ hasText: title });
    await expect(note).toBeVisible();
    await expect(note).toContainText("九折券可使用");
    await note.getByRole("button", { name: /前往商城使用/ }).click();
    await expect(player).toHaveURL(/\/shop\?pay=TWD/);

    await player.goto("/shop/SKN-STARTRAVELER-001");
    await player.getByTestId("open-purchase").click();
    const dialog = player.getByRole("dialog");
    await expect(dialog).toContainText("NT$199");
    await dialog.getByRole("radio", { name: title }).check();
    await expect(dialog).toContainText("優惠券 9 折");
    await expect(dialog).toContainText("NT$179");
    await expect(dialog).toContainText("+17 積分／XP");
    await dialog.getByTestId("confirm-purchase").click();
    await expect(dialog).toContainText("模擬付款成功");
    await expect(dialog).toContainText("NT$179");
    await expect(dialog).toContainText("+17 積分／XP");

    // 券只能用一次：通知上的券狀態改為已使用
    await player.goto("/dashboard");
    await expect(player.getByTestId("notification").filter({ hasText: title })).toContainText("券已使用");
    expect(errors, "玩家頁面不應出現 console error").toEqual([]);
    await context.close();
  });

  await test.step("後台成效：已讀、點擊、用券轉換", async () => {
    await page.reload();
    const cells = row.locator("td");
    const rate = `${(100 / audience).toFixed(1)}%`;
    await expect(cells.nth(3)).toHaveText(`1${rate}`); // 已讀 1 位（已讀率）
    await expect(cells.nth(4)).toHaveText("1"); // 點擊 1 次
    await expect(row.getByTestId("conversion")).toContainText(rate);
    await expect(row.getByTestId("conversion")).toContainText("1 位用券｜1 筆訂單");
  });

  await test.step("補發只送給新符合條件者：快照不重複發送", async () => {
    await row.locator('[data-testid^="send-campaign-"]').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("補發給新符合條件的會員");
    await dialog.getByTestId("confirm-send-campaign").click();
    await expect(row).toContainText(`新送達 0 位，累計 ${audience} 位`);
    await expect(row.getByTestId("recipients")).toHaveText(String(audience));
  });

  await test.step("訂單管理可追蹤用券訂單", async () => {
    await page.goto(`/admin/orders?q=${encodeURIComponent(DEMO.returning.email)}`);
    const order = page.getByTestId("admin-order-row").filter({ hasText: "星際旅者造型" });
    await expect(order).toContainText("NT$179");
    await expect(order).toContainText("優惠券 −20");
  });
});
