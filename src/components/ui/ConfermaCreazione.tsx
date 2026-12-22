import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { SpuntaAnimata } from "./moments";
import { movimentoRidotto } from "@/lib/movimento";
import "./conferma-creazione.css";

function Sigillo() {
  const box = useRef<HTMLDivElement>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    const host = box.current;
    if (!host || movimentoRidotto() || !window.WebGL2RenderingContext) return;

    const canvas = document.createElement("canvas");
    let gl: WebGL2RenderingContext | null;
    try {
      gl = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return;
    }
    if (!gl) return;

    let chiuso = false;
    let dispose: (() => void) | undefined;
    const riduci = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ripiega = () => {
      if (chiuso) return;
      setPronto(false);
      pulisci();
    };
    function pulisci() {
      if (chiuso) return;
      chiuso = true;
      canvas.removeEventListener("webglcontextlost", ripiega);
      riduci.removeEventListener("change", ripiega);
      dispose?.();
      canvas.remove();
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
    canvas.addEventListener("webglcontextlost", ripiega);
    riduci.addEventListener("change", ripiega);
    host.appendChild(canvas);
    void import("./sigillo3d").then(({ animaSigillo }) => {
      if (chiuso) return;
      dispose = animaSigillo(canvas, gl, ripiega);
      setPronto(true);
    }).catch(ripiega);
    return pulisci;
  }, []);

  return (
    <div className="creazione-sigillo" aria-hidden>
      {!pronto && <SpuntaAnimata className="size-1/2" animata={!movimentoRidotto()} />}
      <div ref={box} className="absolute inset-0" />
    </div>
  );
}

type Props = {
  titolo: string;
  descrizione: ReactNode;
  icona?: ReactNode;
  extra?: ReactNode;
  tono?: "invio" | "errore" | "incerto";
  bloccaChiusura?: boolean;
  codice?: string;
  totale?: string;
  azioni: ReactNode;
  chiudi: () => void;
};

export function ConfermaCreazione({ titolo, descrizione, codice, totale, azioni, chiudi, tono, icona, extra, bloccaChiusura }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !bloccaChiusura) chiudi(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="creazione-sfondo" />
        <Dialog.Content className="creazione" data-tono={tono} onOpenAutoFocus={event => {
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}>
          <div className="creazione-corpo">
            {icona ? <div className="creazione-icona" aria-hidden>{icona}</div> : <Sigillo />}
            <Dialog.Title ref={heading} tabIndex={-1}>{titolo}</Dialog.Title>
            <Dialog.Description>
              {descrizione}
              {codice && <span className="block">{codice}</span>}
            </Dialog.Description>
            {extra}
            {totale && <p className="creazione-totale">{totale}</p>}
          </div>
          <div className="creazione-azioni">
            {azioni}
            {!bloccaChiusura && <Dialog.Close>Chiudi</Dialog.Close>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
