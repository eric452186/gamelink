import { NextResponse } from "next/server";
import { nftMetadata } from "@/lib/services/nft-metadata";

/**
 * 公開的 NFT metadata（tokenURI 指向這裡）。依 ERC-721 metadata JSON 慣例直接回傳 JSON 物件，
 * 不使用 {data,error} 包裝；內容只有收藏本身的名稱、說明、圖片與屬性，不含任何會員資料。
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params;
  const slug = raw.replace(/\.json$/, "").toLowerCase();
  const meta = /^[a-z0-9-]{1,80}$/.test(slug) ? nftMetadata(slug) : null;
  if (!meta) return NextResponse.json({ error: "metadata not found" }, { status: 404 });
  return NextResponse.json(meta, { headers: { "Cache-Control": "public, max-age=300" } });
}
