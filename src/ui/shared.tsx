import { cloneElement, isValidElement, useEffect, useRef, type ReactNode } from "react";
import { Search } from "lucide-react";
import type { Recipe } from "../types";

export type Note = { rating: number; text: string };
export type Notebook = {
  favorites: string[];
  recent: { recipeId: string; date: string }[];
  notes: Record<string, Note>;
};
export type ToastAction = { label: string; run: () => void };
export type Notify = (message: string, action?: ToastAction) => void;
export const strengthLabel = (value: Recipe["strength"]) =>
  ["无酒精", "轻盈", "适中", "浓烈"][value];
export const romanNumeral = (n: number) => {
  const table: [number, string][] = [
    [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  for (const [value, letter] of table)
    while (n >= value) {
      out += letter;
      n -= value;
    }
  return out;
};
export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="misprint" data-text={title}>
          {title}
        </h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
export function SectionHeading({
  title,
  count,
  children,
}: {
  title: string;
  count?: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <h2>
        {title}
        {count && <span>{count}</span>}
      </h2>
      {children}
    </div>
  );
}
/** Colour bars and the slug line printed at the foot of each page. */
export function PageFooter() {
  return (
    <footer className="page-footer">
      <span className="proof-strip" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>以好奇为起点，以一杯为单位。</span>
      <small>k + pms 179</small>
    </footer>
  );
}
export function Dialog({
  children,
  label,
  onClose,
  className = "",
}: {
  children: ReactNode;
  label: string;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    const focusable = () =>
      [
        ...(panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex="0"]',
        ) || []),
      ].filter((element) => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}
export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  const control = isValidElement<{ "aria-label"?: string }>(children)
    ? cloneElement(children, { "aria-label": label })
    : children;
  return (
    <label className="field">
      <span>
        {label}
        {required && <b> *</b>}
      </span>
      {control}
    </label>
  );
}
export function Empty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: typeof Search;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span>
        <Icon size={27} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
