import { NextResponse, type NextRequest } from "next/server";
import { z, type ZodType } from "zod";

import { AppError, Errors } from "./errors";

export { AppError, Errors };

export interface ApiSuccess<T> {
  data: T;
  error: null;
}
export interface ApiFailure {
  data: null;
  error: { code: string; message: string; details?: unknown };
}
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ data, error: null }, init);
}

export function fail(err: AppError): NextResponse<ApiFailure> {
  const body: ApiFailure = {
    data: null,
    error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
  };
  return NextResponse.json(body, { status: err.status });
}

function zodDetails(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

/** 解析 JSON body 並以 zod 驗證；未知欄位（例如前端偷塞 price、role）一律以 strict schema 拒絕。 */
export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw Errors.badRequest("請求內容必須是 JSON");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw Errors.badRequest("輸入資料格式錯誤", zodDetails(result.error));
  }
  return result.data;
}

export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw Errors.badRequest("查詢參數格式錯誤", zodDetails(result.error));
  }
  return result.data;
}

/** 解析路由上的整數 id */
export function parseId(value: string, label = "id"): number {
  if (!/^\d{1,12}$/.test(value)) throw Errors.badRequest(`${label} 格式錯誤`);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw Errors.badRequest(`${label} 格式錯誤`);
  return n;
}

type RouteCtx<P> = { params: Promise<P> };

/** Route Handler 包裝：統一錯誤格式，不回傳內部堆疊。 */
export function route<P = Record<string, string>>(
  handler: (req: NextRequest, ctx: RouteCtx<P>) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: RouteCtx<P>): Promise<Response> => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof AppError) return fail(e);
      if (e instanceof z.ZodError) return fail(Errors.badRequest("輸入資料格式錯誤", zodDetails(e)));
      const code = (e as { code?: unknown })?.code;
      if (typeof code === "string" && code.startsWith("SQLITE_CONSTRAINT")) {
        return fail(Errors.conflict("CONFLICT", "資料重複或與現有資料衝突"));
      }
      if (code === "SQLITE_BUSY") {
        return fail(new AppError(503, "BUSY", "系統忙碌中，請稍後再試"));
      }
      console.error("[api] unexpected error", e);
      return fail(new AppError(500, "INTERNAL_ERROR", "伺服器發生錯誤，請稍後再試"));
    }
  };
}

/**
 * 不接受任何參數的動作型 API（例如鑄造、核對）：tokenId、交易雜湊、收件地址等一律由伺服器決定，
 * 前端夾帶任何欄位都直接拒絕（400），避免被誤以為可以指定。
 */
export async function rejectAnyBody(req: Request): Promise<void> {
  const text = (await req.text()).trim();
  if (!text) return;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw Errors.badRequest("請求內容必須是 JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length > 0) {
    throw Errors.badRequest("此 API 不接受任何參數：tokenId、交易雜湊與收件錢包都由伺服器決定");
  }
}
