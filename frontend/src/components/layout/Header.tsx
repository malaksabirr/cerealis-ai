import clsx from "clsx";
import { Bell, CalendarDays, ChevronDown, Database, Menu, Satellite, Search, Wifi, WifiOff } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useJson, useMetadata, useProvinces } from "../../api/hooks";
import { useNetwork } from "../../hooks/useNetwork";
import { fmtDate } from "../../lib/format";
import { useAppState } from "../../state/AppState";
import { Segmented } from "../ui/primitives";

const STATUS_LABEL: Record<string, string> = { observed: "publiée", forecast: "prévision", in_progress: "en cours" };

function ProvinceSearch() {
  const { data = [] } = useProvinces();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const listId = useId();
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const results = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return data.slice(0, 8);
    return data.filter((p) => norm(`${p.name} ${p.members.join(" ")} ${p.region}`).includes(n)).slice(0, 8);
  }, [q, data]);
  const go = (unit: string) => {
    setOpen(false);
    setQ("");
    navigate(`/forecast?unit=${unit}`);
  };
  return (
    <div className="relative w-full max-w-[460px]">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
      <input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Rechercher une province"
        placeholder="Rechercher une province…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
          if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          if (e.key === "Enter" && results[active]) go(results[active]!.unit_id);
          if (e.key === "Escape") setOpen(false);
        }}
        className="h-11 w-full rounded-full border border-line bg-ink-900/70 pl-11 pr-4 text-sm text-fg placeholder:text-fg-subtle focus:border-emerald-500/50 focus:outline-none"
      />
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-2xl border border-line-strong bg-ink-900/98 py-1.5 shadow-2xl backdrop-blur">
          {results.map((p, i) => (
            <li
              key={p.unit_id}
              role="option"
              aria-selected={i === active}
              onMouseDown={() => go(p.unit_id)}
              onMouseEnter={() => setActive(i)}
              className={clsx("flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm", i === active ? "bg-emerald-500/10" : "")}
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-fg">{p.name}</div>
                <div className="truncate text-[11px] text-fg-subtle">{p.region}{p.modeled ? "" : " · non modélisée"}</div>
              </div>
              {p.hist_mean_qx_ha !== null && (
                <span className="num shrink-0 text-xs text-fg-muted">{p.hist_mean_qx_ha.toFixed(1)} qx/ha moy.</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CampaignSelect() {
  const { campaign, setCampaign, campaigns, currentCampaign } = useAppState();
  const recent = campaigns.filter((c) => c.campaign >= (campaigns.at(-1)?.campaign ?? 0) - 12).slice().reverse();
  return (
    <label className="relative flex h-11 items-center gap-2 rounded-full border border-line bg-ink-900/70 pl-4 pr-3 text-sm">
      <CalendarDays className="h-4 w-4 text-emerald-400" aria-hidden="true" />
      <span className="sr-only">Campagne</span>
      <span className="hidden whitespace-nowrap font-medium text-fg-muted 2xl:inline">Campagne :</span>
      <select
        aria-label="Campagne agricole"
        value={campaign ?? ""}
        onChange={(e) => setCampaign(Number(e.target.value))}
        className="cursor-pointer appearance-none whitespace-nowrap bg-transparent pr-5 font-semibold text-fg focus:outline-none"
      >
        {recent.map((c) => (
          <option key={c.campaign} value={c.campaign} className="bg-ink-900">
            {c.label} · {STATUS_LABEL[c.status]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-fg-muted" />
      {currentCampaign && (
        <span className={clsx("ml-1 hidden h-2 w-2 rounded-full md:block", currentCampaign.status === "observed" ? "bg-sky-400" : currentCampaign.status === "in_progress" ? "bg-wheat-400" : "bg-emerald-400")} title={STATUS_LABEL[currentCampaign.status]} />
      )}
    </label>
  );
}

function Notifications() {
  const { data: drift } = useJson<{ windows: { labels: string[]; cutoff: string; alert: boolean; n_alert: number; n_watch: number }[] }>("drift", "/drift");
  const { data: meta } = useMetadata();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const items = [
    ...(drift?.windows ?? []).map((c) => ({
      tone: c.alert ? "alert" : c.n_watch ? "amber" : "emerald",
      text: c.alert
        ? `Dérive des entrées (${c.labels[0]}→${c.labels.at(-1)}, coupure ${c.cutoff}) : ${c.n_alert} variables au-delà du seuil PSI`
        : `Entrées ${c.labels[0]}→${c.labels.at(-1)} (${c.cutoff}) : ${c.n_alert} alerte, ${c.n_watch} à surveiller`,
    })),
    ...(meta ? [{ tone: "sky", text: `Statistiques publiées jusqu'à ${meta.last_observed_campaign} ; ${meta.current_campaign} en cours.` }] : []),
  ];
  const nAlert = items.filter((i) => i.tone === "alert").length;
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${nAlert ? ` (${nAlert} alertes)` : ""}`}
        aria-expanded={open}
        className="relative grid h-11 w-11 place-items-center rounded-full border border-line bg-ink-900/70 text-fg-muted hover:text-fg"
      >
        <Bell className="h-[18px] w-[18px]" />
        {items.length > 0 && (
          <span className={clsx("absolute right-2.5 top-2.5 h-2 w-2 rounded-full", nAlert ? "bg-alert-400" : "bg-emerald-400")} />
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-13 z-50 w-[340px] rounded-2xl border border-line-strong bg-ink-900/98 p-2 shadow-2xl backdrop-blur">
          <div className="px-3 py-2 text-xs font-semibold text-fg">Notifications</div>
          {items.map((it, i) => (
            <div key={i} className="flex gap-2.5 rounded-xl px-3 py-2 text-[12.5px] text-fg-muted hover:bg-white/[0.03]">
              <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", { "bg-alert-400": it.tone === "alert", "bg-amber-400": it.tone === "amber", "bg-emerald-400": it.tone === "emerald", "bg-sky-400": it.tone === "sky" })} />
              {it.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Header({ onMenu }: { onMenu: () => void }) {
  const { role, setRole } = useAppState();
  const { data: meta } = useMetadata();
  const { online } = useNetwork();
  return (
    <header className="sticky top-0 z-20 border-b border-line/60 bg-ink-950/75 backdrop-blur-xl">
      <div className="mx-auto flex h-[76px] max-w-[1600px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line text-fg-muted lg:hidden" onClick={onMenu} aria-label="Ouvrir le menu">
          <Menu className="h-5 w-5" />
        </button>
        <ProvinceSearch />
        <div className="ml-auto flex items-center gap-2.5">
          <div className="hidden md:block">
            <Segmented
              label="Rôle du modèle"
              size="sm"
              value={role}
              onChange={setRole}
              options={[
                { value: "champion", label: "Champion", title: "Modèle retenu par la règle de décision (prévisions officielles)" },
                { value: "challenger", label: "Challenger", title: "Meilleur modèle météo non retenu (analyse de sensibilité)" },
              ]}
            />
          </div>
          <CampaignSelect />
          <div className="hidden items-center gap-3 rounded-full border border-line bg-ink-900/70 px-4 py-2 2xl:flex" title="Fraîcheur des données">
            <Database className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <div className="leading-tight">
              <div className="text-[11px] text-fg-subtle">Stats HCP</div>
              <div className="text-[12px] font-semibold text-fg">→ {meta?.last_observed_campaign ?? "…"}</div>
            </div>
            <span className="h-6 w-px bg-line" />
            <Satellite className="h-4 w-4 text-wheat-400" aria-hidden="true" />
            <div className="leading-tight">
              <div className="text-[11px] text-fg-subtle">Météo NASA</div>
              <div className="text-[12px] font-semibold text-fg">{meta ? fmtDate(meta.weather_through, { day: "2-digit", month: "short", year: "numeric" }) : "…"}</div>
            </div>
          </div>
          <span
            className={clsx("hidden h-11 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium sm:flex", online ? "border-emerald-500/25 text-emerald-400" : "border-alert-400/40 text-alert-400")}
            role="status"
            aria-live="polite"
          >
            {online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            <span className="hidden xl:inline">{online ? "En ligne" : "Hors ligne"}</span>
          </span>
          <Notifications />
        </div>
      </div>
    </header>
  );
}
