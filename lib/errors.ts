/** 統一的業務錯誤（不依賴 Next.js，service 層、腳本與測試皆可使用）。 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  badRequest: (message = "輸入資料格式錯誤", details?: unknown) =>
    new AppError(400, "VALIDATION_ERROR", message, details),
  unauthorized: (message = "請先登入") => new AppError(401, "UNAUTHORIZED", message),
  forbidden: (message = "權限不足") => new AppError(403, "FORBIDDEN", message),
  notFound: (message = "找不到資源") => new AppError(404, "NOT_FOUND", message),
  conflict: (code: string, message: string, details?: unknown) => new AppError(409, code, message, details),
  rule: (status: 400 | 403 | 409, code: string, message: string) => new AppError(status, code, message),
  tooMany: (message = "嘗試次數過多，請稍後再試") => new AppError(429, "RATE_LIMITED", message),
};
