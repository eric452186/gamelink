"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { cx } from "@/components/ui/primitives";

export function LogoutButton({ className, label = "登出" }: { className?: string; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col">
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(null);
          const res = await apiFetch<{ loggedOut: boolean }>("/api/auth/logout", { method: "POST", body: {} });
          if (res.ok) {
            router.replace("/login?loggedOut=1");
            router.refresh();
          } else {
            setError(res.message);
            setPending(false);
          }
        }}
        className={cx(
          "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-card-2 hover:text-ink disabled:opacity-60",
          className,
        )}
      >
        <LogOut className="size-4" aria-hidden />
        {pending ? "登出中…" : label}
      </button>
      {error ? (
        <span role="alert" className="px-3 text-xs text-rose-300">
          {error}
        </span>
      ) : null}
    </div>
  );
}
