import { ArrowLeft, Gem, History, ListChecks, Megaphone, Receipt, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LevelLabel, SegmentBadge } from "@/components/admin/bits";
import { Badge, Card, CardTitle, EmptyState, PageHeader, SimBadge } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { ASSET_KIND_LABEL, ASSET_STATUS_LABEL, CATEGORY_LABEL, formatPrice, formatTwd, type AssetKind, type AssetStatus } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { LEDGER_REASON_LABEL, type LedgerReason } from "@/lib/services/ledger";
import { getMemberDetail } from "@/lib/services/crm";
import { memberNumber } from "@/lib/services/users";
import { formatDate, formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "會員詳情" };

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-night-2/50 p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-ink">{value}</dd>
      {hint ? <dd className="text-xs text-muted">{hint}</dd> : null}
    </div>
  );
}

const yesNo = (iso: string | null) => (iso ? formatDateTime(iso) : "—");

export default async function AdminMemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin(`/admin/members/${encodeURIComponent(id)}`);
  if (!/^\d{1,12}$/.test(id)) notFound();
  const now = new Date();
  let detail: ReturnType<typeof getMemberDetail>;
  try {
    detail = getMemberDetail(Number(id), now);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  const { stats: p, orders, ledger, assets, tasks, campaigns, activeDays30 } = detail;
  const preference = p.derivedPreference
    ? `${CATEGORY_LABEL[p.derivedPreference]}（${p.preferenceSource === "PROFILE" ? "玩家自填" : "依購買行為推估"}）`
    : "尚無資料";

  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> 返回會員列表
      </Link>

      <PageHeader
        eyebrow={memberNumber(p.id)}
        title={p.displayName}
        description={
          <span className="break-all" data-testid="member-email">
            {p.email}
          </span>
        }
      />

      <div className="flex flex-wrap items-center gap-2" aria-label="會員標籤">
        <Badge tone="gold">
          <LevelLabel code={p.level} />
        </Badge>
        {p.segments.map((s) => (
          <SegmentBadge key={s} segment={s} />
        ))}
        {p.derivedPreference ? <Badge>偏好：{CATEGORY_LABEL[p.derivedPreference]}</Badge> : null}
      </div>

      <Card>
        <CardTitle icon={<UserRound className="size-4" aria-hidden />}>會員概況</CardTitle>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Stat label="可用積分" value={p.points.toLocaleString("zh-TW")} hint="不可提領或換現" />
          <Stat label="累積 XP" value={p.xp.toLocaleString("zh-TW")} hint={p.levelName} />
          <Stat label="累積消費（模擬）" value={formatTwd(p.totalSpend)} hint={`NT$ 訂單 ${p.cashOrderCount} 筆`} />
          <Stat label="積分兌換" value={`${p.pointsOrderCount} 筆`} />
          <Stat label="收藏數" value={p.assetCount} />
          <Stat label="近 30 日登入天數" value={`${activeDays30} 天`} />
          <Stat label="最後登入" value={<span className="text-base">{p.lastLoginAt ? formatDateTime(p.lastLoginAt) : "從未登入"}</span>} />
          <Stat label="註冊時間" value={<span className="text-base">{formatDateTime(p.createdAt)}</span>} />
          <Stat label="VIP" value={p.isVip ? "生效中" : "未開通"} hint={p.vipExpiresAt ? `到期 ${formatDate(p.vipExpiresAt)}` : undefined} />
          <Stat
            label="錢包"
            value={<span className="font-mono text-xs break-all">{p.walletAddress ?? "未綁定"}</span>}
            hint={`偏好分類：${preference}`}
          />
        </dl>
      </Card>

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <Card>
          <CardTitle icon={<Receipt className="size-4" aria-hidden />} action={<SimBadge />}>
            訂單（最近 20 筆）
          </CardTitle>
          {orders.length === 0 ? (
            <EmptyState title="沒有訂單" />
          ) : (
            <DataTable caption="會員訂單" tableClassName="min-w-[560px]">
              <thead>
                <tr>
                  <Th>時間</Th>
                  <Th>品項</Th>
                  <Th className="text-right">實付</Th>
                  <Th className="text-right">回饋</Th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} data-testid="member-order">
                    <Td className="whitespace-nowrap text-muted">{formatDateTime(o.createdAt)}</Td>
                    <Td>
                      {o.itemTitle}
                      <span className="block text-xs text-muted">
                        #{o.id}｜{o.kind === "VIP" ? "VIP 方案" : o.priceType === "POINTS" ? "積分兌換" : "NT$（模擬）"}
                        {o.discountAmount > 0 ? `｜${o.discountType === "VIP" ? "VIP" : "優惠券"} −${o.discountAmount}` : ""}
                      </span>
                    </Td>
                    <Td className="text-right font-semibold whitespace-nowrap tabular-nums">{formatPrice(o.priceType, o.paidAmount)}</Td>
                    <Td className="text-right whitespace-nowrap text-emerald-300 tabular-nums">{o.pointsAwarded > 0 ? `+${o.pointsAwarded}` : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Card>

        <Card>
          <CardTitle icon={<History className="size-4" aria-hidden />}>積分帳本（最近 20 筆）</CardTitle>
          {ledger.length === 0 ? (
            <EmptyState title="沒有積分紀錄" />
          ) : (
            <DataTable caption="積分帳本" tableClassName="min-w-[560px]">
              <thead>
                <tr>
                  <Th>時間</Th>
                  <Th>項目</Th>
                  <Th className="text-right">積分</Th>
                  <Th className="text-right">餘額</Th>
                  <Th className="text-right">XP</Th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((r) => (
                  <tr key={r.id}>
                    <Td className="whitespace-nowrap text-muted">{formatDateTime(r.created_at)}</Td>
                    <Td>
                      {r.description}
                      <span className="block text-xs text-muted">{LEDGER_REASON_LABEL[r.reason as LedgerReason] ?? r.reason}</span>
                    </Td>
                    <Td className={`text-right font-semibold whitespace-nowrap tabular-nums ${r.delta < 0 ? "text-amber-200" : "text-emerald-300"}`}>
                      {r.delta > 0 ? `+${r.delta}` : r.delta}
                    </Td>
                    <Td className="text-right whitespace-nowrap tabular-nums">{r.balance_after.toLocaleString("zh-TW")}</Td>
                    <Td className="text-right whitespace-nowrap text-muted tabular-nums">{r.xp_delta > 0 ? `+${r.xp_delta}` : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle icon={<Gem className="size-4" aria-hidden />}>收藏（{assets.length}）</CardTitle>
          {assets.length === 0 ? (
            <EmptyState title="沒有收藏" />
          ) : (
            <ul className="space-y-2" data-testid="member-assets">
              {assets.map((a) => (
                <li key={a.id} className="rounded-xl border border-line p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-ink">{a.title}</span>
                    <Badge tone={a.status === "CONFIRMED" ? "success" : a.status === "FAILED" ? "danger" : "warning"}>
                      {ASSET_STATUS_LABEL[a.status as AssetStatus] ?? a.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {ASSET_KIND_LABEL[a.kind as AssetKind] ?? a.kind}｜{formatDateTime(a.created_at)}
                    {a.mock_id ? `｜${a.mock_id}` : ""}
                    {a.token_id ? `｜Token #${a.token_id}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle icon={<ListChecks className="size-4" aria-hidden />}>任務紀錄（最近 20 筆）</CardTitle>
          {tasks.length === 0 ? (
            <EmptyState title="沒有任務紀錄" />
          ) : (
            <ul className="divide-y divide-line/70 text-sm">
              {tasks.map((t) => (
                <li key={`${t.name}-${t.periodKey}`} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="text-ink">
                    {t.name}
                    <span className="block text-xs text-muted">期間：{t.periodKey}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{formatDateTime(t.claimedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle icon={<Megaphone className="size-4" aria-hidden />}>行銷互動</CardTitle>
          {campaigns.length === 0 ? (
            <EmptyState title="尚未收到行銷活動" />
          ) : (
            <ul className="space-y-2 text-sm">
              {campaigns.map((c) => (
                <li key={`${c.title}-${c.deliveredAt}`} className="rounded-xl border border-line p-3">
                  <p className="font-medium text-ink">{c.title}</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs text-muted">
                    <dt>送達</dt>
                    <dd>{yesNo(c.deliveredAt)}</dd>
                    <dt>已讀</dt>
                    <dd>{yesNo(c.readAt)}</dd>
                    <dt>點擊</dt>
                    <dd>{yesNo(c.clickedAt)}</dd>
                    {c.couponEnabled ? (
                      <>
                        <dt>用券</dt>
                        <dd>{yesNo(c.couponUsedAt)}</dd>
                      </>
                    ) : null}
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
