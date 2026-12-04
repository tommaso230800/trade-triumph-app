import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAgenteEmailAbilitato, useStatoAgente } from "@/hooks/useAgenteEmail";

/** Voce di Impostazioni visibile solo al profilo di Tommaso. */
export function AgenteEmailCard() {
  const { titolare, abilitato } = useAgenteEmailAbilitato();
  const stato = useStatoAgente(abilitato);
  if (!titolare) return null;
  const s = stato.data;
  const caselleAttive = s?.caselle.filter((c) => c.attiva).length ?? 0;
  const riassunto = !abilitato
    ? "Servizio non configurato in questa versione"
    : stato.isError
      ? "Servizio non raggiungibile"
      : !s
        ? "Controllo in corso…"
        : !s.collegato
          ? "Da collegare al CRM"
          : `${caselleAttive} di ${s.caselle.length} caselle attive · ${s.in_pausa ? "in pausa" : s.modalita_prova ? "modalità prova" : "in funzione"}`;
  return (
    <Card className="shadow-card">
      <CardHeader className="p-4 pb-4 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Mail className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <CardTitle>Agente email</CardTitle>
            <CardDescription>{riassunto}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {!!s?.conteggi.da_verificare && <StatusBadge tone="warning" label={`${s.conteggi.da_verificare} da verificare`} />}
        <Button asChild variant="outline" className="h-11 w-full justify-start gap-2 sm:h-12">
          <Link to="/impostazioni/agente-email">Apri Agente email</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
