import clsx from "clsx";
import {
  ArrowRight, ArrowDownRight, ArrowUpRight, CircleCheck, CloudRain, Droplets, Factory, Info, Lightbulb, MapPin, Sun, ThermometerSun, Trophy, X,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useGeoAdm2, useGeoUnits, useMetadata, useOverview } from "../api/hooks";
import type { Overview as OverviewT } from "../api/types";
import { MonthlyRainChart, Sparkline, TrendChart } from "../components/charts/Charts";
import { ChoroplethMap, MapLegend } from "../components/map/ChoroplethMap";
import { WheatIllustration, WheatSheaf } from "../components/ui/Brand";
import { Badge, Card, CardHeader, EmptyState, ErrorState, Skeleton } from "../components/ui/primitives";
import { cutoffLabel, fmt, fmtDate, fmtSigned } from "../lib/format";
import { useAppState } from "../state/AppState";

const STATUS_TEXT = {
  observed: "Campagne publiée — valeurs observées (HCP)",
  forecast: "Prévision — rendements non encore publiés par la source",
  in_progress: "Campagne en cours — prévision précoce",
} as const;

function Hero({ data }: { data?: OverviewT }) {
  const { data: meta } = useMetadata();
  return (
    <section className="relative mb-6 overflow-hidden rounded-[26px] border border-line bg-[linear-gradient(110deg,#07150f_0%,#0a1a16_42%,#0b1712_100%)]" aria-labelledby="hero-title">
      <div className="absolute inset-y-0 right-0 w-full sm:w-[62%]" aria-hidden="true">
        <img
          src="/images/hero-wheat-mdakra.webp"
          srcSet="/images/hero-wheat-mdakra-960.webp 960w, /images/hero-wheat-mdakra.webp 1920w"
          sizes="(max-width: 1024px) 100vw, 60vw"
          alt=""
          className="h-full w-full object-cover object-[50%_62%] [filter:saturate(1.15)_sepia(0.28)_hue-rotate(-8deg)_brightness(0.92)]"
          fetchPriority="high"
        />
        {/* étalonnage « golden hour » appliqué en CSS (fichier source non modifié) */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(255_150_40/0.55),rgb(233_160_60/0.25)_40%,rgb(40_25_5/0.35))] mix-blend-overlay" />
        <div className="absolute inset-0 bg-[radial-gradient(38%_60%_at_78%_8%,rgb(255_214_130/0.75),rgb(255_170_60/0.25)_45%,transparent_75%)] mix-blend-screen" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgb(7_12_16/0.55))]" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#08160f_0%,rgb(8_22_15/0.92)_18%,rgb(8_22_15/0.35)_55%,transparent_100%)]" />
      </div>
      <div className="relative flex min-h-[188px] items-center gap-5 px-6 py-7 sm:px-8">
        <WheatSheaf size={92} className="hidden shrink-0 drop-shadow-[0_6px_24px_rgb(233_188_77/0.35)] sm:block" />
        <div className="max-w-[640px]">
          <h1 id="hero-title" className="font-display text-[28px] font-extrabold leading-[1.15] tracking-tight text-fg sm:text-[34px]">
            Prévision du Rendement Céréalier par Province
          </h1>
          <p className="mt-2 text-[15px] text-fg-muted sm:text-base">Anticiper aujourd'hui, récolter mieux demain</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {data ? (
              <>
                <Badge tone={data.campaign.status === "observed" ? "sky" : data.campaign.status === "in_progress" ? "wheat" : "emerald"}>
                  {data.campaign.label} · {STATUS_TEXT[data.campaign.status]}
                </Badge>
                <Badge>Météo au {fmtDate(data.cutoff_date, { day: "numeric", month: "short", year: "numeric" })} (coupure {cutoffLabel(data.cutoff)})</Badge>
                <Badge tone={data.role === "champion" ? "emerald" : "amber"}>
                  {data.role === "champion" ? "Champion" : "Challenger"} : {data.model.model}
                </Badge>
              </>
            ) : (
              <Skeleton className="h-6 w-72" />
            )}
          </div>
        </div>
      </div>
      {meta && (
        <a
          href={meta.hero_photo.source}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 right-3 text-[10px] text-white/45 hover:text-white/80"
          title={meta.hero_photo.title}
        >
          Photo : {meta.hero_photo.author}, {meta.hero_photo.licence} — Mdakra (Berrechid)
        </a>
      )}
    </section>
  );
}

