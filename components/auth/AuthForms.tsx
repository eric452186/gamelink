"use client";

import { Eye, EyeOff, LogIn, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";

type AuthUser = { role: "PLAYER" | "ADMIN"; displayName: string };

function safeNext(next: string | null | undefined, role: "PLAYER" | "ADMIN"): string {
  if (role === "ADMIN") return next && next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/admin") && !next.startsWith("/login")) {
    return next;
  }
  return "/dashboard";
}

const inputClass =
  "w-full rounded-xl border border-line bg-night-2 px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-500 focus:border-neon focus:outline-none";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-rose-300">
      {message}
    </p>
  );
}

function fieldErrors(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(details)) {
    for (const d of details as { path?: string; message?: string }[]) {
      if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
    }
  }
  return out;
}

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await apiFetch<{ user: AuthUser }>("/api/auth/login", { body: { email, password } });
    if (!res.ok) {
      setError(res.message);
      setPending(false);
      return;
    }
    router.replace(safeNext(next, res.data.user.role));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          className={inputClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="player@example.test"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
          密碼
        </label>
        <div className="relative">
          <input
            id="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            className={`${inputClass} pr-11`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
            aria-label={show ? "隱藏密碼" : "顯示密碼"}
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
      <Button type="submit" className="w-full" size="lg" loading={pending}>
        <LogIn className="size-4" aria-hidden /> 登入
      </Button>
      <p className="text-center text-sm text-muted">
        還沒有帳號？
        <Link href="/register" className="ml-1 font-medium text-neon hover:underline">
          免費註冊會員
        </Link>
      </p>
    </form>
  );
}

const CATEGORY_OPTIONS = [
  { value: "", label: "暫不選擇（依收藏自動推測）" },
  { value: "WEAPON_SKIN", label: "武器外觀" },
  { value: "CHARACTER_SKIN", label: "角色造型" },
  { value: "BADGE", label: "徽章" },
];

export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({ displayName: "", email: "", password: "", preferenceCategory: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setErrors({});
    const res = await apiFetch<{ user: AuthUser }>("/api/auth/register", {
      body: {
        displayName: form.displayName,
        email: form.email,
        password: form.password,
        preferenceCategory: form.preferenceCategory || null,
      },
    });
    if (!res.ok) {
      setError(res.message);
      setErrors(fieldErrors(res.details));
      setPending(false);
      return;
    }
    router.replace("/dashboard?welcome=1");
    router.refresh();
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div>
        <label htmlFor="displayName" className="mb-1.5 block text-sm font-medium">
          暱稱
        </label>
        <input
          id="displayName"
          className={inputClass}
          value={form.displayName}
          onChange={set("displayName")}
          maxLength={20}
          required
          aria-invalid={Boolean(errors.displayName)}
          aria-describedby={errors.displayName ? "displayName-err" : undefined}
          placeholder="例如：星辰旅人"
        />
        <FieldError id="displayName-err" message={errors.displayName} />
      </div>
      <div>
        <label htmlFor="reg-email" className="mb-1.5 block text-sm font-medium">
          Email
        </label>
        <input
          id="reg-email"
          type="email"
          autoComplete="email"
          className={inputClass}
          value={form.email}
          onChange={set("email")}
          required
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-err" : undefined}
        />
        <FieldError id="email-err" message={errors.email} />
      </div>
      <div>
        <label htmlFor="reg-password" className="mb-1.5 block text-sm font-medium">
          密碼
        </label>
        <input
          id="reg-password"
          type="password"
          autoComplete="new-password"
          className={inputClass}
          value={form.password}
          onChange={set("password")}
          required
          aria-invalid={Boolean(errors.password)}
          aria-describedby="password-hint"
        />
        <p id="password-hint" className="mt-1 text-xs text-muted">
          至少 8 個字元，需同時包含英文字母與數字。
        </p>
        <FieldError id="password-err" message={errors.password} />
      </div>
      <div>
        <label htmlFor="pref" className="mb-1.5 block text-sm font-medium">
          喜好類別（用於個人化推薦，可稍後修改）
        </label>
        <select id="pref" className={inputClass} value={form.preferenceCategory} onChange={set("preferenceCategory")}>
          {CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" className="w-full" size="lg" loading={pending}>
        <UserPlus className="size-4" aria-hidden /> 註冊並領取免費會員卡
      </Button>
      <p className="text-center text-sm text-muted">
        已經有帳號？
        <Link href="/login" className="ml-1 font-medium text-neon hover:underline">
          前往登入
        </Link>
      </p>
    </form>
  );
}
