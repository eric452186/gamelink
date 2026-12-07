"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, Select, fieldErrors, inputClass } from "@/components/ui/form";
import { Alert, Button } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import { CATEGORY_LABEL, CATEGORY_ORDER, type Category } from "@/lib/domain/catalog";

export function PreferencesForm({ displayName, preferenceCategory }: { displayName: string; preferenceCategory: Category | null }) {
  const router = useRouter();
  const [name, setName] = useState(displayName);
  const [pref, setPref] = useState<string>(preferenceCategory ?? "");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    setMessage(null);
    const res = await apiFetch<{ user: { displayName: string } }>("/api/me/preferences", {
      method: "PATCH",
      body: { displayName: name, preferenceCategory: pref ? (pref as Category) : null },
    });
    setPending(false);
    if (!res.ok) {
      setErrors(fieldErrors(res.details));
      setMessage({ tone: "error", text: res.message });
      return;
    }
    setMessage({ tone: "success", text: "已儲存！推薦商品會依新的喜好調整。" });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
      <Field id="displayName" label="暱稱" error={errors.displayName} hint="最多 20 個字">
        <input
          id="displayName"
          className={inputClass}
          value={name}
          maxLength={20}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={Boolean(errors.displayName)}
          aria-describedby={errors.displayName ? "displayName-error" : "displayName-hint"}
          required
        />
      </Field>
      <Field id="preference" label="喜好分類" hint="用於個人化推薦；不選則依你的收藏紀錄推估" error={errors.preferenceCategory}>
        <Select id="preference" value={pref} onChange={(e) => setPref(e.target.value)} aria-describedby="preference-hint">
          <option value="">未設定（依收藏推估）</option>
          {CATEGORY_ORDER.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" loading={pending}>
          <Save className="size-4" aria-hidden /> 儲存設定
        </Button>
        {message ? <Alert tone={message.tone} className="py-2">{message.text}</Alert> : null}
      </div>
    </form>
  );
}
