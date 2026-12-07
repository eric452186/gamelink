import { FileCode2, Hexagon, History, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Field, Select } from "@/components/ui/form";
import { Alert, Badge, Button, Card, CardTitle, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { ASSET_KIND_LABEL, ASSET_STATUS_LABEL, type AssetStatus } from "@/lib/domain/catalog";
import { parseSearchParams, type RawSearchParams } from "@/lib/search-params";
import { assetStatusCounts, listAdminAssets, listMintAttempts } from "@/lib/services/admin";
import { formatDateTime } from "@/lib/time";
import { adminAssetQuerySchema } from "@/lib/validation";

export const metadata: Metadata = { title: "NFT 發放" };

const STATUS_ORDER: AssetStatus[] = ["MOCK_ISSUED", "ELIGIBLE", "PENDING", "CONFIRMED", "FAILED"];
const STATUS_TONE: Record<AssetStatus, "warning" | "cyan" | "brand" | "success" | "danger"> = {
  MOCK_ISSUED: "warning",
  ELIGIBLE: "cyan",
  PENDING: "brand",
  CONFIRMED: "success",
  FAILED: "danger",
};
/** 統計卡用的狀態色點（與 Badge 色調一致；標籤文字仍以文字墨色呈現） */
const STATUS_DOT: Record<AssetStatus, string> = {
  MOCK_ISSUED: "bg-amber-400",
  ELIGIBLE: "bg-cyan-400",
  PENDING: "bg-violet-400",
  CONFIRMED: "bg-emerald-400",
  FAILED: "bg-rose-400",
};

function short(hex: string | null | undefined): string {
  if (!hex) return "—";
  return hex.length > 18 ? `${hex.slice(0, 10)}…${hex.slice(-6)}` : hex;
}

export default async function AdminNftsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireAdmin("/admin/nfts");
  const { value: query, invalid } = parseSearchParams(await searchParams, adminAssetQuerySchema, {});
  const nft = getPublicNftConfig();
  const counts = assetStatusCounts();
  const total = STATUS_ORDER.reduce((s, k) => s + counts[k], 0);
  const assets = listAdminAssets(query);
  const attempts = listMintAttempts(30);
  const filtered = Boolean((query.status && query.status !== "ALL") || (query.kind && query.kind !== "ALL"));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Web3"
        title="NFT 發放"
        description="會員卡、成就徽章與商城收藏的發放紀錄。資料庫中的「收藏資格」與鏈上 NFT 分開計算；只有伺服器核對交易收據、事件與 ownerOf 後才標示「已上鏈確認」。"
      />

      {nft.mode === "mock" ? (
        <Alert tone="warning" title="模擬模式（NFT_MODE=mock）">
          目前所有收藏皆為資料庫中的模擬 NFT（MOCK 編號），沒有上鏈、沒有 tokenId。若要示範鏈上鑄造，請依 README 啟動本機 Hardhat 鏈、部署合約並切換 NFT_MODE=chain。
        </Alert>
      ) : (
        <Alert tone="info" title={`鏈上模式：${nft.chainName ?? "未知鏈"}（chainId ${nft.chainId ?? "—"}）`}>
          {nft.configured ? "合約地址與伺服器端 minter 已設定。" : "鏈上設定不完整：請確認合約地址、RPC 與伺服器端 minter 私鑰（僅限獨立測試環境）。"}
          {nft.chainId === 31337 ? " 本機 Hardhat 鏈的預設帳戶是公開的測試帳戶，絕不可用於任何真實資金網路。" : ""}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-3">
        <Card className="2xl:col-span-2">
          <CardTitle icon={<Hexagon className="size-4" aria-hidden />}>狀態統計（共 {total} 筆資格）</CardTitle>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {STATUS_ORDER.map((s) => (
              <div key={s} className="rounded-xl border border-line bg-night-2/50 p-3">
                <dt className="flex items-start gap-1.5 text-xs text-muted">
                  <span className={`mt-1 size-2 shrink-0 rounded-full ${STATUS_DOT[s]}`} aria-hidden />
                  {ASSET_STATUS_LABEL[s]}
                </dt>
                <dd className="mt-2 text-2xl font-bold text-ink">
                  <Link href={`/admin/nfts?status=${s}`} className="hover:text-neon" aria-label={`${ASSET_STATUS_LABEL[s]} ${counts[s]} 筆，篩選`}>
                    {counts[s]}
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <CardTitle icon={<FileCode2 className="size-4" aria-hidden />}>合約資訊</CardTitle>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">模式</dt>
            <dd className="text-ink">{nft.mode === "mock" ? "模擬（未上鏈）" : "鏈上"}</dd>
            <dt className="text-muted">鏈</dt>
            <dd className="text-ink">{nft.chainName ? `${nft.chainName}（${nft.chainId}）` : "—"}</dd>
            <dt className="text-muted">會員卡合約</dt>
            <dd className="font-mono text-xs break-all text-ink">{nft.membershipAddress ?? "—"}</dd>
            <dt className="text-muted">收藏合約</dt>
            <dd className="font-mono text-xs break-all text-ink">{nft.collectiblesAddress ?? "—"}</dd>
            <dt className="text-muted">標準</dt>
            <dd className="text-ink">ERC-721＋ERC-5192（綁定帳戶、不可轉讓）</dd>
          </dl>
        </Card>
      </div>

      {invalid ? <Alert tone="warning">篩選條件格式不正確，已改用預設條件。</Alert> : null}

      <Card>
        <CardTitle icon={<Search className="size-4" aria-hidden />}>發放紀錄</CardTitle>
        <form method="get" action="/admin/nfts" className="mb-4 flex flex-wrap items-end gap-3" role="search" aria-label="篩選 NFT 發放紀錄">
          <Field id="status" label="狀態" className="w-44">
            <Select id="status" name="status" defaultValue={query.status ?? "ALL"}>
              <option value="ALL">全部</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {ASSET_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="kind" label="類型" className="w-44">
            <Select id="kind" name="kind" defaultValue={query.kind ?? "ALL"}>
              <option value="ALL">全部</option>
              <option value="MEMBERSHIP">{ASSET_KIND_LABEL.MEMBERSHIP}</option>
              <option value="BADGE">{ASSET_KIND_LABEL.BADGE}</option>
              <option value="ITEM">{ASSET_KIND_LABEL.ITEM}</option>
            </Select>
          </Field>
          <Button type="submit" variant="secondary">
            套用
          </Button>
          {filtered ? (
            <LinkButton href="/admin/nfts" variant="ghost">
              清除
            </LinkButton>
          ) : null}
          <span className="ml-auto text-sm text-muted">顯示 {assets.length} 筆（最多 300 筆）</span>
        </form>
        {assets.length === 0 ? (
          <EmptyState title="沒有符合條件的資產" />
        ) : (
          <DataTable caption="NFT 發放紀錄" tableClassName="min-w-[900px]">
            <thead>
              <tr>
                <Th>取得時間</Th>
                <Th>會員</Th>
                <Th>收藏</Th>
                <Th>狀態</Th>
                <Th>編號／交易</Th>
                <Th className="text-right">嘗試</Th>
                <Th>
                  <span className="sr-only">操作</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id} data-testid="admin-asset-row">
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(a.createdAt)}</Td>
                  <Td className="min-w-[11rem]">
                    <Link href={`/admin/members/${a.userId}`} className="text-ink hover:text-neon hover:underline">
                      {a.memberName}
                    </Link>
                    <span className="block text-xs break-all text-muted">{a.memberEmail}</span>
                  </Td>
                  <Td className="min-w-[8rem]">
                    {a.title}
                    <span className="block text-xs text-muted">{ASSET_KIND_LABEL[a.kind]}</span>
                  </Td>
                  <Td>
                    <Badge tone={STATUS_TONE[a.status]}>{ASSET_STATUS_LABEL[a.status]}</Badge>
                    {a.lastError ? <span className="mt-1 block max-w-[14rem] text-xs text-rose-300">{a.lastError}</span> : null}
                  </Td>
                  <Td className="font-mono text-xs whitespace-nowrap">
                    {a.tokenId ? `Token #${a.tokenId}` : (a.mockId ?? "—")}
                    {a.txHash ? (
                      <span className="block text-muted" title={a.txHash}>
                        tx {short(a.txHash)}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right tabular-nums">{a.attempts}</Td>
                  <Td className="text-right">
                    <LinkButton href={`/admin/nfts/${a.id}`} size="sm" variant={a.status === "FAILED" ? "danger" : "secondary"} aria-label={`${a.title}（${a.memberName}）${nft.mode === "mock" ? "詳細" : a.status === "FAILED" ? "重試或核對" : "鏈上核對"}`}>
                      {nft.mode === "mock" ? "詳細" : a.status === "FAILED" ? "重試／核對" : "核對"}
                    </LinkButton>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Card>

      <Card>
        <CardTitle icon={<History className="size-4" aria-hidden />}>鑄造嘗試紀錄（最近 30 筆）</CardTitle>
        {attempts.length === 0 ? (
          <EmptyState
            title="尚無鑄造嘗試"
            description={nft.mode === "mock" ? "模擬模式不會送出鏈上交易，因此沒有鑄造紀錄。" : "玩家綁定錢包並按下鑄造後，每次送出的交易都會記錄在這裡。"}
          />
        ) : (
          <DataTable caption="鑄造嘗試紀錄" tableClassName="min-w-[880px]">
            <thead>
              <tr>
                <Th>更新時間</Th>
                <Th>收藏</Th>
                <Th>鏈</Th>
                <Th>交易</Th>
                <Th>狀態</Th>
                <Th>錯誤</Th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(m.updated_at)}</Td>
                  <Td>{m.asset_title}</Td>
                  <Td className="whitespace-nowrap">{m.chain_id}</Td>
                  <Td className="font-mono text-xs" title={m.tx_hash ?? undefined}>
                    {short(m.tx_hash)}
                  </Td>
                  <Td>
                    <Badge tone={m.status === "CONFIRMED" ? "success" : m.status === "FAILED" ? "danger" : "brand"}>{m.status}</Badge>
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
