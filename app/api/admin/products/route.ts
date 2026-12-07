import { requireApiAdmin } from "@/lib/auth/api";
import { ok, parseJson, route } from "@/lib/http";
import { createProduct, listAdminProducts } from "@/lib/services/admin";
import { productCreateSchema } from "@/lib/validation";

export const GET = route(async (req) => {
  requireApiAdmin(req);
  return ok({ products: listAdminProducts() });
});

export const POST = route(async (req) => {
  const admin = requireApiAdmin(req, { mutation: true });
  const input = await parseJson(req, productCreateSchema);
  return ok({ product: createProduct(admin.id, input) }, { status: 201 });
});