function KpiShell({ children, glow, tone = "emerald", icon, label, loading }: {
  children: React.ReactNode; glow?: boolean; tone?: "emerald" | "wheat" | "sky" | "alert"; icon: React.ReactNode; label: string; loading?: boolean;
}) {
  const tones = {
    emerald: "bg-emerald-500/12 text-emerald-400 ring-emerald-500/25",
    wheat: "bg-wheat-400/12 text-wheat-400 ring-wheat-400/25",
    sky: "bg-sky-400/12 text-sky-400 ring-sky-400/25",
    alert: "bg-alert-400/12 text-alert-400 ring-alert-400/25",
  };
  return (
    <Card glow={glow} className="flex min-h-[118px] gap-4 overflow-hidden p-5 animate-fade-up">
      <div className={clsx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1", tones[tone])}>{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium text-fg-muted">{label}</div>
        {loading ? <Skeleton className="mt-2 h-8 w-32" /> : children}
      </div>
    </Card>
  );
}

function Kpis({ data, loading }: { data?: OverviewT; loading: boolean }) {
  const k = data?.kpis;
  const ny = k?.national_yield;
  const up = (ny?.delta_pct ?? 0) >= 0;
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiShell glow label={ny?.kind === "observed" ? "Rendement moyen observé" : "Rendement moyen prévisionnel"} icon={<WheatSheaf size={30} />} tone="wheat" loading={loading}>
        <div className="kpi-value mt-1 whitespace-nowrap text-[28px] leading-none" title={ny?.method}>
          {fmt(ny?.value_qx_ha)} <span className="text-[15px] font-semibold text-fg-muted">qx/ha</span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          {ny?.delta_pct != null ? (
            <div className={clsx("flex min-w-0 items-center gap-1 whitespace-nowrap text-[11.5px] font-semibold", up ? "text-emerald-400" : "text-alert-400")}>
              {up ? <ArrowUpRight className="h-3.5 w-3.5 shrink-0" /> : <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />}
              {fmtSigned(ny.delta_pct, 1, " %")}
              <span className="truncate font-normal text-fg-subtle">vs {ny.previous_label}</span>
            </div>
          ) : <span />}
          <div className="w-[58px] shrink-0">{ny && <Sparkline values={ny.series.map((s) => s.value_qx_ha)} height={26} />}</div>
        </div>
      </KpiShell>

      <KpiShell label={ny?.kind === "observed" ? "Province la plus performante" : "UPH la plus performante (prévue)"} icon={<MapPin className="h-6 w-6" />} loading={loading}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <Link to={`/forecast?unit=${k?.top_unit?.unit_id ?? ""}`} title={k?.top_unit?.name} className="mt-1 line-clamp-2 font-display text-[16px] font-bold leading-snug text-fg hover:text-emerald-400">
              {k?.top_unit?.name ?? "—"}
            </Link>
            <div className="kpi-value mt-1 whitespace-nowrap text-[17px] text-emerald-400">{fmt(k?.top_unit?.value_qx_ha)} <span className="text-[13px] text-fg-muted">qx/ha</span></div>
          </div>
          <Trophy className="h-9 w-9 shrink-0 text-wheat-400 drop-shadow-[0_4px_16px_rgb(233_188_77/0.35)]" aria-hidden="true" />
        </div>
      </KpiShell>

      <KpiShell label="Indice pluviométrique de campagne" icon={<CloudRain className="h-6 w-6" />} tone="sky" loading={loading}>
        <div className="kpi-value mt-1 whitespace-nowrap text-[28px] leading-none" title={k?.rain_index.method}>
          {fmt(k?.rain_index.ratio_pct, 0)} <span className="text-[15px] font-semibold text-fg-muted">% normale</span>
        </div>
        <div className={clsx("mt-2 flex items-center gap-1.5 text-[12px] font-semibold", (k?.rain_index.ratio_pct ?? 100) < 80 ? "text-alert-400" : (k?.rain_index.ratio_pct ?? 100) > 120 ? "text-sky-400" : "text-emerald-400")}>
          <CircleCheck className="h-3.5 w-3.5" /> {k?.rain_index.label}
          <span className="font-normal text-fg-subtle">· {fmt(k?.rain_index.rain_cum_mm, 0)} / {fmt(k?.rain_index.clim_mm, 0)} mm</span>
        </div>
      </KpiShell>

      <KpiShell label={k?.production.kind === "observed" ? "Production céréalière publiée" : "Production indicative"} icon={<Factory className="h-6 w-6" />} tone="emerald" loading={loading}>
        <div className="kpi-value mt-1 whitespace-nowrap text-[28px] leading-none" title={k?.production.method}>
          {fmt(k?.production.value_mt, 2)} <span className="text-[15px] font-semibold text-fg-muted">Mt</span>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-fg-subtle">
          <Info className="h-3.5 w-3.5 text-fg-muted" />
          {k?.production.kind === "observed" ? "Σ des UPH modélisées (HCP)" : "Rendement prévu × superficie de référence"}
        </div>
      </KpiShell>
    </div>
  );
}

