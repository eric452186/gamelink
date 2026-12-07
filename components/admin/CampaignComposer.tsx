"use client";

import { Eye, Save, Send, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Select, fieldErrors, inputClass } from "@/components/ui/form";
import { Alert, Button } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import { SEGMENT_DEFINITION, SEGMENT_LABEL, type Segment } from "@/lib/domain/catalog";

type Preview = { segment: Segment; label: string; count: number; sample: string[] };

const SEGMENT_OPTIONS: Segment[] = ["AT_RISK", "NEW", "ACTIVE", "HIGH_VALUE", "VIP", "ALL"];

/** datetime-local（台北時間）→ 帶 +08:00 的 ISO 字串 */
function taipeiLocalToIso(value: string): string {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00+08:00` : value;
}

/**
 * 行銷活動編輯器：選擇分群、預覽受眾、建立草稿。
 * 草稿建立後在活動列表按「送出」，伺服器會在送出當下重新計算受眾並寫入收件快照。
 */
export function CampaignComposer({ defaultExpiry, minExpiry }: { defaultExpiry: string; minExpiry: string }) {
  const router = useRouter();
  const [segment, setSegment] = useState<Segment>("AT_RISK");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function loadPreview(target: Segment) {
    setPreviewing(true);
    const res = await apiFetch<Preview>("/api/admin/campaigns/preview", { body: { segment: target } });
    setPreviewing(false);
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
      return;
    }
    setPreview(res.data);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setPending(true);
    setErrors({});
    setNotice(null);
    const res = await apiFetch<{ campaign: { id: number; title: string } }>("/api/admin/campaigns", {
      body: {
        title: String(fd.get("title") ?? ""),
        message: String(fd.get("message") ?? ""),
        segment,
        couponEnabled: fd.get("couponEnabled") === "on",
        expiresAt: taipeiLocalToIso(String(fd.get("expiresAt") ?? "")),
      },
    });
    setPending(false);
    if (!res.ok) {
      setErrors(fieldErrors(res.details));
      setNotice({ tone: "error", text: res.message });
      return;
    }
    form.reset();
    setSegment("AT_RISK");
    setPreview(null);
    setNotice({ tone: "success", text: `已建立草稿「${res.data.campaign.title}」。請在下方活動列表確認受眾後按「送出」。` });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 lg:grid-cols-2" noValidate aria-label="建立行銷活動">
      <Field id="c-title" label="活動標題" error={errors.title}>
        <input id="c-title" name="title" required maxLength={60} defaultValue="好久不見！回歸冒險禮" className={inputClass} />
      </Field>
      <Field id="c-segment" label="目標分群" hint={SEGMENT_DEFINITION[segment]} error={errors.segment}>
        <Select
          id="c-segment"
          name="segment"
          value={segment}
          onChange={(e) => {
            setSegment(e.target.value as Segment);
            setPreview(null);
          }}
        >
          {SEGMENT_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {SEGMENT_LABEL[s]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="c-message" label="通知內容" error={errors.message} className="lg:col-span-2">
        <textarea
          id="c-message"
          name="message"
          required
          maxLength={500}
          rows={3}
          defaultValue="冒險者，星鏈大陸想念你！回來完成今日任務，並使用回歸券購買任一 NT$ 限定外觀享 9 折（模擬交易）。"
          className={inputClass}
        />
      </Field>
      <Field id="c-expires" label="有效期限（台北時間）" hint="通知與優惠券在此時間後失效" error={errors.expiresAt}>
        <input id="c-expires" name="expiresAt" type="datetime-local" required min={minExpiry} defaultValue={defaultExpiry} className={inputClass} />
      </Field>
      <div className="flex items-end">
        <label htmlFor="c-coupon" className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-3 text-sm text-ink">
          <input id="c-coupon" name="couponEnabled" type="checkbox" defaultChecked className="mt-0.5 size-4 accent-violet-500" />
          <span>
            附 9 折優惠券（例如回歸券）
            <span className="block text-xs text-muted">NT$ 商品 9 折、每位會員一次；不可與 VIP 9 折疊加，不適用積分商品與 VIP 方案。</span>
          </span>
        </label>
      </div>

      <div className="rounded-xl border border-line bg-night-2/50 p-4 lg:col-span-2" aria-live="polite">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" loading={previewing} onClick={() => loadPreview(segment)} data-testid="preview-audience">
            <Eye className="size-4" aria-hidden /> 預覽受眾
          </Button>
          {preview ? (
            <p className="text-sm text-ink" data-testid="preview-count">
              <Users className="mr-1 inline size-4 text-neon" aria-hidden />
              目前符合「{preview.label}」：<strong>{preview.count}</strong> 位
              {preview.sample.length ? <span className="text-muted">（例如：{preview.sample.join("、")}）</span> : null}
            </p>
          ) : (
            <p className="text-sm text-muted">預覽為當下人數；正式送出時會重新計算並建立收件快照。</p>
          )}
        </div>
      </div>

      {notice ? (
        <Alert tone={notice.tone} className="lg:col-span-2">
          {notice.text}
        </Alert>
      ) : null}

      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" loading={pending} data-testid="create-campaign">
          <Save className="size-4" aria-hidden /> 建立草稿
        </Button>
      </div>
    </form>
  );
}

/** 送出／補發：先預覽受眾，再確認送出（收件快照不重複發送）。 */
export function SendCampaignButton({
  campaign,
}: {
  campaign: { id: number; title: string; status: "DRAFT" | "SENT"; segmentLabel: string; expired: boolean };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const resend = campaign.status === "SENT";

  async function openDialog() {
    setOpen(true);
    setError(null);
    setPreview(null);
    setLoading(true);
    const res = await apiFetch<{ preview: Preview }>(`/api/admin/campaigns/${campaign.id}/preview`, { method: "POST" });
    setLoading(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setPreview(res.data.preview);
  }

  async function send() {
    setPending(true);
    setError(null);
    const res = await apiFetch<{ newlyDelivered: number; totalRecipients: number }>(`/api/admin/campaigns/${campaign.id}/send`, { method: "POST" });
    setPending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setOpen(false);
    setResult(`新送達 ${res.data.newlyDelivered} 位，累計 ${res.data.totalRecipients} 位`);
    router.refresh();
  }

  if (campaign.expired) return <span className="text-xs text-muted">已過期</span>;

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant={resend ? "secondary" : "primary"} onClick={openDialog} data-testid={`send-campaign-${campaign.id}`}>
        <Send className="size-3.5" aria-hidden /> {resend ? "補發" : "送出"}
      </Button>
      {result ? (
        <span className="text-xs text-emerald-300" role="status">
          {result}
        </span>
      ) : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        dismissible={!pending}
        title={resend ? "補發給新符合條件的會員" : "確認送出行銷活動"}
        description={`「${campaign.title}」→ ${campaign.segmentLabel}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              取消
            </Button>
            <Button onClick={send} loading={pending} disabled={loading || !preview} data-testid="confirm-send-campaign">
              <Send className="size-4" aria-hidden /> 確認送出
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          {loading ? <p className="text-muted">計算受眾中…</p> : null}
          {preview ? (
            <p className="text-ink">
              目前符合條件：<strong>{preview.count}</strong> 位
              {preview.sample.length ? <span className="text-muted">（例如：{preview.sample.join("、")}）</span> : null}
            </p>
          ) : null}
          <p className="text-xs text-muted">
            送出時伺服器會重新計算受眾並寫入收件快照；同一活動不會重複發給已收到的會員{resend ? "，只會補發給之後才符合條件的會員" : ""}。
          </p>
          {error ? <Alert tone="error">{error}</Alert> : null}
        </div>
      </Dialog>
    </div>
  );
}
