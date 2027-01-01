import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { impostaDatiImport, leggiDatiImport, type TipoImport } from "@/lib/datiImport";

/** Primo passo degli import una tantum: il file lo sceglie l'agente, i dati non sono dentro l'app. */
export function ScegliFileImport({ tipo, titolo, nomeFile }: { tipo: TipoImport; titolo: string; nomeFile: string }) {
  const campo = useRef<HTMLInputElement>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [leggo, setLeggo] = useState(false);

  const scegli = async (file?: File) => {
    if (!file) return;
    setErrore(null);
    setLeggo(true);
    try {
      impostaDatiImport(tipo, leggiDatiImport(await file.text(), tipo));
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "File non leggibile. Riprova.");
    } finally {
      setLeggo(false);
      if (campo.current) campo.current.value = "";
    }
  };

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
      <h2 className="text-base font-semibold">{titolo}</h2>
      <p className="text-sm text-muted-foreground">
        Per riservatezza clienti e importi non sono dentro l’app. Scegli il file «{nomeFile}»: resta su questo dispositivo e non viene inviato.
      </p>
      {errore && <p role="alert" className="text-sm font-medium text-destructive">{errore}</p>}
      <input
        ref={campo}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label={`File ${nomeFile}`}
        onChange={(e) => void scegli(e.target.files?.[0])}
      />
      <Button variant="outline" className="h-11 w-full sm:w-auto" disabled={leggo} onClick={() => campo.current?.click()}>
        <FileUp /> {leggo ? "Leggo il file…" : "Scegli il file"}
      </Button>
    </section>
  );
}
