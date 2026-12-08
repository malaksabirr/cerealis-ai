/** Formatage fr-FR, copie de frontend/src/lib/format.ts (même rendu que le web). */
const nf = (digits: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function fmt(value: number | null | undefined, digits = 1, fallback = "—"): string {
  if (value === null || value === undefined || Number.isNaN(value)) return fallback;
  return nf(digits).format(value);
}

export function fmtSigned(value: number | null | undefined, digits = 1, suffix = ""): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const s = nf(digits).format(Math.abs(value));
  return `${value > 0 ? "+" : value < 0 ? "−" : "±"}${s}${suffix}`;
}

export function fmtPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${nf(digits).format(value)} %`;
}

export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", opts).format(d);
}

export function fmtDateTime(iso: string | null | undefined): string {
  return fmtDate(iso, { dateStyle: "medium", timeStyle: "short" });
}

const CUTOFF_LABELS: Record<string, string> = {
  "11-30": "30 nov.",
  "12-31": "31 déc.",
  "01-31": "31 janv.",
  "02-28": "fin févr.",
  "03-31": "31 mars",
  "04-30": "30 avr.",
  "05-31": "31 mai",
};

export function cutoffLabel(cutoff: string): string {
  return CUTOFF_LABELS[cutoff] ?? cutoff;
}

export const CROP_LABELS: Record<string, string> = {
  cereals: "Céréales (blé + orge)",
  soft_wheat: "Blé tendre",
  durum_wheat: "Blé dur",
  barley: "Orge",
};
