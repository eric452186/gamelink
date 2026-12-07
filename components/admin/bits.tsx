import { Badge } from "@/components/ui/primitives";
import { SEGMENT_DEFINITION, SEGMENT_LABEL, type Segment } from "@/lib/domain/catalog";
import { LEVELS, type LevelCode } from "@/lib/domain/levels";

/** 後台共用的小元件（server component 可直接使用，不含互動）。 */

const SEGMENT_TONE: Record<Segment, "neutral" | "cyan" | "success" | "gold" | "danger" | "brand"> = {
  ALL: "neutral",
  NEW: "cyan",
  ACTIVE: "success",
  HIGH_VALUE: "gold",
  AT_RISK: "danger",
  VIP: "brand",
};

export function SegmentBadge({ segment }: { segment: Segment }) {
  return (
    <Badge tone={SEGMENT_TONE[segment]} title={SEGMENT_DEFINITION[segment]}>
      {SEGMENT_LABEL[segment]}
    </Badge>
  );
}

/** 等級名稱＋等級色圓點（圓點只是輔助，文字仍是主要辨識） */
export function LevelLabel({ code }: { code: LevelCode }) {
  const level = LEVELS.find((l) => l.code === code) ?? LEVELS[0];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-block size-2 rounded-full" style={{ backgroundColor: level.color }} aria-hidden />
      {level.name}
    </span>
  );
}
