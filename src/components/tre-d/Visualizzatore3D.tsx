import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, RotateCcw, RotateCw, ScanEye, ZoomIn, ZoomOut, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Modello3D, Visualizzatore } from "./visualizzatore";

type Props = {
  /** Cambia quando il modello va ridisegnato (quantità, strato selezionato…). */
  chiave: string;
  /** Costruisce il modello; viene chiamata solo qui, dopo aver caricato Three. */
  crea: () => Promise<Modello3D>;
  etichetta: string;
  onSeleziona?: (strato: number | null) => void;
  /** WebGL assente, contesto perso o caricamento fallito: chi usa il componente mostra lo schema. */
  onErrore: () => void;
  /** Un altro visualizzatore è stato aperto: ne resta attivo uno solo. */
  onSostituito?: () => void;
};

// Un solo visualizzatore attivo in tutta l'app.
let chiudiAttivo: (() => void) | null = null;

/**
 * Visualizzatore 3D comune: rotazione e zoom con dito o mouse, e gli stessi
 * comandi come pulsanti (tastiera e lettori di schermo). Carica Three solo ora.
 */
export function Visualizzatore3D({ chiave, crea, etichetta, onSeleziona, onErrore, onSostituito }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const contenitore = useRef<HTMLDivElement>(null);
  const pronto = useRef<Promise<Visualizzatore | null>>(Promise.resolve(null));
  const vis = useRef<Visualizzatore | null>(null);
  const rif = useRef({ crea, onSeleziona, onErrore, onSostituito });
  rif.current = { crea, onSeleziona, onErrore, onSostituito };
  const [caricato, setCaricato] = useState(false);
  const [pieno, setPieno] = useState(false);
  const [grande, setGrande] = useState(false);

  useEffect(() => {
    let vivo = true;
    let osservatore: ResizeObserver | undefined;
    const el = canvas.current!;
    const sostituito = () => rif.current.onSostituito?.();
    chiudiAttivo?.();
    chiudiAttivo = sostituito;
    pronto.current = import("./visualizzatore")
      .then((m) => {
        if (!vivo) return null;
        const v = m.creaVisualizzatore(el, (s) => rif.current.onSeleziona?.(s), () => rif.current.onErrore());
        vis.current = v;
        osservatore = new ResizeObserver(() => v.ridimensiona());
        osservatore.observe(el);
        return v;
      })
      .catch(() => {
        if (vivo) rif.current.onErrore();
        return null;
      });
    return () => {
      vivo = false;
      if (chiudiAttivo === sostituito) chiudiAttivo = null;
      osservatore?.disconnect();
      vis.current?.dispose();
      vis.current = null;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    Promise.all([pronto.current, rif.current.crea(), import("./visualizzatore")])
      .then(([v, modello, m]) => {
        if (vivo && v && vis.current === v) {
          v.imposta(modello);
          setCaricato(true);
        } else m.libera(modello.oggetto);
      })
      .catch(() => { if (vivo) rif.current.onErrore(); });
    return () => { vivo = false; };
  }, [chiave]);

  useEffect(() => {
    const cambia = () => setPieno(document.fullscreenElement === contenitore.current);
    document.addEventListener("fullscreenchange", cambia);
    return () => document.removeEventListener("fullscreenchange", cambia);
  }, []);

  const schermoIntero = () => {
    const el = contenitore.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    // iPhone non consente lo schermo intero a una pagina: il riquadro si ingrandisce sul posto.
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => setGrande((g) => !g));
    else setGrande((g) => !g);
  };
  const espanso = pieno || grande;

  const comando = "flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div ref={contenitore} className={cn("flex min-w-0 flex-col gap-2 bg-card", pieno && "h-full p-4")}>
      <div className={cn("relative w-full overflow-hidden rounded-lg border border-border bg-muted/40", pieno ? "min-h-0 flex-1" : grande ? "h-[70dvh]" : "h-56")}>
        <canvas ref={canvas} role="img" aria-label={etichetta} className="block h-full w-full touch-none" />
        {!caricato && <p className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">Carico il modello…</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Comandi del modello">
        <button type="button" className={comando} aria-label="Ruota a sinistra" title="Ruota a sinistra" onClick={() => vis.current?.ruota(-30)}><RotateCcw className="h-4 w-4" /></button>
        <button type="button" className={comando} aria-label="Ruota a destra" title="Ruota a destra" onClick={() => vis.current?.ruota(30)}><RotateCw className="h-4 w-4" /></button>
        <button type="button" className={comando} aria-label="Avvicina" title="Avvicina" onClick={() => vis.current?.zoom(0.8)}><ZoomIn className="h-4 w-4" /></button>
        <button type="button" className={comando} aria-label="Allontana" title="Allontana" onClick={() => vis.current?.zoom(1.25)}><ZoomOut className="h-4 w-4" /></button>
        <button type="button" className={cn(comando, "w-auto gap-1 px-3 text-xs font-semibold")} onClick={() => vis.current?.dallAlto()}><ScanEye className="h-4 w-4" />Dall’alto</button>
        <button type="button" className={cn(comando, "w-auto gap-1 px-3 text-xs font-semibold")} onClick={() => vis.current?.ripristina()}><Undo2 className="h-4 w-4" />Ripristina</button>
        <button type="button" className={cn(comando, "ml-auto w-auto gap-1 px-3 text-xs font-semibold")} aria-pressed={espanso} onClick={schermoIntero}>
          {espanso ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}{espanso ? "Vista normale" : "Ingrandisci"}
        </button>
      </div>
    </div>
  );
}
