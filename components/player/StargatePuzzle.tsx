"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, cx } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import type { TaskStatus } from "@/lib/services/tasks";
import { TaskActions } from "./TaskActions";

type Stage = { id: string; title: string; options: readonly { id: string; label: string }[] };

/** 進階挑戰：星門三段抉擇。正確路線只存在伺服器端。 */
export function StargatePuzzle({ hint, stages, status }: { hint: string; stages: readonly Stage[]; status: TaskStatus }) {
  const router = useRouter();
  const [path, setPath] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function choose(optionId: string) {
    const next = [...path, optionId];
    setResult(null);
    if (next.length < stages.length) {
      setPath(next);
      return;
    }
    setPending(true);
    setPath(next);
    const res = await apiFetch<{ passed: boolean; failedAt: number | null }>("/api/tasks/ADVANCED_CHALLENGE/complete", { body: { path: next } });
    setPending(false);
    if (!res.ok) {
      setResult({ tone: "error", text: res.message });
      setPath([]);
      return;
    }
    if (res.data.passed) {
      setResult({ tone: "success", text: "星門開啟！你通過了進階挑戰，可以領取 300 積分與「冒險者徽章」資格。" });
      router.refresh();
    } else {
      const at = res.data.failedAt ?? 0;
      setResult({ tone: "error", text: `星門在「${stages[at]?.title ?? "某一關"}」失去光芒……再讀一次守衛的低語，重新挑戰。` });
      setPath([]);
    }
  }

  if (status !== "NEEDS_ACTION") {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-emerald-200">
          {status === "CLAIMABLE" ? "你已破解星門！領取獎勵即可獲得冒險者徽章資格。" : "已完成進階挑戰並領取獎勵（一次性任務）。"}
        </p>
        <TaskActions code="ADVANCED_CHALLENGE" status={status} />
      </div>
    );
  }

  const current = stages[path.length];
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-brand/30 bg-brand/10 p-4 text-sm text-brand-soft">{hint}</p>
      <ol className="flex flex-wrap gap-2" aria-label="挑戰進度">
        {stages.map((s, i) => (
          <li
            key={s.id}
            className={cx(
              "rounded-full border px-3 py-1 text-xs",
              i < path.length ? "border-neon/50 bg-neon/10 text-neon-soft" : i === path.length ? "border-brand bg-brand/20 text-ink" : "border-line text-muted",
            )}
          >
            {s.title}
            {i < path.length ? "：" + (s.options.find((o) => o.id === path[i])?.label ?? "") : ""}
          </li>
        ))}
      </ol>
      {current ? (
        <div role="group" aria-label={current.title} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {current.options.map((o) => (
            <Button key={o.id} variant="secondary" disabled={pending} onClick={() => choose(o.id)} className="h-auto py-3">
              <Sparkles className="size-4 text-neon" aria-hidden />
              {o.label}
            </Button>
          ))}
        </div>
      ) : null}
      {path.length > 0 && !pending && current ? (
        <Button variant="ghost" size="sm" onClick={() => setPath([])}>
          <RotateCcw className="size-4" aria-hidden /> 重新選擇
        </Button>
      ) : null}
      {result ? <Alert tone={result.tone}>{result.text}</Alert> : null}
    </div>
  );
}
