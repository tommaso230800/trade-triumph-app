import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { riconoscimentoVocale, type Riconoscimento } from "@/lib/dettatura";

export function Dettatura({ aggiungi }: { aggiungi: (testo: string) => void }) {
  const [ascolto, imposta] = useState(false);
  const corrente = useRef<Riconoscimento | null>(null);
  const Voce = riconoscimentoVocale();
  useEffect(() => () => {
    const v = corrente.current;
    corrente.current = null;
    v?.stop();
  }, []);
  if (!Voce) return null;
  function detta() {
    if (corrente.current) { corrente.current.stop(); return; }
    try {
      const v = new Voce();
      corrente.current = v;
      v.lang = "it-IT";
      v.interimResults = false;
      v.continuous = false;
      v.onresult = e => {
        if (corrente.current !== v) return;
        const testo = Array.from(e.results, r => r[0]?.transcript ?? "").join(" ").trim();
        if (testo) aggiungi(testo);
      };
      v.onend = () => { if (corrente.current === v) { corrente.current = null; imposta(false); } };
      v.onerror = () => {
        if (corrente.current === v) {
          corrente.current = null;
          imposta(false);
          toast.error("Dettatura non riuscita. Controlla il microfono o scrivi la nota.");
        }
      };
      v.start();
      imposta(true);
    } catch { corrente.current = null; imposta(false); toast.error("Dettatura non disponibile."); }
  }
  return <button type="button" className="ml-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary" aria-pressed={ascolto} onClick={detta}>
    {ascolto ? <><Square className="size-4" /> Termina</> : <><Mic className="size-4" /> Detta nota</>}
  </button>;
}
