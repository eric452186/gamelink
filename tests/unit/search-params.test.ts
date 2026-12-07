import { describe, expect, it } from "vitest";
import { parseSearchParams } from "@/lib/search-params";
import { adminAssetQuerySchema, adminMemberQuerySchema, adminOrderQuerySchema } from "@/lib/validation";

describe("parseSearchParams（後台篩選網址參數）", () => {
  it("合法參數：取第一個值、忽略空字串", () => {
    const r = parseSearchParams({ q: "  ", segment: ["AT_RISK", "VIP"], level: "", sort: "spend", dir: "asc" }, adminMemberQuerySchema, {});
    expect(r.invalid).toBe(false);
    expect(r.value).toEqual({ q: "  ", segment: "AT_RISK", sort: "spend", dir: "asc" });
  });

  it("空白表單送出（全部空字串）等同沒有條件", () => {
    const r = parseSearchParams({ q: "", priceType: "", kind: "" }, adminOrderQuerySchema, {});
    expect(r).toEqual({ value: {}, invalid: false });
  });

  it("非法值不丟錯：回傳 fallback 並標記 invalid", () => {
    expect(parseSearchParams({ sort: "password_hash" }, adminMemberQuerySchema, {})).toEqual({ value: {}, invalid: true });
    expect(parseSearchParams({ level: "PLATINUM" }, adminMemberQuerySchema, {})).toEqual({ value: {}, invalid: true });
    expect(parseSearchParams({ priceType: "BTC" }, adminOrderQuerySchema, {})).toEqual({ value: {}, invalid: true });
    expect(parseSearchParams({ status: "MINTED" }, adminAssetQuerySchema, {})).toEqual({ value: {}, invalid: true });
  });

  it("關鍵字長度上限 100", () => {
    expect(parseSearchParams({ q: "x".repeat(100) }, adminOrderQuerySchema, {}).invalid).toBe(false);
    expect(parseSearchParams({ q: "x".repeat(101) }, adminOrderQuerySchema, {}).invalid).toBe(true);
  });

  it("未知參數被忽略（不影響查詢）", () => {
    const r = parseSearchParams({ status: "CONFIRMED", utm_source: "x" }, adminAssetQuerySchema, {});
    expect(r).toEqual({ value: { status: "CONFIRMED" }, invalid: false });
  });
});
