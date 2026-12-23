import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Box, Check, Package, X, FilePlus2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { EsploraProdotto } from "@/components/prodotti/EsploraProdotto";
import { useAziende } from "@/hooks/useAziende";
import { useProdotti, type Prodotto } from "@/hooks/useProdotti";
import { formatEuro } from "@/lib/format";
import { leggiSelezione, righeDaSelezione, salvaSelezione } from "@/lib/presentazione";
import { cn } from "@/lib/utils";

/**
 * Vetrina a tutto schermo da mostrare al cliente: copre il CRM (menu, notifiche, altri dati).
 * Mostra solo nome, formato, confezione e foto; i prezzi di listino solo se accesi qui,
 * e tornano nascosti a ogni apertura. Mai costi, margini, provvigioni o note interne.
 */
export function Presentazione({ cliente, onClose }: { cliente: { id: string; nome: string }; onClose: () => void }) {
  const navigate = useNavigate();
  const aziende = useAziende();
  const [aziendaId, setAziendaId] = useState("");
  const prodotti = useProdotti(aziendaId || undefined);
  const [cerca, setCerca] = useState("");
  const [prezzi, setPrezzi] = useState(false);
  const [scelti, setScelti] = useState<string[]>([]);
  const [soloScelti, setSoloScelti] = useState(false);
  const [esplora, setEsplora] = useState<Prodotto | null>(null);

  useEffect(() => {
    setScelti(aziendaId ? leggiSelezione(cliente.id, aziendaId) : []);
    setSoloScelti(false);
    setCerca("");
  }, [cliente.id, aziendaId]);

  // Sotto la vetrina la pagina non deve scorrere.
  useEffect(() => {
    const prima = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prima; };
  }, []);

  const elenco = aziendaId ? prodotti.data ?? [] : [];
  const visibili = useMemo(() => {
    const t = cerca.trim().toLowerCase();
    return elenco.filter((p) => (!soloScelti || scelti.includes(p.id)) && (!t || p.nome.toLowerCase().includes(t) || (p.formato ?? "").toLowerCase().includes(t)));
  }, [elenco, cerca, soloScelti, scelti]);
  const righe = righeDaSelezione(scelti, elenco);

  const alterna = (id: string) => {
    const nuovi = scelti.includes(id) ? scelti.filter((x) => x !== id) : [...scelti, id];
    setScelti(nuovi);
    salvaSelezione(cliente.id, aziendaId, nuovi);
  };

  const inBozza = () => {
    if (!righe.length) return;
    navigate(`/ordini?nuovo=1&cliente=${encodeURIComponent(cliente.id)}`, {
      state: { prefill: { cliente_id: cliente.id, azienda_id: aziendaId, righe, origine: "riordino" } },
    });
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Presentazione per ${cliente.nome}`} className="fixed inset-0 z-50 flex flex-col bg-background text-foreground" data-testid="presentazione">
      <header className="flex items-center gap-3 border-b border-border px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Presentazione</p>
          <h2 className="truncate text-base font-semibold">{cliente.nome}</h2>
        </div>
        <Button variant="outline" className="h-11 gap-2" onClick={onClose}><X className="h-4 w-4" />Esci</Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="mx-auto max-w-6xl space-y-4 p-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
            <SearchableSelect
              options={(aziende.data ?? []).map((a) => ({ value: a.id, label: a.nome }))}
              value={aziendaId}
              onValueChange={setAziendaId}
              placeholder="Scegli l’azienda da presentare"
              searchPlaceholder="Cerca azienda…"
              emptyMessage="Nessuna azienda trovata"
            />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca prodotto" aria-label="Cerca prodotto" className="h-11 pl-9 text-base" disabled={!aziendaId} />
            </div>
            <div className="flex min-h-11 items-center gap-2">
              <Switch id="presentazione-prezzi" checked={prezzi} onCheckedChange={setPrezzi} />
              <Label htmlFor="presentazione-prezzi" className="text-sm">Mostra prezzi di listino</Label>
            </div>
          </div>

          {!aziendaId ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              <Package className="mx-auto mb-2 h-8 w-8 opacity-50" aria-hidden />Scegli un’azienda per vedere i suoi prodotti.
            </div>
          ) : prodotti.isLoading ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-56 rounded-xl" />)}</div>
          ) : prodotti.isError ? (
            <div role="alert" className="space-y-3 text-sm"><p>Prodotti non caricati. Controlla la connessione.</p><Button variant="outline" className="h-11" onClick={() => prodotti.refetch()}>Riprova</Button></div>
          ) : !visibili.length ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {elenco.length ? "Nessun prodotto corrisponde alla ricerca." : "Questa azienda non ha prodotti in catalogo."}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {visibili.map((p) => {
                const scelto = scelti.includes(p.id);
                return (
                  <li key={p.id} className={cn("flex min-w-0 flex-col rounded-xl border bg-card p-3 transition-colors", scelto ? "border-primary" : "border-border")}>
                    {p.immagine_url ? (
                      <img src={p.immagine_url} alt="" loading="lazy" className="h-28 w-full rounded-lg bg-muted object-contain" />
                    ) : (
                      <div className="flex h-28 w-full items-center justify-center rounded-lg bg-muted text-muted-foreground"><Package className="h-8 w-8 opacity-50" aria-hidden /></div>
                    )}
                    <p className="mt-2 line-clamp-3 break-words text-sm font-semibold">{p.nome}</p>
                    <p className="text-xs text-muted-foreground">{[p.formato?.trim(), p.pezzi_per_cartone >= 1 ? `${p.pezzi_per_cartone} pz/cartone` : null].filter(Boolean).join(" · ") || "Formato N/D"}</p>
                    {prezzi && <p className="mt-1 text-sm font-semibold tabular-nums" data-testid="presentazione-prezzo">{Number(p.prezzo_listino) > 0 ? `${formatEuro(p.prezzo_listino)} a pezzo` : "Prezzo N/D"}</p>}
                    <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                      <Button variant="outline" className="h-11 gap-1 px-2" aria-label={`Esplora ${p.nome}`} onClick={() => setEsplora(p)}><Box className="h-4 w-4" />3D</Button>
                      <Button variant={scelto ? "default" : "outline"} className="h-11 gap-1 px-2" aria-pressed={scelto} aria-label={`${scelto ? "Togli" : "Segna"} ${p.nome}`} onClick={() => alterna(p.id)}>
                        {scelto && <Check className="h-4 w-4" />}{scelto ? "Scelto" : "Interessa"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {aziendaId && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
          <button type="button" aria-pressed={soloScelti} disabled={!righe.length} onClick={() => setSoloScelti((v) => !v)}
            className={cn("min-h-11 rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors disabled:opacity-50", soloScelti ? "border-primary bg-primary/10" : "border-border")} data-testid="presentazione-conteggio">
            {righe.length} {righe.length === 1 ? "scelto" : "scelti"}
          </button>
          <Button className="ml-auto h-11 gap-2" disabled={!righe.length} onClick={inBozza}><FilePlus2 className="h-4 w-4" />Porta nell’ordine</Button>
        </footer>
      )}

      <EsploraProdotto prodotto={esplora} altri={elenco} onClose={() => setEsplora(null)} mostraPrezzi={prezzi} />
    </div>,
    document.body,
  );
}
