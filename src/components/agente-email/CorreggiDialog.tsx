import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { useProdotti } from "@/hooks/useProdotti";
import { useAzioneAgente } from "@/hooks/useAgenteEmail";
import { CATEGORIA_EMAIL, NON_PRODOTTO, quando, type VoceCoda } from "@/lib/agenteEmail";
import { cn } from "@/lib/utils";

const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const NESSUNO = "nessuno";

/**
 * Correzione di un'email elaborata: classificazione, mandante, grossista,
 * ordine collegato. La correzione resta sul messaggio e vale anche per le
 * rielaborazioni successive.
 */
export function CorreggiDialog({ voce, onClose }: { voce: VoceCoda | null; onClose: () => void }) {
  const aziende = useAziende();
  const clienti = useClienti();
  const [categoria, setCategoria] = useState<string>("");
  const [mandante, setMandante] = useState<string>("");
  const [cliente, setCliente] = useState<string>("");
  const [ordine, setOrdine] = useState<string>("");
  const [prodotti, setProdotti] = useState<Record<string, string>>({});
  const mandanteId = mandante || voce?.mandante?.id || undefined;
  const catalogo = useProdotti(mandanteId);
  const correggi = useAzioneAgente((v: { id: string }) => `/messaggi/${v.id}/correggi`, "Correzione salvata: l'email viene rielaborata");

  if (!voce) return null;
  const puo = (k: string) => voce.correggibile.includes(k) || voce.tipo === "messaggio";
  const salva = () => {
    const corpo: Record<string, unknown> = { id: voce.messaggio_id };
    if (categoria) corpo.categoria = categoria;
    if (mandante) corpo.mandante_id = mandante;
    if (cliente) corpo.cliente_id = cliente;
    if (ordine) corpo.ordine_id = ordine === NESSUNO ? null : ordine;
    if (Object.keys(prodotti).length) {
      corpo.prodotti = prodotti;
      corpo.originali = (voce.abbinare ?? []).filter((r) => prodotti[r.testo]).map((r) => ({ testo: r.testo, originale: r.originale }));
    }
    correggi.mutate(corpo, { onSuccess: onClose });
  };
  const abbinare = voce.abbinare ?? [];
  const opzioniProdotto = (r: NonNullable<VoceCoda["abbinare"]>[number]) => {
    const suggeriti = new Set(r.candidati.map((c) => c.id));
    const tutti = (catalogo.data ?? []).map((p) => ({ value: p.id, label: suggeriti.has(p.id) ? `${p.nome} — suggerito` : p.nome, searchTerms: [p.codice ?? ""] }));
    // "Non è un prodotto" (bancale, contrassegno, spese): la riga si salta, l'ordine si abbina lo stesso.
    const voce = { value: NON_PRODOTTO, label: "Non è un prodotto (bancale, spese, contrassegno)", searchTerms: ["bancale", "pallet", "contrassegno", "spese", "trasporto"] };
    const prodotti = [...tutti.filter((o) => suggeriti.has(o.value)), ...tutti.filter((o) => !suggeriti.has(o.value))];
    return r.non_prodotto_suggerito ? [voce, ...prodotti] : [...prodotti, voce];
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Correggi</DialogTitle>
          <DialogDescription className="break-words">
            {voce.oggetto ?? "(senza oggetto)"} · {voce.mittente ?? "mittente sconosciuto"} · {quando(voce.ricevuta)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {voce.da_verificare && <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">{voce.da_verificare}</p>}
          {abbinare.length > 0 && (
            <div className="space-y-2">
              <Label>Prodotti da abbinare</Label>
              {!mandanteId ? (
                <p className="text-sm text-muted-foreground">Scegli prima la mandante: i prodotti si cercano nel suo catalogo.</p>
              ) : (
                <>
                  {abbinare.map((r) => {
                    const nonProdotto = prodotti[r.testo] === NON_PRODOTTO;
                    return (
                      <div key={r.testo} className="space-y-2 rounded-lg border p-3">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 break-words text-sm font-medium">{r.originale}</p>
                          {(r.quantita || r.importo) && <span className="shrink-0 text-right text-sm tabular-nums">{[r.quantita, r.importo].filter(Boolean).join(" · ")}</span>}
                        </div>
                        <p className="break-words text-xs text-muted-foreground">{r.motivo}</p>
                        <SearchableSelect
                          value={prodotti[r.testo] ?? ""}
                          onValueChange={(id) => setProdotti((x) => ({ ...x, [r.testo]: id }))}
                          placeholder={catalogo.isLoading ? "Carico il catalogo…" : "Scegli il prodotto"}
                          options={opzioniProdotto(r)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-pressed={nonProdotto}
                          className={cn("h-11 w-full arioso:rounded-full", nonProdotto && "border-primary bg-primary/5")}
                          onClick={() => setProdotti((x) => {
                            const y = { ...x };
                            if (nonProdotto) delete y[r.testo];
                            else y[r.testo] = NON_PRODOTTO;
                            return y;
                          })}
                        >
                          {nonProdotto ? "Segnata: non è un prodotto" : "Non è un prodotto"}
                        </Button>
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted-foreground">Il bot ricorda la scelta: le prossime mail di questa mandante con la stessa scritta si abbinano da sole. Le voci «non è un prodotto» si saltano e l'ordine si abbina lo stesso.</p>
                </>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label>Classificazione</Label>
            <Select value={categoria} onValueChange={setCategoria}>
              <SelectTrigger className="h-11"><SelectValue placeholder={`Attuale: ${CATEGORIA_EMAIL[voce.categoria ?? ""] ?? "N/D"}`} /></SelectTrigger>
              <SelectContent>
                {Object.entries(CATEGORIA_EMAIL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {(puo("mandante") || voce.tipo !== "conferma") && (
            <div className="space-y-2">
              <Label>Mandante</Label>
              <SearchableSelect
                value={mandante}
                onValueChange={setMandante}
                placeholder={voce.mandante?.nome ? `Attuale: ${voce.mandante.nome}` : "Scegli la mandante"}
                options={(aziende.data ?? []).map((a) => ({ value: a.id, label: a.nome }))}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label>Grossista / cliente</Label>
            <SearchableSelect
              value={cliente}
              onValueChange={setCliente}
              placeholder={voce.grossista?.nome ? `Attuale: ${voce.grossista.nome}` : "Scegli il cliente"}
              options={(clienti.data ?? []).map((c) => ({ value: c.id, label: c.nome, searchTerms: [c.azienda ?? "", c.citta ?? ""] }))}
            />
          </div>
          {!!voce.candidati?.length && (
            <div className="space-y-2">
              <Label>Ordine a cui collegare la conferma</Label>
              <div className="space-y-2">
                {voce.candidati.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setOrdine(c.id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${ordine === c.id ? "border-primary bg-primary/5" : "bg-card"}`}
                  >
                    <span>{c.codice ?? "Ordine"} · {new Date(c.data).toLocaleDateString("it-IT")}</span>
                    <span className="tabular-nums">{euro.format(c.totale)}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setOrdine(NESSUNO)}
                  className={`flex min-h-11 w-full items-center rounded-lg border px-3 py-2 text-left text-sm transition-colors ${ordine === NESSUNO ? "border-primary bg-primary/5" : "bg-card"}`}
                >
                  Nessuno: crea l'ordine dalla conferma
                </button>
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-11" onClick={onClose}>Annulla</Button>
          <Button className="h-11" disabled={correggi.isPending || (!categoria && !mandante && !cliente && !ordine && !Object.keys(prodotti).length)} onClick={salva}>
            Salva e rielabora
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
