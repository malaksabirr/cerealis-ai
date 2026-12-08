import clsx from "clsx";
import { Award, ChartColumn, CircleCheck, CircleX, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { useJson } from "../api/hooks";
import {
  Bar, BarChart, C, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, TooltipBox, XAxis, YAxis, axis,
} from "../components/charts/Charts";
import { Badge, Card, CardHeader, ErrorState, PageHeader, Segmented, Skeleton, SourceNote, Stat } from "../components/ui/primitives";
import { CROP_LABELS, cutoffLabel, fmt, fmtPct } from "../lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ev = any;

const MODEL_LABELS: Record<string, string> = {
  baseline_last_value: "Baseline — dernière valeur",
  baseline_mean_3: "Baseline — moyenne 3 campagnes",
  baseline_hist_mean: "Baseline — moyenne historique",
  ridge_level: "Ridge (niveau)",
  ridge_anomaly: "Ridge (anomalie)",
  ridge_ratio: "Ridge (ratio)",
  elasticnet_anomaly: "ElasticNet (anomalie)",
  rf_constrained_anomaly: "Forêt contrainte (anomalie)",
  rf_constrained_ratio: "Forêt contrainte (ratio)",
  hgb_constrained_ratio: "Boosting contraint (ratio)",
  flaml_automl_ratio: "FLAML AutoML (ratio)",
};
const label = (m: string) => MODEL_LABELS[m] ?? m;
const LINE_COLORS: Record<string, string> = { baseline_hist_mean: C.observed, baseline_mean_3: "#6c7f76", rf_constrained_anomaly: C.emerald, flaml_automl_ratio: C.wheat, ridge_anomaly: C.sky, elasticnet_anomaly: C.lime };

export default function Performance() {
  const q = useJson<Ev>("backtest", "/metrics/backtest");
  const [period, setPeriod] = useState<"test" | "validation" | "all_10">("test");
  const e = q.data;
  const champion = e?.roles?.champion;
  const challenger = e?.roles?.challenger;

  const foldRows = useMemo(() => {
    if (!e) return [];
    const by: Record<number, any> = {};
    for (const r of e.mae_by_fold) { by[r.fold] ??= { fold: r.fold, label: `${r.fold - 1}-${String(r.fold).slice(2)}` }; by[r.fold][r.model] = r.mae_qx_ha; }
    return Object.values(by).sort((a: any, b: any) => a.fold - b.fold);
  }, [e]);

  if (q.isError) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;
  if (!e) return <Skeleton className="h-[80vh]" />;
  const d = e.decision;
  const test = e.protocol.test_campaigns as number[];
  const nat = (m: string) => (e.national[m] ?? []).filter((r: any) => test.includes(r.fold));
  const scatter = e.scatter_test.filter((s: any) => s.model === challenger);
  const fair = e.fairness;
  const importance = e.importance?.[0];

  return (
    <div>
      <PageHeader icon={<ChartColumn className="h-5 w-5" />} title="Model Performance" subtitle={`Backtest chronologique à origine glissante — test : ${test.map((t) => `${t - 1}-${String(t).slice(2)}`).join(", ")}`} />

      <Card glow className="mb-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-emerald-400"><Award className="h-4 w-4" /> Décision (règle pré-enregistrée — CADRAGE.md)</div>
            <h2 className="mt-2 font-display text-xl font-bold text-fg">Champion : {label(d.champion)} · Challenger : {label(d.challenger)}</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">{d.reason}.</p>
            <p className="mt-2 text-[12.5px] text-fg-subtle">Règle : {d.rule}. Stabilité (2013-14→2017-18, hors décision) : {d.stability_validation_2014_2018.reason}.</p>
          </div>
          <div className="grid min-w-[280px] grid-cols-2 gap-3">
            <Stat label="Seuil de succès" value={`${fmt(d.threshold_qx_ha, 2)} qx/ha`} hint={`0,9 × ${label(d.best_baseline_test)}`} />
            <Stat label="Meilleur modèle" value={`${fmt(d.best_model_test.mae_qx_ha, 2)} qx/ha`} hint={`${fmtPct(d.best_model_test.improvement * 100, 1)} · ${d.best_model_test.folds_beating_best_baseline}/5 campagnes`} />
            <div className={clsx("col-span-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-[12.5px] font-semibold", d.success_criterion_met ? "border-emerald-500/30 text-emerald-400" : "border-wheat-400/40 text-wheat-400")}>
              {d.success_criterion_met ? <CircleCheck className="h-4 w-4" /> : <CircleX className="h-4 w-4" />}
              {d.success_criterion_met ? "Critère de succès atteint" : "Critère non atteint : la baseline reste champion"}
            </div>
          </div>
        </div>
      </Card>

      <Card className="mb-5">
        <CardHeader title="Comparaison des modèles" subtitle="Mêmes observations pour tous les modèles ; MAE/RMSE/biais en qx/ha" actions={
          <Segmented label="Période" size="sm" value={period} onChange={setPeriod} options={[{ value: "test", label: "Test (5)" }, { value: "validation", label: "Stabilité (5)" }, { value: "all_10", label: "10 campagnes" }]} />
        } />
        <div className="overflow-x-auto px-5 py-4">
          <table className="w-full min-w-[760px] text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-wide text-fg-subtle">
              <tr><th className="pb-2">Modèle</th><th className="pb-2 text-right">MAE</th><th className="pb-2 text-right">RMSE</th><th className="pb-2 text-right">R²</th><th className="pb-2 text-right">Biais</th><th className="pb-2 text-right">WAPE</th><th className="pb-2 text-right">MAPE (y ≥ 5 qx)</th><th className="pb-2 text-right">n</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...e.comparison].sort((a: any, b: any) => a[period].mae_qx_ha - b[period].mae_qx_ha).map((c: any) => (
                <tr key={c.model} className={clsx(c.role && "bg-emerald-500/[0.04]")}>
                  <td className="py-2">
                    <span className="text-fg">{label(c.model)}</span>{" "}
                    {c.role && <Badge tone={c.role === "champion" ? "emerald" : "amber"} className="ml-1">{c.role}</Badge>}
                  </td>
                  <td className="num py-2 text-right font-semibold text-fg">{fmt(c[period].mae_qx_ha, 2)}</td>
                  <td className="num py-2 text-right text-fg-muted">{fmt(c[period].rmse_qx_ha, 2)}</td>
                  <td className="num py-2 text-right text-fg-muted">{fmt(c[period].r2, 2)}</td>
                  <td className="num py-2 text-right text-fg-muted">{fmt(c[period].bias_qx_ha, 2)}</td>
                  <td className="num py-2 text-right text-fg-muted">{fmtPct((c[period].wape ?? NaN) * 100, 1)}</td>
                  <td className="num py-2 text-right text-fg-muted">{fmtPct((c[period].mape_ge_floor ?? NaN) * 100, 1)}</td>
                  <td className="num py-2 text-right text-fg-subtle">{c[period].n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <SourceNote>MAPE calculé seulement pour les rendements ≥ 0,5 t/ha (5 qx/ha) : les rendements de sécheresse proches de 0 rendent le MAPE instable. WAPE = Σ|erreur| / Σ rendement.</SourceNote>
      </Card>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="MAE par campagne (10 folds chronologiques)" subtitle="Chaque campagne prédite par un modèle entraîné sur les campagnes antérieures uniquement" />
          <div className="px-2 pt-3">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={foldRows} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} width={40} />
                <ReferenceLine x={`${test[0]! - 1}-${String(test[0]).slice(2)}`} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" label={{ value: "test →", fill: C.muted, fontSize: 10, position: "insideTopRight" }} />
                <Tooltip content={({ active, payload, label: l }) => active && payload?.length ? <TooltipBox title={`Campagne ${l}`} rows={payload.map((p) => ({ label: label(String(p.dataKey)), value: `${fmt(Number(p.value), 2)} qx/ha`, color: String(p.color) }))} /> : null} />
                {Object.keys(LINE_COLORS).map((m) => <Line key={m} dataKey={m} stroke={LINE_COLORS[m]} strokeWidth={m === challenger || m === champion ? 2.6 : 1.4} strokeDasharray={m.startsWith("baseline") ? "5 4" : undefined} dot={{ r: 2.5 }} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-3 px-5 pb-4 text-[11px] text-fg-muted">
            {Object.entries(LINE_COLORS).map(([m, c]) => <span key={m} className="flex items-center gap-1.5"><span className="h-2 w-3 rounded" style={{ background: c }} />{label(m)}</span>)}
          </div>
        </Card>
        <Card>
          <CardHeader title="Rendement national : observé vs prédit" subtitle="Agrégat pondéré par la superficie publiée — campagnes test" />
          <div className="px-2 pt-3">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={nat(champion).map((r: any, i: number) => ({ label: r.campaign_label, observed: r.observed_t_ha * 10, champion: r.predicted_t_ha * 10, challenger: (nat(challenger)[i]?.predicted_t_ha ?? NaN) * 10 }))} margin={{ top: 8, right: 14, left: -6, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} width={40} />
                <Tooltip content={({ active, payload, label: l }) => active && payload?.length ? <TooltipBox title={`Campagne ${l}`} rows={payload.map((p) => ({ label: String(p.dataKey), value: `${fmt(Number(p.value))} qx/ha`, color: String(p.color) }))} /> : null} />
                <Line dataKey="observed" stroke={C.observed} strokeWidth={2.4} dot={{ r: 4 }} isAnimationActive={false} />
                <Line dataKey="champion" stroke="#6c7f76" strokeDasharray="5 4" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                <Line dataKey="challenger" stroke={C.emerald} strokeWidth={2.4} dot={{ r: 3 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <SourceNote>Gris : observé (HCP). Pointillés : champion ({label(champion)}). Vert : challenger ({label(challenger)}).</SourceNote>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader title="Prédit vs observé (challenger)" subtitle="UPH × campagnes test, qx/ha" />
          <div className="relative mx-5 my-4 aspect-square max-h-[300px]">
            <svg viewBox="0 0 300 300" className="h-full w-full" role="img" aria-label="Nuage prédit contre observé">
              {(() => {
                const max = Math.max(35, ...scatter.map((s: any) => Math.max(s.true_qx_ha, s.pred_qx_ha)));
                const sc = (v: number) => (v / max) * 280 + 10;
                return (
                  <>
                    <rect x="10" y="10" width="280" height="280" fill="none" stroke="rgba(255,255,255,0.06)" />
                    <line x1="10" y1="290" x2="290" y2="10" stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
                    {scatter.map((s: any, i: number) => <circle key={i} cx={sc(s.true_qx_ha)} cy={300 - sc(s.pred_qx_ha)} r="3.2" fill={C.emerald} fillOpacity="0.55"><title>{`${s.unit_name} ${s.fold} : observé ${fmt(s.true_qx_ha)} / prédit ${fmt(s.pred_qx_ha)}`}</title></circle>)}
                    <text x="150" y="298" fill={C.subtle} fontSize="9" textAnchor="middle">observé</text>
                    <text x="6" y="150" fill={C.subtle} fontSize="9" textAnchor="middle" transform="rotate(-90 6 150)">prédit</text>
                  </>
                );
              })()}
            </svg>
          </div>
        </Card>
        <Card>
          <CardHeader title="Distribution des erreurs (test)" subtitle="prédit − observé, qx/ha" />
          <div className="px-2 pt-3">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={(e.error_distribution_test[challenger]?.counts ?? []).map((c: number, i: number) => ({ bin: e.error_distribution_test[challenger].bin_edges_qx_ha[i], challenger: c, champion: e.error_distribution_test[champion]?.counts[i] ?? 0 }))} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="bin" {...axis} interval={4} />
                <YAxis {...axis} width={32} />
                <Tooltip content={({ active, payload }) => active && payload?.length ? <TooltipBox title={`[${payload[0]!.payload.bin} ; ${payload[0]!.payload.bin + 2}[ qx/ha`} rows={payload.map((p) => ({ label: String(p.dataKey), value: String(p.value), color: String(p.color) }))} /> : null} />
                <Bar dataKey="champion" fill="rgba(143,167,184,0.45)" isAnimationActive={false} />
                <Bar dataKey="challenger" fill={C.emerald} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader icon={<Scale className="h-4 w-4" />} title="Équité : UPH plus/moins arrosées" subtitle={`Seuil : médiane climatologique ${fmt(fair.threshold_mm, 0)} mm`} />
          <div className="px-5 py-3">
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-[11px] uppercase text-fg-subtle"><tr><th className="pb-2">Modèle</th><th className="pb-2">Groupe</th><th className="pb-2 text-right">MAE</th><th className="pb-2 text-right">WAPE</th></tr></thead>
              <tbody className="divide-y divide-line">
                {fair.metrics.map((m: any) => (
                  <tr key={m.model + m.group}><td className="py-1.5 text-fg-muted">{label(m.model).replace("Baseline — ", "")}</td><td className="py-1.5 text-fg-muted">{m.group === "plus_arrosees" ? "plus arrosées" : "moins arrosées"} ({m.n_units})</td><td className="num py-1.5 text-right text-fg">{fmt(m.mae_qx_ha, 2)}</td><td className="num py-1.5 text-right text-fg">{fmtPct(m.wape * 100, 0)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[11.5px] text-fg-muted">Ratio WAPE moins/plus arrosées — challenger : <strong className="text-fg">{fmt(fair.gaps[challenger]?.wape_ratio_dry_over_wet, 2)}</strong>, champion : <strong className="text-fg">{fmt(fair.gaps[champion]?.wape_ratio_dry_over_wet, 2)}</strong>.</p>
          </div>
          <SourceNote>{fair.method} {fair.reading}</SourceNote>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader title="Prévision progressive : skill par coupure" subtitle="MAE test (céréales) — challenger vs moyenne historique" />
          <div className="px-2 pt-3">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={e.progressive.filter((p: any) => p.role === "challenger").map((p: any) => ({ ...p, label: cutoffLabel(p.cutoff), baseline: e.progressive_baseline.find((b: any) => b.cutoff === p.cutoff)?.mae_qx_ha })).sort((a: any, b: any) => ["11-30", "12-31", "01-31", "02-28", "03-31", "04-30", "05-31"].indexOf(a.cutoff) - ["11-30", "12-31", "01-31", "02-28", "03-31", "04-30", "05-31"].indexOf(b.cutoff))} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} fontSize={10} />
                <YAxis {...axis} width={34} />
                <Tooltip content={({ active, payload, label: l }) => active && payload?.length ? <TooltipBox title={`Coupure ${l}`} rows={[{ label: "Challenger", value: `${fmt(payload[0]!.payload.mae_qx_ha, 2)} qx/ha`, color: C.emerald }, { label: "Moyenne historique", value: `${fmt(payload[0]!.payload.baseline, 2)} qx/ha`, color: C.observed }]} /> : null} />
                <Bar dataKey="baseline" fill="rgba(143,167,184,0.4)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="mae_qx_ha" fill={C.emerald} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <SourceNote>Les coupures précoces (nov.–déc.) n'apportent pas de gain : la météo d'automne seule est peu informative.</SourceNote>
        </Card>
        <Card>
          <CardHeader title="Importance (permutation par famille)" subtitle={`Hausse de MAE si la famille est permutée — ${label(importance?.model ?? "")}`} />
          <div className="space-y-2 px-5 py-4">
            {(importance?.families ?? []).map((f: any) => {
              const max = Math.max(...importance.families.map((x: any) => x.mae_increase_qx_ha));
              return (
                <div key={f.family} className="grid grid-cols-[150px_1fr_52px] items-center gap-3 text-[12px]">
                  <span className="truncate text-fg-muted">{f.family} <span className="text-fg-subtle">({f.n_features})</span></span>
                  <span className="h-2.5 rounded-full bg-white/[0.04]"><span className="block h-2.5 rounded-full bg-emerald-500" style={{ width: `${Math.max(0, f.mae_increase_qx_ha / max) * 100}%` }} /></span>
                  <span className="num text-right text-fg">{fmt(f.mae_increase_qx_ha, 2)}</span>
                </div>
              );
            })}
          </div>
          <SourceNote>{importance?.method}</SourceNote>
        </Card>
        <Card>
          <CardHeader title="Calibration des intervalles (80 %)" subtitle="Couverture empirique sur les 5 campagnes test" />
          <div className="max-h-[300px] overflow-y-auto px-5 py-3">
            <table className="w-full text-[12px]">
              <thead className="text-left text-[11px] uppercase text-fg-subtle"><tr><th className="pb-2">Rôle</th><th className="pb-2">Culture</th><th className="pb-2">Coupure</th><th className="pb-2 text-right">Couverture</th></tr></thead>
              <tbody className="divide-y divide-line">
                {e.coverage.filter((c: any) => c.crop === "cereals" || c.cutoff === "05-31").map((c: any) => (
                  <tr key={c.role + c.crop + c.cutoff}>
                    <td className="py-1 text-fg-muted">{c.role}</td><td className="py-1 text-fg-muted">{CROP_LABELS[c.crop]?.split(" ")[0]}</td><td className="py-1 text-fg-muted">{cutoffLabel(c.cutoff)}</td>
                    <td className={clsx("num py-1 text-right font-semibold", Math.abs(c.empirical - c.nominal) <= 0.063 ? "text-emerald-400" : "text-wheat-400")}>{fmtPct(c.empirical * 100, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SourceNote>Intervalle affiché uniquement si la couverture est dans ±2 écarts-types binomiaux de 80 %.</SourceNote>
        </Card>
      </div>

      <Card>
        <CardHeader title="Erreurs par unité provinciale (test)" subtitle="MAE en qx/ha — challenger vs champion" />
        <div className="px-2 pt-3">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={(() => {
              const rows: Record<string, any> = {};
              for (const r of e.by_unit_test) { rows[r.unit_id] ??= { name: r.unit_name }; rows[r.unit_id][r.model] = r.mae_qx_ha; }
              return Object.values(rows).sort((a: any, b: any) => (b[challenger] ?? 0) - (a[challenger] ?? 0));
            })()} margin={{ top: 8, right: 10, left: -14, bottom: 60 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="name" {...axis} angle={-50} textAnchor="end" interval={0} fontSize={9.5} height={70} />
              <YAxis {...axis} width={34} />
              <Tooltip content={({ active, payload, label: l }) => active && payload?.length ? <TooltipBox title={String(l)} rows={payload.map((p) => ({ label: label(String(p.dataKey)), value: `${fmt(Number(p.value), 2)} qx/ha`, color: String(p.color) }))} /> : null} />
              <Bar dataKey={champion} fill="rgba(143,167,184,0.45)" isAnimationActive={false} />
              <Bar dataKey={challenger} fill={C.emerald} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <SourceNote>Runs MLflow : {Object.keys(e.mlflow.candidate_runs).length} candidats + grille rôle × culture × coupure, version enregistrée v{e.mlflow.registered_version} ({e.mlflow.model_name}).</SourceNote>
      </Card>
    </div>
  );
}
