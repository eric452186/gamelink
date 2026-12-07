"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "./primitives";

/**
 * 以原生 <dialog> 實作的對話框：showModal() 提供焦點管理、Esc 關閉與背景遮罩。
 * dismissible=false（例如送出中）時不允許以 Esc 或關閉鈕離開。
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  size = "md",
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  /** md：一般確認框；lg：較長的表單 */
  size?: "md" | "lg";
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(e) => {
        // 點擊遮罩（dialog 本身）關閉
        if (dismissible && e.target === e.currentTarget) onClose();
      }}
      className={cx(
        "m-auto rounded-2xl border border-line bg-card p-0 text-left text-ink shadow-glow backdrop:bg-black/70 backdrop:backdrop-blur-sm",
        size === "lg" ? "w-[min(94vw,44rem)]" : "w-[min(92vw,34rem)]",
        className,
      )}
    >
      {open ? (
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="text-lg font-semibold text-ink">
                {title}
              </h2>
              {description ? (
                <div id={descId} className="mt-1 text-sm text-muted">
                  {description}
                </div>
              ) : null}
            </div>
            {dismissible ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted hover:bg-card-2 hover:text-ink"
                aria-label="關閉對話框"
              >
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
          {children ? <div className="mt-4">{children}</div> : null}
          {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
