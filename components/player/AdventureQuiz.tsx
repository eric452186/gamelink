"use client";

import { BookOpen, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, cx } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import type { TaskStatus } from "@/lib/services/tasks";
import { TaskActions } from "./TaskActions";

type Question = { id: string; prompt: string; options: { id: string; label: string }[] };

/**
 * 每日冒險：閱讀世界觀情報後回答三題。題目由伺服器挑選（不含答案），
 * 送出後由伺服器評分；前端無法得知正解，也無法指定獎勵。
 */
export function AdventureQuiz({ briefing, questions, status }: { briefing: string[]; questions: Question[]; status: TaskStatus }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const allAnswered = questions.every((q) => answers[q.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setResult(null);
    const res = await apiFetch<{ passed: boolean; correct?: number; total?: number }>("/api/tasks/DAILY_ADVENTURE/complete", {
      body: { answers },
    });
    setPending(false);
    if (!res.ok) {
      setResult({ tone: "error", text: res.message });
      return;
    }
    if (res.data.passed) {
      setResult({ tone: "success", text: "冒險成功！三題全對，可以領取 200 積分與 200 XP。" });
      router.refresh();
    } else {
      setResult({ tone: "error", text: `答對 ${res.data.correct ?? 0}／${res.data.total ?? 3} 題。重新閱讀冒險情報後再試一次吧！` });
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-neon/25 bg-neon/5 p-4">
        <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-neon-soft">
          <BookOpen className="size-4" aria-hidden /> 冒險情報：星鏈大陸「奈克瑟利亞」
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          {briefing.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      {status !== "NEEDS_ACTION" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-emerald-200">
            {status === "CLAIMABLE" ? "今日冒險已完成！記得領取獎勵。" : "今天的冒險獎勵已領取，明天會有新的題目。"}
          </p>
          <TaskActions code="DAILY_ADVENTURE" status={status} />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" aria-label="每日冒險問答">
          {questions.map((q, i) => (
            <fieldset key={q.id} className="rounded-xl border border-line p-4">
              <legend className="px-1 text-sm font-medium text-ink">
                第 {i + 1} 題：{q.prompt}
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {q.options.map((o) => {
                  const checked = answers[q.id] === o.id;
                  return (
                    <label
                      key={o.id}
                      className={cx(
                        "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                        checked ? "border-neon bg-neon/10 text-ink" : "border-line text-muted hover:border-brand/60 hover:text-ink",
                      )}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={o.id}
                        checked={checked}
                        onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                        className="accent-cyan-400"
                      />
                      {o.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={pending} disabled={!allAnswered}>
              <Send className="size-4" aria-hidden /> 送出答案
            </Button>
            {!allAnswered ? <span className="text-xs text-muted">三題都作答後才能送出</span> : null}
          </div>
          {result ? <Alert tone={result.tone}>{result.text}</Alert> : null}
        </form>
      )}
    </div>
  );
}
