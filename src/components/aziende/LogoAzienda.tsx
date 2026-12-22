import { aziendaColorValue, readableTextColor, useAziendaColorMap } from "@/lib/aziendaColor";
import { getIniziali } from "@/components/ordini/ordiniShared";
import { cn } from "@/lib/utils";

const MISURE = { xs: "h-6 w-6 rounded-md p-0.5 text-[10px]", sm: "h-9 w-9 rounded-lg p-1 text-xs", md: "h-12 w-12 rounded-lg p-1.5 text-sm", lg: "h-14 w-14 rounded-xl p-2 text-base" } as const;

/**
 * Logo ufficiale dell'azienda in un riquadro bianco di misura fissa: l'immagine
 * resta nelle sue proporzioni (object-contain), senza tagli né deformazioni,
 * così loghi larghi (es. C&C) e quadrati hanno lo stesso peso visivo.
 * Senza logo: iniziali sul colore dell'azienda (mai un'immagine inventata).
 */
export function LogoAzienda({ nome, logo, aziendaId, misura = "sm", className }: { nome?: string | null; logo?: string | null; aziendaId?: string | null; misura?: keyof typeof MISURE; className?: string }) {
  const mappa = useAziendaColorMap();
  const colore = aziendaColorValue(aziendaId, mappa);
  if (logo) {
    return (
      <span className={cn("flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-black/5", MISURE[misura], className)}>
        <img src={logo} alt={nome ? `Logo ${nome}` : ""} loading="lazy" className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center font-bold", MISURE[misura], className)} style={{ backgroundColor: colore, color: readableTextColor(colore) }}>
      {getIniziali(nome)}
    </span>
  );
}
