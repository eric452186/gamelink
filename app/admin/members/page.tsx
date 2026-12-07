import { Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LevelLabel, SegmentBadge } from "@/components/admin/bits";
import { Field, Select, inputClass } from "@/components/ui/form";
import { Alert, Button, Card, EmptyState, LinkButton, PageHeader, cx } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { SEGMENT_LABEL, formatTwd } from "@/lib/domain/catalog";
import { LEVELS } from "@/lib/domain/levels";
import { parseSearchParams, type RawSearchParams } from "@/lib/search-params";
import { SEGMENTS, listMembers } from "@/lib/services/crm";
import { memberNumber } from "@/lib/services/users";
import { formatDateTime } from "@/lib/time";
import { adminMemberQuerySchema } from "@/lib/validation";

export const metadata: Metadata = { title: "會員管理" };

const SORT_LABEL = {
  created: "註冊時間",
  lastLogin: "最後登入",
  xp: "XP",
  points: "可用積分",
  spend: "累積消費",
} as const;

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  await requireAdmin("/admin/members");
  const { value: query, invalid } = parseSearchParams(await searchParams, adminMemberQuerySchema, {});
  const now = new Date();
  const everyone = listMembers({}, now);
  const members = listMembers(query, now);
  const segmentCounts = SEGMENTS.map((s) => ({ segment: s, count: everyone.filter((p) => p.segments.includes(s)).length }));
  const activeSegment = query.segment ?? "ALL";
  const filtered = Boolean(query.q || (query.segment && query.segment !== "ALL") || (query.level && query.level !== "ALL"));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title="會員管理"
        description="搜尋、篩選與排序玩家；點選會員查看訂單、積分帳本、收藏、任務與行銷互動。分群可重疊。"
      />

      {invalid ? <Alert tone="warning">篩選條件格式不正確，已改用預設條件。</Alert> : null}

      <nav aria-label="快速分群" className="flex flex-wrap gap-2">
        <Link
          href="/admin/members"
          className={cx(
            "rounded-full border px-3 py-1.5 text-sm transition-colors",
            activeSegment === "ALL" ? "border-neon bg-neon/10 text-ink" : "border-line text-muted hover:border-brand/60 hover:text-ink",
          )}
          aria-current={activeSegment === "ALL" ? "page" : undefined}
        >
          全部（{everyone.length}）
        </Link>
        {segmentCounts.map(({ segment, count }) => (
          <Link
            key={segment}
            href={`/admin/members?segment=${segment}`}
            className={cx(
              "rounded-full border px-3 py-1.5 text-sm transition-colors",
              activeSegment === segment ? "border-neon bg-neon/10 text-ink" : "border-line text-muted hover:border-brand/60 hover:text-ink",
            )}
            aria-current={activeSegment === segment ? "page" : undefined}
          >
            {SEGMENT_LABEL[segment]}（{count}）
          </Link>
        ))}
      </nav>

      <Card>
        <form method="get" action="/admin/members" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6" role="search" aria-label="搜尋會員">
          <Field id="q" label="關鍵字" className="md:col-span-2">
            <input id="q" name="q" defaultValue={query.q ?? ""} maxLength={100} placeholder="Email、暱稱或會員編號（GL-000001）" className={inputClass} />
          </Field>
          <Field id="segment" label="分群">
            <Select id="segment" name="segment" defaultValue={activeSegment}>
              <option value="ALL">全部</option>
              {SEGMENTS.map((s) => (
                <option key={s} value={s}>
                  {SEGMENT_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="level" label="等級">
            <Select id="level" name="level" defaultValue={query.level ?? "ALL"}>
              <option value="ALL">全部</option>
              {LEVELS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="sort" label="排序">
            <Select id="sort" name="sort" defaultValue={query.sort ?? "created"}>
              {Object.entries(SORT_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="dir" label="方向">
            <Select id="dir" name="dir" defaultValue={query.dir ?? "desc"}>
              <option value="desc">由高到低／新到舊</option>
              <option value="asc">由低到高／舊到新</option>
            </Select>
          </Field>
          <div className="flex items-center gap-3 md:col-span-2 xl:col-span-6">
            <Button type="submit">
              <Search className="size-4" aria-hidden /> 套用篩選
            </Button>
            {filtered || query.sort || query.dir ? (
              <LinkButton href="/admin/members" variant="ghost">
                清除條件
              </LinkButton>
            ) : null}
            <span className="ml-auto text-sm text-muted" data-testid="member-count">
              共 {members.length} 位會員
            </span>
          </div>
        </form>
      </Card>

      <Card>
        {members.length === 0 ? (
          <EmptyState icon={<Users className="size-8" aria-hidden />} title="找不到符合條件的會員" description="調整關鍵字或篩選條件後再試一次。" />
        ) : (
          <DataTable caption="會員列表" tableClassName="min-w-[960px]">
            <thead>
              <tr>
                <Th>會員</Th>
                <Th>等級</Th>
                <Th>分群</Th>
                <Th className="text-right">可用積分</Th>
                <Th className="text-right">XP</Th>
                <Th className="text-right">累積消費</Th>
                <Th className="text-right">收藏</Th>
                <Th>最後登入</Th>
                <Th>
                  <span className="sr-only">操作</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {members.map((p) => (
                <tr key={p.id} data-testid="member-row" data-email={p.email}>
                  <Td className="min-w-[13rem]">
                    <Link href={`/admin/members/${p.id}`} className="font-medium text-ink hover:text-neon hover:underline">
                      {p.displayName}
                    </Link>
                    <span className="block text-xs break-all text-muted">{p.email}</span>
                    <span className="block font-mono text-xs text-slate-500">{memberNumber(p.id)}</span>
                  </Td>
                  <Td>
                    <LevelLabel code={p.level} />
                  </Td>
                  <Td>
                    <div className="flex max-w-[16rem] flex-wrap gap-1">
                      {p.segments.length ? p.segments.map((s) => <SegmentBadge key={s} segment={s} />) : <span className="text-xs text-muted">—</span>}
                    </div>
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{p.points.toLocaleString("zh-TW")}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{p.xp.toLocaleString("zh-TW")}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{formatTwd(p.totalSpend)}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{p.assetCount}</Td>
                  <Td className="whitespace-nowrap text-muted">{p.lastLoginAt ? formatDateTime(p.lastLoginAt) : "從未登入"}</Td>
                  <Td>
                    <LinkButton href={`/admin/members/${p.id}`} variant="secondary" size="sm">
                      詳情
                    </LinkButton>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        <p className="mt-3 text-xs text-muted">累積消費＝已完成的模擬 NT$ 商品與 VIP 訂單實付金額（積分兌換不計）。</p>
      </Card>
    </div>
  );
}
