"use client";

import { Table2 } from "lucide-react";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";
import { cx } from "@/components/ui/primitives";

/**
 * 後台圖表（Recharts，client component）。
 *
 * 色彩依「資料的工作」指定，並以 dataviz 驗證腳本對卡片底色 #121b2e（暗色）檢查過：
 * - 單一序列圖：營收 #8b5cf6（4.06:1）、DAU #22d3ee（9.51:1）、分群 #338ced（5.00:1），皆 ≥ 3:1。
 * - 等級分布是「有順序」的類別（青銅→鑽石），用單一色相的序數階梯（亮度單調、相鄰 ΔL ≥ 0.06、最暗階 2.42:1）。
 * 文字一律用文字色（ink / muted），不使用序列色；每張圖都有「表格」檢視作為無障礙替代。
 */
export const CHART = {
  surface: "#121b2e",
  grid: "#263451",
  axis: "#3a4a6b",
  tick: "#a9b4cf",
  ink: "#eef2ff",
  revenue: "#8b5cf6",
  dau: "#22d3ee",
  segment: "#338ced",
  levelRamp: ["#6d28d9", "#8b5cf6", "#a78bfa", "#c4b5fd"],
} as const;

const noopSubscribe = () => () => {};
/** 圖表只在瀏覽器量測尺寸後繪製；伺服器端輸出同高度的占位，避免 SSR 尺寸警告與 hydration 差異。 */
function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

const nf = new Intl.NumberFormat("en-US");
const fmtInt = (n: number) => nf.format(n);
const fmtTwd = (n: number) => `NT$${nf.format(n)}`;
/** 座標軸刻度：一萬以下完整顯示，以上用 K */
const fmtTick = (n: number) => (Math.abs(n) >= 10000 ? `${nf.format(Math.round(n / 1000))}K` : nf.format(n));
const mmdd = (date: string) => date.slice(5).replace("-", "/");

// ---------------------------------------------------------------- 外框（標題、表格切換）

