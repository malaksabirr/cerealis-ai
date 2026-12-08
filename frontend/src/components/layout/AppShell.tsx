import { CloudOff } from "lucide-react";
import { Suspense, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { useNetwork } from "../../hooks/useNetwork";
import { fmtDateTime } from "../../lib/format";
import { Skeleton } from "../ui/primitives";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function OfflineBanner() {
  const { online, lastSync } = useNetwork();
  if (online) return null;
  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-2xl border border-wheat-400/40 bg-wheat-400/10 px-4 py-3 text-[13px] text-wheat-400">
      <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <strong className="font-semibold">Hors ligne — données en cache, potentiellement anciennes.</strong>{" "}
        <span className="text-fg-muted">
          Vous consultez les dernières prévisions enregistrées sur cet appareil
          {lastSync ? ` (dernière synchronisation : ${fmtDateTime(lastSync)})` : ""}. Elles seront actualisées au retour du réseau.
        </span>
      </div>
    </div>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only z-50 rounded bg-emerald-500 px-3 py-2 text-ink-950 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Aller au contenu
      </a>
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className="lg:pl-[256px]">
        <Header onMenu={() => setOpen(true)} />
        <main id="main" className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
          <OfflineBanner />
          <Suspense key={loc.pathname} fallback={<Skeleton className="h-[60vh] w-full" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
