import { BellRing, Coins, Crown, Gem, ListChecks, Sparkles, Store, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MemberCard } from "@/components/brand/MemberCard";
import { NotificationList } from "@/components/player/NotificationList";
import { TaskActions } from "@/components/player/TaskActions";
import { PriceTag, RarityBadge } from "@/components/shop/ProductCard";
import { ProductArt } from "@/components/shop/ProductArt";
import { Badge, Card, CardTitle, EmptyState, LinkButton, PageHeader, ProgressBar, StatCard } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { ASSET_STATUS_LABEL } from "@/lib/domain/catalog";
import { listNotifications } from "@/lib/services/campaigns";
import { getRecommendations } from "@/lib/services/crm";
import { getMembershipOverview } from "@/lib/services/members";
import { getTaskBoard } from "@/lib/services/tasks";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "玩家總覽" };

const TASK_LINK: Record<string, string> = {
  DAILY_ADVENTURE: "/tasks#adventure",
  ADVANCED_CHALLENGE: "/tasks#stargate",
};

export default async function DashboardPage() {
  const user = await requirePlayer("/dashboard");
  const now = new Date();
  const overview = getMembershipOverview(user.id, now);
  const board = getTaskBoard(user.id, now);
  const recs = getRecommendations(user.id, now);
  const notifications = listNotifications(user.id, now, 5);
  const { progress, vip, card } = overview;
  const claimable = board.tasks.filter((t) => t.status === "CLAIMABLE").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="玩家總覽"
        title={`歡迎回來，${user.displayName}`}
        description="每一次冒險，都值得被收藏。完成任務累積積分與 XP，升級解鎖限定收藏。"
        actions={
          <>
            <LinkButton href="/tasks">
              <ListChecks className="size-4" aria-hidden /> 今日任務{claimable ? `（${claimable} 項可領）` : ""}
            </LinkButton>
            <LinkButton href="/shop" variant="secondary">
              <Store className="size-4" aria-hidden /> 逛商城
            </LinkButton>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2 2xl:items-center">
            <MemberCard
              className="mx-auto w-full max-w-sm"
              displayName={user.displayName}
              memberNumber={overview.memberNumber}
              level={progress.level.code}
              levelName={progress.level.name}
              vipActive={vip.active}
              status={card?.status ?? null}
              mockId={card?.mockId ?? null}
              tokenId={card?.tokenId ?? null}
            />
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="gold">
                  <span data-testid="player-level">{progress.level.name}</span>
                </Badge>
                {vip.active ? <Badge tone="gold">VIP 至 {formatDate(vip.expiresAt)}</Badge> : <Badge>未開通 VIP</Badge>}
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-xs text-muted">
                  <span>XP {progress.xp.toLocaleString("zh-TW")}</span>
                  <span>{progress.next ? `${progress.next.name} ${progress.next.minXp.toLocaleString("zh-TW")}` : "最高等級"}</span>
                </div>
                <ProgressBar value={progress.percent} label="升級進度" />
                <p className="mt-1.5 text-sm text-muted">
                  {progress.next ? `再 ${progress.toNext?.toLocaleString("zh-TW")} XP 升級為「${progress.next.name}」` : "你已是鑽石會員，享有全部等級福利！"}
                </p>
              </div>
              <p className="text-xs text-muted">
                會員卡狀態：{card ? ASSET_STATUS_LABEL[card.status] : "—"}
                {card?.mockId ? `（${card.mockId}）` : ""}
                <Link href="/membership" className="ml-2 text-neon underline-offset-2 hover:underline">
                  查看會員權益
                </Link>
              </p>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-4 lg:col-span-2">
          <StatCard
            label="可用積分"
            value={<span data-testid="player-points">{user.points.toLocaleString("zh-TW")}</span>}
            hint="不可提領或換現" icon={<Coins className="size-4" aria-hidden />} accent="cyan" />
          <StatCard
            label="累積 XP"
            value={<span data-testid="player-xp">{user.xp.toLocaleString("zh-TW")}</span>}
            hint="兌換不會扣 XP" icon={<TrendingUp className="size-4" aria-hidden />} />
          <StatCard label="收藏數" value={overview.collectionCount} hint="徽章與商城收藏" icon={<Gem className="size-4" aria-hidden />} accent="gold" />
          <StatCard
            label="VIP"
            value={vip.active ? "生效中" : "未開通"}
            hint={vip.active ? `到期 ${formatDate(vip.expiresAt)}` : "NT$ 商品 9 折"}
            icon={<Crown className="size-4" aria-hidden />}
            accent="gold"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle icon={<ListChecks className="size-4" aria-hidden />} action={<Link href="/tasks" className="text-sm text-neon hover:underline">全部任務</Link>}>
            今日任務（{board.today}）
          </CardTitle>
          <ul className="space-y-3">
            {board.tasks.map((t) => (
              <li key={t.code} className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{t.name}</p>
                  <p className="text-xs text-muted">
                    +{t.pointsReward} 積分／+{t.xpReward} XP｜{t.frequency === "DAILY" ? "每日" : "一次性"}
                    {t.progressText ? `｜${t.progressText}` : ""}
                  </p>
                </div>
                <TaskActions code={t.code} status={t.status} actionHref={TASK_LINK[t.code]} pendingLabel={t.code === "DAILY_LOGIN" ? "今日尚未登入" : "尚未達成"} />
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle icon={<Sparkles className="size-4" aria-hidden />} action={<Link href="/shop" className="text-sm text-neon hover:underline">商城</Link>}>
            為你推薦
          </CardTitle>
          {recs.length === 0 ? (
            <EmptyState title="目前沒有可推薦的商品" description="你可能已收藏所有可取得的商品，或需要升級解鎖更多限定商品。" />
          ) : (
            <ul className="space-y-3">
              {recs.map(({ product, reasons }) => (
                <li key={product.id}>
                  <Link
                    href={`/shop/${product.sku}`}
                    className="flex gap-3 rounded-xl border border-line p-3 transition hover:border-brand/60 hover:bg-card-2"
                    data-testid="recommendation"
                  >
                    <ProductArt src={product.imagePath} alt="" rarity={product.rarity} className="w-20 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-ink">{product.title}</p>
                        <RarityBadge rarity={product.rarity} />
                      </div>
                      <PriceTag p={product} />
                      <ul className="mt-1 space-y-0.5 text-xs text-muted">
                        {reasons.slice(0, 3).map((r) => (
                          <li key={r}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle icon={<BellRing className="size-4" aria-hidden />}>站內通知</CardTitle>
        <NotificationList items={notifications} />
      </Card>
    </div>
  );
}
