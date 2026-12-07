import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseId, rejectAnyBody, route } from "@/lib/http";
import { reconcileAsset } from "@/lib/services/nft";

/** 玩家核對自己收藏的鏈上狀態（依 claimId／交易收據，不採信前端資料）。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  await rejectAnyBody(req);
  const { id } = await params;
  return ok(await reconcileAsset({ id: user.id, role: user.role }, parseId(id)));
});
