import { requireApiPlayer } from "@/lib/auth/api";
import { ok, parseId, rejectAnyBody, route } from "@/lib/http";
import { mintAsset } from "@/lib/services/nft";

/** 玩家鑄造自己的收藏。回應 200＝已確認；202＝已送出、等待確認（稍後核對）。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = requireApiPlayer(req, { mutation: true });
  await rejectAnyBody(req);
  const { id } = await params;
  const result = await mintAsset({ id: user.id, role: user.role }, parseId(id));
  return ok(result, { status: result.status === "CONFIRMED" ? 200 : 202 });
});
