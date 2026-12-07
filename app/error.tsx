"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" role="alert">
      <TriangleAlert className="mx-auto size-12 text-amber-300" aria-hidden />
      <h1 className="mt-4 text-2xl font-bold">發生錯誤</h1>
      <p className="mt-2 text-sm text-muted">頁面載入時發生問題，請稍後再試。{error.digest ? `（錯誤代碼：${error.digest}）` : ""}</p>
      <Button className="mt-6" onClick={() => reset()}>
        <RefreshCw className="size-4" aria-hidden /> 重新載入
      </Button>
    </div>
  );
}
