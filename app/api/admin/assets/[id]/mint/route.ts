import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, rejectAnyBody, route } from "@/lib/http";
import { mintAsset } from "@/lib/services/nft";

/** 管理員重試失敗的鑄造（鑄造到該會員已綁定的錢包）。 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const admin = requireApiAdmin(req, { mutation: true });
  await rejectAnyBody(req);
  const { id } = await params;
  const result = await mintAsset({ id: admin.id, role: admin.role }, parseId(id));
  return ok(result, { status: result.status === "CONFIRMED" ? 200 : 202 });
});
