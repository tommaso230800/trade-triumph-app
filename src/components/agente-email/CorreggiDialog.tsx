import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { useAzioneAgente } from "@/hooks/useAgenteEmail";
import { CATEGORIA_EMAIL, quando, type VoceCoda } from "@/lib/agenteEmail";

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
  const correggi = useAzioneAgente((v: { id: string }) => `/messaggi/${v.id}/correggi`, "Correzione salvata: l'email viene rielaborata");

  if (!voce) return null;
  const puo = (k: string) => voce.correggibile.includes(k) || voce.tipo === "messaggio";
  const salva = () => {
    const corpo: Record<string, unknown> = { id: voce.messaggio_id };
    if (categoria) corpo.categoria = categoria;
    if (mandante) corpo.mandante_id = mandante;
    if (cliente) corpo.cliente_id = cliente;
    if (ordine) corpo.ordine_id = ordine === NESSUNO ? null : ordine;
    correggi.mutate(corpo, { onSuccess: onClose });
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
          <Button className="h-11" disabled={correggi.isPending || (!categoria && !mandante && !cliente && !ordine)} onClick={salva}>
            Salva e rielabora
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
