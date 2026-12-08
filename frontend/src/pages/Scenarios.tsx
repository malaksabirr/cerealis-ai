import clsx from "clsx";
import { FlaskConical, Info, Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useProvinces, useScenario } from "../api/hooks";
import type { Role } from "../api/types";
import { Card, CardHeader, ErrorState, PageHeader, Segmented, Select, Stat } from "../components/ui/primitives";
import { CROP_LABELS, fmt, fmtSigned } from "../lib/format";
import { useAppState } from "../state/AppState";

const PRESETS = [
  { id: "dry_winter", label: "Hiver sec", hint: "−40 % de pluie déc.–févr." },
  { id: "dry_spring", label: "Printemps sec", hint: "−50 % de pluie mars–mai" },
  { id: "heat_wave", label: "Vague de chaleur", hint: "+3 °C en avr.–mai" },
  { id: "wet_season", label: "Campagne humide", hint: "+25 % oct.–mars" },
  { id: "warmer", label: "+1,5 °C", hint: "toute la campagne" },
];

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between text-[12.5px]">
        <span className="font-medium text-fg-muted">{label}</span>
        <span className={clsx("num font-semibold", value > 0 ? "text-emerald-400" : value < 0 ? "text-alert-400" : "text-fg")}>{fmtSigned(value, unit === "°C" ? 1 : 0, ` ${unit}`)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-emerald-500" aria-label={label} />
      <div className="mt-1 flex justify-between text-[10.5px] text-fg-subtle"><span>{min}{unit}</span><span>0</span><span>+{max}{unit}</span></div>
    </label>
  );
}