function MapCard({ data, onSelect, selected }: { data?: OverviewT; onSelect: (u: string) => void; selected: string | null }) {
  const units = useGeoUnits();
  const adm2 = useGeoAdm2();
  const sel = data?.map.find((m) => m.unit_id === selected);
  return (
    <Card className="flex flex-col">
      <CardHeader
        title={data?.mode === "observed" ? "Carte du rendement observé" : "Carte prévisionnelle du rendement"}
        subtitle="Rendement par unité provinciale harmonisée (qx/ha) — survolez, cliquez pour le détail"
        actions={<Link to="/map" className="text-xs font-medium text-emerald-400 hover:underline">Plein écran</Link>}
      />
      <div className="relative flex flex-1 gap-3 px-3 pb-3 pt-2">
        <div className="min-w-0 flex-1">
          {units.isError ? (
            <ErrorState error={units.error} onRetry={() => units.refetch()} compact />
          ) : !units.data || !data ? (
            <Skeleton className="h-[360px] w-full" />
          ) : (
            <ChoroplethMap units={units.data} adm2={adm2.data} rows={data.map} bins={data.legend.bins_qx_ha} colors={data.legend.colors} selected={selected} onSelect={onSelect} />
          )}
        </div>
        {data && (
          <div className="hidden w-[118px] shrink-0 flex-col justify-center sm:flex">
            <MapLegend bins={data.legend.bins_qx_ha} colors={data.legend.colors} />
          </div>
        )}
        {sel && (
          <div className="absolute left-6 top-4 z-[500] w-[230px] rounded-2xl border border-emerald-500/30 bg-ink-900/95 p-3.5 shadow-2xl backdrop-blur animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <div className="font-display text-[14px] font-bold text-fg">{sel.name}</div>
              <button type="button" aria-label="Fermer" onClick={() => onSelect("")} className="text-fg-subtle hover:text-fg"><X className="h-4 w-4" /></button>
            </div>
            <div className="text-[11px] text-fg-subtle">{sel.region}</div>
            <div className="kpi-value mt-2 text-[22px]">{fmt(sel.value_qx_ha)} <span className="text-xs text-fg-muted">qx/ha</span></div>
            {sel.delta_vs_hist_pct != null && (
              <div className={clsx("text-[12px] font-semibold", sel.delta_vs_hist_pct >= 0 ? "text-emerald-400" : "text-alert-400")}>
                {fmtSigned(sel.delta_vs_hist_pct, 1, " %")} vs moyenne historique
              </div>
            )}
            <Link to={`/forecast?unit=${sel.unit_id}`} className="btn-outline-emerald mt-3 w-full py-1.5 text-xs">
              Voir la prévision <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </Card>
  );
}

function TrendCard({ data }: { data?: OverviewT }) {
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Évolution des prévisions"
        subtitle="Rendement national : observé vs prédit hors échantillon sur les 5 dernières campagnes publiées, puis prévisions"
      />
      <div className="flex flex-wrap items-center gap-4 px-5 pt-3 text-[11.5px] text-fg-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#8FA7B8]" /> Observé (HCP)</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Prédit (backtest)</span>
        <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-emerald-500" /> Prévision (sans vérité publiée)</span>
      </div>
      <div className="flex-1 px-2 pb-2">
        {data ? <TrendChart data={data.trend} height={318} /> : <Skeleton className="m-3 h-[300px]" />}
      </div>
      {data && (
        <p className="px-5 pb-4 text-[11px] text-fg-subtle">
          Pondération : superficie publiée (backtest) ou de référence (prévisions). Modèle : {data.model.model} — MAE backtest {fmt(data.model.test_mae_qx_ha)} qx/ha.
        </p>
      )}
    </Card>
  );
}

function Top5({ data }: { data?: OverviewT }) {
  const navigate = useNavigate();
  const max = Math.max(...(data?.top5.map((t) => t.value_qx_ha) ?? [1]));
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="card-title">Top 5 provinces — {data?.mode === "observed" ? "rendement observé" : "rendement prévu"}</h2>
        <Link to="/map" className="text-xs text-emerald-400 hover:underline">Tout voir</Link>
      </div>
      {!data ? (
        <div className="space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-5" />)}</div>
      ) : (
        <ul className="space-y-3">
          {data.top5.map((t, i) => (
            <li key={t.unit_id}>
              <button type="button" onClick={() => navigate(`/forecast?unit=${t.unit_id}`)} className="group grid w-full grid-cols-[minmax(0,150px)_1fr_auto] items-center gap-3 text-left">
                <span className="truncate text-[12.5px] text-fg-muted group-hover:text-fg">{t.name}</span>
                <span className="relative h-3.5 overflow-hidden rounded-full bg-white/[0.04]">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
                    style={{ width: `${(t.value_qx_ha / max) * 100}%`, background: `linear-gradient(90deg, #178B51, ${i === 0 ? "#39E879" : "#2ac77a"})` }}
                  />
                </span>
                <span className="num w-10 text-right text-[12.5px] font-semibold text-fg">{fmt(t.value_qx_ha)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[11px] text-fg-subtle">qx/ha · unités provinciales harmonisées (UPH)</p>
    </Card>
  );
}

function WeatherCard({ data }: { data?: OverviewT }) {
  const w = data?.weather;
  const ratio = w?.rain_ratio_pct;
  const imp = w?.impact?.value_pct;
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="card-title">Impact météorologique</h2>
        <Link to="/climate" className="text-xs text-emerald-400 hover:underline">Analyse climat</Link>
      </div>
      {!w ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          <div className="flex items-center gap-4">
            <div className="relative grid h-[68px] w-[68px] shrink-0 place-items-center">
              <Sun className="absolute right-0 top-0 h-7 w-7 text-wheat-400" aria-hidden="true" />
              <Droplets className="h-11 w-11 text-sky-400" aria-hidden="true" />
            </div>
            <div>
              {imp != null ? (
                <>
                  <div className={clsx("kpi-value text-[30px] leading-none", imp >= 0 ? "text-emerald-400" : "text-alert-400")}>{fmtSigned(imp, 1, " %")}</div>
                  <div className={clsx("mt-1 text-[13px] font-semibold", imp >= 0 ? "text-emerald-400" : "text-alert-400")}>
                    écart climatique estimé
                  </div>
                </>
              ) : (
                <>
                  <div className="kpi-value text-[30px] leading-none text-sky-400">{fmt(ratio, 0)} %</div>
                  <div className="mt-1 text-[13px] font-semibold text-sky-400">pluie vs normale</div>
                </>
              )}
            </div>
          </div>
          <ul className="mt-3 space-y-1.5 text-[12.5px] text-fg-muted">
            <li className="flex items-center gap-2"><CircleCheck className="h-3.5 w-3.5 text-emerald-400" /> Pluie cumulée : {fmt(ratio, 0)} % de la normale ({w.label})</li>
            {w.heat_days_grain_filling != null && (
              <li className="flex items-center gap-2"><ThermometerSun className="h-3.5 w-3.5 text-wheat-400" /> Jours &gt; 30 °C en mai : {fmt(w.heat_days_grain_filling, 1)}</li>
            )}
            {imp != null && w.impact && (
              <li className={clsx("rounded-lg border px-2 py-1 text-[11px]", w.impact.reliable ? "border-emerald-500/25 text-fg-muted" : "border-wheat-400/35 text-wheat-400")}>
                {w.impact.reliable
                  ? `Challenger vs moyenne historique — à cette coupure, MAE backtest ${fmt(w.impact.challenger_backtest_mae_qx_ha)} < ${fmt(w.impact.reference_backtest_mae_qx_ha)} qx/ha.`
                  : `Signal peu fiable à cette date : MAE backtest du challenger ${fmt(w.impact.challenger_backtest_mae_qx_ha)} > référence ${fmt(w.impact.reference_backtest_mae_qx_ha)} qx/ha.`}
              </li>
            )}
          </ul>
          <div className="mt-auto pt-2">
            <MonthlyRainChart data={w.monthly} height={96} />
          </div>
        </>
      )}
    </Card>
  );
}

function Insights({ data }: { data?: OverviewT }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <WheatIllustration className="pointer-events-none absolute -bottom-8 -right-4 h-48 w-28 opacity-55" />
      <div className="mb-3 flex items-center gap-2">
        <Lightbulb className="h-5 w-5 text-wheat-400" />
        <h2 className="card-title">Insights clés</h2>
      </div>
      {!data ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-4" />)}</div>
      ) : data.insights.length === 0 ? (
        <EmptyState title="Aucun fait calculable pour cette campagne" />
      ) : (
        <ul className="relative space-y-2.5 pr-20">
          {data.insights.slice(0, 4).map((i) => (
            <li key={i.id}>
              <Link to={i.link} className="group flex items-start gap-2.5 text-[12.5px] leading-snug text-fg-muted hover:text-fg">
                <CircleCheck className={clsx("mt-0.5 h-4 w-4 shrink-0", i.tone === "negative" ? "text-alert-400" : i.tone === "neutral" ? "text-sky-400" : "text-emerald-400")} />
                {i.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/performance" className="btn-outline-emerald relative mt-4 py-1.5 text-xs">
        Voir la performance détaillée <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </Card>
  );
}

export default function Overview() {
  const { campaign, role } = useAppState();
  const q = useOverview(campaign, role);
  const [selected, setSelected] = useState<string | null>(null);
  const data = q.data;
  return (
    <div>
      <Hero data={data} />
      {q.isError && !data ? (
        <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>
      ) : (
        <>
          <Kpis data={data} loading={!data} />
          <div className="mb-6 grid gap-5 xl:grid-cols-2">
            <MapCard data={data} selected={selected} onSelect={(u) => setSelected(u || null)} />
            <TrendCard data={data} />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <Top5 data={data} />
            <WeatherCard data={data} />
            <Insights data={data} />
          </div>
          {data && (
            <p className="mt-5 text-[11px] text-fg-subtle">
              Sources : HCP — statistiques agricoles officielles (via FEWS NET), jusqu'à {data.freshness.stats_through} ; NASA POWER jusqu'au{" "}
              {fmtDate(data.freshness.weather_through)} ; limites geoBoundaries (ODbL). Aucune donnée synthétique sur cet écran.
            </p>
          )}
        </>
      )}
    </div>
  );
}
