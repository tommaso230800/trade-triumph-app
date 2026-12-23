import { MainLayout } from "@/components/layout/MainLayout";
import { useErrorLog, useBackendHealth } from "@/hooks/useDiagnostica";
import { useCanOperate } from "@/hooks/useUserRole";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Activity, AlertCircle, CheckCircle2, ShieldOff, Database } from "lucide-react";
import { format } from "date-fns";
import { NotificationDiagnostics } from "@/components/notifiche/NotificationDiagnostics";
import { FusioniClientiPanel } from "@/components/clienti/FusioniClientiPanel";
import { Skeleton } from "@/components/ui/skeleton";
import { raggruppaErrori } from "@/lib/registroErrori";

// Etichette leggibili delle fonti registrate.
const FONTI: Record<string, string> = {
  schermata: "Schermata",
  errore_js: "Codice",
  promise: "Codice",
  caricamento: "Caricamento dati",
  salvataggio: "Salvataggio",
};

export default function Diagnostica() {
  const { allowed: isAdmin, isLoading: accessLoading } = useCanOperate();
  const { data: health } = useBackendHealth();
  const { data: errors = [], isLoading, isError, refetch, isPending } = useErrorLog();
  const gruppi = raggruppaErrori(errors as Array<{ id: string; source: string | null; message: string; created_at: string; route: string | null; level: string }>);

  if (!isAdmin && !accessLoading) {
    return (
      <MainLayout>
        <Card className="p-6 text-center">
          <ShieldOff className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <h2 className="text-base font-semibold">Accesso riservato ai membri dell’agenzia</h2>
        </Card>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <header className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Diagnostica
          </h1>
          <p className="text-sm text-muted-foreground">Controlla la connessione al CRM e gli ultimi errori.</p>
        </header>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Backend</span>
              {!health ? <Loader2 className="size-5 animate-spin" /> : health.ok ? <CheckCircle2 className="h-5 w-5 text-success" /> : <AlertCircle className="h-5 w-5 text-destructive" />}
            </div>
            <p className="text-xl font-bold tracking-tight tabular-nums break-words">{!health ? "Verifica…" : health.ok ? "Online" : "Errore"}</p>
            <p className="text-xs text-muted-foreground">Latenza · {health ? health.latency + " ms" : "N/D"}</p>
          </Card>
          <Card className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Errori registrati</span>
              <AlertCircle className="h-5 w-5 text-warning" />
            </div>
            <p className="text-xl font-bold tracking-tight tabular-nums break-words">{isError || isPending ? "N/D" : errors.length}</p>
            <p className="text-xs text-muted-foreground">Ultimi 100</p>
          </Card>
          <Card className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-muted-foreground">Database</span>
              <Database className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-xl font-bold tracking-tight tabular-nums break-words">{health?.ok ? "Raggiungibile" : "N/D"}</p>
            <p className="text-xs text-muted-foreground">Lettura del profilo</p>
          </Card>
        </div>

        <FusioniClientiPanel />

        <NotificationDiagnostics />

        <Card>
          <div className="p-4 border-b border-border">
            <h2 className="font-bold text-base">Ultimi errori</h2>
          </div>
          {isError ? (
            <div className="p-4 text-sm" role="alert">Registro non disponibile.
              <button type="button" className="ml-2 min-h-11 font-semibold underline" onClick={() => refetch()}>Riprova</button>
            </div>
          ) : isLoading || isPending ? (
            <div className="space-y-3 p-4" aria-busy="true" aria-label="Caricamento errori">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : gruppi.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">Nessun errore registrato</div>
          ) : (
            <div className="divide-y divide-border">
              {gruppi.map((e) => (
                <div key={e.id} className="p-4 text-sm">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    {e.source && <Badge variant="outline">{FONTI[e.source] ?? e.source}</Badge>}
                    {e.volte > 1 && <span className="text-xs font-semibold tabular-nums text-muted-foreground">{e.volte} volte</span>}
                    <span className="ml-auto text-xs tabular-nums text-muted-foreground">{e.volte > 1 ? "ultima " : ""}{format(new Date(e.created_at), "dd/MM HH:mm")}</span>
                  </div>
                  <p className="break-all font-mono text-xs">{e.message}</p>
                  {e.route && <p className="text-xs text-muted-foreground">Pagina: {e.route}</p>}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </MainLayout>
  );
}