export default function Scenarios() {
  const { campaign, campaigns } = useAppState();
  const { data: provinces = [] } = useProvinces();
  const modeled = provinces.filter((p) => p.modeled).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const [unit, setUnit] = useState("settat_berrechid");
  const [camp, setCamp] = useState<number | undefined>(undefined);
  const [crop, setCrop] = useState("cereals");
  const [role, setRole] = useState<Role>("challenger");
  const [rain, setRain] = useState(0);
  const [temp, setTemp] = useState(0);
  const [preset, setPreset] = useState<string | null>(null);
  const m = useScenario();
  const c = camp ?? campaigns.filter((x) => x.available_cutoffs.includes("05-31")).at(-1)?.campaign ?? campaign;

  const run = () => c && m.mutate({ unit_id: unit, campaign: c, crop, role, rain_pct: rain, temp_c: temp, preset });
  useEffect(() => { run(); }, [unit, c, crop, role, preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = m.data;

  return (
    <div>
      <PageHeader icon={<FlaskConical className="h-5 w-5" />} title="Scenario Simulator" subtitle="What-if climat : la météo réelle de la campagne est modifiée, puis le modèle recalcule sa prévision" />
      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-wheat-400/35 bg-wheat-400/[0.07] px-4 py-3 text-[12.5px] text-fg-muted" role="note">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-wheat-400" />
        <span><strong className="text-wheat-400">Analyse de sensibilité, pas une prévision météo ni une preuve causale.</strong> Les modèles reflètent des associations historiques et peuvent saturer hors du domaine observé (les forêts aléatoires n'extrapolent pas).</span>
      </div>
      <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <Card className="space-y-4 p-5">
          <Select label="Unité provinciale" value={unit} onChange={setUnit}>
            {modeled.map((p) => <option key={p.unit_id} value={p.unit_id}>{p.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Campagne" value={c ?? ""} onChange={(v) => setCamp(Number(v))}>
              {[...campaigns].reverse().filter((x) => x.available_cutoffs.length).slice(0, 15).map((x) => <option key={x.campaign} value={x.campaign}>{x.label}</option>)}
            </Select>
            <Select label="Culture" value={crop} onChange={setCrop}>
              {Object.entries(CROP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1 text-[11.5px] font-medium text-fg-muted">
            Modèle
            <Segmented label="Modèle" value={role} onChange={setRole} options={[{ value: "challenger", label: "Challenger météo" }, { value: "champion", label: "Champion" }]} />
          </div>
          <div>
            <div className="mb-2 text-[11.5px] font-medium text-fg-muted">Préréglages</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" title={p.hint} onClick={() => setPreset(preset === p.id ? null : p.id)} className={clsx("rounded-full border px-3 py-1 text-[12px]", preset === p.id ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400" : "border-line text-fg-muted hover:text-fg")}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <Slider label="Variation de pluie (toute la campagne)" value={rain} min={-60} max={60} step={5} unit="%" onChange={setRain} />
          <Slider label="Décalage de température" value={temp} min={-2} max={4} step={0.5} unit="°C" onChange={setTemp} />
          <div className="flex gap-2">
            <button type="button" onClick={run} className="btn-primary flex-1" disabled={m.isPending}><Play className="h-4 w-4" /> {m.isPending ? "Calcul…" : "Simuler"}</button>
            <button type="button" onClick={() => { setRain(0); setTemp(0); setPreset(null); }} className="btn-ghost" aria-label="Réinitialiser"><RotateCcw className="h-4 w-4" /></button>
          </div>
        </Card>
        <div className="space-y-5">
          {m.isError ? <Card><ErrorState error={m.error} onRetry={run} /></Card> : r ? (
            <>
              <Card glow className="p-6">
                <div className="text-[12px] text-fg-muted">{r.unit_name} · {r.label} · {CROP_LABELS[r.crop]} · {r.model} ({r.role}) · scénario « {r.scenario.label} »</div>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <Stat label="Référence (météo réelle)" value={`${fmt(r.baseline_qx_ha)} qx/ha`} />
                  <Stat label="Scénario" value={`${fmt(r.scenario_qx_ha)} qx/ha`} />
                  <Stat label="Variation" value={<span className={r.delta_qx_ha >= 0 ? "text-emerald-400" : "text-alert-400"}>{fmtSigned(r.delta_qx_ha, 2)} qx/ha</span>} hint={r.delta_pct != null ? fmtSigned(r.delta_pct, 1, " %") : undefined} />
                </div>
                <div className="mt-5 space-y-2">
                  {[{ l: "Référence", v: r.baseline_qx_ha, c: "bg-[#8FA7B8]" }, { l: "Scénario", v: r.scenario_qx_ha, c: r.delta_qx_ha >= 0 ? "bg-emerald-500" : "bg-alert-400" }].map((b) => (
                    <div key={b.l} className="grid grid-cols-[90px_1fr_70px] items-center gap-3 text-[12.5px]">
                      <span className="text-fg-muted">{b.l}</span>
                      <span className="h-4 rounded-full bg-white/[0.04]"><span className={clsx("block h-4 rounded-full transition-[width] duration-500", b.c)} style={{ width: `${Math.min(100, (b.v / Math.max(r.baseline_qx_ha, r.scenario_qx_ha, 1)) * 100)}%` }} /></span>
                      <span className="num text-right font-semibold text-fg">{fmt(b.v)}</span>
                    </div>
                  ))}
                </div>
                {r.note && <p className="mt-4 rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-[12px] text-wheat-400">{r.note}</p>}
              </Card>
              <Card>
                <CardHeader title="Variables modifiées par le scénario" subtitle="Indicateurs recalculés à partir de la météo quotidienne perturbée" />
                <div className="overflow-x-auto px-5 py-4">
                  {r.changed_features.length === 0 ? <p className="text-[12.5px] text-fg-muted">Aucune variable modifiée (scénario neutre).</p> : (
                    <table className="w-full text-[12.5px]">
                      <thead className="text-left text-[11px] uppercase tracking-wide text-fg-subtle"><tr><th className="pb-2">Variable</th><th className="pb-2 text-right">Référence</th><th className="pb-2 text-right">Scénario</th></tr></thead>
                      <tbody className="divide-y divide-line">
                        {r.changed_features.map((f) => (
                          <tr key={f.feature}><td className="py-1.5 text-fg-muted">{f.feature}</td><td className="num py-1.5 text-right text-fg">{fmt(f.baseline, 2)}</td><td className="num py-1.5 text-right text-fg">{fmt(f.scenario, 2)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <p className="px-5 pb-4 text-[11px] text-fg-subtle">{r.disclaimer}</p>
              </Card>
            </>
          ) : <Card className="p-10 text-center text-sm text-fg-muted">Choisissez un scénario pour lancer la simulation.</Card>}
        </div>
      </div>
    </div>
  );
}
