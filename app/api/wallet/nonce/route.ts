import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { createWalletChallenge } from "@/lib/services/wallet";
import { walletNonceSchema } from "@/lib/validation";

/** 產生錢包綁定的簽名訊息（一次性 nonce、5 分鐘有效，綁定 domain／chain／地址／會員）。 */
export const POST = route(async (req) => {
  const user = requireApiPlayer(req, { mutation: true });
  const body = await parseJson(req, walletNonceSchema);
  return ok(createWalletChallenge(user.id, body, req.headers.get("host")));
});
