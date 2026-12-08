import clsx from "clsx";
import { ChevronLeft, ChevronRight, Database, Download, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useJson, useMetadata, useProvinces } from "../api/hooks";
import { apiUrl } from "../api/client";
import { Bar, BarChart, C, CartesianGrid, ResponsiveContainer, Tooltip, TooltipBox, XAxis, YAxis, axis } from "../components/charts/Charts";
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Select, Skeleton, SourceNote, Stat } from "../components/ui/primitives";
import { CROP_LABELS, fmt, fmtInt, fmtPct } from "../lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
const FLAGS = ["area_spike", "yield_above_max", "zero_production", "corrupted_component", "missing_crop", "small_area", "area_drop", "yield_extreme"];

export default function DataExplorer() {
  const { data: provinces = [] } = useProvinces();
  const { data: meta } = useMetadata();
  const [unit, setUnit] = useState("");
  const [crop, setCrop] = useState("cereals");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyValid, setOnlyValid] = useState(false);
  const [flag, setFlag] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 25;
  const params = { unit_id: unit || undefined, crop: crop || undefined, campaign_from: from || undefined, campaign_to: to || undefined, only_valid: onlyValid ? "true" : undefined, flag: flag || undefined, offset, limit };
  const q = useJson<any>("explorer", "/data/explorer", params as any);
  const quality = useJson<any>("quality", "/data-quality");
  const qd = quality.data;
  const reset = () => setOffset(0);

  return (
    <div>
      <PageHeader icon={<Database className="h-5 w-5" />} title="Data Explorer" subtitle="Rendements harmonisés par UPH, drapeaux qualité, sources et unités"
        actions={<a className="btn-primary" href={apiUrl("/data/export.csv", { unit_id: unit || undefined, crop: crop || undefined, campaign_from: from || undefined, campaign_to: to || undefined, only_valid: onlyValid ? "true" : undefined } as any)} download><Download className="h-4 w-4" /> Exporter CSV</a>} />

      <Card className="mb-5 p-5">
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Select label="UPH" value={unit} onChange={(v) => { setUnit(v); reset(); }}>
            <option value="">Toutes</option>
            {[...provinces].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((p) => <option key={p.unit_id} value={p.unit_id}>{p.name}</option>)}
          </Select>
          <Select label="Culture" value={crop} onChange={(v) => { setCrop(v); reset(); }}>
            <option value="">Toutes</option>
            {Object.entries(CROP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="De" value={from} onChange={(v) => { setFrom(v); reset(); }}>
            <option value="">1996-97</option>
            {Array.from({ length: 27 }, (_, i) => 1997 + i).map((y) => <option key={y} value={y}>{y - 1}-{String(y).slice(2)}</option>)}
          </Select>
          <Select label="À" value={to} onChange={(v) => { setTo(v); reset(); }}>
            <option value="">2022-23</option>
            {Array.from({ length: 27 }, (_, i) => 1997 + i).map((y) => <option key={y} value={y}>{y - 1}-{String(y).slice(2)}</option>)}
          </Select>
          <Select label="Drapeau qualité" value={flag} onChange={(v) => { setFlag(v); reset(); }}>
            <option value="">Tous</option>
            {FLAGS.map((f) => <option key={f} value={f}>{f}</option>)}
          </Select>
          <label className="flex items-end gap-2 pb-2 text-[12.5px] text-fg-muted">
            <input type="checkbox" checked={onlyValid} onChange={(e) => { setOnlyValid(e.target.checked); reset(); }} className="h-4 w-4 accent-emerald-500" />
            Cibles valides uniquement
          </label>
        </div>
      </Card>

      <Card className="mb-5">
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="m-5 h-96" /> : q.data.rows.length === 0 ? <EmptyState title="Aucune ligne pour ces filtres" /> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-[12.5px]">
                <thead className="border-b border-line text-left text-[11px] uppercase tracking-wide text-fg-subtle">
                  <tr><th className="px-5 py-3">UPH</th><th className="py-3">Campagne</th><th className="py-3">Culture</th><th className="py-3 text-right">Superficie (ha)</th><th className="py-3 text-right">Production (t)</th><th className="py-3 text-right">Rendement (qx/ha)</th><th className="py-3 pl-4">Statut</th><th className="py-3 pr-5">Drapeaux</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {q.data.rows.map((r: any) => (
                    <tr key={`${r.unit_id}${r.campaign}${r.crop}`} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-2 text-fg">{r.unit_name}<div className="text-[10.5px] text-fg-subtle">{r.source_units}</div></td>
                      <td className="py-2 text-fg-muted">{r.campaign_label}</td>
                      <td className="py-2 text-fg-muted">{CROP_LABELS[r.crop]}</td>
                      <td className="num py-2 text-right text-fg-muted">{fmtInt(r.area_ha)}</td>
                      <td className="num py-2 text-right text-fg-muted">{fmtInt(r.production_t)}</td>
                      <td className={clsx("num py-2 text-right font-semibold", r.is_valid ? "text-fg" : "text-fg-subtle line-through")}>{fmt(r.is_valid ? r.yield_qx_ha : (r.yield_raw_t_ha ?? NaN) * 10)}</td>
                      <td className="py-2 pl-4"><Badge tone={r.is_valid ? "emerald" : "alert"}>{r.is_valid ? "valide" : "rejetée"}</Badge></td>
                      <td className="py-2 pr-5 text-[11px] text-fg-subtle">{r.qc_flags || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[12px] text-fg-muted">
              <span>{fmtInt(q.data.total)} lignes · réel (HCP via FEWS NET), aucune donnée synthétique</span>
              <div className="flex items-center gap-2">
                <button type="button" className="btn-ghost px-2 py-1" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))} aria-label="Page précédente"><ChevronLeft className="h-4 w-4" /></button>
                <span className="num">{offset + 1}–{Math.min(offset + limit, q.data.total)}</span>
                <button type="button" className="btn-ghost px-2 py-1" disabled={offset + limit >= q.data.total} onClick={() => setOffset(offset + limit)} aria-label="Page suivante"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </>
        )}
      </Card>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader icon={<ShieldCheck className="h-4 w-4" />} title="Rapport qualité" subtitle="Contrôles automatiques à chaque dvc repro" />
          {!qd ? <Skeleton className="m-5 h-48" /> : (
            <div className="px-5 py-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Lignes source" value={fmtInt(qd.rows.fews_cereal_rows)} hint={`${fmtInt(qd.rows.excluded)} exclues, ${qd.rows.duplicates_dropped} doublons`} />
                <Stat label="Cibles valides" value={fmtInt(qd.valid_cereal_targets_modeled_units)} hint="céréales, UPH modélisées" />
                <Stat label="Rendement = prod/sup" value={fmtPct(qd.target_definition.official_yield_equals_production_over_area_share * 100, 0)} hint={`${fmtInt(qd.target_definition.official_yield_records_checked)} cas vérifiés`} />
                <Stat label="Σ UPH / FAOSTAT" value={fmt(qd.national_consistency_summary.median_production_ratio_2004plus, 3)} hint="production, médiane 2004+" />
              </div>
              <div className="mt-4 text-[11.5px] font-semibold text-fg">Drapeaux (agrégat céréales)</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(qd.flag_counts_cereals).map(([k, v]) => <Badge key={k} tone={["area_drop", "yield_extreme"].includes(k) ? "sky" : "alert"}>{k} · {String(v)}</Badge>)}
              </div>
              <p className="mt-3 text-[11.5px] text-fg-muted">{qd.target_definition.conclusion}</p>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Couverture par campagne" subtitle="Nombre d'UPH modélisées avec une cible valide" />
          <div className="px-2 pt-3">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={(qd?.coverage_by_campaign ?? []).map((c: any) => ({ ...c, label: `${String(c.campaign - 1).slice(2)}-${String(c.campaign).slice(2)}` }))} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" {...axis} fontSize={9.5} interval={2} />
                <YAxis {...axis} width={34} />
                <Tooltip content={({ active, payload }) => active && payload?.length ? <TooltipBox title={`Campagne ${payload[0]!.payload.campaign - 1}-${String(payload[0]!.payload.campaign).slice(2)}`} rows={[{ label: "UPH valides", value: `${payload[0]!.payload.valid_units} / ${payload[0]!.payload.records}`, color: C.emerald }, { label: "Superficie", value: `${fmtInt(payload[0]!.payload.area_ha)} ha` }]} /> : null} />
                <Bar dataKey="valid_units" fill={C.emerald} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Sources, unités et licences" />
        <div className="grid gap-3 px-5 py-4 lg:grid-cols-2">
          {meta?.sources.map((s) => (
            <div key={s.name} className="rounded-xl border border-line p-3 text-[12px]">
              <div className="font-semibold text-fg">{s.name}</div>
              <div className="mt-1 text-fg-muted">{s.role}</div>
              <div className="mt-1 text-fg-subtle">Période : {s.period} · Unités : {s.unit} · Licence : {s.licence}</div>
              <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-emerald-400 hover:underline">{s.url}</a>
            </div>
          ))}
        </div>
        <SourceNote>Rendement stocké en t/ha, affiché en qx/ha (1 t/ha = 10 qx/ha). Agrégat céréales = Σ production / Σ superficie (blé tendre + blé dur + orge).</SourceNote>
      </Card>
    </div>
  );
}
