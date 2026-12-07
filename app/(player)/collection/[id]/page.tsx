import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChainInspectionView } from "@/components/nft/ChainInspectionView";
import { NftActions } from "@/components/nft/NftActions";
import { ProductArt } from "@/components/shop/ProductArt";
import { RarityBadge } from "@/components/shop/ProductCard";
import { Alert, Badge, Card, CardTitle, LinkButton, PageHeader } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { ASSET_KIND_LABEL, ASSET_STATUS_LABEL } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { getAsset, publicAsset } from "@/lib/services/assets";
import { inspectAsset, type ChainInspection } from "@/lib/services/nft";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "鏈上核對" };

export default async function AssetVerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePlayer("/collection");
  const { id: raw } = await params;
  const id = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const row = id > 0 ? getAsset(getDb(), id) : undefined;
  // 只能看自己的收藏；不存在與非本人一律 404
  if (!row || row.user_id !== user.id) notFound();
  const a = publicAsset(row);
  const nft = getPublicNftConfig();

  let inspection: ChainInspection | null = null;
  let chainError: string | null = null;
  if (nft.mode === "chain" && a.status !== "MOCK_ISSUED") {
    try {
      inspection = await inspectAsset({ id: user.id, role: user.role }, a.id);
    } catch (e) {
      chainError = e instanceof AppError ? e.message : "暫時無法讀取鏈上資料。";
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="收藏庫"
        title={a.title}
        description="鏈上核對：伺服器直接向區塊鏈節點查詢，逐項和資料庫紀錄比對；不採信前端提供的任何交易資料。"
        actions={
          <LinkButton href="/collection" variant="secondary">
            <ArrowLeft className="size-4" aria-hidden /> 返回收藏庫
          </LinkButton>
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          {/* 窄螢幕：圖與資料左右並排（圖限寬）；三欄版面時改為上下排列 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] lg:grid-cols-1">
            <div className="mx-auto w-full max-w-[11rem] sm:max-w-none">
              <ProductArt src={a.imagePath} alt={`${a.title} 圖像`} rarity={a.rarity} />
            </div>
            <div>
              <div className="flex flex-wrap gap-1.5">
                <RarityBadge rarity={a.rarity} />
                <Badge>{ASSET_KIND_LABEL[a.kind]}</Badge>
              </div>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted">NFT 狀態</dt>
                <dd className="text-ink" data-testid="asset-status">
                  {ASSET_STATUS_LABEL[a.status]}
                </dd>
                <dt className="text-muted">取得時間</dt>
                <dd className="text-ink">{formatDateTime(a.createdAt)}</dd>
                {a.mockId ? (
                  <>
                    <dt className="text-muted">模擬編號</dt>
                    <dd className="font-mono text-ink">{a.mockId}</dd>
                  </>
                ) : null}
                {a.confirmedAt ? (
                  <>
                    <dt className="text-muted">確認時間</dt>
                    <dd className="text-ink">{formatDateTime(a.confirmedAt)}</dd>
                  </>
                ) : null}
              </dl>
              {a.lastError && a.status !== "CONFIRMED" ? (
                <Alert tone="warning" className="mt-3">
                  {a.lastError}
                </Alert>
              ) : null}
              {nft.mode === "chain" ? (
                <div className="mt-4">
                  <NftActions assetId={a.id} status={a.status} scope="player" walletBound={Boolean(user.walletAddress)} size="md" />
                </div>
              ) : null}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle icon={<ShieldCheck className="size-4" aria-hidden />}>鏈上核對</CardTitle>
          {nft.mode === "mock" || a.status === "MOCK_ISSUED" ? (
            <Alert tone="warning" title="模擬 NFT／未上鏈">
              {nft.mode === "mock"
                ? "目前為模擬模式（NFT_MODE=mock）：這項收藏是資料庫中的數位收藏資格，沒有 tokenId，也沒有鏈上紀錄可以核對。"
                : "這項收藏是在模擬模式發放的，需由管理員執行 npm run nft:migrate-mock 遷移為「待鑄造」後才能鑄造與核對。"}
              {a.mockId ? ` 畫面上的 ${a.mockId} 只是資料庫編號，不是 tokenId。` : ""}
            </Alert>
          ) : chainError ? (
            <Alert tone="error" title="無法完成鏈上核對">
              {chainError}
            </Alert>
          ) : inspection ? (
            <ChainInspectionView inspection={inspection} chainName={nft.chainName ?? "EVM 鏈"} />
          ) : null}
        </Card>
      </div>
    </div>
  );
}
