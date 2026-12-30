import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import { confezioneProdotto, NOME_CONFEZIONE } from "@/lib/confezione";
import type { ProdottoEsplora } from "./EsploraProdotto";

export function AnteprimaAR({ prodotto }: { prodotto: ProdottoEsplora }) {
  const { tipo } = confezioneProdotto(prodotto);
  const [url, setUrl] = useState("");
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState(false);
  const attivo = useRef(false);
  useEffect(() => {
    attivo.current = true;
    return () => { attivo.current = false; if (url) URL.revokeObjectURL(url); };
  }, [url]);
  const supportato = typeof document !== "undefined" && document.createElement("a").relList.supports?.("ar");
  if (tipo === "generico" || !supportato) return null;
  async function prepara() {
    setAttesa(true);
    setErrore(false);
    try {
      const [{ USDZExporter }, { modelloPerAR }, { libera }] = await Promise.all([
        import("three/examples/jsm/exporters/USDZExporter.js"),
        import("@/components/tre-d/scenaProdotto"),
        import("@/components/tre-d/visualizzatore"),
      ]);
      const modello = modelloPerAR(tipo);
      try {
        const bytes = await new USDZExporter().parseAsync(modello);
        if (attivo.current) setUrl(URL.createObjectURL(new Blob([bytes], { type: "model/vnd.usdz+zip" })));
      } finally { libera(modello); }
    } catch { if (attivo.current) setErrore(true); }
    finally { if (attivo.current) setAttesa(false); }
  }
  return <div className="space-y-1 border-t pt-2">
    {url ? <a rel="ar" href={url} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary">
      <img alt="" className="size-5" src="/favicon.png" /> Apri in realtà aumentata
    </a> : <button type="button" className="flex min-h-11 items-center gap-2 text-sm font-medium text-primary" disabled={attesa} onClick={prepara}>
      <Box className="size-4" /> {attesa ? "Preparo il modello…" : "Prepara anteprima AR"}
    </button>}
    <p className="text-xs text-muted-foreground">{NOME_CONFEZIONE[tipo]} · Modello illustrativo senza etichetta, non in scala.</p>
    {errore && <p role="alert" className="text-xs">Anteprima non disponibile. Riprova o usa la foto.</p>}
  </div>;
}
