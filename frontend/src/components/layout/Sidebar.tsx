import clsx from "clsx";
import {
  ArrowRight, ChartColumn, CircleUser, CloudSunRain, Database, LayoutDashboard, Map, Settings, SlidersHorizontal, Wheat, Workflow, X,
} from "lucide-react";
import { NavLink } from "react-router";
import { LogoMark } from "../ui/Brand";

export const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/map", label: "Agricultural Map", icon: Map },
  { to: "/forecast", label: "Yield Forecast", icon: Wheat },
  { to: "/climate", label: "Climate Intelligence", icon: CloudSunRain },
  { to: "/scenarios", label: "Scenario Simulator", icon: SlidersHorizontal },
  { to: "/performance", label: "Model Performance", icon: ChartColumn },
  { to: "/mlops", label: "MLOps Center", icon: Workflow },
  { to: "/data", label: "Data Explorer", icon: Database },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      <div
        className={clsx("fixed inset-0 z-30 bg-black/60 backdrop-blur-sm transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-40 flex w-[256px] flex-col border-r border-line bg-[linear-gradient(180deg,#09141a_0%,#071410_60%,#061a14_100%)] transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Navigation principale"
      >
        <div className="flex items-center gap-3 px-5 pb-6 pt-6">
          <LogoMark size={42} />
          <div className="min-w-0">
            <div className="font-display text-[19px] font-extrabold leading-none tracking-tight text-fg">
              CEREALIS <span className="text-emerald-400">AI</span>
            </div>
            <div className="mt-1.5 text-[10.5px] font-medium tracking-wide text-fg-muted">Anticipate. Understand. Act.</div>
          </div>
          <button type="button" className="ml-auto rounded-lg p-1.5 text-fg-muted hover:text-fg lg:hidden" onClick={onClose} aria-label="Fermer le menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {NAV.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink
              key={to}
              to={to}
              end={"end" in rest}
              onClick={onClose}
              className={({ isActive }) =>
                clsx(
                  "group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors",
                  isActive
                    ? "bg-[linear-gradient(90deg,rgb(0_214_143/0.16),rgb(0_214_143/0.04))] text-emerald-400"
                    : "text-fg-muted hover:bg-white/[0.03] hover:text-fg",
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute -left-3 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-emerald-400 shadow-[0_0_12px_2px_rgb(57_232_121/0.55)]" />
                  )}
                  <Icon className={clsx("h-[18px] w-[18px] shrink-0", isActive ? "text-emerald-400" : "text-fg-subtle group-hover:text-fg-muted")} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mx-4 mb-4 overflow-hidden rounded-2xl border border-emerald-500/20 bg-[radial-gradient(120%_120%_at_100%_0%,rgb(0_214_143/0.16),transparent_60%),#0b1a16] p-4">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-fg">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Wheat className="h-4 w-4" />
            </span>
            Données réelles, méthode ouverte
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-fg-muted">
            Statistiques HCP par province, météo NASA POWER, backtest chronologique publié.
          </p>
          <NavLink to="/settings" className="btn-outline-emerald mt-3 w-full py-1.5 text-xs" onClick={onClose}>
            Sources &amp; méthode <ArrowRight className="h-3.5 w-3.5" />
          </NavLink>
        </div>

        <div className="border-t border-line px-4 py-3.5">
          <div className="flex items-center gap-3 rounded-xl px-1.5 py-1">
            <span className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white/[0.04] text-fg-muted">
              <CircleUser className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-fg">Espace analyste</div>
              <div className="truncate text-[11px] text-fg-subtle">Session locale · accès API par clé</div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
