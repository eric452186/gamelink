import type { ComponentProps, ReactNode } from "react";
import { cx } from "./primitives";

/**
 * 可水平捲動的資料表（手機上不會撐破版面）。
 * tableClassName 可覆寫最小寬度，例如欄位多的後台表格傳入 "min-w-[960px]"。
 */
export function DataTable({
  caption,
  children,
  className,
  tableClassName = "min-w-[600px]",
}: {
  caption: string;
  children: ReactNode;
  className?: string;
  tableClassName?: string;
}) {
  return (
    <div className={cx("relative overflow-x-auto rounded-xl border border-line", className)}>
      <table className={cx("w-full border-collapse text-left text-sm", tableClassName)}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...rest }: ComponentProps<"th">) {
  return <th scope="col" {...rest} className={cx("bg-night-2/80 px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-muted", className)} />;
}

export function Td({ className, ...rest }: ComponentProps<"td">) {
  return <td {...rest} className={cx("border-t border-line/70 px-3 py-2.5 align-top text-ink", className)} />;
}
