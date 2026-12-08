import { CloudSunRain } from "lucide-react";
import { useState } from "react";
import { useClimate, useProvinces } from "../api/hooks";
import {
  Area, Bar, BarChart, C, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, TooltipBox, XAxis, YAxis, axis,
} from "../components/charts/Charts";
import { Card, CardHeader, ErrorState, PageHeader, Select, Skeleton, SourceNote, Stat } from "../components/ui/primitives";
import { cutoffLabel, fmt, fmtDate } from "../lib/format";
import { useAppState } from "../state/AppState";

const IND_LABELS: Record<string, string> = {
  rain_cum: "Pluie cumulée (mm)", rain_cum_ratio: "Pluie vs normale", dry_days_cum: "Jours secs (< 1 mm)",
  rain_tillering: "Pluie tallage (mm)", rain_stem_elongation: "Pluie montaison (mm)", rain_heading: "Pluie épiaison (mm)",
  rain_grain_filling: "Pluie remplissage (mm)", heat_days_heading: "Jours > 30 °C (avr.)", heat_days_grain_filling: "Jours > 30 °C (mai)",
  frost_days_stem_elongation: "Jours de gel (mars)", gwet_tillering: "Humidité sol tallage", gwet_stem_elongation: "Humidité sol montaison",
  tmax_grain_filling: "Tmax remplissage (°C)", dry_days_tillering: "Jours secs tallage",
};

function PhaseTimeline({ phases, through }: { phases: { phase: string; label: string; start: string; end: string }[]; through: string }) {
  const t0 = new Date(phases[0]!.start).getTime();
  const t1 = new Date(phases[phases.length - 1]!.end).getTime();
  const pos = (d: string) => Math.min(100, Math.max(0, ((new Date(d).getTime() - t0) / (t1 - t0)) * 100));
  const colors = ["#2f5d50", "#178B51", "#2bb673", "#B8EB62", "#E9BC4D", "#d99a2b"];
  return (
    <div className="px-5 pb-5 pt-3">
      <div className="relative h-12">
        {phases.map((p, i) => (
          <div key={p.phase} className="absolute top-0 flex h-8 items-center justify-center overflow-hidden rounded-lg px-2 text-[11px] font-semibold text-ink-950" style={{ left: `${pos(p.start)}%`, width: `calc(${pos(p.end) - pos(p.start)}% - 3px)`, background: colors[i] }} title={`${p.label} : ${fmtDate(p.start)} → ${fmtDate(p.end)}`}>
            <span className="truncate">{p.label}</span>
          </div>
        ))}
        <div className="absolute top-[-4px] h-10 w-0.5 bg-fg" style={{ left: `${pos(through)}%` }} aria-label="Données météo disponibles jusqu'ici" />
        <div className="absolute top-9 -translate-x-1/2 whitespace-nowrap text-[10.5px] text-fg-muted" style={{ left: `${pos(through)}%` }}>météo → {fmtDate(through, { day: "numeric", month: "short" })}</div>
      </div>
    </div>
  );
}

