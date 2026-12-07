import { History, Receipt, UserRound, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { PreferencesForm } from "@/components/player/PreferencesForm";
import { WalletPanel } from "@/components/player/WalletPanel";
import { Alert, Badge, Card, CardTitle, EmptyState, PageHeader, SimBadge } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requirePlayer } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { formatPrice } from "@/lib/domain/catalog";
import { LEDGER_REASON_LABEL } from "@/lib/services/ledger";
import { getPointsHistory } from "@/lib/services/members";
import { listOrdersForUser } from "@/lib/services/shop";
import { memberNumber } from "@/lib/services/users";
import { walletChangeLocked } from "@/lib/services/wallet";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "個人資料" };

export default async function ProfilePage() {
  const user = await requirePlayer("/profile");
  const ledger = getPointsHistory(user.id, 50);
  const orders = listOrdersForUser(user.id, 50);
  const nft = getPublicNftConfig();

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="個人資料" title="帳號與交易紀錄" description="管理暱稱與喜好分類，查看積分明細與訂單歷史。" actions={<LogoutButton label="登出帳號" className="border border-line" />} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle icon={<UserRound className="size-4" aria-hidden />}>基本資料</CardTitle>
          <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">Email</dt>
            <dd className="text-ink">{user.email}</dd>
            <dt className="text-muted">會員編號</dt>
            <dd className="font-mono text-ink">{memberNumber(user.id)}</dd>
            <dt className="text-muted">加入時間</dt>
            <dd className="text-ink">{formatDateTime(user.createdAt)}</dd>
          </dl>
          <PreferencesForm displayName={user.displayName} preferenceCategory={user.preferenceCategory} />
        </Card>

        <Card id="wallet">
          <CardTitle icon={<Wallet className="size-4" aria-hidden />}>錢包綁定</CardTitle>
          {nft.mode === "mock" ? (
            <Alert tone="info" title="模擬模式不需要錢包">
              目前 NFT_MODE=mock，收藏為資料庫中的數位資格。切換鏈上模式後才會開放以 MetaMask 簽名綁定（不會要求私鑰或助記詞）。
            </Alert>
          ) : (
            <WalletPanel
              chainId={nft.chainId ?? 31337}
              chainName={nft.chainName ?? "EVM 鏈"}
              rpcUrlForWallet={nft.rpcUrlForWallet}
              boundAddress={user.walletAddress}
              locked={walletChangeLocked(user.id)}
            />
          )}
        </Card>
      </div>

      <Card>
        <CardTitle icon={<History className="size-4" aria-hidden />}>積分明細</CardTitle>
        {ledger.length === 0 ? (
          <EmptyState title="還沒有積分紀錄" description="完成任務或模擬購買後，每一筆加扣都會記錄在這裡（含前後餘額）。" />
        ) : (
          <DataTable caption="積分明細">
            <thead>
              <tr>
                <Th>時間</Th>
                <Th>項目</Th>
                <Th>類型</Th>
                <Th className="text-right">積分</Th>
                <Th className="text-right">餘額</Th>
                <Th className="text-right">XP</Th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(r.createdAt)}</Td>
                  <Td>{r.description}</Td>
                  <Td>
                    <Badge tone={r.delta < 0 ? "warning" : "success"}>{LEDGER_REASON_LABEL[r.reason]}</Badge>
                  </Td>
                  <Td className={`text-right font-semibold whitespace-nowrap tabular-nums ${r.delta < 0 ? "text-amber-200" : "text-emerald-300"}`}>
                    {r.delta > 0 ? `+${r.delta}` : r.delta}
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{r.balanceAfter.toLocaleString("zh-TW")}</Td>
                  <Td className="text-right whitespace-nowrap text-muted tabular-nums">{r.xpDelta > 0 ? `+${r.xpDelta}` : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Card>

      <Card>
        <CardTitle icon={<Receipt className="size-4" aria-hidden />} action={<SimBadge />}>
          訂單紀錄
        </CardTitle>
        {orders.length === 0 ? (
          <EmptyState title="還沒有訂單" description="兌換或模擬購買商品、開通 VIP 後會顯示在這裡。" />
        ) : (
          <DataTable caption="訂單紀錄">
            <thead>
              <tr>
                <Th>時間</Th>
                <Th>訂單</Th>
                <Th>品項</Th>
                <Th>付款方式</Th>
                <Th className="text-right">實付</Th>
                <Th className="text-right">回饋</Th>
                <Th>狀態</Th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(o.createdAt)}</Td>
                  <Td className="font-mono whitespace-nowrap">#{o.id}</Td>
                  <Td className="min-w-[6rem]">{o.itemTitle}</Td>
                  <Td className="whitespace-nowrap">{o.priceType === "POINTS" ? "積分兌換" : "NT$（模擬）"}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold">{formatPrice(o.priceType, o.paidAmount)}</span>
                    {o.discountAmount > 0 ? (
                      <span className="block text-xs text-muted">
                        原價 {formatPrice(o.priceType, o.listAmount)}｜{o.discountType === "VIP" ? "VIP" : "優惠券"} −{o.discountAmount}
                      </span>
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
      </Card>
    </div>
  );
}
