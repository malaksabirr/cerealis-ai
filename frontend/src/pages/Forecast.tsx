import clsx from "clsx";
import { Info, Play, Sparkles, Wheat } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useForecast, useJson, useProgressive, useProvinces, useTwins, type ForecastArgs } from "../api/hooks";
import type { Role } from "../api/types";
import {
  Area, Bar, C, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, TooltipBox, XAxis, YAxis, axis,
} from "../components/charts/Charts";
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Segmented, Select, Skeleton, SourceNote, Stat } from "../components/ui/primitives";
import { CROP_LABELS, cutoffLabel, fmt, fmtDate, fmtSigned } from "../lib/format";
import { useAppState } from "../state/AppState";

interface ProvinceDetail {
  name: string;
  members: string[];
  evidence: string;
  series_breaks: number[];
  history: Record<string, { campaign: number; label: string; yield_qx_ha: number | null; is_valid: boolean; qc_flags: string }[]>;
}

function Contributions({ items }: { items: { label: string; delta_qx_ha: number; family: string }[] }) {
  const max = Math.max(0.01, ...items.map((i) => Math.abs(i.delta_qx_ha)));
  return (
    <ul className="space-y-2">
      {items.map((c) => (
        <li key={c.label} className="grid grid-cols-[minmax(0,1fr)_200px_56px] items-center gap-3 text-[12px]">
          <span className="truncate text-fg-muted" title={c.label}>{c.label}</span>
          <span className="relative h-3 rounded-full bg-white/[0.04]">
            <span className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
            <span
              className={clsx("absolute inset-y-0 rounded-full", c.delta_qx_ha >= 0 ? "left-1/2 bg-emerald-500" : "right-1/2 bg-alert-400")}
              style={{ width: `${(Math.abs(c.delta_qx_ha) / max) * 50}%` }}
            />
          </span>
          <span className={clsx("num text-right font-semibold", c.delta_qx_ha >= 0 ? "text-emerald-400" : "text-alert-400")}>{fmtSigned(c.delta_qx_ha, 2)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Forecast() {
  const [params, setParams] = useSearchParams();
  const { campaign: gCampaign, campaigns, role: gRole } = useAppState();
  const { data: provinces = [] } = useProvinces();
  const modeled = provinces.filter((p) => p.modeled).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const [unit, setUnit] = useState(params.get("unit") ?? "");
  const [crop, setCrop] = useState("cereals");
  const [campaign, setCampaign] = useState<number | undefined>(gCampaign);
  const [cutoff, setCutoff] = useState("");
  const [role, setRole] = useState<Role>(gRole);
  const [args, setArgs] = useState<ForecastArgs | null>(null);

  useEffect(() => { if (!unit && modeled.length) setUnit(params.get("unit") ?? "settat_berrechid"); }, [modeled.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (campaign === undefined && gCampaign) setCampaign(gCampaign); }, [gCampaign, campaign]);
  useEffect(() => {
    if (unit && campaign && !args) setArgs({ unit_id: unit, campaign, crop, cutoff: cutoff || null, role });
  }, [unit, campaign]); // eslint-disable-line react-hooks/exhaustive-deps

  const camp = campaigns.find((c) => c.campaign === campaign);
  const generate = () => {
    setArgs({ unit_id: unit, campaign, crop, cutoff: cutoff || null, role });
    setParams({ unit });
  };
  const f = useForecast(args);
  const prog = useProgressive(args?.unit_id ?? null, args?.campaign, args?.crop ?? "cereals", (args?.role ?? "challenger") as Role);
  const twins = useTwins(args?.unit_id ?? null, args?.campaign, f.data?.cutoff, 5);
  const detail = useJson<ProvinceDetail>(`province-${args?.unit_id}`, `/provinces/${args?.unit_id ?? "settat_berrechid"}`);
  const history = useMemo(() => {
    const h = detail.data?.history;
    if (!h) return [];
    const byC: Record<number, Record<string, number | string | null>> = {};
    for (const [crp, rows] of Object.entries(h)) for (const r of rows) {
      byC[r.campaign] ??= { campaign: r.campaign, label: r.label };
      byC[r.campaign]![crp] = r.is_valid ? r.yield_qx_ha : null;
    }
    return Object.values(byC).sort((a, b) => Number(a.campaign) - Number(b.campaign));
  }, [detail.data]);
  const d = f.data;

  return (
    <div>
      <PageHeader icon={<Wheat className="h-5 w-5" />} title="Yield Forecast" subtitle="Prévision par unité provinciale, culture, campagne et date de coupure" />
      <Card className="mb-5 p-5">
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-[1.4fr_1fr_1fr_1fr_auto_auto]">
          <Select label="Unité provinciale (UPH)" value={unit} onChange={setUnit}>
            {modeled.map((p) => <option key={p.unit_id} value={p.unit_id}>{p.name}</option>)}
          </Select>
          <Select label="Culture" value={crop} onChange={setCrop}>
            {Object.entries(CROP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Campagne" value={campaign ?? ""} onChange={(v) => { setCampaign(Number(v)); setCutoff(""); }}>
            {[...campaigns].reverse().slice(0, 16).map((c) => <option key={c.campaign} value={c.campaign}>{c.label}{c.status !== "observed" ? " (prévision)" : ""}</option>)}
          </Select>
          <Select label="Date de coupure" value={cutoff} onChange={setCutoff}>
            <option value="">Dernière disponible</option>
            {(camp?.available_cutoffs ?? []).map((c) => <option key={c} value={c}>{cutoffLabel(c)}</option>)}
          </Select>
          <div className="flex flex-col gap-1 text-[11.5px] font-medium text-fg-muted">
            Modèle
            <Segmented label="Modèle" value={role} onChange={setRole} options={[{ value: "champion", label: "Champion" }, { value: "challenger", label: "Challenger" }]} />
          </div>
          <button type="button" onClick={generate} disabled={!unit} className="btn-primary self-end px-5 py-2.5">
            <Play className="h-4 w-4" /> Generate Forecast
          </button>
        </div>
      </Card>

      {f.isError ? (
        <Card><ErrorState error={f.error} onRetry={() => f.refetch()} /></Card>
      ) : !d ? (
        <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-64" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      ) : (
        <>
          <div className="mb-5 grid gap-5 lg:grid-cols-[1.1fr_1fr]">
            <Card glow className="p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={d.kind === "forecast" ? "emerald" : d.kind === "backtest" ? "sky" : "neutral"}>
                  {d.kind === "forecast" ? "Prévision" : d.kind === "backtest" ? "Prédiction hors échantillon (backtest)" : "Sans prédiction"}
                </Badge>
                <Badge>{d.campaign_label} · coupure {cutoffLabel(d.cutoff)} ({fmtDate(d.cutoff_date)})</Badge>
                <Badge tone={d.model.role === "champion" ? "emerald" : "amber"}>{d.model.role} · {d.model.model}</Badge>
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-fg">{d.unit_name} — {CROP_LABELS[d.crop]}</h2>
              <div className="mt-3 flex flex-wrap items-end gap-6">
                <div>
                  <div className="kpi-value text-[46px] leading-none">{fmt(d.prediction_qx_ha)}<span className="ml-1.5 text-lg text-fg-muted">qx/ha</span></div>
                  <div className="mt-1 text-[12px] text-fg-subtle">soit {fmt(d.prediction_qx_ha != null ? d.prediction_qx_ha / 10 : null, 2)} t/ha</div>
                </div>
                {d.interval ? (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-2.5">
                    <div className="text-[11px] text-fg-muted">Intervalle {Math.round(d.interval.level * 100)} % (conforme, calibré)</div>
                    <div className="kpi-value text-lg">{fmt(d.interval.lower_qx_ha)} – {fmt(d.interval.upper_qx_ha)}</div>
                  </div>
                ) : null}
              </div>
              <p className="mt-3 flex items-start gap-2 text-[12px] text-fg-muted"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{d.interval_note}</p>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Observé (HCP)" value={d.observed_qx_ha != null ? fmt(d.observed_qx_ha) : "non publié"} />
                <Stat label="Moy. historique" value={fmt(d.hist_mean_qx_ha)} hint={`${d.history_n} campagnes`} />
                <Stat label="Dernière valeur" value={fmt(d.last_value_qx_ha)} />
                <Stat label="MAE backtest" value={fmt(d.model.test_mae_qx_ha)} hint={`réf. ${fmt(d.model.baseline_test_mae_qx_ha)}`} />
              </div>
              <p className="mt-4 text-[11px] text-fg-subtle">
                Modèle entraîné jusqu'à {d.model.trained_through} · registre MLflow v{d.model.registry_version ?? "—"} · météo NASA POWER jusqu'au {fmtDate(d.weather_used_through)}.
              </p>
            </Card>
            <Card className="flex flex-col">
              <CardHeader icon={<Sparkles className="h-4 w-4" />} title="Facteurs de la prévision" subtitle={d.explanation?.method === "ablation_median" ? "Sensibilité locale (qx/ha) — association, pas causalité" : "Composition de la prévision"} />
              <div className="flex-1 px-5 py-4">
                {!d.explanation ? (
                  <EmptyState title="Explication disponible pour les prévisions uniquement" />
                ) : d.explanation.contributions.length ? (
                  <Contributions items={d.explanation.contributions.slice(0, 10)} />
                ) : (
                  <p className="text-[13px] text-fg-muted">{d.explanation.description}</p>
                )}
              </div>
              {d.explanation && d.explanation.contributions.length > 0 && <SourceNote>{d.explanation.description}</SourceNote>}
            </Card>
          </div>

          <div className="mb-5 grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader title="Prévision progressive" subtitle={`Une prévision par date de coupure — ${prog.data?.model ?? ""} (${prog.data?.role ?? ""})`} />
              {prog.data ? (
                <>
                  <div className="px-2 pt-3">
                    <ResponsiveContainer width="100%" height={260}>
                      <ComposedChart data={prog.data.points.map((p) => ({ ...p, label: cutoffLabel(p.cutoff), band: p.lower_qx_ha != null && p.upper_qx_ha != null ? [p.lower_qx_ha, p.upper_qx_ha] : null }))} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                        <CartesianGrid stroke={C.grid} vertical={false} />
                        <XAxis dataKey="label" {...axis} />
                        <YAxis yAxisId="y" {...axis} width={40} />
                        <YAxis yAxisId="e" orientation="right" {...axis} width={34} />
                        <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
                          <TooltipBox title={`Coupure ${label}`} rows={[
                            { label: "Prévision", value: payload[0]!.payload.available ? `${fmt(payload[0]!.payload.prediction_qx_ha)} qx/ha` : "météo non disponible", color: C.emerald },
                            { label: "MAE backtest (modèle)", value: `${fmt(payload[0]!.payload.backtest_mae_qx_ha)} qx/ha`, color: C.wheat },
                            { label: "MAE moyenne historique", value: `${fmt(payload[0]!.payload.baseline_mae_qx_ha)} qx/ha`, color: C.subtle },
                          ]} />) : null} />
                        <Bar yAxisId="e" dataKey="backtest_mae_qx_ha" fill="rgba(233,188,77,0.35)" radius={[4, 4, 0, 0]} barSize={18} isAnimationActive={false} />
                        <Line yAxisId="e" dataKey="baseline_mae_qx_ha" stroke={C.subtle} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                        <Area yAxisId="y" dataKey="band" stroke="none" fill="rgba(0,214,143,0.12)" isAnimationActive={false} />
                        <Line yAxisId="y" dataKey="prediction_qx_ha" stroke={C.emerald} strokeWidth={2.4} dot={{ r: 4, fill: C.emerald }} connectNulls={false} isAnimationActive={false} />
                        {prog.data.points.some((p) => p.observed_qx_ha != null) && <Line yAxisId="y" dataKey="observed_qx_ha" stroke={C.observed} strokeDasharray="3 3" dot={false} isAnimationActive={false} />}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <SourceNote>
                    Ligne verte : prévision (qx/ha, axe gauche). Barres dorées : MAE du backtest 2018-19→2022-23 à chaque coupure ; pointillés : MAE de la moyenne historique (axe droit). {prog.data.note}
                  </SourceNote>
                </>
              ) : <Skeleton className="m-5 h-64" />}
            </Card>
            <Card>
              <CardHeader title="Historique observé" subtitle={`Rendements publiés (HCP), qx/ha — ${detail.data?.members.join(", ") ?? ""}`} />
              <div className="px-2 pt-3">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={history} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="label" {...axis} interval={3} />
                    <YAxis {...axis} width={40} />
                    <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
                      <TooltipBox title={`Campagne ${label}`} rows={payload.filter((p) => p.value != null).map((p) => ({ label: CROP_LABELS[String(p.dataKey)] ?? String(p.dataKey), value: `${fmt(Number(p.value))} qx/ha`, color: String(p.color) }))} />) : null} />
                    <Line dataKey="cereals" stroke={C.emerald} strokeWidth={2.4} dot={false} connectNulls={false} isAnimationActive={false} />
                    <Line dataKey="soft_wheat" stroke={C.wheat} strokeWidth={1.4} dot={false} isAnimationActive={false} />
                    <Line dataKey="durum_wheat" stroke={C.lime} strokeWidth={1.4} dot={false} isAnimationActive={false} />
                    <Line dataKey="barley" stroke={C.sky} strokeWidth={1.4} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <SourceNote>{detail.data?.evidence}{detail.data?.series_breaks.length ? ` Ruptures de série : ${detail.data.series_breaks.join(", ")}.` : ""}</SourceNote>
            </Card>
          </div>

          <Card>
            <CardHeader title="Campagnes jumelles" subtitle={twins.data?.method ? `${twins.data.method} — ${twins.data.n_candidates ?? "?"} campagnes antérieures candidates, ${twins.data.variables.length} variables` : "Similarité climatique à la même date de coupure"} />
            {twins.isError ? <ErrorState error={twins.error} compact /> : !twins.data ? <Skeleton className="m-5 h-32" /> : twins.data.twins.length === 0 ? (
              <EmptyState title="Pas de campagne jumelle calculable">{twins.data.error}</EmptyState>
            ) : (
              <div className="overflow-x-auto px-5 py-4">
                <table className="w-full text-[12.5px]">
                  <thead className="text-left text-[11px] uppercase tracking-wide text-fg-subtle">
                    <tr><th className="pb-2">Campagne</th><th className="pb-2">Distance (RMS z)</th><th className="pb-2">Rendement observé</th><th className="pb-2">Variables les plus différentes</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {twins.data.twins.map((t) => (
                      <tr key={t.campaign}>
                        <td className="py-2 font-semibold text-fg">{t.label}</td>
                        <td className="num py-2 text-fg-muted">{fmt(t.distance, 2)}</td>
                        <td className="num py-2 text-fg">{t.observed_qx_ha != null ? `${fmt(t.observed_qx_ha)} qx/ha` : "non publié"}</td>
                        <td className="py-2 text-[11.5px] text-fg-subtle">{(t.variables ?? []).filter((v) => v.dz != null).sort((a, b) => Math.abs(b.dz!) - Math.abs(a.dz!)).slice(0, 3).map((v) => `${v.feature} (${fmtSigned(v.dz, 1)} σ)`).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {twins.data.twin_yield_mean_qx_ha != null && (
                  <p className="mt-3 text-[12px] text-fg-muted">Moyenne des rendements observés des jumelles : <strong className="text-fg">{fmt(twins.data.twin_yield_mean_qx_ha)} qx/ha</strong> (indicatif, pas une prévision).</p>
                )}
                <ul className="mt-2 list-disc pl-5 text-[11px] text-fg-subtle">{twins.data.limits?.map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
