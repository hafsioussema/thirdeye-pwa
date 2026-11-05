"use client";

import * as React from "react";
import { Wifi, WifiOff, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** navigator.onLine as a React store: read on the client, "online" on the server (no banner in the HTML). */
function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function OfflineBanner() {
  const isOnline = React.useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [justReconnected, setJustReconnected] = React.useState<boolean>(false);
  const [isDismissed, setIsDismissed] = React.useState<boolean>(false);

  React.useEffect(() => {
    const handleOnline = () => {
      setJustReconnected(true);
      setIsDismissed(false);
      // Auto-hide the "Reconnected" confirmation after 4 seconds
      const timer = setTimeout(() => {
        setJustReconnected(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setJustReconnected(false);
      setIsDismissed(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline && !justReconnected) {
    return null;
  }

  if (isDismissed) {
    return null;
  }

  return (
    <aside
      aria-label="État de la connexion réseau"
      role="status"
      className={`w-full border-b px-4 py-2.5 text-xs sm:text-sm font-medium transition-all duration-300 animate-in fade-in slide-in-from-top-2 ${
        justReconnected
          ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
          : "bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-200"
      }`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {justReconnected ? (
            <div className="p-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Wifi className="size-4 animate-bounce" />
            </div>
          ) : (
            <div className="p-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
              <WifiOff className="size-4 animate-pulse" />
            </div>
          )}

          <div className="truncate">
            {justReconnected ? (
              <span>
                <strong className="font-semibold">Connexion rétablie !</strong> Vos données sont désormais synchronisées en direct avec le serveur.
              </span>
            ) : (
              <span>
                <strong className="font-semibold">Mode hors-ligne actif :</strong> Vous naviguez actuellement sur le cache local (IndexedDB). Les offres et profils chargés restent consultables.
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!justReconnected && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.location.reload()}
              className="h-7 px-2.5 text-xs border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-inherit gap-1"
            >
              <RefreshCw className="size-3" />
              <span className="hidden sm:inline">Réessayer</span>
            </Button>
          )}

          <button
            onClick={() => setIsDismissed(true)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 transition-colors text-inherit opacity-70 hover:opacity-100"
            aria-label="Fermer l'avertissement"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
