import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { TrendPoint } from "../../api/types";
import { fmt } from "../../lib/format";

export const C = {
  emerald: "#00D68F",
  green: "#39E879",
  lime: "#B8EB62",
  wheat: "#E9BC4D",
  sky: "#48A6E8",
  alert: "#F15B5B",
  muted: "#9DB0A6",
  subtle: "#6C7F76",
  grid: "rgba(255,255,255,0.06)",
  observed: "#8FA7B8",
};

const axis = { stroke: C.subtle, fontSize: 11, tickLine: false, axisLine: false } as const;

export function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-xl border border-emerald-500/30 bg-ink-900/95 px-3 py-2 shadow-xl">
      <div className="mb-1 text-[11.5px] font-semibold text-fg">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-[11.5px]">
          <span className="flex items-center gap-1.5 text-fg-muted">
            {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="num font-semibold text-fg">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Rendement national : observé vs prédit hors échantillon (backtest) + prévisions. */
export function TrendChart({ data, height = 300 }: { data: TrendPoint[]; height?: number }) {
  const rows = data.map((d) => ({
    ...d,
    backtest: d.kind === "backtest" ? d.predicted_qx_ha : null,
    forecast: d.kind === "forecast" ? d.predicted_qx_ha : null,
  }));
  // relie la dernière prédiction backtest à la première prévision (continuité visuelle)
  const lastBt = [...rows].reverse().find((r) => r.kind === "backtest");
  if (lastBt) lastBt.forecast = lastBt.predicted_qx_ha;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} margin={{ top: 12, right: 16, left: -6, bottom: 4 }}>
        <defs>
          <linearGradient id="fcArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={C.emerald} stopOpacity={0.18} />
            <stop offset="1" stopColor={C.emerald} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axis} dy={6} />
        <YAxis {...axis} width={36} tickFormatter={(v) => fmt(v, 0)} />
        <Tooltip
          cursor={{ stroke: "rgba(255,255,255,0.15)" }}
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0]!.payload as (typeof rows)[number];
            const r = [];
            if (p.observed_qx_ha != null) r.push({ label: "Observé (HCP)", value: `${fmt(p.observed_qx_ha)} qx/ha`, color: C.observed });
            if (p.predicted_qx_ha != null)
              r.push({ label: p.kind === "backtest" ? "Prédit (backtest hors échantillon)" : `Prévision${p.cutoff ? ` au ${p.cutoff}` : ""}`, value: `${fmt(p.predicted_qx_ha)} qx/ha`, color: C.emerald });
            return <TooltipBox title={`Campagne ${label}`} rows={r} />;
          }}
        />
        <Line type="monotone" dataKey="observed_qx_ha" name="Observé" stroke={C.observed} strokeWidth={2.2} dot={{ r: 4, fill: C.observed, strokeWidth: 0 }} connectNulls isAnimationActive={false} />
        <Line type="monotone" dataKey="backtest" name="Prédit (backtest)" stroke={C.emerald} strokeWidth={2.4} dot={{ r: 4, fill: C.emerald, strokeWidth: 0 }} isAnimationActive={false} />
        <Line type="monotone" dataKey="forecast" name="Prévision" stroke={C.emerald} strokeWidth={2.2} strokeDasharray="6 5" dot={{ r: 4, fill: "#0b1218", stroke: C.emerald, strokeWidth: 2, strokeDasharray: "0" }} connectNulls isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function Sparkline({ values, color = C.emerald, height = 34 }: { values: number[]; color?: string; height?: number }) {
  const data = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        <defs>
          <linearGradient id={`sp${color.slice(1)}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.35} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.8} fill={`url(#sp${color.slice(1)})`} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function MonthlyRainChart({ data, height = 120 }: { data: { label: string; rain_mm: number; clim_mm: number; complete: boolean }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 6, right: 0, left: -8, bottom: 0 }} barGap={2}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axis} fontSize={10} />
        <YAxis {...axis} fontSize={10} width={30} />
        <Tooltip
          cursor={{ fill: "rgba(255,255,255,0.04)" }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <TooltipBox
                title={String(label)}
                rows={[
                  { label: "Pluie", value: `${fmt(payload[0]!.payload.rain_mm, 0)} mm${payload[0]!.payload.complete ? "" : " (mois partiel)"}`, color: C.sky },
                  { label: "Normale 1981-2010", value: `${fmt(payload[0]!.payload.clim_mm, 0)} mm`, color: C.subtle },
                ]}
              />
            ) : null
          }
        />
        <Bar dataKey="clim_mm" fill="rgba(157,176,166,0.22)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="rain_mm" fill={C.sky} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, axis };
