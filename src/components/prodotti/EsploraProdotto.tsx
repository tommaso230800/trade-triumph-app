import { useEffect, useState } from "react";
import { AlertTriangle, Package } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Visualizzatore3D } from "@/components/tre-d/Visualizzatore3D";
import { NOME_CONFEZIONE, confezioneProdotto, disposizioneCartone, prezzoCartone } from "@/lib/confezione";
import { configurazioneAttendibile } from "@/lib/pallet";
import { usePreferenza3D, webglDisponibile } from "@/lib/preferenze3d";
import { formatEuro } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ProdottoEsplora = {
  id: string;
  nome: string;
  codice?: string | null;
  formato?: string | null;
  immagine_url?: string | null;
  pezzi_per_cartone?: number | null;
  cartoni_per_strato?: number | null;
  strati?: number | null;
  prezzo_listino?: number | null;
};

type Vista = "pezzo" | "cartone" | "pallet" | "confronto";
const VISTE: { id: Vista; nome: string }[] = [
  { id: "pezzo", nome: "Pezzo" },
  { id: "cartone", nome: "Cartone" },
  { id: "pallet", nome: "Pallet" },
  { id: "confronto", nome: "Confronta" },
];

const nf = (n: number) => n.toLocaleString("it-IT");
const euro = (n: number | null | undefined) => (Number(n) > 0 ? formatEuro(Number(n)) : "N/D");
const pezziCartone = (p: ProdottoEsplora) => (disposizioneCartone(p.pezzi_per_cartone) ? Number(p.pezzi_per_cartone) : null);

function Dato({ nome, valore, testid }: { nome: string; valore: string; testid?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs text-muted-foreground">{nome}</dt>
      <dd className="text-right text-sm font-semibold tabular-nums" data-testid={testid}>{valore}</dd>
    </div>
  );
}

function Scheda({ p, mostraPrezzi }: { p: ProdottoEsplora; mostraPrezzi: boolean }) {
  const pz = pezziCartone(p);
  const pallet = configurazioneAttendibile({ cartoniPerStrato: p.cartoni_per_strato, strati: p.strati });
  const perPallet = pallet ? Number(p.cartoni_per_strato) * Number(p.strati) : null;
  return (
    <dl className="space-y-2">
      <Dato nome="Formato" valore={p.formato?.trim() || "N/D"} />
      <Dato nome="Pezzi per cartone" valore={pz ? nf(pz) : "N/D"} testid="esplora-pezzi-cartone" />
      <Dato nome="Cartoni per pallet" valore={perPallet ? `${nf(perPallet)} (${p.cartoni_per_strato} × ${p.strati} strati)` : "N/D"} testid="esplora-cartoni-pallet" />
      <Dato nome="Pezzi per pallet" valore={perPallet && pz ? nf(perPallet * pz) : "N/D"} />
      {mostraPrezzi && <Dato nome="Prezzo a pezzo" valore={euro(p.prezzo_listino)} testid="esplora-prezzo-pezzo" />}
      {mostraPrezzi && <Dato nome="Prezzo a cartone" valore={euro(prezzoCartone(p.prezzo_listino, p.pezzi_per_cartone))} testid="esplora-prezzo-cartone" />}
    </dl>
  );
}

/**
 * "Esplora" di un prodotto: pezzo, cartone aperto, pallet completo e confronto con
 * un'altra referenza. I modelli sono illustrativi; la foto, se c'è, resta una foto.
 */
