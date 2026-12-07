import { Gem, Hexagon, ShieldCheck, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { NftActions } from "@/components/nft/NftActions";
import { RarityBadge } from "@/components/shop/ProductCard";
import { ProductArt } from "@/components/shop/ProductArt";
import { Alert, Badge, Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { getPublicNftConfig, type PublicNftConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { ASSET_KIND_LABEL, ASSET_STATUS_LABEL, CATEGORY_LABEL, type AssetKind, type AssetStatus } from "@/lib/domain/catalog";
import { listAssets, publicAsset, type PublicAsset } from "@/lib/services/assets";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "收藏庫" };

const SOURCE_LABEL: Record<PublicAsset["sourceType"], string> = {
  REGISTRATION: "註冊贈送",
  TASK: "任務獎勵",
  ORDER: "商城取得",
};

const STATUS_TONE: Record<AssetStatus, "warning" | "cyan" | "brand" | "success" | "danger"> = {
  MOCK_ISSUED: "warning",
  ELIGIBLE: "cyan",
  PENDING: "brand",
  CONFIRMED: "success",
  FAILED: "danger",
};

function short(hex: string | null): string {
  if (!hex) return "—";
  return hex.length > 18 ? `${hex.slice(0, 10)}…${hex.slice(-6)}` : hex;
}

function AssetCard({ a, nft, walletBound }: { a: PublicAsset; nft: PublicNftConfig; walletBound: boolean }) {
  const explorer = a.status === "CONFIRMED" && a.txHash && nft.explorerBaseUrl && a.chainId !== 31337 ? `${nft.explorerBaseUrl}/tx/${a.txHash}` : null;
  return (
    <li className="gl-card flex flex-col p-4" data-testid={`asset-${a.assetKey}`}>
      <ProductArt src={a.imagePath} alt={`${a.title} 圖像`} rarity={a.rarity} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <RarityBadge rarity={a.rarity} />
        <Badge>{ASSET_KIND_LABEL[a.kind]}</Badge>
        {a.category && a.kind !== "BADGE" ? <Badge>{CATEGORY_LABEL[a.category]}</Badge> : null}
      </div>
      <h3 className="mt-2 font-semibold text-ink">{a.title}</h3>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted">來源</dt>
        <dd className="text-ink">
          {SOURCE_LABEL[a.sourceType]}
          {a.sourceOrderId ? `（訂單 #${a.sourceOrderId}）` : ""}
        </dd>
        <dt className="text-muted">取得</dt>
        <dd className="text-ink">{formatDateTime(a.createdAt)}</dd>
        <dt className="text-muted">NFT 狀態</dt>
        <dd>
          <Badge tone={STATUS_TONE[a.status]}>{ASSET_STATUS_LABEL[a.status]}</Badge>
        </dd>
        {a.mockId ? (
          <>
            <dt className="text-muted">模擬編號</dt>
            <dd className="font-mono text-ink">{a.mockId}</dd>
          </>
        ) : null}
        {a.status === "CONFIRMED" ? (
          <>
            <dt className="text-muted">Token ID</dt>
            <dd className="font-mono text-ink">#{a.tokenId}</dd>
            <dt className="text-muted">合約</dt>
            <dd className="font-mono break-all text-ink" title={a.contractAddress ?? ""}>
              {short(a.contractAddress)}
            </dd>
            <dt className="text-muted">交易</dt>
            <dd className="font-mono break-all text-ink" title={a.txHash ?? ""}>
              {explorer ? (
                <a href={explorer} target="_blank" rel="noreferrer" className="text-neon underline">
                  {short(a.txHash)}
                </a>
              ) : (
                short(a.txHash)
              )}
            </dd>
            <dt className="text-muted">持有錢包</dt>
            <dd className="font-mono break-all text-ink">{short(a.mintWallet)}</dd>
          </>
        ) : null}
        {a.status === "PENDING" && a.txHash ? (
          <>
            <dt className="text-muted">交易</dt>
            <dd className="font-mono break-all text-ink" title={a.txHash}>
              {short(a.txHash)}（等待確認）
            </dd>
          </>
        ) : null}
        {(a.status === "FAILED" || a.status === "PENDING" || a.status === "ELIGIBLE") && a.lastError ? (
          <>
            <dt className="text-muted">{a.status === "FAILED" ? "失敗原因" : "備註"}</dt>
            <dd className={a.status === "FAILED" ? "text-rose-300" : "text-amber-200"}>{a.lastError}</dd>
          </>
        ) : null}
      </dl>
      {nft.mode === "chain" && a.status !== "MOCK_ISSUED" ? (
        <div className="mt-auto space-y-2 pt-3">
          <NftActions assetId={a.id} status={a.status} scope="player" walletBound={walletBound} />
          <Link href={`/collection/${a.id}`} className="inline-flex items-center gap-1 text-xs text-neon underline" data-testid={`verify-link-${a.id}`}>
            <ShieldCheck className="size-3.5" aria-hidden /> 查看鏈上核對
          </Link>
        </div>
      ) : null}
    </li>
  );
}

export default async function CollectionPage() {
  const user = await requirePlayer("/collection");
  const nft = getPublicNftConfig();
  const assets = listAssets(getDb(), user.id).map(publicAsset);
  const groups: { kind: AssetKind; title: string }[] = [
    { kind: "MEMBERSHIP", title: "會員卡" },
    { kind: "BADGE", title: "成就徽章" },
    { kind: "ITEM", title: "商城收藏" },
  ];
  const nonCard = assets.filter((a) => a.kind !== "MEMBERSHIP").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="收藏庫"
        title="我的數位收藏"
        description="會員卡、成就徽章與商城收藏。每項收藏都對應資料庫中的資產資格；同一資產每人只會取得一次。"
        actions={
          <LinkButton href="/shop" variant="secondary">
            <Store className="size-4" aria-hidden /> 前往商城
          </LinkButton>
        }
      />
      {nft.mode === "mock" ? (
        <Alert tone="warning" title="模擬 NFT／未上鏈（NFT_MODE=mock）">
          目前收藏是資料庫中的數位收藏資格，畫面上的 MOCK 編號不是 tokenId，也不是區塊鏈上的 NFT。切換為鏈上模式並鑄造、核對 ownerOf 後才會顯示為「已上鏈確認」。
        </Alert>
      ) : (
        <Alert tone="info" title={`鏈上模式：${nft.chainName ?? "未設定"}（chain ID ${nft.chainId ?? "—"}）`}>
          {user.walletAddress ? (
            <>鑄造會送到你綁定的錢包 {user.walletAddress.slice(0, 6)}…{user.walletAddress.slice(-4)}。</>
          ) : (
            <>
              請先到 <Link href="/profile#wallet" className="underline">個人資料</Link> 以錢包簽名綁定錢包，再回來鑄造。
            </>
          )}
          伺服器確認交易收據、ClaimMinted 事件與 ownerOf 後才標示「已上鏈確認」；本機鏈不提供區塊瀏覽器連結。
        </Alert>
      )}

      {groups.map((g) => {
        const list = assets.filter((a) => a.kind === g.kind);
        return (
          <section key={g.kind} aria-labelledby={`group-${g.kind}`}>
            <h2 id={`group-${g.kind}`} className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
              {g.kind === "MEMBERSHIP" ? <Hexagon className="size-5 text-neon" aria-hidden /> : <Gem className="size-5 text-neon" aria-hidden />}
              {g.title}
              <span className="text-sm font-normal text-muted">（{list.length}）</span>
            </h2>
            {list.length === 0 ? (
              <EmptyState
                title={g.kind === "BADGE" ? "還沒有徽章" : "還沒有商城收藏"}
                description={g.kind === "BADGE" ? "完成「進階挑戰：開啟星門」即可取得冒險者徽章。" : "用積分兌換或模擬購買限定外觀，收藏就會出現在這裡。"}
                action={
                  <LinkButton href={g.kind === "BADGE" ? "/tasks#stargate" : "/shop"} variant="secondary" size="sm">
                    {g.kind === "BADGE" ? "前往挑戰" : "逛商城"}
                  </LinkButton>
                }
              />
            ) : (
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((a) => (
                  <AssetCard key={a.id} a={a} nft={nft} walletBound={Boolean(user.walletAddress)} />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {nonCard === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            小提示：先到 <Link href="/tasks" className="text-neon underline">任務挑戰</Link> 領取每日登入與冒險獎勵，累積積分後就能兌換第一件收藏。
          </p>
        </Card>
      ) : null}
    </div>
  );
}
