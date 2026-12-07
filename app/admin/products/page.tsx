import type { Metadata } from "next";
import { ProductManager } from "@/components/admin/ProductManager";
import { PageHeader, SimBadge } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth/current";
import { LEVELS } from "@/lib/domain/levels";
import { listAdminProducts } from "@/lib/services/admin";

export const metadata: Metadata = { title: "商品管理" };

export default async function AdminProductsPage() {
  await requireAdmin("/admin/products");
  const products = listAdminProducts();
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="營運"
        title="商品管理"
        description="新增、編輯與上下架限定外觀。價格調整只影響之後的訂單；庫存以交易內條件扣減，不會超賣。"
        actions={<SimBadge />}
      />
      <ProductManager products={products} levels={LEVELS.map((l) => ({ code: l.code, name: l.name }))} />
    </div>
  );
}
