import clsx from "clsx";
import { ArrowRight, Map as MapIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useGeoAdm2, useGeoUnits, useJson } from "../api/hooks";
import type { MapRow, Role } from "../api/types";
import { ChoroplethMap, MapLegend } from "../components/map/ChoroplethMap";
import { Badge, Card, CardHeader, ErrorState, PageHeader, Segmented, Select, Skeleton } from "../components/ui/primitives";
import { CROP_LABELS, cutoffLabel, fmt, fmtSigned } from "../lib/format";
import { useAppState } from "../state/AppState";

interface ForecastMap {
  campaign: number;
  label: string;
  cutoff: string;
  crop: string;
  role: Role;
  model: { model: string; test_mae_qx_ha: number | null };
  rows: { unit_id: string; name: string; region: string; prediction_qx_ha: number | null; lower_qx_ha: number | null; upper_qx_ha: number | null; observed_qx_ha: number | null; hist_mean_qx_ha: number | null; kind: string }[];
}

type Metric = "value" | "delta";
const BINS = [5, 10, 15, 20, 25];
const COLORS = ["#E2603B", "#E9A23B", "#E9D24D", "#B8EB62", "#4FD37A", "#14A86B"];
const DBINS = [-30, -10, 10, 30];
const DCOLORS = ["#E2603B", "#E9A23B", "#3a4a4c", "#7fd38a", "#14A86B"];

export default function MapPage() {
  const { campaign, role, currentCampaign } = useAppState();
  const [crop, setCrop] = useState("cereals");
  const [cutoff, setCutoff] = useState<string>("");
  const [metric, setMetric] = useState<Metric>("value");
  const [selected, setSelected] = useState<string | null>(null);
  const cuts = currentCampaign?.available_cutoffs ?? [];
  const q = useJson<ForecastMap>("forecast-map", "/forecast/map", { campaign, crop, role, cutoff: cutoff || undefined });
  const units = useGeoUnits();
  const adm2 = useGeoAdm2();
  const observed = currentCampaign?.status === "observed";

  const rows: MapRow[] = useMemo(() => {
    const r = q.data?.rows ?? [];
    return r.map((x) => {
      const v = observed ? x.observed_qx_ha : x.prediction_qx_ha;
      const delta = v != null && x.hist_mean_qx_ha ? (v / x.hist_mean_qx_ha - 1) * 100 : null;
      return { unit_id: x.unit_id, name: x.name, region: x.region, value_qx_ha: metric === "value" ? v : delta, lower_qx_ha: x.lower_qx_ha, upper_qx_ha: x.upper_qx_ha, hist_mean_qx_ha: x.hist_mean_qx_ha, delta_vs_hist_pct: delta, kind: x.kind };
    });
  }, [q.data, metric, observed]);
  const ranked = [...rows].filter((r) => r.value_qx_ha != null).sort((a, b) => (b.value_qx_ha ?? 0) - (a.value_qx_ha ?? 0));
  const sel = rows.find((r) => r.unit_id === selected);

  return (
    <div>
      <PageHeader
        icon={<MapIcon className="h-5 w-5" />}
        title="Agricultural Map"
        subtitle={`${currentCampaign?.label ?? ""} — ${observed ? "rendements observés (HCP) et prédictions hors échantillon" : "prévisions par unité provinciale harmonisée"}`}
        actions={
          <>
            <Select label="Culture" value={crop} onChange={setCrop}>
              {Object.entries(CROP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Date de coupure" value={cutoff} onChange={setCutoff}>
              <option value="">Dernière disponible</option>
              {cuts.map((c) => <option key={c} value={c}>{cutoffLabel(c)}</option>)}
            </Select>
            <div className="flex flex-col gap-1 text-[11.5px] font-medium text-fg-muted">
              Indicateur
              <Segmented label="Indicateur" value={metric} onChange={setMetric} options={[{ value: "value", label: "Rendement" }, { value: "delta", label: "Écart à la moyenne" }]} />
            </div>
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="p-3">
          {q.isError ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : !units.data || !q.data ? (
            <Skeleton className="h-[640px]" />
          ) : (
            <div className="relative">
              <ChoroplethMap
                units={units.data}
                adm2={adm2.data}
                rows={rows}
                bins={metric === "value" ? BINS : DBINS}
                colors={metric === "value" ? COLORS : DCOLORS}
                selected={selected}
                onSelect={setSelected}
                height={640}
                valueLabel={metric === "value" ? "Rendement" : "Écart à la moyenne historique"}
              />
              <div className="absolute bottom-4 right-4 z-[500] rounded-2xl border border-line bg-ink-900/90 p-3 backdrop-blur">
                <MapLegend bins={metric === "value" ? BINS : DBINS} colors={metric === "value" ? COLORS : DCOLORS} unit={metric === "value" ? "qx/ha" : "% vs moyenne"} />
              </div>
              <div className="absolute left-14 top-3 z-[500] flex flex-wrap gap-2">
                <Badge tone="emerald">{CROP_LABELS[crop]}</Badge>
                {q.data && <Badge>Coupure {cutoffLabel(q.data.cutoff)}</Badge>}
                {q.data && <Badge tone={role === "champion" ? "emerald" : "amber"}>{q.data.model.model}</Badge>}
              </div>
            </div>
          )}
        </Card>
        <div className="flex flex-col gap-5">
          {sel && (
            <Card glow className="p-5 animate-fade-up">
              <div className="text-[11px] text-fg-subtle">{sel.region}</div>
              <div className="font-display text-lg font-bold text-fg">{sel.name}</div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-fg-muted">{observed ? "Observé" : "Prévu"}</div>
                  <div className="kpi-value text-xl">{fmt(metric === "value" ? sel.value_qx_ha : (sel.delta_vs_hist_pct != null && sel.hist_mean_qx_ha != null ? sel.hist_mean_qx_ha * (1 + sel.delta_vs_hist_pct / 100) : null))} <span className="text-xs text-fg-muted">qx/ha</span></div>
                </div>
                <div>
                  <div className="text-[11px] text-fg-muted">Moy. historique</div>
                  <div className="kpi-value text-xl">{fmt(sel.hist_mean_qx_ha)}</div>
                </div>
              </div>
              {sel.delta_vs_hist_pct != null && (
                <div className={clsx("mt-1 text-[12.5px] font-semibold", sel.delta_vs_hist_pct >= 0 ? "text-emerald-400" : "text-alert-400")}>{fmtSigned(sel.delta_vs_hist_pct, 1, " %")} vs moyenne</div>
              )}
              <Link to={`/forecast?unit=${sel.unit_id}`} className="btn-primary mt-4 w-full text-xs">Ouvrir la prévision <ArrowRight className="h-3.5 w-3.5" /></Link>
            </Card>
          )}
          <Card className="flex max-h-[640px] flex-col">
            <CardHeader title="Classement" subtitle={metric === "value" ? "qx/ha" : "% vs moyenne historique"} />
            <ol className="mt-2 flex-1 overflow-y-auto px-2 pb-3">
              {ranked.map((r, i) => (
                <li key={r.unit_id}>
                  <button type="button" onClick={() => setSelected(r.unit_id)} className={clsx("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[12.5px] hover:bg-white/[0.03]", selected === r.unit_id && "bg-emerald-500/10")}>
                    <span className="num w-5 text-fg-subtle">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-fg">{r.name}</span>
                    <span className="num font-semibold text-fg">{metric === "value" ? fmt(r.value_qx_ha) : fmtSigned(r.value_qx_ha, 0, " %")}</span>
                  </button>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
