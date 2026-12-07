import { BookOpen, Megaphone, PenSquare } from "lucide-react";
import type { Metadata } from "next";
import { CampaignComposer, SendCampaignButton } from "@/components/admin/CampaignComposer";
import { Badge, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { SEGMENT_DEFINITION, SEGMENT_LABEL, type Segment } from "@/lib/domain/catalog";
import { listCampaigns } from "@/lib/services/campaigns";
import { addDays, formatDateTime, taipeiDate, taipeiParts } from "@/lib/time";

export const metadata: Metadata = { title: "行銷活動" };

const pct = (v: number | null) => (v === null ? "N/A" : `${(v * 100).toFixed(1)}%`);
const pad = (n: number) => String(n).padStart(2, "0");

function taipeiLocalInput(d: Date): string {
  const p = taipeiParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

const SEGMENTS_FOR_DOC: Segment[] = ["NEW", "ACTIVE", "HIGH_VALUE", "AT_RISK", "VIP", "ALL"];

export default async function AdminCampaignsPage() {
  await requireAdmin("/admin/campaigns");
  const now = new Date();
  const campaigns = listCampaigns();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title="行銷活動"
        description="依分群發送站內通知，可附回歸優惠券；追蹤已讀、點擊與用券轉換。規則式分群，不是 AI 預測。"
      />

      <Card>
        <CardTitle icon={<PenSquare className="size-4" aria-hidden />}>建立活動</CardTitle>
        <CampaignComposer defaultExpiry={`${addDays(taipeiDate(now), 7)}T23:59`} minExpiry={taipeiLocalInput(now)} />
      </Card>

      <Card>
        <CardTitle icon={<Megaphone className="size-4" aria-hidden />}>活動成效</CardTitle>
        {campaigns.length === 0 ? (
          <EmptyState title="尚未建立行銷活動" description="在上方建立草稿後即可送出。" />
        ) : (
          <DataTable caption="行銷活動列表" tableClassName="min-w-[820px]">
            <thead>
              <tr>
                <Th>活動</Th>
                <Th>狀態</Th>
                <Th className="text-right">收件人</Th>
                <Th className="text-right">已讀</Th>
                <Th className="text-right">點擊</Th>
                <Th className="text-right">用券轉換</Th>
                <Th className="text-right">操作</Th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const expired = Date.parse(c.expiresAt) <= now.getTime();
                return (
                  <tr key={c.id} data-testid={`campaign-row-${c.id}`}>
                    <Td className="min-w-[16rem]">
                      <p className="font-medium text-ink">{c.title}</p>
                      <p className="line-clamp-2 text-xs text-muted">{c.message}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge tone="cyan">{c.segmentLabel}</Badge>
                        {c.couponEnabled ? <Badge tone="gold">附 9 折券</Badge> : null}
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {expired ? (
                        <Badge>已過期</Badge>
                      ) : c.status === "SENT" ? (
                        <Badge tone="success">已送出</Badge>
                      ) : (
                        <Badge tone="warning">草稿</Badge>
                      )}
                      <span className="mt-1 block text-xs text-muted">{c.sentAt ? `送出 ${formatDateTime(c.sentAt)}` : `建立 ${formatDateTime(c.createdAt)}`}</span>
                      <span className="block text-xs text-muted">到期 {formatDateTime(c.expiresAt)}</span>
                    </Td>
                    <Td className="text-right tabular-nums" data-testid="recipients">
                      {c.recipients}
                    </Td>
                    <Td className="text-right whitespace-nowrap tabular-nums">
                      {c.read}
                      <span className="block text-xs text-muted">{pct(c.readRate)}</span>
                    </Td>
                    <Td className="text-right tabular-nums">{c.clicked}</Td>
                    <Td className="text-right whitespace-nowrap tabular-nums" data-testid="conversion">
                      {c.couponEnabled ? (
                        <>
                          {pct(c.conversionRate)}
                          <span className="block text-xs text-muted">
                            {c.couponUsers} 位用券｜{c.couponOrders} 筆訂單
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="text-right">
                      <SendCampaignButton campaign={{ id: c.id, title: c.title, status: c.status, segmentLabel: c.segmentLabel, expired }} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
        <p className="mt-3 text-xs text-muted">
          已讀率＝已讀人數 ÷ 收件人；用券轉換率＝使用該活動優惠券完成訂單的會員 ÷ 收件人。收件人為 0 時顯示 N/A。展示資料樣本小，數字僅示範計算方式。
        </p>
      </Card>

      <Card>
        <CardTitle icon={<BookOpen className="size-4" aria-hidden />}>分群定義</CardTitle>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm md:grid-cols-2">
          {SEGMENTS_FOR_DOC.map((s) => (
            <div key={s}>
              <dt className="font-medium text-ink">{SEGMENT_LABEL[s]}</dt>
              <dd className="mt-0.5 text-muted">{SEGMENT_DEFINITION[s]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted">分群可重疊：同一位會員可能同時是「高價值」與「流失風險」。通知只送給送出當下符合條件的會員（收件快照），重複送出不會重發。</p>
      </Card>
    </div>
  );
}
