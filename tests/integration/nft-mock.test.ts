import type { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { POST as adminMintRoute } from "@/app/api/admin/assets/[id]/mint/route";
import { POST as mintRoute } from "@/app/api/assets/[id]/mint/route";
import { POST as reconcileRoute } from "@/app/api/assets/[id]/reconcile/route";
import { GET as metadataRoute } from "@/app/api/nft/metadata/[slug]/route";
import { POST as nonceHandler } from "@/app/api/wallet/nonce/route";
import { POST as verifyHandler } from "@/app/api/wallet/verify/route";
import { getPublicNftConfig } from "@/lib/config";
import { closeDb, getDb } from "@/lib/db";
import type { AssetRow } from "@/lib/services/assets";
import { allMetadataSlugs, nftMetadata, tokenUriFor } from "@/lib/services/nft-metadata";
import { createAdmin, createPlayer, ctx, json, makeReq } from "../helpers/api";

/**
 * 模擬模式（預設 NFT_MODE=mock）下的 NFT 相關 API：不連線區塊鏈、不開放錢包綁定與鑄造，
 * 但公開 metadata 仍可使用。鏈上模式的完整驗收在 tests/chain（npm run test:chain）。
 */

let player: { id: number; token: string };
let other: { id: number; token: string };
let admin: { id: number; token: string };
let card: AssetRow;

const nonceRoute = (req: NextRequest) => nonceHandler(req, ctx());
const verifyRoute = (req: NextRequest) => verifyHandler(req, ctx());
const meta = (slug: string) => metadataRoute(new Request(`http://localhost:3000/api/nft/metadata/${slug}`), { params: Promise.resolve({ slug }) });

beforeAll(async () => {
  closeDb();
  player = await createPlayer({ email: "nft-mock@example.test", name: "模擬模式玩家" });
  other = await createPlayer();
  admin = await createAdmin();
  card = getDb().prepare("SELECT * FROM assets WHERE user_id = ? AND kind = 'MEMBERSHIP'").get(player.id) as AssetRow;
});

afterEach(() => {
  delete process.env.NFT_METADATA_BASE_URL;
});

describe("模擬模式：不綁定錢包、不鑄造", () => {
  it("註冊贈送的會員卡是 MOCK_ISSUED，有 MOCK 編號、沒有 claimId 與 tokenId", () => {
    expect(card).toMatchObject({ status: "MOCK_ISSUED", claim_id: null, token_id: null, tx_hash: null });
    expect(card.mock_id).toMatch(/^MOCK-MEM-\d{6}$/);
  });

  it("錢包 API 回 409 NFT_MOCK_MODE", async () => {
    const nonce = await json(await nonceRoute(makeReq("POST", "/api/wallet/nonce", { token: player.token, body: { address: "0x" + "12".repeat(20), chainId: 31337 } })));
    expect(nonce.status).toBe(409);
    expect(nonce.error?.code).toBe("NFT_MOCK_MODE");
    const verify = await json(await verifyRoute(makeReq("POST", "/api/wallet/verify", { token: player.token, body: { nonce: "a".repeat(32), signature: "0x" + "ab".repeat(65) } })));
    expect(verify.status).toBe(409);
  });

  it("鑄造／核對 API：模擬模式回 409；帶任何參數一律 400；只能操作自己的收藏", async () => {
    const params = ctx({ id: String(card.id) });
    const mint = await json(await mintRoute(makeReq("POST", `/api/assets/${card.id}/mint`, { token: player.token }), params));
    expect(mint.status).toBe(409);
    expect(mint.error?.code).toBe("NFT_MOCK_MODE");
    const withTokenId = await json(await mintRoute(makeReq("POST", `/api/assets/${card.id}/mint`, { token: player.token, body: { tokenId: "1" } }), params));
    expect(withTokenId.status).toBe(400);
    const emptyObject = await json(await mintRoute(makeReq("POST", `/api/assets/${card.id}/mint`, { token: player.token, body: {} }), params));
    expect(emptyObject.status).toBe(409);
    const reconcile = await json(await reconcileRoute(makeReq("POST", `/api/assets/${card.id}/reconcile`, { token: player.token }), params));
    expect(reconcile.status).toBe(409);
    const unauth = await json(await mintRoute(makeReq("POST", `/api/assets/${card.id}/mint`), params));
    expect(unauth.status).toBe(401);
    const asAdminOnPlayerRoute = await json(await mintRoute(makeReq("POST", `/api/assets/${card.id}/mint`, { token: admin.token }), params));
    expect(asAdminOnPlayerRoute.status).toBe(403);
    const playerOnAdminRoute = await json(await adminMintRoute(makeReq("POST", `/api/admin/assets/${card.id}/mint`, { token: other.token }), params));
    expect(playerOnAdminRoute.status).toBe(403);
    expect(getDb().prepare("SELECT status FROM assets WHERE id = ?").pluck().get(card.id)).toBe("MOCK_ISSUED");
  });

  it("前端設定在模擬模式不含任何合約或 RPC 資訊", () => {
    expect(getPublicNftConfig()).toEqual({
      mode: "mock",
      chainId: null,
      chainName: null,
      membershipAddress: null,
      collectiblesAddress: null,
      explorerBaseUrl: null,
      rpcUrlForWallet: null,
      configured: false,
    });
  });
});

describe("NFT metadata（模擬與鏈上模式共用）", () => {
  it("tokenURI 指向 metadata API（.json 結尾），可用 NFT_METADATA_BASE_URL 改為靜態託管位置", () => {
    expect(tokenUriFor({ asset_key: "MEMBERSHIP_CARD" })).toBe("http://localhost:3000/api/nft/metadata/membership-card.json");
    process.env.NFT_METADATA_BASE_URL = "https://static.example.test/gamelink/";
    expect(tokenUriFor({ asset_key: "PRODUCT:SKN-STARNIGHT-001" })).toBe("https://static.example.test/gamelink/item-skn-starnight-001.json");
  });

  it("會員卡、徽章與每個商品都有 metadata；內容不含任何會員資料", async () => {
    const slugs = allMetadataSlugs();
    expect(slugs).toEqual(expect.arrayContaining(["membership-card", "badge-adventurer", "item-skn-starnight-001"]));
    for (const slug of slugs) {
      const m = nftMetadata(slug);
      expect(m, slug).not.toBeNull();
      const text = JSON.stringify(m);
      for (const pii of ["nft-mock@example.test", "模擬模式玩家", "@", "points", "wallet"]) expect(text).not.toContain(pii);
    }
    const res = await meta("item-skn-starnight-001.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("max-age");
    const body = (await res.json()) as { name: string; image: string; attributes: { trait_type: string; value: string }[] };
    expect(body.name).toBe("星夜騎士造型");
    expect(body.image).toBe("http://localhost:3000/items/starnight-knight.svg");
    expect(body.attributes).toContainEqual({ trait_type: "Rarity", value: "Epic" });
    expect(body.attributes).toContainEqual({ trait_type: "Transferable", value: "No (ERC-5192 locked)" });
  });

  it("未知或格式不正確的 slug 回 404", async () => {
    for (const slug of ["item-nope-000", "MEMBERSHIP-CARD!!", "a".repeat(81), "..", ""]) {
      expect((await meta(slug)).status, slug).toBe(404);
    }
  });
});
