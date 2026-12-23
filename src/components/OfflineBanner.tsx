import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * Discreet banner that appears only when the device goes offline.
 * Cached data keeps working — banner just informs the user.
 */
export function OfflineBanner() {
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div role="status" className="sticky top-0 z-[100] pt-[max(0.5rem,env(safe-area-inset-top))] bg-warning/95 text-warning-foreground text-xs sm:text-sm pb-2 px-3 text-center font-medium shadow-card backdrop-blur flex items-center justify-center gap-2">
      <WifiOff className="size-4 shrink-0" />
      Sei offline. I dati disponibili possono essere incompleti.
    </div>
  );
}
