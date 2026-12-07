import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { verifyWalletChallenge } from "@/lib/services/wallet";
import { walletVerifySchema } from "@/lib/validation";

/** 驗證簽名並綁定錢包（nonce 單次使用；只接受簽名，不接受私鑰或助記詞）。 */
export const POST = route(async (req) => {
  const user = requireApiPlayer(req, { mutation: true });
  const body = await parseJson(req, walletVerifySchema);
  return ok(verifyWalletChallenge(user.id, body));
});
