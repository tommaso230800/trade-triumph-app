import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Torna alla vista precedente conservando filtri, ricerca e scorrimento
 * (history back). Se la pagina è stata aperta direttamente (link, notifica)
 * porta all'elenco indicato in `to`.
 */
export function BackLink({ to, label, className }: { to: string; label: string; className?: string }) {
  const navigate = useNavigate();
  const canGoBack = typeof window !== "undefined" && (window.history.state?.idx ?? 0) > 0;
  const cls = cn(
    "-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className
  );
  if (canGoBack) {
    return (
      <button type="button" className={cls} onClick={() => navigate(-1)}>
        <ChevronLeft className="h-4 w-4" />
        {label}
      </button>
    );
  }
  return (
    <Link to={to} className={cls}>
      <ChevronLeft className="h-4 w-4" />
      {label}
    </Link>
  );
}
