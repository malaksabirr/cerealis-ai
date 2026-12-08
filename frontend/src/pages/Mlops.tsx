import clsx from "clsx";
import { Activity, Boxes, CircleCheck, CircleX, GitBranch, RotateCcw, Server, Timer, Workflow } from "lucide-react";
import { useState } from "react";
import { useHealth, useJson } from "../api/hooks";
import { Badge, Card, CardHeader, ErrorState, PageHeader, Segmented, Skeleton, SourceNote, Stat } from "../components/ui/primitives";
import { cutoffLabel, fmt, fmtDateTime } from "../lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function Mlops() {
  const health = useHealth();
  const pipe = useJson<any>("pipeline", "/pipeline");
  const reg = useJson<any>("registry", "/registry");
  const drift = useJson<any>("drift", "/drift");
  const lat = useJson<any>("latency", "/latency");
  const [runType, setRunType] = useState<string>("candidate");
  const [win, setWin] = useState(0);

  const h = health.data;
  const r = reg.data;
  const runs = (r?.runs ?? []).filter((x: any) => runType === "all" || x.run_type === runType);
  const w = drift.data?.windows?.[win];

  return (
    <div>
      <PageHeader icon={<Workflow className="h-5 w-5" />} title="MLOps Center" subtitle="Pipeline DVC, versions, registre MLflow, dérive, latence et état réel du service" />

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Service API" value={<span className={clsx("flex items-center gap-1.5", h?.status === "ok" ? "text-emerald-400" : "text-alert-400")}>{h?.status === "ok" ? <CircleCheck className="h-5 w-5" /> : <CircleX className="h-5 w-5" />}{h?.status ?? "…"}</span>} hint={h ? `chargé ${fmtDateTime(new Date(h.loaded_at * 1000).toISOString())}` : undefined} />
        <Stat label="Alias champion" value={r ? `v${r.registry.champion_version}` : "…"} hint={r?.registry.model_name} />
        <Stat label="Version dataset" value={<span className="font-mono text-base">{pipe.data?.dataset.fingerprint ?? "…"}</span>} hint="empreinte panel + features" />
        <Stat label="Exécutions MLflow" value={r?.n_runs ?? "…"} hint="journalisées (SQLite local)" />
        <Stat label="Données" value={pipe.data?.dataset.last_observed ?? "…"} hint={`météo → ${pipe.data?.dataset.weather_through ?? "…"}`} />
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader icon={<GitBranch className="h-4 w-4" />} title="Pipeline DVC" subtitle="dvc.yaml / dvc.lock — étapes, sorties versionnées" />
          {pipe.isError ? <ErrorState error={pipe.error} compact /> : !pipe.data ? <Skeleton className="m-5 h-56" /> : (
            <ol className="relative mx-5 my-4 space-y-3 border-l border-emerald-500/25 pl-5">
              {pipe.data.stages.map((s: any) => (
                <li key={s.name} className="relative">
                  <span className={clsx("absolute -left-[27px] top-1 grid h-3.5 w-3.5 place-items-center rounded-full ring-4 ring-ink-950", s.locked ? "bg-emerald-500" : "bg-fg-subtle")} />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12.5px] font-semibold text-fg">{s.name}</span>
                    <Badge tone={s.locked ? "emerald" : "neutral"}>{s.locked ? "verrouillé" : "non exécuté"}</Badge>
                    {s.params.length > 0 && <span className="text-[11px] text-fg-subtle">params : {s.params.map((p: any) => (typeof p === "string" ? p : Object.keys(p)[0])).join(", ")}</span>}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-fg-subtle">{s.cmd}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {s.outs.slice(0, 5).map((o: any) => <span key={o.path} className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[10.5px] text-fg-muted" title={`md5 ${o.md5}`}>{o.path.replace("data/", "")} · {o.md5.slice(0, 7)}</span>)}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {pipe.data?.status?.second_run && (
            <SourceNote>
              Démonstration du cache ({fmtDateTime(pipe.data.status.checked_at)}) : seconde exécution de <code>dvc repro</code> sans changement → {pipe.data.status.second_run.skipped}/{pipe.data.status.second_run.total} étapes sautées en {fmt(pipe.data.status.second_run.seconds, 1)} s. <code>dvc status</code> : « {pipe.data.status.dvc_status} ».
            </SourceNote>
          )}
        </Card>
        <Card>
          <CardHeader icon={<Boxes className="h-4 w-4" />} title="Registre de modèles" subtitle={r ? `${r.registry.model_name} — alias « ${r.registry.alias} » → v${r.registry.champion_version}` : ""} />
          {!r ? <Skeleton className="m-5 h-56" /> : (
            <div className="px-5 py-4">
              <ul className="space-y-2">
                {[...r.registry.versions].reverse().map((v: any) => (
                  <li key={v.version} className={clsx("rounded-xl border px-3 py-2 text-[12.5px]", v.version === r.registry.champion_version ? "border-emerald-500/40 bg-emerald-500/[0.06]" : "border-line")}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-fg">v{v.version}</span>
                      {v.version === r.registry.champion_version && <Badge tone="emerald">champion</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-fg-subtle">{fmtDateTime(v.created_at)} · run {v.run_id.slice(0, 8)}</div>
                    {v.tags.promotion_reason && <div className="mt-0.5 text-[11px] text-fg-muted">{v.tags.promotion_reason}</div>}
                    {v.tags.rolled_back_from && <div className="mt-0.5 text-[11px] text-wheat-400">rollback depuis v{v.tags.rolled_back_from}</div>}
                  </li>
                ))}
              </ul>
              <div className="mt-4 rounded-xl border border-line bg-white/[0.02] p-3 text-[12px] text-fg-muted">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-fg"><RotateCcw className="h-3.5 w-3.5" /> Rollback</div>
                <code className="text-emerald-400">make rollback</code> remet l'alias <em>champion</em> sur la version précédente, ré-exporte le modèle servi puis <code>POST /api/v1/admin/reload</code>.
              </div>
              {r.registry.history?.length > 0 && (
                <div className="mt-3 text-[11px] text-fg-subtle">Historique : {r.registry.history.map((x: any) => `${x.action} v${x.from_version ?? "∅"}→v${x.to_version}`).join(" · ")}</div>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader icon={<Activity className="h-4 w-4" />} title="Dérive des entrées (PSI)" subtitle={drift.data?.method} actions={
          drift.data && <Segmented label="Fenêtre" size="sm" value={String(win)} onChange={(v) => setWin(Number(v))} options={drift.data.windows.map((x: any, i: number) => ({ value: String(i), label: `${cutoffLabel(x.cutoff)} (${x.labels.length} camp.)` }))} />
        } />
        {!w ? <Skeleton className="m-5 h-48" /> : (
          <div className="px-5 py-4">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[12.5px]">
              <Badge tone={w.alert ? "alert" : "emerald"}>{w.alert ? "Alerte globale" : "Pas d'alerte globale"}</Badge>
              <span className="text-fg-muted">Fenêtre {w.labels.join(", ")} ({w.n_rows} lignes) vs référence {w.reference_campaigns.join(" → ")} ({w.n_reference_rows} lignes) · {w.n_alert} alertes, {w.n_watch} à surveiller</span>
            </div>
            <div className="max-h-[320px] overflow-auto">
              <table className="w-full min-w-[720px] text-[12px]">
                <thead className="sticky top-0 bg-surface-1 text-left text-[11px] uppercase tracking-wide text-fg-subtle">
                  <tr><th className="py-2">Variable</th><th className="py-2 text-right">PSI</th><th className="py-2 text-right">Seuil effectif</th><th className="py-2 text-right">p95 historique</th><th className="py-2 text-right">Moy. réf.</th><th className="py-2 text-right">Moy. fenêtre</th><th className="py-2 text-right">Hors plage</th><th className="py-2 pl-3">Statut</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...w.features].sort((a: any, b: any) => (b.psi ?? 0) / b.threshold_effective - (a.psi ?? 0) / a.threshold_effective).map((f: any) => (
                    <tr key={f.feature}>
                      <td className="py-1.5 font-mono text-[11.5px] text-fg-muted">{f.feature}</td>
                      <td className="num py-1.5 text-right font-semibold text-fg">{fmt(f.psi, 2)}</td>
                      <td className="num py-1.5 text-right text-fg-muted">{fmt(f.threshold_effective, 2)}</td>
                      <td className="num py-1.5 text-right text-fg-subtle">{fmt(f.historical_window_psi_p95, 2)}</td>
                      <td className="num py-1.5 text-right text-fg-subtle">{fmt(f.ref_mean, 2)}</td>
                      <td className="num py-1.5 text-right text-fg-subtle">{fmt(f.window_mean, 2)}</td>
                      <td className="num py-1.5 text-right text-fg-subtle">{f.out_of_reference_range}</td>
                      <td className="py-1.5 pl-3"><Badge tone={f.status === "alerte" ? "alert" : f.status === "surveillance" ? "amber" : "emerald"}>{f.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-line p-3 text-[12px] text-fg-muted">
                <div className="mb-1 font-semibold text-fg">Seuils</div>
                {drift.data.thresholds.justification}
                <div className="mt-2 text-wheat-400">{drift.data.performance_monitoring}</div>
              </div>
              <div className="rounded-xl border border-line p-3 text-[12px] text-fg-muted">
                <div className="mb-1 font-semibold text-fg">Procédure retraining / rollback</div>
                <ol className="space-y-1">{drift.data.procedure.map((p: string) => <li key={p}>{p}</li>)}</ol>
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader icon={<Timer className="h-4 w-4" />} title="Latence de l'API" subtitle="p50 / p95 mesurés (benchmark défini + trafic réel en direct)" />
          {lat.isError ? <ErrorState error={lat.error} compact /> : !lat.data ? <Skeleton className="m-5 h-40" /> : (
            <div className="px-5 py-4">
              {lat.data.benchmark?.requests ? (
                <>
                  <div className="mb-2 text-[11.5px] text-fg-subtle">Benchmark : {lat.data.benchmark.n_per_request} requêtes par point d'accès, {fmtDateTime(lat.data.benchmark.measured_at)} — {lat.data.benchmark.environment}</div>
                  <table className="w-full text-[12px]">
                    <thead className="text-left text-[11px] uppercase text-fg-subtle"><tr><th className="pb-2">Requête</th><th className="pb-2 text-right">p50</th><th className="pb-2 text-right">p95</th><th className="pb-2 text-right">erreurs</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {lat.data.benchmark.requests.map((b: any) => (
                        <tr key={b.name}><td className="py-1.5 text-fg-muted">{b.name}</td><td className="num py-1.5 text-right text-fg">{fmt(b.p50_ms, 1)} ms</td><td className="num py-1.5 text-right font-semibold text-fg">{fmt(b.p95_ms, 1)} ms</td><td className="num py-1.5 text-right text-fg-subtle">{b.errors}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : <p className="text-[12.5px] text-fg-muted">Benchmark non encore exécuté (<code>make benchmark</code>).</p>}
              <div className="mt-4 text-[11.5px] font-semibold text-fg">En direct (depuis le démarrage, {fmt(lat.data.uptime_s / 60, 0)} min)</div>
              <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-[11.5px] text-fg-muted">
                {lat.data.live.map((l: any) => <li key={l.route} className="flex justify-between gap-2"><span className="truncate font-mono">{l.route}</span><span className="num shrink-0">n={l.count} · p50 {fmt(l.p50_ms, 1)} · p95 {fmt(l.p95_ms, 1)} ms</span></li>)}
              </ul>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader icon={<Server className="h-4 w-4" />} title="Exécutions MLflow" subtitle="Configurations, folds et métriques consignés" actions={
            <Segmented label="Type" size="sm" value={runType} onChange={setRunType} options={[{ value: "candidate", label: "Candidats" }, { value: "champion_grid", label: "Champion" }, { value: "challenger_grid", label: "Challenger" }, { value: "final", label: "Final" }, { value: "all", label: "Tous" }]} />
          } />
          <div className="max-h-[360px] overflow-auto px-5 py-3">
            <table className="w-full min-w-[620px] text-[12px]">
              <thead className="sticky top-0 bg-surface-1 text-left text-[11px] uppercase text-fg-subtle"><tr><th className="py-2">Run</th><th className="py-2">Type</th><th className="py-2 text-right">MAE test</th><th className="py-2 text-right">MAE stabilité</th><th className="py-2 text-right">Couverture</th><th className="py-2 text-right">Durée</th></tr></thead>
              <tbody className="divide-y divide-line">
                {runs.map((x: any) => (
                  <tr key={x.run_id}>
                    <td className="py-1.5 font-mono text-[11px] text-fg-muted">{x.run_name}</td>
                    <td className="py-1.5 text-fg-subtle">{x.run_type}</td>
                    <td className="num py-1.5 text-right text-fg">{fmt(x.metrics.test_mae_qx_ha, 2)}</td>
                    <td className="num py-1.5 text-right text-fg-subtle">{fmt(x.metrics.val_mae_qx_ha, 2)}</td>
                    <td className="num py-1.5 text-right text-fg-subtle">{x.metrics.coverage_empirical != null ? `${fmt(x.metrics.coverage_empirical * 100, 0)} %` : "—"}</td>
                    <td className="num py-1.5 text-right text-fg-subtle">{fmt(x.duration_s, 1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