export default function Climate() {
  const { campaign, campaigns } = useAppState();
  const { data: provinces = [] } = useProvinces();
  const [unit, setUnit] = useState("");
  const [camp, setCamp] = useState<number | undefined>(undefined);
  const c = camp ?? campaign;
  const q = useClimate(unit || null, c);
  const d = q.data;
  const monthly = (d?.monthly ?? []).map((m) => ({ ...m, short: String(m.label).split(" ")[0] }));
  const lastCum = d?.cumulative.filter((x) => x.cum_mm != null).at(-1);
  const through = d && d.campaign ? (new Date(d.weather_through) < new Date(`${d.campaign}-05-31`) ? d.weather_through : `${d.campaign}-05-31`) : "";

  return (
    <div>
      <PageHeader
        icon={<CloudSunRain className="h-5 w-5" />}
        title="Climate Intelligence"
        subtitle="Pluie, températures, stress thermique, déficits et phases de la campagne — NASA POWER"
        actions={
          <>
            <Select label="Périmètre" value={unit} onChange={setUnit}>
              <option value="">National (pondéré superficie)</option>
              {provinces.filter((p) => p.modeled).sort((a, b) => a.name.localeCompare(b.name, "fr")).map((p) => <option key={p.unit_id} value={p.unit_id}>{p.name}</option>)}
            </Select>
            <Select label="Campagne" value={c ?? ""} onChange={(v) => setCamp(Number(v))}>
              {[...campaigns].reverse().map((x) => <option key={x.campaign} value={x.campaign}>{x.label}</option>)}
            </Select>
          </>
        }
      />
      {q.isError ? <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card> : !d ? <Skeleton className="h-[70vh]" /> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat label="Pluie cumulée" value={`${fmt(lastCum?.cum_mm, 0)} mm`} hint={`normale ${fmt(lastCum?.clim_mean_mm, 0)} mm au même jour`} />
            <Stat label="Pluie vs normale" value={`${fmt((d.indicators.rain_cum_ratio ?? NaN) * 100, 0)} %`} hint={`à la coupure ${d.indicators_cutoff ? cutoffLabel(d.indicators_cutoff) : "—"}`} />
            <Stat label="Jours secs" value={fmt(d.indicators.dry_days_cum, 0)} hint={`< ${d.thresholds.dry_day_mm} mm/j depuis le 1er sept.`} />
            <Stat label="Jours > 30 °C (mai)" value={fmt(d.indicators.heat_days_grain_filling, 1)} hint="remplissage du grain" />
            <Stat label="Jours de gel (mars)" value={fmt(d.indicators.frost_days_stem_elongation, 1)} hint={`Tmin < ${d.thresholds.frost_c} °C, montaison`} />
          </div>
          <Card className="mb-5">
            <CardHeader title={`Calendrier cultural indicatif — ${d.label}`} subtitle="Phases approximatives et configurables (params.yaml) — pas des dates de stade observées" />
            <PhaseTimeline phases={d.phases} through={through} />
          </Card>
          <div className="mb-5 grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader title="Pluie cumulée vs climatologie" subtitle={`mm depuis le 1er septembre — enveloppe p10–p90 et moyenne ${d.climatology}`} />
              <div className="px-2 pt-3">
                <ResponsiveContainer width="100%" height={280}>
                  <ComposedChart data={d.cumulative.map((x) => ({ ...x, env: [x.clim_p10_mm, x.clim_p90_mm] }))} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="date" {...axis} tickFormatter={(v) => fmtDate(v, { month: "short" })} interval={30} />
                    <YAxis {...axis} width={44} />
                    <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
                      <TooltipBox title={fmtDate(String(label))} rows={[
                        { label: "Campagne", value: payload[0]!.payload.cum_mm != null ? `${fmt(payload[0]!.payload.cum_mm, 0)} mm` : "—", color: C.sky },
                        { label: "Normale", value: `${fmt(payload[0]!.payload.clim_mean_mm, 0)} mm`, color: C.muted },
                        { label: "p10 – p90", value: `${fmt(payload[0]!.payload.clim_p10_mm, 0)} – ${fmt(payload[0]!.payload.clim_p90_mm, 0)} mm` },
                      ]} />) : null} />
                    <Area dataKey="env" stroke="none" fill="rgba(157,176,166,0.14)" isAnimationActive={false} />
                    <Line dataKey="clim_mean_mm" stroke={C.muted} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                    <Line dataKey="cum_mm" stroke={C.sky} strokeWidth={2.6} dot={false} isAnimationActive={false} connectNulls={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardHeader title="Pluie mensuelle vs normale" subtitle="mm par mois — barres claires : normale 1981-82→2009-10" />
              <div className="px-2 pt-3">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthly} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="short" {...axis} />
                    <YAxis {...axis} width={44} />
                    <Tooltip content={({ active, payload }) => active && payload?.length ? (
                      <TooltipBox title={String(payload[0]!.payload.label)} rows={[
                        { label: "Pluie", value: `${fmt(Number(payload[0]!.payload.rain), 0)} mm${payload[0]!.payload.complete ? "" : " (partiel)"}`, color: C.sky },
                        { label: "Normale", value: `${fmt(Number(payload[0]!.payload.rain_clim), 0)} mm`, color: C.muted },
                      ]} />) : null} />
                    <Bar dataKey="rain_clim" fill="rgba(157,176,166,0.25)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="rain" fill={C.sky} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardHeader title="Températures" subtitle="°C — moyennes mensuelles de Tmax/Tmin vs normale (pointillés)" />
              <div className="px-2 pt-3">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={monthly} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="short" {...axis} />
                    <YAxis {...axis} width={40} />
                    <Tooltip content={({ active, payload }) => active && payload?.length ? (
                      <TooltipBox title={String(payload[0]!.payload.label)} rows={[
                        { label: "Tmax", value: `${fmt(Number(payload[0]!.payload.tmax))} °C (normale ${fmt(Number(payload[0]!.payload.tmax_clim))})`, color: C.alert },
                        { label: "Tmin", value: `${fmt(Number(payload[0]!.payload.tmin))} °C (normale ${fmt(Number(payload[0]!.payload.tmin_clim))})`, color: C.sky },
                      ]} />) : null} />
                    <Line dataKey="tmax" stroke={C.alert} strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line dataKey="tmax_clim" stroke={C.alert} strokeOpacity={0.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                    <Line dataKey="tmin" stroke={C.sky} strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line dataKey="tmin_clim" stroke={C.sky} strokeOpacity={0.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardHeader title="Humidité du sol et stress" subtitle="Humidité racinaire (0–1, GWETROOT) ; jours > 30 °C et jours secs par mois" />
              <div className="px-2 pt-3">
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={monthly} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="short" {...axis} />
                    <YAxis yAxisId="d" {...axis} width={34} />
                    <YAxis yAxisId="g" orientation="right" {...axis} width={36} domain={[0, 1]} />
                    <Tooltip content={({ active, payload }) => active && payload?.length ? (
                      <TooltipBox title={String(payload[0]!.payload.label)} rows={[
                        { label: "Humidité sol", value: `${fmt(Number(payload[0]!.payload.gwet), 2)} (normale ${fmt(Number(payload[0]!.payload.gwet_clim), 2)})`, color: C.emerald },
                        { label: "Jours secs", value: fmt(Number(payload[0]!.payload.dry_days), 0), color: C.wheat },
                        { label: "Jours > 30 °C", value: fmt(Number(payload[0]!.payload.heat_days), 0), color: C.alert },
                      ]} />) : null} />
                    <Bar yAxisId="d" dataKey="dry_days" fill="rgba(233,188,77,0.45)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Bar yAxisId="d" dataKey="heat_days" fill="rgba(241,91,91,0.6)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Line yAxisId="g" dataKey="gwet" stroke={C.emerald} strokeWidth={2.4} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line yAxisId="g" dataKey="gwet_clim" stroke={C.emerald} strokeOpacity={0.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
          <Card>
            <CardHeader title="Indicateurs agro-climatiques utilisés par les modèles" subtitle={`À la coupure ${d.indicators_cutoff ? cutoffLabel(d.indicators_cutoff) : "—"} — ${d.scope}`} />
            <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(d.indicators).filter(([k]) => IND_LABELS[k]).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-[12.5px]">
                  <span className="text-fg-muted">{IND_LABELS[k]}</span>
                  <span className="num font-semibold text-fg">{k === "rain_cum_ratio" ? `${fmt((v ?? NaN) * 100, 0)} %` : fmt(v, k.startsWith("gwet") ? 2 : 1)}</span>
                </div>
              ))}
            </div>
            <SourceNote>{d.source}. Seuils : jour sec &lt; {d.thresholds.dry_day_mm} mm (ETCCDI), chaleur &gt; {d.thresholds.heat_c} °C (stress à l'anthèse, Porter &amp; Gawith 1999), gel &lt; {d.thresholds.frost_c} °C.</SourceNote>
          </Card>
        </>
      )}
    </div>
  );
}
