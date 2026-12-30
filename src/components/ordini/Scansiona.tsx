import { useEffect, useRef, useState } from "react";
import { ScanBarcode } from "lucide-react";

export function Scansiona({ onLeggi }: { onLeggi: (codice: string) => void }) {
  const [messaggio, aggiorna] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [attivo, imposta] = useState(false);
  const seq = useRef(0);
  useEffect(() => () => { seq.current++; }, []);
  async function cerca(file: File) {
    const id = ++seq.current;
    imposta(true);
    aggiorna("Lettura sul dispositivo…");
    try {
      const codice = await (await import("@/lib/lettoreEan")).leggiCodice(file);
      if (id !== seq.current) return;
      if (codice) {
        onLeggi(codice);
        aggiorna("Verifica il codice con quello in catalogo.");
      } else aggiorna("Riprova con le barre verticali o digita il codice.");
    } catch { if (id === seq.current) aggiorna("Foto non leggibile. Digita il codice."); }
    finally { if (id === seq.current) imposta(false); }
  }
  return <div className="flex flex-wrap items-center gap-x-3 text-xs">
    <input hidden ref={input} type="file" accept="image/*" capture="environment" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) void cerca(file);
    }} />
    <button disabled={attivo} type="button" className="flex min-h-11 items-center gap-2 text-sm font-medium text-primary" onClick={() => input.current?.click()}>
      <ScanBarcode className="size-5" /> Leggi EAN
    </button>
    <span role="status" className="text-order-muted">{messaggio || "Fotografa un codice alla volta"}</span>
  </div>;
}
