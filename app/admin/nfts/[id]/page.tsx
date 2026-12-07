import { ArrowLeft, History, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChainInspectionView } from "@/components/nft/ChainInspectionView";
import { NftActions } from "@/components/nft/NftActions";
import { Alert, Badge, Card, CardTitle, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { ASSET_KIND_LABEL, ASSET_STATUS_LABEL } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { getAdminAsset, listMintAttempts } from "@/lib/services/admin";
import { inspectAsset, type ChainInspection } from "@/lib/services/nft";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "NFT 鏈上核對" };

export default async function AdminAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin("/admin/nfts");
  const { id: raw } = await params;
  const id = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const a = id > 0 ? getAdminAsset(id) : null;
  if (!a) notFound();
  const nft = getPublicNftConfig();
  const attempts = listMintAttempts(50, a.id);

  let inspection: ChainInspection | null = null;
  let chainError: string | null = null;
  if (nft.mode === "chain" && a.status !== "MOCK_ISSUED") {
    try {
      inspection = await inspectAsset({ id: admin.id, role: admin.role }, a.id);
    } catch (e) {
      chainError = e instanceof AppError ? e.message : "暫時無法讀取鏈上資料。";
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="NFT 發放"
        title={`${a.title}（資產 #${a.id}）`}
        description="直接向區塊鏈節點查詢並和資料庫比對。重試鑄造只會鑄造到會員已簽名綁定的錢包。"
        actions={
          <LinkButton href="/admin/nfts" variant="secondary">
            <ArrowLeft className="size-4" aria-hidden /> 返回發放紀錄
          </LinkButton>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle>資產與會員</CardTitle>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">會員</dt>
            <dd>
              <Link href={`/admin/members/${a.userId}`} className="text-ink hover:text-neon hover:underline">
                {a.memberName}
              </Link>
              <span className="block text-xs break-all text-muted">{a.memberEmail}</span>
            </dd>
            <dt className="text-muted">綁定錢包</dt>
            <dd className="font-mono text-xs break-all text-ink">{a.memberWallet ?? "尚未綁定"}</dd>
            <dt className="text-muted">類型</dt>
            <dd className="text-ink">{ASSET_KIND_LABEL[a.kind]}</dd>
            <dt className="text-muted">狀態</dt>
            <dd>
              <Badge tone={a.status === "CONFIRMED" ? "success" : a.status === "FAILED" ? "danger" : a.status === "MOCK_ISSUED" ? "warning" : "brand"}>
                {ASSET_STATUS_LABEL[a.status]}
              </Badge>
            </dd>
            <dt className="text-muted">取得時間</dt>
            <dd className="text-ink">{formatDateTime(a.createdAt)}</dd>
            {a.mockId ? (
              <>
                <dt className="text-muted">模擬編號</dt>
                <dd className="font-mono text-ink">{a.mockId}</dd>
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
              <NftActions assetId={a.id} status={a.status} scope="admin" walletBound={Boolean(a.memberWallet)} />
            </div>
          ) : null}
        </Card>
        <Card className="xl:col-span-2">
          <CardTitle icon={<ShieldCheck className="size-4" aria-hidden />}>鏈上核對</CardTitle>
          {nft.mode === "mock" || a.status === "MOCK_ISSUED" ? (
            <Alert tone="warning" title="模擬 NFT／未上鏈">
              {nft.mode === "mock" ? "目前為模擬模式（NFT_MODE=mock），沒有鏈上紀錄可以核對。" : "模擬模式發放的收藏，需先執行 npm run nft:migrate-mock 遷移為「待鑄造」。"}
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
      <Card>
        <CardTitle icon={<History className="size-4" aria-hidden />}>這項資產的鑄造嘗試</CardTitle>
        {attempts.length === 0 ? (
          <EmptyState title="尚無鑄造嘗試" />
        ) : (
          <DataTable caption="鑄造嘗試" tableClassName="min-w-[720px]">
            <thead>
              <tr>
                <Th>更新時間</Th>
                <Th>交易</Th>
                <Th>狀態</Th>
                <Th>錯誤</Th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(m.updated_at)}</Td>
                  <Td className="font-mono text-xs break-all">{m.tx_hash ?? "—"}</Td>
                  <Td>
                    <Badge tone={m.status === "CONFIRMED" || m.status === "RECONCILED" ? "success" : m.status === "FAILED" ? "danger" : "brand"}>{m.status}</Badge>
                  </Td>
                  <Td className="max-w-[18rem] text-xs text-rose-300">{m.error ?? ""}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Card>
    </div>
  );
}
