import clsx from "clsx";
import { CircleX, Inbox, RefreshCw } from "lucide-react";
import { useId, type ReactNode } from "react";
import { ApiError } from "../../api/client";

export function Card({ children, className, glow, as: Tag = "section", ...rest }: {
  children: ReactNode; className?: string; glow?: boolean; as?: "section" | "div" | "article";
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={clsx("card", glow && "card-glow", className)} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, actions, icon }: {
  title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-4">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <div className="mt-0.5 text-emerald-400">{icon}</div>}
        <div className="min-w-0">
          <h2 className="card-title truncate">{title}</h2>
          {subtitle && <p className="card-sub mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton", className)} aria-hidden="true" />;
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const status = error instanceof ApiError ? error.status : undefined;
  const msg = error instanceof Error ? error.message : "Erreur inconnue";
  return (
    <div role="alert" className={clsx("flex flex-col items-center justify-center text-center", compact ? "gap-2 p-4" : "gap-3 p-8")}>
      <CircleX className="h-6 w-6 text-alert-400" aria-hidden="true" />
      <div>
        <p className="text-sm font-medium text-fg">{status === 0 ? "Hors ligne — données indisponibles" : "Impossible de charger les données"}</p>
        <p className="mt-1 text-xs text-fg-muted">{msg}{status ? ` (HTTP ${status})` : ""}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn-ghost text-xs" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Réessayer
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="text-fg-subtle">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {children && <div className="max-w-md text-xs text-fg-muted">{children}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: {
  children: ReactNode; tone?: "neutral" | "emerald" | "wheat" | "alert" | "sky" | "amber"; className?: string;
}) {
  const tones = {
    neutral: "border-line bg-white/[0.04] text-fg-muted",
    emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    wheat: "border-wheat-400/30 bg-wheat-400/10 text-wheat-400",
    alert: "border-alert-400/30 bg-alert-400/10 text-alert-400",
    sky: "border-sky-400/30 bg-sky-400/10 text-sky-400",
    amber: "border-amber-400/30 bg-amber-400/10 text-amber-400",
  };
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label, size = "md" }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[]; label: string; size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[var(--radius-control)] border border-line bg-ink-900/70 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={clsx(
            "whitespace-nowrap rounded-[10px] font-medium transition-colors",
            size === "sm" ? "px-2.5 py-1 text-[11.5px]" : "px-3 py-1.5 text-xs",
            value === o.value ? "bg-emerald-500/15 text-emerald-400 shadow-[inset_0_0_0_1px_rgb(0_214_143/0.35)]" : "text-fg-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Select({ value, onChange, children, label, className }: {
  value: string | number; onChange: (v: string) => void; children: ReactNode; label: string; className?: string;
}) {
  const id = useId();
  return (
    <div className={clsx("flex flex-col gap-1 text-[11.5px] font-medium text-fg-muted", className)}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input cursor-pointer appearance-auto py-2">
        {children}
      </select>
    </div>
  );
}

export function Stat({ label, value, hint, className }: { label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={clsx("rounded-xl border border-line bg-white/[0.02] px-3.5 py-3", className)}>
      <div className="text-[11.5px] text-fg-muted">{label}</div>
      <div className="kpi-value mt-1 text-lg">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-fg-subtle">{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        {icon && <div className="grid h-11 w-11 place-items-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">{icon}</div>}
        <div>
          <h1 className="font-display text-[26px] font-bold leading-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-fg-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="px-5 pb-4 pt-2 text-[11px] leading-relaxed text-fg-subtle">{children}</p>;
}
