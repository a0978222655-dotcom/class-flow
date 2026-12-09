"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X, LoaderCircle, CalendarDays, Plus } from "lucide-react";
import { useNotice } from "./provider";
let scrollLocks = 0;
let previousOverflow = "";
let pagePosition: {
  x: number;
  y: number;
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
} | null = null;
const sizeFrozenPage = () => {
  if (pagePosition)
    document.body.style.width = `${document.documentElement.clientWidth}px`;
};
export function Button({
  children,
  busy,
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={`btn btn-${variant} ${props.className ?? ""}`}
    >
      {busy && (
        <span className="button-spinner" aria-hidden="true">
          <LoaderCircle size={17} className="spin" />
        </span>
      )}
      <span className="button-label" style={busy ? { opacity: 0 } : undefined}>
        {children}
      </span>
    </button>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  footer,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const notice = useNotice();
  useEffect(() => {
    const node = ref.current;
    if (scrollLocks++ === 0) {
      const style = document.body.style;
      previousOverflow = style.overflow;
      pagePosition = {
        x: window.scrollX,
        y: window.scrollY,
        position: style.position,
        top: style.top,
        left: style.left,
        right: style.right,
        width: style.width,
      };
      // Safari requires freezing the page itself while the dialog body scrolls.
      style.position = "fixed";
      style.top = `-${pagePosition.y}px`;
      style.left = "0";
      style.right = "0";
      sizeFrozenPage();
      window.addEventListener("resize", sizeFrozenPage);
    }
    document.body.style.overflow = "hidden";
    node?.showModal();
    return () => {
      node?.close();
      if (--scrollLocks === 0 && pagePosition) {
        const { x, y, ...styles } = pagePosition;
        Object.assign(document.body.style, styles, {
          overflow: previousOverflow,
        });
        window.scrollTo(x, y);
        pagePosition = null;
        window.removeEventListener("resize", sizeFrozenPage);
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`modal ${wide ? "modal-wide" : ""}`}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="關閉"
        >
          <X size={20} />
        </button>
      </header>
      {!footer && (
        <div
          className={`modal-notice ${notice?.isError ? "notice-error" : ""}`}
          role="status"
          aria-live="polite"
        >
          {notice?.message}
        </div>
      )}
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-footer">{footer}</footer>}
    </dialog>
  );
}
export function Empty({
  title = "還沒有資料",
  text = "新增第一筆資料，開始整理你的教學日常。",
  action,
  onAction,
}: {
  title?: string;
  text?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <CalendarDays size={30} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && (
        <Button onClick={onAction}>
          <Plus size={17} />
          {action}
        </Button>
      )}
    </div>
  );
}
export function Badge({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Metric({
  label,
  value,
  detail,
  icon,
  tone = "blue",
  onClick,
}: {
  label: string;
  value: string;
  detail?: string;
  icon?: ReactNode;
  tone?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="metric-top">
        <span>{label}</span>
        {icon && <span className={`metric-icon ${tone}`}>{icon}</span>}
      </span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </>
  );
  return onClick ? (
    <button type="button" className="metric metric-clickable" onClick={onClick}>
      {content}
    </button>
  ) : (
    <article className="metric">{content}</article>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
export const statusLabels: Record<string, string> = {
  scheduled: "未開始",
  completed: "已完成",
  cancelled: "已取消",
  rescheduled: "已改期",
};
export const billingLabels: Record<string, string> = {
  hourly: "按小時",
  session: "按堂",
  person: "按人數",
  organization: "單位鐘點費",
};
export const venueLabels: Record<string, string> = {
  community: "社區",
  center: "體育中心",
  studio: "私人工作室",
  other: "其他",
};
