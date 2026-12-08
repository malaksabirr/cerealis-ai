import { useEffect, useState } from "react";
import { LAST_SYNC_KEY } from "../api/client";

/** État réseau + horodatage de la dernière synchronisation réussie avec l'API. */
export function useNetwork() {
  const [online, setOnline] = useState<boolean>(typeof navigator === "undefined" ? true : navigator.onLine);
  const [lastSync, setLastSync] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_SYNC_KEY);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    const sync = () => {
      try {
        setLastSync(localStorage.getItem(LAST_SYNC_KEY));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener("cerealis:sync", sync);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener("cerealis:sync", sync);
    };
  }, []);
  return { online, lastSync };
}
