import { Receipt, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Field, Select, inputClass } from "@/components/ui/form";
import { Alert, Badge, Button, Card, EmptyState, LinkButton, PageHeader, SimBadge } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { formatPrice, formatTwd } from "@/lib/domain/catalog";
import { parseSearchParams, type RawSearchParams } from "@/lib/search-params";
import { listAdminOrders } from "@/lib/services/admin";
import { formatDate, formatDateTime } from "@/lib/time";
import { adminOrderQuerySchema } from "@/lib/validation";

export const metadata: Metadata = { title: "訂單管理" };

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireAdmin("/admin/orders");
  const { value: query, invalid } = parseSearchParams(await searchParams, adminOrderQuerySchema, {});
  const orders = listAdminOrders(query);
  const completed = orders.filter((o) => o.status === "COMPLETED");
  const cashTotal = completed.filter((o) => o.priceType === "TWD").reduce((s, o) => s + o.paidAmount, 0);
  const pointsTotal = completed.filter((o) => o.priceType === "POINTS").reduce((s, o) => s + o.paidAmount, 0);
  const filtered = Boolean(query.q || (query.priceType && query.priceType !== "ALL") || (query.kind && query.kind !== "ALL"));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="營運"
        title="訂單管理"
        description="所有積分兌換、模擬 NT$ 購買與 VIP 方案訂單。訂單保存價格、折扣與回饋快照，商品之後改價不影響歷史訂單。"
        actions={<SimBadge />}
      />

      {invalid ? <Alert tone="warning">篩選條件格式不正確，已改用預設條件。</Alert> : null}

      <Card>
        <form method="get" action="/admin/orders" className="grid grid-cols-1 gap-4 md:grid-cols-4" role="search" aria-label="搜尋訂單">
          <Field id="q" label="關鍵字" className="md:col-span-2">
            <input id="q" name="q" defaultValue={query.q ?? ""} maxLength={100} placeholder="會員 Email、暱稱、品項或訂單編號（#12）" className={inputClass} />
          </Field>
          <Field id="priceType" label="付款方式">
            <Select id="priceType" name="priceType" defaultValue={query.priceType ?? "ALL"}>
              <option value="ALL">全部</option>
              <option value="TWD">模擬 NT$</option>
              <option value="POINTS">積分兌換</option>
            </Select>
          </Field>
          <Field id="kind" label="訂單類型">
            <Select id="kind" name="kind" defaultValue={query.kind ?? "ALL"}>
              <option value="ALL">全部</option>
              <option value="PRODUCT">商品</option>
              <option value="VIP">VIP 方案</option>
            </Select>
          </Field>
          <div className="flex flex-wrap items-center gap-3 md:col-span-4">
            <Button type="submit">
              <Search className="size-4" aria-hidden /> 套用篩選
            </Button>
            {filtered ? (
              <LinkButton href="/admin/orders" variant="ghost">
                清除條件
              </LinkButton>
            ) : null}
            <span className="ml-auto text-sm text-muted" data-testid="order-summary">
              {orders.length} 筆｜模擬營收 {formatTwd(cashTotal)}｜積分兌換 {pointsTotal.toLocaleString("zh-TW")} 積分
            </span>
          </div>
        </form>
      </Card>

      <Card>
        {orders.length === 0 ? (
          <EmptyState icon={<Receipt className="size-8" aria-hidden />} title="沒有符合條件的訂單" description="調整篩選條件後再試一次。" />
        ) : (
          <DataTable caption="訂單列表" tableClassName="min-w-[880px]">
            <thead>
              <tr>
                <Th>時間</Th>
                <Th>訂單</Th>
                <Th>會員</Th>
                <Th>品項</Th>
                <Th>付款</Th>
                <Th className="text-right">實付</Th>
                <Th className="text-right">回饋</Th>
                <Th>狀態</Th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} data-testid="admin-order-row">
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(o.createdAt)}</Td>
                  <Td className="font-mono whitespace-nowrap">#{o.id}</Td>
                  <Td className="min-w-[11rem]">
                    <Link href={`/admin/members/${o.userId}`} className="text-ink hover:text-neon hover:underline">
                      {o.memberName}
                    </Link>
                    <span className="block text-xs break-all text-muted">{o.memberEmail}</span>
                  </Td>
                  <Td className="min-w-[8rem]">
                    {o.itemTitle}
                    {o.kind === "VIP" && o.vipExpiresAfter ? <span className="block text-xs text-muted">VIP 至 {formatDate(o.vipExpiresAfter)}</span> : null}
                    {o.itemSku ? <span className="block font-mono text-xs text-slate-500">{o.itemSku}</span> : null}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {o.priceType === "POINTS" ? (
                      <Badge>積分兌換</Badge>
                    ) : (
                      <span className="inline-flex flex-col items-start gap-1">
                        <Badge tone="warning">NT$ 模擬</Badge>
                        {o.isSimulated ? <span className="text-xs text-muted">不接金流</span> : null}
                      </span>
                    )}
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold">{formatPrice(o.priceType, o.paidAmount)}</span>
                    {o.discountAmount > 0 ? (
                      <>
                        <span className="block text-xs text-muted">原價 {formatPrice(o.priceType, o.listAmount)}</span>
                        <span className="block text-xs text-muted">
                          {o.discountType === "VIP" ? "VIP" : "優惠券"} −{o.discountAmount}
                        </span>
                      </>
                    ) : null}
                  </Td>
                  <Td className="text-right whitespace-nowrap text-emerald-300 tabular-nums">{o.pointsAwarded > 0 ? `+${o.pointsAwarded}` : "—"}</Td>
                  <Td>
                    <Badge tone={o.status === "COMPLETED" ? "success" : "neutral"}>{o.status === "COMPLETED" ? "已完成" : o.status}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <p className="mt-3 text-xs text-muted">最多顯示最近 300 筆。回饋＝實付每 NT$10 回饋 1 積分與 1 XP；積分兌換與 VIP 方案本身不回饋。</p>
      </Card>
    </div>
  );
}