export function EsploraProdotto({ prodotto, altri = [], onClose, mostraPrezzi = true }: {
  prodotto: ProdottoEsplora | null;
  /** Referenze tra cui scegliere il confronto. */
  altri?: ProdottoEsplora[];
  onClose: () => void;
  mostraPrezzi?: boolean;
}) {
  const preferenza = usePreferenza3D();
  const [vista, setVista] = useState<Vista>("pezzo");
  const [altroId, setAltroId] = useState("");
  const [richiesto3D, setRichiesto3D] = useState(false);
  const [fallito, setFallito] = useState(false);

  useEffect(() => {
    setVista("pezzo");
    setAltroId("");
  }, [prodotto?.id]);

  if (!prodotto) return null;
  const { tipo, daNome } = confezioneProdotto(prodotto);
  const pz = pezziCartone(prodotto);
  const palletOk = configurazioneAttendibile({ cartoniPerStrato: prodotto.cartoni_per_strato, strati: prodotto.strati });
  const altro = altri.find((a) => a.id === altroId && a.id !== prodotto.id) ?? null;
  const tipoAltro = altro ? confezioneProdotto(altro).tipo : null;
  const mostra3D = !fallito && preferenza !== "off" && (preferenza === "auto" || richiesto3D);

  const mancante = vista === "cartone" && !pz ? "Dato da completare: pezzi per cartone nella scheda del prodotto."
    : vista === "pallet" && !palletOk ? "Dato da completare: cartoni per strato e strati nella scheda del prodotto."
    : vista === "confronto" && !altro ? "Scegli la seconda referenza da affiancare."
    : null;

  const crea = async () => {
    if (vista === "pallet") {
      const cps = Number(prodotto.cartoni_per_strato);
      const strati = Number(prodotto.strati);
      return (await import("@/components/tre-d/scenaPallet")).creaPallet({
        cartoniPerStrato: cps, strati, selezionato: null,
        riempimento: Array.from({ length: strati }, () => ({ venduti: cps, omaggio: 0, vuoti: 0 })),
      });
    }
    const m = await import("@/components/tre-d/scenaProdotto");
    if (vista === "cartone") return m.creaCartoneAperto(tipo, pz!)!;
    if (vista === "confronto") return m.creaConfronto(tipo, tipoAltro!);
    return m.creaPezzo(tipo);
  };

  const nota = vista === "pallet" ? "Pallet completo. Schema indicativo, non in scala: le misure dei cartoni non sono registrate."
    : vista === "cartone" ? `Il numero di pezzi è quello registrato; la disposizione nel cartone è indicativa.`
    : vista === "confronto" ? "Stessa altezza per entrambi: le misure reali non sono registrate, quindi non è una scala comune."
    : tipo === "generico" ? "Schema generico: il formato non indica il tipo di confezione."
    : daNome ? `Modello illustrativo di ${NOME_CONFEZIONE[tipo]}, scelto dal nome del prodotto perché il formato non è compilato: non riproduce la confezione reale.`
    : `Modello illustrativo di ${NOME_CONFEZIONE[tipo]}: non riproduce la confezione reale.`;

  const etichetta = vista === "pallet" ? `Pallet completo di ${prodotto.nome}`
    : vista === "cartone" ? `Cartone aperto di ${prodotto.nome} con ${pz} pezzi`
    : vista === "confronto" ? `${prodotto.nome} affiancato a ${altro?.nome ?? ""}`
    : `Modello illustrativo di ${prodotto.nome}`;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{prodotto.nome}</DialogTitle>
          <DialogDescription>{[prodotto.codice, prodotto.formato?.trim() || "Formato N/D"].filter(Boolean).join(" · ")}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Cosa vedere">
          {VISTE.map((v) => (
            <button key={v.id} type="button" aria-pressed={vista === v.id} onClick={() => setVista(v.id)}
              className={cn("min-h-11 rounded-lg px-1 text-sm font-semibold transition-colors", vista === v.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {v.nome}
            </button>
          ))}
        </div>

        {vista === "confronto" && (
          <SearchableSelect
            options={altri.filter((a) => a.id !== prodotto.id).map((a) => ({ value: a.id, label: a.nome, detail: [a.codice, a.formato].filter(Boolean).join(" · ") || undefined }))}
            value={altroId}
            onValueChange={setAltroId}
            placeholder="Scegli la referenza da affiancare"
            searchPlaceholder="Cerca prodotto…"
            emptyMessage="Nessun prodotto trovato"
          />
        )}

        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2">
            {mancante ? (
              <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm" data-testid="esplora-mancante">
                {vista !== "confronto" && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}<span>{mancante}</span>
              </p>
            ) : mostra3D ? (
              <Visualizzatore3D
                chiave={`${prodotto.id}-${vista}-${altro?.id ?? ""}`}
                crea={crea}
                etichetta={etichetta}
                onErrore={() => setFallito(true)}
                onSostituito={() => setRichiesto3D(false)}
              />
            ) : (
              <div className="space-y-2">
                {vista === "cartone" && pz ? (
                  <div className="rounded-lg border border-border bg-muted/40 p-3" role="img" aria-label={`Cartone con ${pz} pezzi`} data-testid="esplora-schema-cartone">
                    {pz <= 240 ? (
                      <div className="flex flex-wrap gap-1">{Array.from({ length: pz }, (_, i) => <span key={i} className="h-3 w-3 rounded-full bg-warning/70" />)}</div>
                    ) : <p className="text-sm tabular-nums">{nf(pz)} pezzi</p>}
                  </div>
                ) : !(vista === "pezzo" && prodotto.immagine_url) && (
                  <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground"><Package className="h-8 w-8" aria-hidden /></div>
                )}
                {fallito ? <p className="text-xs text-muted-foreground">Modello 3D non disponibile su questo dispositivo: i dati a fianco sono gli stessi.</p>
                  : preferenza !== "off" && (
                    <button type="button" onClick={() => (webglDisponibile() ? setRichiesto3D(true) : setFallito(true))}
                      className="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted">Apri in 3D</button>
                  )}
              </div>
            )}
            {!mancante && <p className="text-xs text-muted-foreground" data-testid="esplora-nota">{nota}</p>}
            {vista === "pezzo" && prodotto.immagine_url && (
              <figure className="space-y-1">
                <img src={prodotto.immagine_url} alt={`Foto di ${prodotto.nome}`} loading="lazy" className="max-h-64 w-full rounded-lg border border-border bg-card object-contain" />
                <figcaption className="text-xs text-muted-foreground">Foto del prodotto</figcaption>
              </figure>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            {vista === "confronto" && altro ? (
              <div className="grid grid-cols-2 gap-4">
                {[prodotto, altro].map((p, i) => (
                  <div key={p.id} className="min-w-0 space-y-2" data-testid={`esplora-confronto-${i}`}>
                    <p className="line-clamp-3 break-words text-sm font-semibold">{i === 0 ? "A sinistra" : "A destra"} · {p.nome}</p>
                    <Scheda p={p} mostraPrezzi={mostraPrezzi} />
                  </div>
                ))}
              </div>
            ) : <Scheda p={prodotto} mostraPrezzi={mostraPrezzi} />}
            {mostraPrezzi && <p className="text-xs text-muted-foreground">Prezzi di listino, IVA esclusa: il cartone è il prezzo a pezzo per i pezzi del cartone.</p>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
