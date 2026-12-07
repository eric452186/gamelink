import { Compass } from "lucide-react";
import { LinkButton } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-lg flex-1 px-4 py-20 text-center">
      <Compass className="mx-auto size-12 text-neon" aria-hidden />
      <p className="mt-4 text-sm font-semibold tracking-widest text-neon">404</p>
      <h1 className="mt-1 text-2xl font-bold">這條路線不在地圖上</h1>
      <p className="mt-2 text-sm text-muted">找不到你要的頁面，可能已被移除或網址有誤。</p>
      <div className="mt-6 flex justify-center gap-3">
        <LinkButton href="/">回到首頁</LinkButton>
        <LinkButton href="/dashboard" variant="secondary">
          會員中心
        </LinkButton>
      </div>
    </main>
  );
}
