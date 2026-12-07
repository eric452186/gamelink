import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, rejectAnyBody, route } from "@/lib/http";
import { reconcileAsset } from "@/lib/services/nft";

/** 管理員核對任一收藏的鏈上狀態。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const admin = requireApiAdmin(req, { mutation: true });
  await rejectAnyBody(req);
  const { id } = await params;
  return ok(await reconcileAsset({ id: admin.id, role: admin.role }, parseId(id)));
});
