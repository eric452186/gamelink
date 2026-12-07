import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { listOrdersForUser, placeOrder } from "@/lib/services/shop";
import { orderSchema } from "@/lib/validation";

/** 玩家只看得到自己的訂單 */
export const GET = route(async (req) => {
  const user = requireApiPlayer(req);
  return ok({ orders: listOrdersForUser(user.id) });
});

/**
 * 下單：只接受 productId（或 VIP）、idempotencyKey、couponId。
 * 價格、折扣、積分、庫存、付款結果全部由伺服器決定（所有交易皆為模擬）。
 */
export const POST = route(async (req) => {
  const user = requireApiPlayer(req, { mutation: true });
  const input = await parseJson(req, orderSchema);
  const result = placeOrder(user.id, input);
  return ok(result, { status: result.replayed ? 200 : 201 });
});
