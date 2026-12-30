import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Visualizzatore3D } from "@/components/tre-d/Visualizzatore3D";
import { disposizioneCartone, prezzoCartone } from "@/lib/confezione";
import { configurazioneAttendibile } from "@/lib/pallet";
import { usePreferenza3D } from "@/lib/preferenze3d";
import { formatEuro } from "@/lib/format";
import { AnteprimaAR } from "./AnteprimaAR";
import { FotoProdotto3D } from "./FotoProdotto3D";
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
 * un'altra referenza. Usa solo foto caricate; il pallet resta uno schema logistico.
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
    setFallito(false);
    setRichiesto3D(false);
  }, [prodotto?.id]);

  if (!prodotto) return null;
  const pz = pezziCartone(prodotto);
  const palletOk = configurazioneAttendibile({ cartoniPerStrato: prodotto.cartoni_per_strato, strati: prodotto.strati });
  const altro = altri.find((a) => a.id === altroId && a.id !== prodotto.id) ?? null;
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
    throw new Error("Solo il pallet usa uno schema geometrico");
  };

  const nota = vista === "pallet" ? "Pallet completo. Schema logistico indicativo, non in scala: non è la foto del prodotto."
    : vista === "cartone" ? "Foto del singolo prodotto. I pezzi per cartone sono quelli registrati: non ricostruiamo una confezione inventata."
    : "Solo foto originali caricate sui singoli prodotti, senza confezioni generiche.";

  const etichetta = vista === "pallet" ? `Pallet completo di ${prodotto.nome}`
    : vista === "cartone" ? `Cartone aperto di ${prodotto.nome} con ${pz} pezzi`
    : vista === "confronto" ? `${prodotto.nome} affiancato a ${altro?.nome ?? ""}`
    : `Foto di ${prodotto.nome}`;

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
            ) : vista === "pallet" ? (
              mostra3D ? <Visualizzatore3D chiave={`${prodotto.id}-pallet`} crea={crea} etichetta={etichetta}
                onErrore={() => setFallito(true)} onSostituito={() => setFallito(true)} />
                : <div className="space-y-2 rounded-lg border border-border p-4">
                  <p className="text-sm tabular-nums">{prodotto.cartoni_per_strato} cartoni × {prodotto.strati} strati</p>
                  {preferenza === "richiesta" && !fallito && <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm" onClick={() => setRichiesto3D(true)}>Apri in 3D</button>}
                </div>
            ) : vista === "confronto" && altro ? (
              <div className="space-y-4">{[prodotto, altro].map((p) => <div key={p.id} className="space-y-2">
                <p className="text-sm font-semibold">{p.nome}</p>
                <FotoProdotto3D key={`${p.id}-${p.immagine_url}`} url={p.immagine_url} nome={p.nome} />
              </div>)}</div>
            ) : <FotoProdotto3D key={`${prodotto.id}-${prodotto.immagine_url}`} url={prodotto.immagine_url} nome={prodotto.nome} />}
            {!mancante && <p className="text-xs text-muted-foreground" data-testid="esplora-nota">{nota}</p>}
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
            {vista === "pezzo" && preferenza !== "off" && <AnteprimaAR key={prodotto.id} prodotto={prodotto} />}
            {mostraPrezzi && <p className="text-xs text-muted-foreground">Prezzi di listino, IVA esclusa: il cartone è il prezzo a pezzo per i pezzi del cartone.</p>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
