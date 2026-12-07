"use client";

/** 前端呼叫 /api/* 的小工具：統一處理 {data,error} 格式與網路錯誤。 */
export type ClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

export async function apiFetch<T>(
  url: string,
  init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<ClientResult<T>> {
  try {
    const res = await fetch(url, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as
      | { data: T; error: null }
      | { data: null; error: { code: string; message: string; details?: unknown } }
      | null;
    if (!json) {
      return { ok: false, status: res.status, code: "BAD_RESPONSE", message: `伺服器回應異常（HTTP ${res.status}）` };
    }
    if (json.error) {
      return { ok: false, status: res.status, code: json.error.code, message: json.error.message, details: json.error.details };
    }
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, status: 0, code: "NETWORK_ERROR", message: "網路連線失敗，請確認伺服器是否啟動" };
  }
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
