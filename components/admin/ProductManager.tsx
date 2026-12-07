"use client";

import { Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ProductArt } from "@/components/shop/ProductArt";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Select, fieldErrors, inputClass } from "@/components/ui/form";
import { Alert, Badge, Button } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { apiFetch } from "@/lib/client/api";
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  PRODUCT_IMAGES,
  PRODUCT_IMAGE_LABEL,
  RARITY_LABEL,
  formatPrice,
  formatTwd,
  type Rarity,
} from "@/lib/domain/catalog";
import type { LevelCode } from "@/lib/domain/levels";
import type { AdminProduct } from "@/lib/services/admin";

const RARITIES: Rarity[] = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"];

type LevelOption = { code: LevelCode; name: string };
type Notice = { tone: "success" | "error"; text: string } | null;

function CheckboxField({ id, name, label, defaultChecked, hint }: { id: string; name: string; label: string; defaultChecked: boolean; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-sm text-ink">
        <input id={id} name={name} type="checkbox" defaultChecked={defaultChecked} className="size-4 accent-violet-500" />
        {label}
      </label>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/** 新增商品表單：送出的欄位與 productCreateSchema 一致，伺服器端再驗證一次。 */
function CreateProductForm({ levels, onDone }: { levels: LevelOption[]; onDone: (message: string) => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPending(true);
    setErrors({});
    setMessage(null);
    const res = await apiFetch<{ product: AdminProduct }>("/api/admin/products", {
      body: {
        sku: String(fd.get("sku") ?? "").trim().toUpperCase(),
        title: String(fd.get("title") ?? ""),
        description: String(fd.get("description") ?? ""),
        category: fd.get("category"),
        rarity: fd.get("rarity"),
        imagePath: fd.get("imagePath"),
        priceType: fd.get("priceType"),
        priceAmount: Number(fd.get("priceAmount")),
        stock: Number(fd.get("stock")),
        minLevel: fd.get("minLevel"),
        vipOnly: fd.get("vipOnly") === "on",
        active: fd.get("active") === "on",
      },
    });
    setPending(false);
    if (!res.ok) {
      setErrors(fieldErrors(res.details));
      setMessage(res.message);
      return;
    }
    router.refresh();
    onDone(`已新增商品「${res.data.product.title}」（${res.data.product.sku}）`);
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
      <Field id="p-sku" label="SKU" hint="大寫英文、數字與 -，建立後不可修改" error={errors.sku}>
        <input id="p-sku" name="sku" required minLength={3} maxLength={40} placeholder="SKN-NEW-001" className={`${inputClass} font-mono uppercase`} />
      </Field>
      <Field id="p-title" label="商品名稱" error={errors.title}>
        <input id="p-title" name="title" required maxLength={60} className={inputClass} />
      </Field>
      <Field id="p-desc" label="商品說明" error={errors.description} className="sm:col-span-2">
        <textarea id="p-desc" name="description" required maxLength={300} rows={2} className={inputClass} />
      </Field>
      <Field id="p-category" label="分類" error={errors.category}>
        <Select id="p-category" name="category" defaultValue="CHARACTER_SKIN">
          {CATEGORY_ORDER.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="p-rarity" label="稀有度" error={errors.rarity}>
        <Select id="p-rarity" name="rarity" defaultValue="RARE">
          {RARITIES.map((r) => (
            <option key={r} value={r}>
              {RARITY_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="p-image" label="商品圖（原創素材）" error={errors.imagePath}>
        <Select id="p-image" name="imagePath" defaultValue={PRODUCT_IMAGES[3]}>
          {PRODUCT_IMAGES.map((src) => (
            <option key={src} value={src}>
              {PRODUCT_IMAGE_LABEL[src]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="p-level" label="等級門檻" error={errors.minLevel}>
        <Select id="p-level" name="minLevel" defaultValue="BRONZE">
          {levels.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}以上
            </option>
          ))}
        </Select>
      </Field>
      <Field id="p-pricetype" label="付款方式" error={errors.priceType}>
        <Select id="p-pricetype" name="priceType" defaultValue="TWD">
          <option value="TWD">模擬 NT$</option>
          <option value="POINTS">積分兌換</option>
        </Select>
      </Field>
      <Field id="p-price" label="價格（NT$ 或積分）" error={errors.priceAmount}>
        <input id="p-price" name="priceAmount" type="number" inputMode="numeric" min={1} max={100000} step={1} required defaultValue={199} className={inputClass} />
      </Field>
      <Field id="p-stock" label="庫存（限量）" error={errors.stock}>
        <input id="p-stock" name="stock" type="number" inputMode="numeric" min={0} max={100000} step={1} required defaultValue={50} className={inputClass} />
      </Field>
      <div className="flex flex-col justify-end gap-3">
        <CheckboxField id="p-vip" name="vipOnly" label="VIP 限定" defaultChecked={false} />
        <CheckboxField id="p-active" name="active" label="建立後立即上架" defaultChecked />
      </div>
      {message ? (
        <Alert tone="error" className="sm:col-span-2">
          {message}
        </Alert>
      ) : null}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="submit" loading={pending} data-testid="submit-product">
          <Plus className="size-4" aria-hidden /> 新增商品
        </Button>
      </div>
    </form>
  );
}

/** 編輯商品：只送出有變更的欄位（productUpdateSchema 會拒絕空的更新）。 */
function EditProductForm({ product, levels, onDone }: { product: AdminProduct; levels: LevelOption[]; onDone: (message: string) => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const next = {
      title: String(fd.get("title") ?? "").trim(),
      description: String(fd.get("description") ?? "").trim(),
      priceAmount: Number(fd.get("priceAmount")),
      stockRemaining: Number(fd.get("stockRemaining")),
      minLevel: String(fd.get("minLevel")) as LevelCode,
      vipOnly: fd.get("vipOnly") === "on",
      active: fd.get("active") === "on",
    };
    const changes: Record<string, unknown> = {};
    if (next.title !== product.title) changes.title = next.title;
    if (next.description !== product.description) changes.description = next.description;
    if (next.priceAmount !== product.priceAmount) changes.priceAmount = next.priceAmount;
    if (next.stockRemaining !== product.stockRemaining) changes.stockRemaining = next.stockRemaining;
    if (next.minLevel !== product.minLevel) changes.minLevel = next.minLevel;
    if (next.vipOnly !== product.vipOnly) changes.vipOnly = next.vipOnly;
    if (next.active !== product.active) changes.active = next.active;
    if (Object.keys(changes).length === 0) {
      setMessage("沒有任何變更");
      return;
    }
    setPending(true);
    setErrors({});
    setMessage(null);
    const res = await apiFetch<{ product: AdminProduct }>(`/api/admin/products/${product.id}`, { method: "PATCH", body: changes });
    setPending(false);
    if (!res.ok) {
      setErrors(fieldErrors(res.details));
      setMessage(res.message);
      return;
    }
    router.refresh();
    onDone(`已更新「${res.data.product.title}」`);
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
      <p className="text-sm text-muted sm:col-span-2">
        SKU <span className="font-mono text-ink">{product.sku}</span>｜{product.priceType === "POINTS" ? "積分兌換" : "模擬 NT$"}｜已售出 {product.sold}
      </p>
      <Field id="e-title" label="商品名稱" error={errors.title}>
        <input id="e-title" name="title" required maxLength={60} defaultValue={product.title} className={inputClass} />
      </Field>
      <Field id="e-level" label="等級門檻" error={errors.minLevel}>
        <Select id="e-level" name="minLevel" defaultValue={product.minLevel}>
          {levels.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}以上
            </option>
          ))}
        </Select>
      </Field>
      <Field id="e-desc" label="商品說明" error={errors.description} className="sm:col-span-2">
        <textarea id="e-desc" name="description" required maxLength={300} rows={2} defaultValue={product.description} className={inputClass} />
      </Field>
      <Field id="e-price" label={product.priceType === "POINTS" ? "價格（積分）" : "價格（NT$）"} hint="只影響之後的訂單；既有訂單保留價格快照" error={errors.priceAmount}>
        <input id="e-price" name="priceAmount" type="number" inputMode="numeric" min={1} max={100000} step={1} defaultValue={product.priceAmount} className={inputClass} />
      </Field>
      <Field id="e-stock" label="剩餘庫存" hint={`總供應量會自動調整為「已售出 ${product.sold} + 剩餘庫存」`} error={errors.stockRemaining}>
        <input id="e-stock" name="stockRemaining" type="number" inputMode="numeric" min={0} max={100000} step={1} defaultValue={product.stockRemaining} className={inputClass} />
      </Field>
      <div className="flex flex-wrap gap-6 sm:col-span-2">
        <CheckboxField id="e-vip" name="vipOnly" label="VIP 限定" defaultChecked={product.vipOnly} />
        <CheckboxField id="e-active" name="active" label="上架中" defaultChecked={product.active} />
      </div>
      {message ? (
        <Alert tone="error" className="sm:col-span-2">
          {message}
        </Alert>
      ) : null}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="submit" loading={pending} data-testid="save-product">
          儲存變更
        </Button>
      </div>
    </form>
  );
}

type Mode = { type: "create" } | { type: "edit"; product: AdminProduct } | { type: "delete"; product: AdminProduct } | null;

export function ProductManager({ products, levels }: { products: AdminProduct[]; levels: LevelOption[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const levelName = (code: LevelCode) => levels.find((l) => l.code === code)?.name ?? code;

  function done(text: string) {
    setMode(null);
    setNotice({ tone: "success", text });
  }

  async function toggleActive(p: AdminProduct) {
    setBusyId(p.id);
    setNotice(null);
    const res = await apiFetch<{ product: AdminProduct }>(`/api/admin/products/${p.id}`, { method: "PATCH", body: { active: !p.active } });
    setBusyId(null);
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
      return;
    }
    setNotice({ tone: "success", text: `「${p.title}」已${p.active ? "下架，玩家商城不再顯示" : "重新上架"}` });
    router.refresh();
  }

  async function confirmDelete(p: AdminProduct) {
    setBusyId(p.id);
    setDeleteError(null);
    const res = await apiFetch<{ deleted: true }>(`/api/admin/products/${p.id}`, { method: "DELETE" });
    setBusyId(null);
    if (!res.ok) {
      setDeleteError(res.message);
      return;
    }
    router.refresh();
    done(`已刪除「${p.title}」`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">共 {products.length} 項商品；有交易紀錄的商品只能下架，不能刪除（保留訂單與收藏的歷史）。</p>
        <Button
          onClick={() => {
            setNotice(null);
            setMode({ type: "create" });
          }}
          data-testid="open-create-product"
        >
          <Plus className="size-4" aria-hidden /> 新增商品
        </Button>
      </div>

      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}

      <DataTable caption="商品列表" tableClassName="min-w-[980px]">
        <thead>
          <tr>
            <Th>商品</Th>
            <Th>價格</Th>
            <Th className="text-right">庫存</Th>
            <Th className="text-right">已售出</Th>
            <Th className="text-right">模擬營收</Th>
            <Th>條件</Th>
            <Th>狀態</Th>
            <Th className="text-right">操作</Th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id} data-testid={`admin-product-${p.sku}`} className={p.active ? undefined : "opacity-70"}>
              <Td>
                <div className="flex items-center gap-3">
                  <ProductArt src={p.imagePath} alt="" rarity={p.rarity} className="w-12 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{p.title}</p>
                    <p className="font-mono text-xs text-muted">{p.sku}</p>
                    <p className="text-xs text-muted">
                      {CATEGORY_LABEL[p.category]}｜{RARITY_LABEL[p.rarity]}
                    </p>
                  </div>
                </div>
              </Td>
              <Td className="whitespace-nowrap">
                <span className="font-semibold text-ink">{formatPrice(p.priceType, p.priceAmount)}</span>
                <span className="block text-xs text-muted">{p.priceType === "POINTS" ? "積分兌換" : "模擬 NT$"}</span>
              </Td>
              <Td className="text-right whitespace-nowrap tabular-nums">
                {p.stockRemaining}／{p.initialSupply}
                {p.stockRemaining === 0 ? <span className="block text-xs text-rose-300">已售罄</span> : null}
              </Td>
              <Td className="text-right tabular-nums">{p.sold}</Td>
              <Td className="text-right whitespace-nowrap tabular-nums">{p.priceType === "TWD" ? formatTwd(p.revenue) : "—"}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  <Badge>{levelName(p.minLevel)}以上</Badge>
                  {p.vipOnly ? <Badge tone="gold">VIP 限定</Badge> : null}
                </div>
              </Td>
              <Td>
                <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "上架中" : "已下架"}</Badge>
              </Td>
              <Td>
                <div className="flex justify-end gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNotice(null);
                      setMode({ type: "edit", product: p });
                    }}
                    aria-label={`編輯 ${p.title}`}
                  >
                    <Pencil className="size-3.5" aria-hidden /> 編輯
                  </Button>
                  <Button variant="secondary" size="sm" loading={busyId === p.id} onClick={() => toggleActive(p)} aria-label={`${p.active ? "下架" : "上架"} ${p.title}`}>
                    {p.active ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                    {p.active ? "下架" : "上架"}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={p.hasOrders}
                    title={p.hasOrders ? "已有交易紀錄，只能下架" : undefined}
                    onClick={() => {
                      setDeleteError(null);
                      setMode({ type: "delete", product: p });
                    }}
                    aria-label={`刪除 ${p.title}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </DataTable>

      <Dialog open={mode?.type === "create"} onClose={() => setMode(null)} title="新增商品" description="商品皆為純外觀收藏，不影響遊戲公平；NT$ 商品為模擬交易。" size="lg">
        {mode?.type === "create" ? <CreateProductForm levels={levels} onDone={done} /> : null}
      </Dialog>

      <Dialog open={mode?.type === "edit"} onClose={() => setMode(null)} title={mode?.type === "edit" ? `編輯「${mode.product.title}」` : "編輯商品"} size="lg">
        {mode?.type === "edit" ? <EditProductForm key={mode.product.id} product={mode.product} levels={levels} onDone={done} /> : null}
      </Dialog>

      <Dialog
        open={mode?.type === "delete"}
        onClose={() => setMode(null)}
        title="刪除商品"
        description="只有從未產生訂單或收藏的商品可以刪除；刪除後無法復原。"
        footer={
          mode?.type === "delete" ? (
            <>
              <Button variant="ghost" onClick={() => setMode(null)}>
                取消
              </Button>
              <Button variant="danger" loading={busyId === mode.product.id} onClick={() => confirmDelete(mode.product)} data-testid="confirm-delete-product">
                <Trash2 className="size-4" aria-hidden /> 確認刪除
              </Button>
            </>
          ) : null
        }
      >
        {mode?.type === "delete" ? (
          <div className="space-y-3 text-sm">
            <p className="text-ink">
              確定要刪除「{mode.product.title}」（<span className="font-mono">{mode.product.sku}</span>）嗎？
            </p>
            {deleteError ? <Alert tone="error">{deleteError}</Alert> : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
