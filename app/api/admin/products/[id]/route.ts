import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseId, parseJson, route } from "@/lib/http";
import { deleteProduct, updateProduct } from "@/lib/services/admin";
import { productUpdateSchema } from "@/lib/validation";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const admin = requireApiAdmin(req, { mutation: true });
  const { id } = await params;
  const input = await parseJson(req, productUpdateSchema);
  return ok({ product: updateProduct(admin.id, parseId(id), input) });
});

/** 只有「從未有交易」的商品可以刪除；有歷史交易者回 409，請改用下架（active=false）。 */
export const DELETE = route<{ id: string }>(async (req, { params }) => {
  const admin = requireApiAdmin(req, { mutation: true });
  const { id } = await params;
  return ok(deleteProduct(admin.id, parseId(id)));
});
