import { FlaskConical, Link2, Link2Off } from "lucide-react";
import { getPublicNftConfig } from "@/lib/config";

/** 全站固定提示：期末專題展示｜模擬交易，並標示目前 NFT 模式。 */
export function DemoRibbon() {
  const nft = getPublicNftConfig();
  return (
    <div className="border-b border-amber-400/20 bg-amber-400/10 text-amber-100">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <FlaskConical className="size-3.5" aria-hidden />
          期末專題展示｜模擬交易
        </span>
        <span className="text-amber-200/80">所有金額皆為模擬新台幣，不接金流、不會實際扣款；積分不可提領或換現。</span>
        {nft.mode === "mock" ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 px-2 py-0.5">
            <Link2Off className="size-3" aria-hidden />
            模擬 NFT／未上鏈
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-neon/40 px-2 py-0.5 text-neon-soft">
            <Link2 className="size-3" aria-hidden />
            鏈上模式：{nft.chainName}（chain ID {nft.chainId}）
            {nft.configured ? "" : "｜尚未完成設定"}
          </span>
        )}
      </div>
    </div>
  );
}
