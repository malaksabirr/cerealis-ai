import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { GeoJSON, MapContainer, useMap } from "react-leaflet";
import type { MapRow } from "../../api/types";
import { fmt } from "../../lib/format";

export function colorFor(value: number | null | undefined, bins: number[], colors: string[]): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "#1c2a2c";
  let i = 0;
  while (i < bins.length && value >= bins[i]!) i++;
  return colors[i] ?? colors[colors.length - 1]!;
}

function FitBounds({ data }: { data: GeoJSON.FeatureCollection }) {
  const map = useMap();
  useEffect(() => {
    const layer = L.geoJSON(data);
    const b = layer.getBounds();
    if (b.isValid()) map.fitBounds(b, { padding: [4, 4] });
  }, [data, map]);
  return null;
}

export interface ChoroplethProps {
  units: GeoJSON.FeatureCollection;
  adm2?: GeoJSON.FeatureCollection;
  rows: MapRow[];
  bins: number[];
  colors: string[];
  selected?: string | null;
  onSelect?: (unitId: string) => void;
  valueLabel?: string;
  height?: number | string;
}

export function ChoroplethMap({ units, adm2, rows, bins, colors, selected, onSelect, valueLabel = "Rendement", height = 360 }: ChoroplethProps) {
  const byId = useMemo(() => Object.fromEntries(rows.map((r) => [r.unit_id, r])), [rows]);
  const geoRef = useRef<L.GeoJSON | null>(null);
  const key = useMemo(() => rows.map((r) => `${r.unit_id}:${r.value_qx_ha ?? "x"}`).join("|") + `|${selected}`, [rows, selected]);

  const style = (f?: GeoJSON.Feature): L.PathOptions => {
    const r = byId[f?.properties?.unit_id as string];
    const isSel = r && r.unit_id === selected;
    const notModeled = r?.kind === "not_modeled";
    return {
      color: isSel ? "#39E879" : "rgba(7,12,16,0.85)",
      weight: isSel ? 2.4 : 0.9,
      fillColor: notModeled ? "#243033" : colorFor(r?.value_qx_ha, bins, colors),
      fillOpacity: notModeled ? 0.55 : r?.value_qx_ha == null ? 0.5 : 0.92,
      dashArray: notModeled ? "3 3" : undefined,
    };
  };

  const onEach = (f: GeoJSON.Feature, layer: L.Layer) => {
    const id = f.properties?.unit_id as string;
    const r = byId[id];
    const name = (f.properties?.name as string) ?? id;
    const v = r?.value_qx_ha;
    const lines = [
      `<div style="font-weight:700;font-size:13px;margin-bottom:2px">${name}</div>`,
      r?.kind === "not_modeled"
        ? `<div style="color:#9db0a6;font-size:11.5px">Non modélisée — ${r.note ?? "superficie insuffisante"}</div>`
        : v == null
          ? `<div style="color:#9db0a6;font-size:11.5px">Pas de valeur pour cette campagne</div>`
          : `<div style="font-size:15px;font-weight:700;color:#e8efea">${fmt(v)} <span style="font-size:11px;color:#9db0a6">qx/ha</span></div>`,
    ];
    if (r?.lower_qx_ha != null && r?.upper_qx_ha != null)
      lines.push(`<div style="font-size:11px;color:#9db0a6">Intervalle 80 % : ${fmt(r.lower_qx_ha)} – ${fmt(r.upper_qx_ha)}</div>`);
    if (r?.hist_mean_qx_ha != null)
      lines.push(`<div style="font-size:11px;color:#9db0a6">Moy. historique : ${fmt(r.hist_mean_qx_ha)} qx/ha</div>`);
    if (r?.delta_vs_hist_pct != null) {
      const c = r.delta_vs_hist_pct >= 0 ? "#39E879" : "#F15B5B";
      lines.push(`<div style="font-size:11.5px;color:${c};font-weight:600">${r.delta_vs_hist_pct >= 0 ? "▲" : "▼"} ${fmt(Math.abs(r.delta_vs_hist_pct), 1)} % vs moyenne</div>`);
    }
    layer.bindTooltip(lines.join(""), { sticky: true, className: "cerealis-tip", direction: "top", offset: [0, -6] });
    layer.on({
      mouseover: (e) => (e.target as L.Path).setStyle({ weight: 2, color: "#B8EB62" }),
      mouseout: (e) => geoRef.current?.resetStyle(e.target as L.Path),
      click: () => r && r.kind !== "not_modeled" && onSelect?.(id),
      keypress: () => r && onSelect?.(id),
    });
  };

  return (
    <div style={{ height }} className="relative w-full overflow-hidden rounded-xl" role="img" aria-label={`Carte choroplèthe — ${valueLabel} par unité provinciale`}>
      <MapContainer
        center={[29.5, -8]}
        zoom={5}
        zoomSnap={0.25}
        zoomDelta={0.5}
        minZoom={4}
        maxZoom={9}
        zoomControl
        scrollWheelZoom={false}
        attributionControl
        style={{ height: "100%", width: "100%" }}
        className="!bg-transparent"
      >
        <FitBounds data={units} />
        {adm2 && (
          <GeoJSON
            key="adm2"
            data={adm2}
            style={(f) => ({
              color: "rgba(255,255,255,0.10)",
              weight: 0.5,
              fillColor: f?.properties?.has_data ? "transparent" : "#151f22",
              fillOpacity: f?.properties?.has_data ? 0 : 0.7,
            })}
            interactive={false}
            attribution='Limites : <a href="https://www.geoboundaries.org" target="_blank" rel="noreferrer">geoBoundaries</a> (© contributeurs OSM, ODbL)'
          />
        )}
        <GeoJSON key={key} data={units} style={style} onEachFeature={onEach} ref={(r) => { geoRef.current = r; }} />
      </MapContainer>
    </div>
  );
}

export function MapLegend({ bins, colors, unit = "qx/ha", vertical = true }: { bins: number[]; colors: string[]; unit?: string; vertical?: boolean }) {
  const labels = colors.map((_, i) =>
    i === 0 ? `< ${bins[0]}` : i === colors.length - 1 ? `≥ ${bins[bins.length - 1]}` : `${bins[i - 1]} – ${bins[i]}`,
  );
  const items = colors.map((c, i) => ({ c, l: labels[i]! })).reverse();
  return (
    <div className={vertical ? "flex flex-col gap-1.5" : "flex flex-wrap gap-3"} aria-label="Légende de la carte">
      <div className="mb-0.5 text-[10.5px] font-medium uppercase tracking-wider text-fg-subtle">{unit}</div>
      {items.map(({ c, l }) => (
        <div key={l} className="flex items-center gap-2 text-[11.5px] text-fg-muted">
          <span className="h-3.5 w-5 rounded-[4px]" style={{ background: c }} />
          <span className="num">{l}</span>
        </div>
      ))}
      <div className="mt-1 flex items-center gap-2 text-[11.5px] text-fg-subtle">
        <span className="h-3.5 w-5 rounded-[4px] border border-dashed border-white/20 bg-[#243033]" />
        Non modélisée
      </div>
      <div className="flex items-center gap-2 text-[11.5px] text-fg-subtle">
        <span className="h-3.5 w-5 rounded-[4px] bg-[#151f22]" />
        Pas de donnée
      </div>
    </div>
  );
}
