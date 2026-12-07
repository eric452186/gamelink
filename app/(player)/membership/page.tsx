import { BadgeCheck, Crown, Hexagon, Lock, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MemberCard } from "@/components/brand/MemberCard";
import { VipPurchaseButton } from "@/components/player/VipPurchaseButton";
import { Alert, Badge, Card, CardTitle, PageHeader, ProgressBar } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { ASSET_STATUS_LABEL, VIP_PLAN } from "@/lib/domain/catalog";
import { LEVELS, levelRank } from "@/lib/domain/levels";
import { getMembershipOverview } from "@/lib/services/members";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "會員權益" };

export default async function MembershipPage() {
  const user = await requirePlayer("/membership");
  const now = new Date();
  const ov = getMembershipOverview(user.id, now);
  const nft = getPublicNftConfig();
  const { progress, vip, card } = ov;
  const myRank = levelRank(progress.level.code);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="會員權益"
        title="GameLink 會員分級與 VIP"
        description="忠誠等級完全由累積 XP 決定，高等級享有下層全部福利；VIP 是獨立的付費方案，不改變忠誠等級。"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card id="card">
          <CardTitle icon={<Hexagon className="size-4" aria-hidden />}>數位會員卡</CardTitle>
          <MemberCard
            displayName={user.displayName}
            memberNumber={ov.memberNumber}
            level={progress.level.code}
            levelName={progress.level.name}
            vipActive={vip.active}
            status={card?.status ?? null}
            mockId={card?.mockId ?? null}
            tokenId={card?.tokenId ?? null}
          />
          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">會員編號</dt>
            <dd className="font-mono text-ink">{ov.memberNumber}</dd>
            <dt className="text-muted">發放狀態</dt>
            <dd>
              {card ? (
                <Badge tone={card.status === "CONFIRMED" ? "success" : card.status === "MOCK_ISSUED" ? "warning" : "cyan"}>
                  {ASSET_STATUS_LABEL[card.status]}
                </Badge>
              ) : (
                "—"
              )}
            </dd>
            {card?.mockId ? (
              <>
                <dt className="text-muted">模擬編號</dt>
                <dd className="font-mono text-ink">{card.mockId}</dd>
              </>
            ) : null}
            {card?.status === "CONFIRMED" ? (
              <>
                <dt className="text-muted">Token ID</dt>
                <dd className="font-mono text-ink">#{card.tokenId}</dd>
                <dt className="text-muted">合約</dt>
                <dd className="font-mono text-xs break-all text-ink">{card.contractAddress}</dd>
              </>
            ) : null}
            <dt className="text-muted">取得時間</dt>
            <dd className="text-ink">{formatDateTime(card?.createdAt)}</dd>
          </dl>
          <div className="mt-4">
            {nft.mode === "mock" ? (
              <Alert tone="warning" title="模擬 NFT／未上鏈">
                目前為模擬模式（NFT_MODE=mock）：會員卡是資料庫中的數位會員資格，MOCK 編號不是 tokenId，也不是區塊鏈上的 NFT。
              </Alert>
            ) : card?.status === "CONFIRMED" ? (
              <Alert tone="success" title="已上鏈確認">
                已在 {nft.chainName}（chain ID {nft.chainId}）核對交易收據與 ownerOf（
                <Link href={`/collection/${card.id}`} className="underline">
                  查看鏈上核對
                </Link>
                ）。會員卡只證明會員資格；等級與權益仍以 CRM 資料庫為準，不寫進 NFT metadata。
              </Alert>
            ) : (
              <Alert tone="info" title="鏈上模式">
                你的會員卡資格已建立：先到 <Link href="/profile#wallet" className="underline">個人資料</Link> 以錢包簽名綁定，再到{" "}
                <Link href="/collection" className="underline">收藏庫</Link> 鑄造（{nft.chainName}，chain ID {nft.chainId}）。
              </Alert>
            )}
          </div>
        </Card>

        <Card id="vip">
          <CardTitle icon={<Crown className="size-4" aria-hidden />}>VIP 月卡</CardTitle>
          <div className="rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/10 to-transparent p-5">
            <p className="text-3xl font-bold text-gold">
              NT${VIP_PLAN.priceTwd}
              <span className="ml-1 text-base font-medium text-muted">／{VIP_PLAN.days} 天（模擬）</span>
            </p>
            <ul className="mt-3 space-y-1.5 text-sm text-ink">
              <li className="flex gap-2">
                <BadgeCheck className="size-4 shrink-0 text-gold" aria-hidden /> 所有 NT$ 商品 9 折（整數四捨五入）
              </li>
              <li className="flex gap-2">
                <BadgeCheck className="size-4 shrink-0 text-gold" aria-hidden /> VIP 限定商品與商城優惠提示
              </li>
              <li className="flex gap-2">
                <BadgeCheck className="size-4 shrink-0 text-gold" aria-hidden /> 不自動扣款；續訂從目前到期日再加 30 天
              </li>
            </ul>
          </div>
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-muted">
              目前狀態：
              {vip.active ? (
                <span className="font-semibold text-gold">VIP 生效中，到期 {formatDateTime(vip.expiresAt)}</span>
              ) : vip.expiresAt ? (
                <span className="text-ink">已於 {formatDateTime(vip.expiresAt)} 到期</span>
              ) : (
                <span className="text-ink">尚未開通</span>
              )}
            </p>
            <div>
              <VipPurchaseButton active={vip.active} expiresAt={vip.expiresAt} />
            </div>
            <p className="text-xs text-muted">VIP 方案本身不回饋積分；與行銷優惠券不疊加。所有付款皆為期末專題模擬新台幣交易。</p>
          </div>
        </Card>
      </div>

      <Card id="levels">
        <CardTitle icon={<ShieldCheck className="size-4" aria-hidden />}>會員分級條件與專屬福利</CardTitle>
        <div className="mb-5">
          <div className="mb-1.5 flex justify-between text-sm">
            <span className="text-ink">
              目前：<strong className="text-gold">{progress.level.name}</strong>（XP {progress.xp.toLocaleString("zh-TW")}）
            </span>
            <span className="text-muted">{progress.next ? `距離${progress.next.name}還差 ${progress.toNext} XP` : "已達最高等級"}</span>
          </div>
          <ProgressBar value={progress.percent} label="升級進度" />
        </div>
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {LEVELS.map((l, i) => {
            const unlocked = i <= myRank;
            const current = i === myRank;
            return (
              <li
                key={l.code}
                className={`rounded-2xl border p-4 ${current ? "border-brand bg-brand/10 shadow-glow" : unlocked ? "border-line bg-card-2/50" : "border-line/60 opacity-80"}`}
                aria-current={current ? "true" : undefined}
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold" style={{ color: l.color }}>
                    {l.name}
                  </p>
                  {current ? <Badge tone="brand">目前等級</Badge> : unlocked ? <Badge tone="success">已解鎖</Badge> : <Badge><Lock className="size-3" aria-hidden /> 未解鎖</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted">
                  {l.nextXp ? `XP ${l.minXp.toLocaleString("zh-TW")}–${(l.nextXp - 1).toLocaleString("zh-TW")}` : `XP ≥ ${l.minXp.toLocaleString("zh-TW")}`}
                </p>
                <ul className="mt-3 space-y-1 text-sm text-ink">
                  {l.perks.map((perk) => (
                    <li key={perk} className="flex gap-2">
                      <BadgeCheck className="mt-0.5 size-3.5 shrink-0 text-neon" aria-hidden />
                      {perk}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-xs text-muted">
          XP 來源：任務獎勵、NT$ 模擬購買（每實付 NT$10 得 1 積分與 1 XP）。積分兌換不會扣 XP。升級只更新網站權益，不重新發卡、不改寫 NFT metadata。
        </p>
      </Card>
    </div>
  );
}
