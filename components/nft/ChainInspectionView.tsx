import { CircleCheck, CircleMinus, CircleX, ExternalLink } from "lucide-react";
import { Alert } from "@/components/ui/primitives";
import type { ChainCheck, ChainInspection } from "@/lib/services/nft";
import { formatDateTime } from "@/lib/time";

const STATE = {
  pass: { icon: CircleCheck, text: "通過", className: "text-emerald-300" },
  fail: { icon: CircleX, text: "不一致", className: "text-rose-300" },
  skip: { icon: CircleMinus, text: "略過", className: "text-muted" },
} as const;

function CheckRow({ c }: { c: ChainCheck }) {
  const s = STATE[c.state];
  const Icon = s.icon;
  return (
    <li className="rounded-xl border border-line bg-night-2/40 p-3" data-testid={`check-${c.key}`} data-state={c.state}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
        <span className={`inline-flex items-center gap-1 ${s.className}`}>
          <Icon className="size-4" aria-hidden />
          {s.text}
        </span>
        <span className="font-mono">{c.label}</span>
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted">預期（資料庫）</dt>
        <dd className="font-mono break-all text-ink">{c.expected}</dd>
        <dt className="text-muted">鏈上查詢</dt>
        <dd className={`font-mono break-all ${c.state === "fail" ? "text-rose-200" : "text-ink"}`}>{c.actual}</dd>
      </dl>
    </li>
  );
}

/** 鏈上核對結果（伺服器直接向節點查詢，逐項和資料庫比對） */
export function ChainInspectionView({ inspection, chainName }: { inspection: ChainInspection; chainName: string }) {
  const i = inspection;
  return (
    <div className="space-y-4" data-testid="chain-inspection">
      {i.verified ? (
        <Alert tone="success" title="鏈上核對一致">
          Token #{i.tokenId} 確實存在於 {chainName}，持有者、tokenURI、不可轉讓狀態與鑄造交易都和資料庫紀錄相符。
        </Alert>
      ) : i.mismatch ? (
        <Alert tone="error" title="鏈上資料與資料庫不一致">
          請按「核對鏈上狀態」讓伺服器依 claimId 與交易收據更新紀錄；在核對通過前不會標示為已上鏈。
        </Alert>
      ) : (
        <Alert tone="info" title="尚未上鏈">
          {i.status === "PENDING" ? "鑄造交易已送出，等待區塊確認；稍後按「核對鏈上狀態」更新。" : "這項收藏還沒有鏈上 NFT。綁定錢包後即可鑄造。"}
        </Alert>
      )}

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">鏈</dt>
        <dd className="text-ink">
          {chainName}（chain ID {i.chainId}）
        </dd>
        <dt className="text-muted">合約地址</dt>
        <dd className="font-mono text-xs break-all text-ink">{i.contractAddress}</dd>
        <dt className="text-muted">資格 claimId</dt>
        <dd className="font-mono text-xs break-all text-ink">{i.claimId ?? "—"}</dd>
        <dt className="text-muted">Token ID</dt>
        <dd className="font-mono text-ink" data-testid="inspection-token">
          {i.tokenId ? `#${i.tokenId}` : "—"}
        </dd>
        <dt className="text-muted">交易雜湊</dt>
        <dd className="font-mono text-xs break-all text-ink" data-testid="inspection-tx">
          {i.txHash ? (
            i.explorerTxUrl ? (
              <a href={i.explorerTxUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-neon underline">
                {i.txHash} <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : (
              i.txHash
            )
          ) : (
            "—"
          )}
        </dd>
        <dt className="text-muted">核對時間</dt>
        <dd className="text-ink">{formatDateTime(i.checkedAt)}</dd>
      </dl>
      {i.txHash && !i.explorerTxUrl && i.chainId === 31337 ? (
        <p className="text-xs text-muted">本機 Hardhat 鏈沒有區塊瀏覽器；可用 blockchain/ 的 npm run check:owner 從終端機查 ownerOf 與 tokenURI。</p>
      ) : null}

      <ol className="space-y-2" aria-label="鏈上核對項目">
        {i.checks.map((c) => (
          <CheckRow key={c.key} c={c} />
        ))}
      </ol>
    </div>
  );
}
