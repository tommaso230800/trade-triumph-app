import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import type { ControlloAnalytics, DatiAnalyticsPdf } from "@/lib/reportAnalytics/genera";
import { dispositivoTouch, puoCondividere, scaricaFile } from "@/lib/reportStatistiche/consegna";
import { messaggioErrore, registraErrore } from "@/lib/registroErrori";
import { PulsanteConsegna } from "@/components/report/PulsanteConsegna";

type Stato =
  | { fase: "lavoro"; testo: string; pct: number }
  | { fase: "fatto"; file: Blob; nome: string; pagine: number; completo: boolean; falliti: ControlloAnalytics[] }
  | { fase: "errore"; messaggio: string };

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Dati già calcolati dalla pagina (senza logo: lo legge la finestra). */
  prepara: () => Omit<DatiAnalyticsPdf, "azienda">;
  /** Azienda unica della selezione, per il logo in copertina e testata. */
  azienda: { id: string; nome: string; logo_url: string | null } | null;
}

/** Esportazione del PDF Analytics: stessa grafica e stessa consegna del report Statistiche. */
export function EsportaPdfAnalytics({ open, onOpenChange, prepara, azienda }: Props) {
  const [stato, setStato] = useState<Stato>({ fase: "lavoro", testo: "Preparazione", pct: 1 });
  const inCorso = useRef(false);

  const avvia = useCallback(async () => {
    if (inCorso.current) return;
    inCorso.current = true;
    setStato({ fase: "lavoro", testo: "Preparazione", pct: 5 });
    try {
      const dati = prepara();
      setStato({ fase: "lavoro", testo: "Font e loghi", pct: 25 });
      const [{ generaPdfAnalytics }, { caricaFont, logoAmg }, { verificaLogo }] = await Promise.all([
        import("@/lib/reportAnalytics/genera"),
        import("@/lib/reportStatistiche/risorse"),
        import("@/lib/reportStatistiche/esporta"),
      ]);
      const [font, amg, logo] = await Promise.all([
        caricaFont(), logoAmg(), azienda ? verificaLogo(azienda.id, azienda.logo_url) : Promise.resolve(null),
      ]);
      setStato({ fase: "lavoro", testo: "Impaginazione", pct: 55 });
      const esito = await generaPdfAnalytics({ ...dati, azienda: azienda ? { nome: azienda.nome, logo: logo?.immagine ?? null } : null }, { font, logoAmg: amg });
      const file = new Blob([esito.bytes as BlobPart], { type: "application/pdf" });
      setStato({ fase: "fatto", file, nome: esito.nomeFile, pagine: esito.pagine, completo: esito.completo, falliti: esito.controlli.filter((k) => !k.ok) });
      // Su iPhone il file si consegna con un tocco: un download che parte da solo
      // dopo un'attesa può essere bloccato da Safari.
      const touch = dispositivoTouch();
      if (!touch) scaricaFile(file, esito.nomeFile);
      if (!esito.completo) toast.warning("PDF creato con controlli non superati", { description: "Apri il dettaglio nella finestra." });
      else if (touch) toast.success("PDF pronto", { description: puoCondividere(file, esito.nomeFile) ? "Tocca Salva o condividi." : "Tocca Scarica PDF." });
      else toast.success("PDF scaricato", { description: esito.nomeFile });
    } catch (e) {
      registraErrore("analytics-pdf", messaggioErrore(e));
      setStato({ fase: "errore", messaggio: "Non sono riuscito a creare il PDF. Riprova; se succede ancora, il dettaglio è nella pagina Diagnostica del menu." });
    } finally {
      inCorso.current = false;
    }
  }, [prepara, azienda]);

  // Si genera all'apertura: non ci sono scelte da fare, il PDF segue i filtri della pagina.
  useEffect(() => { if (open) void avvia(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const lavoro = stato.fase === "lavoro";
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!lavoro) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Esporta PDF</DialogTitle>
          <DialogDescription className="pr-8">Stessi filtri e stessi numeri della pagina.</DialogDescription>
        </DialogHeader>

        {stato.fase === "lavoro" && (
          <div className="space-y-3 py-4" aria-live="polite">
            <p className="text-sm font-medium">{stato.testo}…</p>
            <Progress value={stato.pct} />
          </div>
        )}

        {stato.fase === "fatto" && (
          <div className="space-y-4">
            <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${stato.completo ? "border-success/30 bg-success/10" : "border-destructive/30 bg-destructive/5"}`}>
              {stato.completo ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
              <span className="min-w-0 break-words">
                <span className="block font-semibold">{stato.nome}</span>
                {stato.pagine} pagine · {stato.completo ? "tutti i controlli superati" : "alcuni controlli non sono superati: il PDF non è dichiarato completo"}
              </span>
            </div>
            {stato.falliti.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {stato.falliti.map((k) => <li key={k.nome}><span className="font-medium text-destructive">{k.nome}</span> — atteso {k.atteso}, ottenuto {k.ottenuto}</li>)}
              </ul>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>Chiudi</Button>
              <PulsanteConsegna file={stato.file} nome={stato.nome} />
            </div>
          </div>
        )}

        {stato.fase === "errore" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <span>{stato.messaggio}</span>
            </div>
            <div className="flex justify-end">
              <Button className="h-11 gap-2" onClick={() => void avvia()}><RotateCcw className="h-4 w-4" /> Riprova</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
