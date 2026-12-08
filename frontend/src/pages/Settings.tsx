import { HardDrive, Settings as SettingsIcon, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { useHealth, useMetadata } from "../api/hooks";
import { Badge, Card, CardHeader, PageHeader, Segmented, Skeleton } from "../components/ui/primitives";
import { useNetwork } from "../hooks/useNetwork";
import { fmtDate, fmtDateTime } from "../lib/format";
import { useAppState } from "../state/AppState";

export default function Settings() {
  const { data: meta } = useMetadata();
  const { data: health } = useHealth();
  const { role, setRole } = useAppState();
  const { online, lastSync } = useNetwork();
  const [cleared, setCleared] = useState<string | null>(null);

  const clearCache = async () => {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("cerealis")).map((k) => caches.delete(k)));
      setCleared(`${keys.length} cache(s) vidé(s)`);
    }
  };

  return (
    <div>
      <PageHeader icon={<SettingsIcon className="h-5 w-5" />} title="Settings" subtitle="Préférences, sources, méthode et conformité" />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Préférences" />
          <div className="space-y-4 px-5 py-4 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-fg-muted">Modèle affiché par défaut</span>
              <Segmented label="Modèle par défaut" value={role} onChange={setRole} options={[{ value: "champion", label: "Champion" }, { value: "challenger", label: "Challenger" }]} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-fg-muted">État réseau</span>
              <Badge tone={online ? "emerald" : "alert"}>{online ? "En ligne" : "Hors ligne"}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-fg-muted">Dernière synchronisation API</span>
              <span className="text-fg">{lastSync ? fmtDateTime(lastSync) : "—"}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-fg-muted"><HardDrive className="h-4 w-4" /> Cache hors ligne (PWA)</span>
              <button type="button" className="btn-ghost text-xs" onClick={clearCache}><Trash2 className="h-3.5 w-3.5" /> Vider</button>
            </div>
            {cleared && <p className="text-[12px] text-emerald-400">{cleared}</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Service" />
          {!health ? <Skeleton className="m-5 h-32" /> : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-5 py-4 text-[13px]">
              <dt className="text-fg-muted">Statut</dt><dd className="text-fg">{health.status}</dd>
              <dt className="text-fg-muted">Champion</dt><dd className="text-fg">{health.champion_model}</dd>
              <dt className="text-fg-muted">Challenger</dt><dd className="text-fg">{health.challenger_model}</dd>
              <dt className="text-fg-muted">Version registre</dt><dd className="text-fg">v{health.registry_version}</dd>
              <dt className="text-fg-muted">Statistiques jusqu'à</dt><dd className="text-fg">{health.stats_through}</dd>
              <dt className="text-fg-muted">Météo jusqu'au</dt><dd className="text-fg">{fmtDate(health.weather_through)}</dd>
              <dt className="text-fg-muted">Version application</dt><dd className="text-fg">{meta?.version}</dd>
            </dl>
          )}
        </Card>
        <Card>
          <CardHeader title="Méthode en bref" />
          <ul className="list-disc space-y-2 px-9 py-4 text-[12.5px] text-fg-muted">
            <li>Cible : rendement = production / superficie publiée (définition officielle de la source), agrégée par unité provinciale harmonisée (UPH) en Σ production / Σ superficie.</li>
            <li>UPH : regroupement des provinces scindées entre 1997 et 2023, justifié par la continuité des superficies (config/units.yaml).</li>
            <li>Évaluation : backtest chronologique à origine glissante sur les 5 dernières campagnes publiées ; règle de décision pré-enregistrée.</li>
            <li>Intervalles : conformes normalisés, affichés seulement si la couverture empirique est validée.</li>
            <li>Aucune donnée synthétique n'est utilisée dans l'application (uniquement dans les tests automatisés).</li>
          </ul>
        </Card>
        <Card>
          <CardHeader icon={<ShieldCheck className="h-4 w-4" />} title="Données personnelles — loi 09-08" />
          <p className="px-5 py-4 text-[12.5px] leading-relaxed text-fg-muted">
            CEREALIS AI ne collecte ni ne traite aucune donnée à caractère personnel au sens de la loi marocaine n° 09-08 : uniquement des statistiques agrégées par province, des données météorologiques maillées et des limites administratives. Pas de compte utilisateur, pas de traceur ; les préférences restent dans le stockage local du navigateur.
          </p>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Sources et crédits" />
          <div className="grid gap-3 px-5 py-4 lg:grid-cols-2">
            {meta?.sources.map((s) => (
              <div key={s.name} className="rounded-xl border border-line p-3 text-[12px]">
                <div className="font-semibold text-fg">{s.name}</div>
                <div className="text-fg-subtle">{s.licence} · {s.period}</div>
              </div>
            ))}
            {meta && (
              <div className="rounded-xl border border-line p-3 text-[12px]">
                <div className="font-semibold text-fg">Photo d'en-tête — {meta.hero_photo.title}</div>
                <div className="text-fg-subtle">{meta.hero_photo.author}, {meta.hero_photo.licence}, {meta.hero_photo.date} — <a className="text-emerald-400 hover:underline" href={meta.hero_photo.source} target="_blank" rel="noreferrer">Wikimedia Commons</a>. Redimensionnée ; étalonnage chaud appliqué en CSS (fichier non modifié).</div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