function ChartFrame({
  title,
  description,
  summary,
  table,
  height,
  footer,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** 給螢幕閱讀器的文字摘要 */
  summary: string;
  table: ReactNode;
  height: number;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const isClient = useIsClient();
  const id = useId();
  return (
    <section className={cx("gl-card flex flex-col p-5", className)} aria-labelledby={`${id}-title`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold text-ink">
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => setView((v) => (v === "chart" ? "table" : "chart"))}
          aria-pressed={view === "table"}
          title={view === "table" ? "再按一次回到圖表" : "改以表格檢視數據"}
          className={cx(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors",
            view === "table" ? "border-neon bg-neon/10 text-ink" : "border-line text-muted hover:border-brand/60 hover:text-ink",
          )}
        >
          <Table2 className="size-3.5" aria-hidden />
          表格
        </button>
      </div>
      <p className="sr-only">{summary}</p>
      {view === "table" ? (
        <div className="min-h-0 flex-1">{table}</div>
      ) : (
        <div style={{ height }} className="w-full">
          {isClient ? children : <div className="gl-skeleton h-full w-full rounded-xl" aria-hidden />}
        </div>
      )}
      {footer}
    </section>
  );
}

function SimpleTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={cx("bg-night-2/80 px-3 py-2 text-xs font-semibold text-muted", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[0])}>
              {r.map((cell, i) => (
                <td key={i} className={cx("border-t border-line/70 px-3 py-2 text-ink", i > 0 && "text-right tabular-nums")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- Tooltip：數值在前、名稱在後，用短線標示序列

type TipPayload = ReadonlyArray<{ value?: unknown; payload?: unknown }> | undefined;

function TipCard({ value, name, sub, color }: { value: string; name: string; sub?: string; color: string }) {
  return (
    <div className="rounded-lg border border-line bg-night/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="text-sm font-semibold text-ink tabular-nums">{value}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-muted">
        <span className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} aria-hidden />
        {name}
        {sub ? `｜${sub}` : ""}
      </p>
    </div>
  );
}

function firstValue(payload: TipPayload): number | null {
  const v = payload?.[0]?.value;
  return typeof v === "number" ? v : null;
}

const axisTick = { fill: CHART.tick, fontSize: 12 };

// ---------------------------------------------------------------- 近 7 日營收（直條）

export function RevenueChart({ data }: { data: { date: string; amount: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: mmdd(d.date) }));
  const total = data.reduce((s, d) => s + d.amount, 0);
  return (
    <ChartFrame
      title="近 7 日模擬營收"
      description={`已完成的 NT$ 商品與 VIP 訂單實付金額，依台北日期分組、無訂單補 0；積分兌換不計入。7 日合計 ${fmtTwd(total)}`}
      summary={`近 7 日模擬營收：${rows.map((r) => `${r.label} ${fmtTwd(r.amount)}`).join("、")}`}
      height={240}
      table={<SimpleTable caption="近 7 日模擬營收" head={["日期", "營收"]} rows={rows.map((r) => [r.date, fmtTwd(r.amount)])} />}
    >
      <BarChart responsive style={{ width: "100%", height: "100%" }} data={rows} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: CHART.axis }} tick={axisTick} />
        <YAxis width={52} tickLine={false} axisLine={false} tick={axisTick} tickFormatter={fmtTick} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
          content={({ active, payload, label }) => {
            const v = firstValue(payload);
            return active && v !== null ? <TipCard value={fmtTwd(v)} name="模擬營收" sub={String(label)} color={CHART.revenue} /> : null;
          }}
        />
        <Bar dataKey="amount" name="模擬營收" fill={CHART.revenue} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- 近 7 日 DAU（折線）

export function DauChart({ data }: { data: { date: string; count: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: mmdd(d.date) }));
  const last = rows.length - 1;
  return (
    <ChartFrame
      title="近 7 日活躍玩家（DAU）"
      description="每個台北日期有登入紀錄的不重複玩家數；與「留存率」是不同指標。"
      summary={`近 7 日 DAU：${rows.map((r) => `${r.label} ${r.count} 人`).join("、")}`}
      height={240}
      table={<SimpleTable caption="近 7 日 DAU" head={["日期", "活躍玩家"]} rows={rows.map((r) => [r.date, `${fmtInt(r.count)} 人`])} />}
    >
      <LineChart responsive style={{ width: "100%", height: "100%" }} data={rows} margin={{ top: 24, right: 20, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: CHART.axis }} tick={axisTick} padding={{ left: 12, right: 12 }} />
        <YAxis width={36} tickLine={false} axisLine={false} tick={axisTick} allowDecimals={false} />
        <Tooltip
          cursor={{ stroke: CHART.axis, strokeWidth: 1 }}
          content={({ active, payload, label }) => {
            const v = firstValue(payload);
            return active && v !== null ? <TipCard value={`${fmtInt(v)} 人`} name="DAU" sub={String(label)} color={CHART.dau} /> : null;
          }}
        />
        <Line
          type="linear"
          dataKey="count"
          name="DAU"
          stroke={CHART.dau}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          dot={{ r: 4, fill: CHART.dau, stroke: CHART.surface, strokeWidth: 2 }}
          activeDot={{ r: 6, fill: CHART.dau, stroke: CHART.surface, strokeWidth: 2 }}
          isAnimationActive={false}
        >
          {/* 只標最後一點（今天），其餘數值由座標軸、tooltip 與表格提供 */}
          <LabelList position="top" offset={10} fill={CHART.ink} fontSize={12} valueAccessor={(entry, index) => (index === last ? `今日 ${String(entry.value)}` : "")} />
        </Line>
      </LineChart>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- 會員等級分布（環圈）

export function LevelDonut({ data, total }: { data: { code: string; name: string; count: number }[]; total: number }) {
  const rows = data.map((d, i) => ({ ...d, fill: CHART.levelRamp[i] ?? CHART.levelRamp[CHART.levelRamp.length - 1] }));
  const share = (n: number) => (total > 0 ? `${((n / total) * 100).toFixed(0)}%` : "—");
  return (
    <ChartFrame
      title="會員等級分布"
      description="等級由累積 XP 決定（互斥、加總等於會員總數）；VIP 另計。"
      summary={`會員等級分布（共 ${total} 人）：${rows.map((r) => `${r.name} ${r.count} 人（${share(r.count)}）`).join("、")}`}
      height={200}
      table={<SimpleTable caption="會員等級分布" head={["等級", "人數", "占比"]} rows={rows.map((r) => [r.name, fmtInt(r.count), share(r.count)])} />}
      footer={
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm" aria-label="圖例">
          {rows.map((r) => (
            <li key={r.code} className="flex items-center gap-2">
              <span className="inline-block size-3 shrink-0 rounded-sm" style={{ backgroundColor: r.fill }} aria-hidden />
              <span className="text-ink">{r.name}</span>
              <span className="ml-auto text-muted tabular-nums">
                {fmtInt(r.count)}（{share(r.count)}）
              </span>
            </li>
          ))}
        </ul>
      }
    >
      <div className="relative mx-auto h-full w-full max-w-[220px]">
        <PieChart responsive style={{ width: "100%", height: "100%" }}>
          <Pie
            data={rows}
            dataKey="count"
            nameKey="name"
            innerRadius="64%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke={CHART.surface}
            strokeWidth={2}
            isAnimationActive={false}
          >
            {rows.map((r) => (
              <Cell key={r.code} fill={r.fill} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof rows)[number] | undefined;
              return active && p ? <TipCard value={`${fmtInt(p.count)} 人（${share(p.count)}）`} name={p.name} color={p.fill} /> : null;
            }}
          />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-2xl font-bold text-ink">{fmtInt(total)}</p>
            <p className="text-xs text-muted">會員</p>
          </div>
        </div>
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- 客群數量（橫條；分群可重疊，不畫成互斥圓餅）

export function SegmentBars({
  data,
  total,
}: {
  data: { segment: string; label: string; count: number; definition: string }[];
  total: number;
}) {
  return (
    <ChartFrame
      title="客群數量"
      description={`分群可重疊：同一位會員可同時屬於多個分群，因此加總可能大於會員總數（${fmtInt(total)}）。`}
      summary={`客群數量：${data.map((d) => `${d.label} ${d.count} 人`).join("、")}`}
      height={220}
      table={<SimpleTable caption="客群數量" head={["分群", "人數"]} rows={data.map((d) => [d.label, fmtInt(d.count)])} />}
      footer={
        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer text-neon hover:underline">分群定義</summary>
          <dl className="mt-2 space-y-1.5">
            {data.map((d) => (
              <div key={d.segment}>
                <dt className="inline font-medium text-ink">{d.label}：</dt>
                <dd className="inline">{d.definition}</dd>
              </div>
            ))}
          </dl>
        </details>
      }
    >
      <BarChart responsive layout="vertical" style={{ width: "100%", height: "100%" }} data={data} margin={{ top: 4, right: 36, bottom: 0, left: 0 }}>
        <CartesianGrid horizontal={false} stroke={CHART.grid} />
        <XAxis type="number" tickLine={false} axisLine={false} tick={axisTick} allowDecimals={false} />
        <YAxis type="category" dataKey="label" width={92} tickLine={false} axisLine={{ stroke: CHART.axis }} tick={axisTick} />
        <Tooltip
          cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
            return active && p ? <TipCard value={`${fmtInt(p.count)} 人`} name={p.label} color={CHART.segment} /> : null;
          }}
        />
        <Bar dataKey="count" name="會員數" fill={CHART.segment} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
          <LabelList dataKey="count" position="right" fill={CHART.ink} fontSize={12} />
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}
