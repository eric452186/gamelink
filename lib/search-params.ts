import type { ZodType } from "zod";

export type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * 頁面用：把 Next.js 的 searchParams（可能是陣列）轉成單值後用 zod 驗證。
 * 驗證失敗不丟錯，回傳 fallback 並標記 invalid，讓頁面顯示提示並改用預設值。
 */
export function parseSearchParams<T>(raw: RawSearchParams, schema: ZodType<T>, fallback: T): { value: T; invalid: boolean } {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (typeof first === "string" && first !== "") flat[k] = first;
  }
  const result = schema.safeParse(flat);
  return result.success ? { value: result.data, invalid: false } : { value: fallback, invalid: true };
}
