import { useEffect, useMemo, useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Gift, Loader2, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { useClienti } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { useProdotti } from "@/hooks/useProdotti";
import { useBrands } from "@/hooks/useBrands";
import {
  useOrdiniRighe,
  useCreateOrdineRiga,
  useUpdateOrdineRiga,
  useUpdateOrdineTotale,
} from "@/hooks/useOrdiniRighe";
import { useUpdateOrdine, type Ordine } from "@/hooks/useOrdini";
import { useClientProductHistory } from "@/hooks/useClientProductHistory";
import { useCustomerProductPrices, useUpsertCustomerProductPrice } from "@/hooks/useCustomerProductPrices";
import {
  resolveProductPrice,
  PRICE_SOURCE_LABELS,
  type PriceSource,
  type LastOrderPriceInfo,
} from "@/lib/priceResolver";
import { OrdineRigaEditor } from "./OrdineRigaEditor";
import { ProductPicker } from "./ProductPicker";
import { formatCurrency, parseDecimalInput, TIPI_PAGAMENTO } from "./ordiniShared";
import { accisaValida } from "@/lib/accisa";

type EditRiga = {
  id: string;
  prodotto_id: string;
  prodotto_nome: string;
  quantita_pezzi: number;
  quantita_cartoni: number;
  prezzo_unitario: string;
  pezzi_per_cartone: number;
  sc1: string;
  sc2: string;
  sc3: string;
  // Riga aggiunta in questa sessione di modifica, non ancora salvata: va
  // creata (non aggiornata) al salvataggio, e può essere rimossa prima di
  // allora senza toccare il database.
  isNew?: boolean;
  is_omaggio?: boolean;
  // Baseline per rilevare modifiche manuali del prezzo: per le righe già
  // salvate è il prezzo storico dell'ordine (solo un edit vero fa scattare
  // la conferma); per le righe nuove è il prezzo proposto dal resolver.
  prezzo_baseline: string;
  prezzo_dirty_prompted?: boolean;
  prezzo_source?: PriceSource;
  accisa_pezzo?: number | null;
  prezzo_source_info?: LastOrderPriceInfo;
};

interface ModificaOrdineDialogProps {
  ordine: Ordine | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type EditForm = {
  cliente_id: string;
  azienda_id: string;
  note: string;
  sconto: string;
  sconto_merce: string;
  tipo_pagamento: string;
  data_ordine: string;
};

/** Valori del modulo presi dall'ordine (la data in formato AAAA-MM-GG per il campo data). */
const formFromOrdine = (ordine: Ordine | null): EditForm => ({
  cliente_id: ordine?.cliente_id || "",
  azienda_id: ordine?.azienda_id || "",
  note: ordine?.note || "",
  sconto: String(ordine?.sconto || 0).replace(".", ","),
  sconto_merce: String(ordine?.sconto_merce || 0).replace(".", ","),
  tipo_pagamento: ordine?.tipo_pagamento || "Contanti",
  data_ordine: (ordine?.data_ordine || "").slice(0, 10),
});

export function ModificaOrdineDialog({ ordine, open, onOpenChange }: ModificaOrdineDialogProps) {
  // Il modulo nasce già con i dati dell'ordine: non esiste un istante con i
  // campi vuoti che un evento del selettore (Safari su iPhone) possa salvare.
  const [editFormData, setEditFormData] = useState<EditForm>(() => formFromOrdine(ordine));
  // Aggiornamento di un solo campo sullo stato più recente: un evento in
  // ritardo non può riportare gli altri campi ai valori vecchi.
  const setField = <K extends keyof EditForm>(key: K, value: EditForm[K]) =>
    setEditFormData((prev) => ({ ...prev, [key]: value }));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editRighe, setEditRighe] = useState<EditRiga[]>([]);
  const [selectedProdotto, setSelectedProdotto] = useState("");
  const [priceConfirmIndex, setPriceConfirmIndex] = useState<number | null>(null);
  // true quando la conferma prezzo è stata aperta dal salvataggio.
  const [pendingSubmit, setPendingSubmit] = useState(false);

  const { data: clienti } = useClienti();
  const { data: aziende } = useAziende();
  const { data: righeForEdit } = useOrdiniRighe(ordine?.id);
  const { data: allProdotti } = useProdotti();
  const { data: brands } = useBrands();
  const updateRigaMutation = useUpdateOrdineRiga();
  const createRigaMutation = useCreateOrdineRiga();
  const updateOrdineTotale = useUpdateOrdineTotale();
  const updateOrdine = useUpdateOrdine();
  const { data: productHistory } = useClientProductHistory(
    editFormData.cliente_id || undefined,
    editFormData.azienda_id || undefined
  );
  const { data: customPrices } = useCustomerProductPrices(
    editFormData.cliente_id || undefined,
    editFormData.azienda_id || undefined
  );
  const upsertCustomPrice = useUpsertCustomerProductPrice();

  const customPriceMap = useMemo(
    () => new Map((customPrices ?? []).map((cp) => [cp.product_id, cp])),
    [customPrices]
  );
  const lastOrderMap = useMemo(
    () => new Map((productHistory?.products ?? []).map((p) => [p.prodotto_id, p])),
    [productHistory]
  );

  // Precompila il form quando si apre il dialog per un ordine specifico
  useEffect(() => {
    if (ordine && open) setEditFormData(formFromOrdine(ordine));
  }, [ordine, open]);

  // Carica le righe una sola volta per ordine: un refetch in background non
  // deve sovrascrivere prezzi/quantità che l'utente sta modificando.
  const loadedOrdineIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      loadedOrdineIdRef.current = null;
      setPendingSubmit(false);
      setPriceConfirmIndex(null);
      return;
    }
    if (righeForEdit && ordine && loadedOrdineIdRef.current !== ordine.id) {
      loadedOrdineIdRef.current = ordine.id;
      setEditRighe(
        righeForEdit.map((r) => ({
          id: r.id,
          prodotto_id: r.prodotto_id,
          prodotto_nome: r.prodotti?.nome || "Prodotto",
          quantita_pezzi: r.quantita_pezzi,
          quantita_cartoni: r.quantita_cartoni,
          prezzo_unitario: String(r.prezzo_unitario).replace(".", ","),
          pezzi_per_cartone: r.prodotti?.pezzi_per_cartone || 1,
          sc1: String(r.sc1 || 0).replace(".", ","),
          sc2: String(r.sc2 || 0).replace(".", ","),
          sc3: String(r.sc3 || 0).replace(".", ","),
          is_omaggio: !!r.is_omaggio,
          prezzo_baseline: String(r.prezzo_unitario).replace(".", ","),
        }))
      );
    }
  }, [righeForEdit, open, ordine]);

  const updateEditRiga = (index: number, field: keyof EditRiga, value: number | string) => {
    setEditRighe((prev) => prev.map((r, i) => (i === index ? ({ ...r, [field]: value } as EditRiga) : r)));
  };

  const removeEditRiga = (index: number) => {
    setEditRighe((prev) => prev.filter((_, i) => i !== index));
  };

  // Come nel nuovo ordine: una riga omaggio (prezzo 0) dello stesso prodotto,
  // subito sotto. Viene creata al salvataggio.
  const addOmaggioFromRiga = (index: number) => {
    const src = editRighe[index];
    if (!src) return;
    if (editRighe.some((r) => r.is_omaggio && r.prodotto_id === src.prodotto_id)) {
      toast.warning(`C'è già una riga omaggio per "${src.prodotto_nome}": modifica quella.`);
      return;
    }
    const omaggio: EditRiga = {
      ...src,
      id: `nuovo-${crypto.randomUUID()}`,
      quantita_pezzi: 0,
      quantita_cartoni: 0,
      prezzo_unitario: "0",
      sc1: "0",
      sc2: "0",
      sc3: "0",
      isNew: true,
      is_omaggio: true,
      prezzo_baseline: "0",
      prezzo_dirty_prompted: true,
      prezzo_source: undefined,
      prezzo_source_info: undefined,
    };
    setEditRighe((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, omaggio);
      return next;
    });
    toast.success(`Aggiunta riga omaggio per "${src.prodotto_nome}"`, { icon: <Gift className="h-4 w-4 text-success" /> });
  };

  // Prodotti dell'azienda correntemente selezionata, per aggiungere righe
  // nuove all'ordine in modifica (non solo cambiarne le quantità/prezzi).
  const aziendaCorrente = editFormData.azienda_id || ordine?.azienda_id || "";
  const prodottiAzienda = useMemo(() => {
    if (!aziendaCorrente || !allProdotti) return [];
    return allProdotti.filter((p) => p.azienda_id === aziendaCorrente);
  }, [aziendaCorrente, allProdotti]);

  const pickerProducts = useMemo(
    () =>
      prodottiAzienda.map((p) => ({
        id: p.id,
        nome: p.nome,
        codice: p.codice,
        formato: p.formato,
        pezzi_per_cartone: p.pezzi_per_cartone,
        prezzo_listino: p.prezzo_listino,
        brand: brands?.find((b) => b.id === p.brand_id)?.name,
      })),
    [prodottiAzienda, brands]
  );
  const prodottiInOrdine = useMemo(
    () => new Set(editRighe.filter((r) => !r.is_omaggio).map((r) => r.prodotto_id)),
    [editRighe]
  );

  // Cliente e azienda dell'ordine restano sempre tra le scelte, anche se non
  // compaiono negli elenchi caricati: così il campo non appare mai vuoto.
  const clientiOptions = useMemo(() => {
    const list = (clienti ?? []).map((c) => ({ id: c.id, nome: c.nome }));
    const id = editFormData.cliente_id;
    if (id && !list.some((c) => c.id === id)) {
      list.unshift({ id, nome: id === ordine?.cliente_id ? ordine?.clienti?.nome || "Cliente dell'ordine" : "Cliente dell'ordine" });
    }
    return list;
  }, [clienti, editFormData.cliente_id, ordine]);
  const aziendeOptions = useMemo(() => {
    const list = (aziende ?? []).map((a) => ({ id: a.id, nome: a.nome }));
    const id = editFormData.azienda_id;
    if (id && !list.some((a) => a.id === id)) {
      list.unshift({ id, nome: id === ordine?.azienda_id ? ordine?.aziende?.nome || "Azienda dell'ordine" : "Azienda dell'ordine" });
    }
    return list;
  }, [aziende, editFormData.azienda_id, ordine]);
  const tipiPagamento = useMemo(
    () => (editFormData.tipo_pagamento && !TIPI_PAGAMENTO.includes(editFormData.tipo_pagamento) ? [editFormData.tipo_pagamento, ...TIPI_PAGAMENTO] : TIPI_PAGAMENTO),
    [editFormData.tipo_pagamento]
  );


  const addProdottoToOrder = (prodottoId: string = selectedProdotto) => {
    if (!prodottoId) return;
    const prodotto = prodottiAzienda.find((p) => p.id === prodottoId);
    if (!prodotto) return;
    if (editRighe.some((r) => r.prodotto_id === prodotto.id && !r.is_omaggio)) {
      toast.warning(`"${prodotto.nome}" è già nell'ordine: modifica le quantità della sua riga.`);
      return;
    }

    const resolved = resolveProductPrice({
      productId: prodotto.id,
      listPrice: prodotto.prezzo_listino,
      customPricesByProduct: customPriceMap,
      lastOrderByProduct: lastOrderMap,
    });
    const prezzoIniziale = String(resolved.price).replace(".", ",");

    const nuovaRiga: EditRiga = {
      id: `nuovo-${crypto.randomUUID()}`,
      prodotto_id: prodotto.id,
      prodotto_nome: prodotto.nome,
      quantita_pezzi: 0,
      quantita_cartoni: 0,
      prezzo_unitario: prezzoIniziale,
      pezzi_per_cartone: prodotto.pezzi_per_cartone,
      sc1: String(prodotto.sc1_default || 0).replace(".", ","),
      sc2: String(prodotto.sc2_default || 0).replace(".", ","),
      sc3: String(prodotto.sc3_default || 0).replace(".", ","),
      isNew: true,
      prezzo_baseline: prezzoIniziale,
      prezzo_source: resolved.source,
      prezzo_source_info: resolved.lastOrderInfo,
      accisa_pezzo: prodotto.ha_accisa ? accisaValida(prodotto.accisa_pezzo) : null,
    };
    setEditRighe((prev) => [...prev, nuovaRiga]);
    setSelectedProdotto("");
    toast.success(`Aggiunto "${prodotto.nome}": inserisci le quantità`);
  };

  const isPrezzoDirty = (riga?: EditRiga) =>
    !!riga &&
    !riga.prezzo_dirty_prompted &&
    parseDecimalInput(riga.prezzo_unitario) !== parseDecimalInput(riga.prezzo_baseline);

  const handlePrezzoBlur = (index: number) => {
    if (!isPrezzoDirty(editRighe[index])) return;
    setPriceConfirmIndex(index);
  };

  const markPrompted = (index: number) => {
    const updated = editRighe.map((r, i) => (i === index ? { ...r, prezzo_dirty_prompted: true } : r));
    setEditRighe(updated);
    setPriceConfirmIndex(null);
    return updated;
  };

  // Dopo la scelta: chiede in sequenza le altre righe con prezzo modificato e,
  // se la domanda era partita dal salvataggio, prosegue con il salvataggio.
  const afterPriceChoice = (updated: EditRiga[]) => {
    if (!pendingSubmit) return;
    const next = updated.findIndex((r) => isPrezzoDirty(r));
    if (next >= 0) {
      setPriceConfirmIndex(next);
      return;
    }
    setPendingSubmit(false);
    void doSaveEdit(updated);
  };

  const closePriceConfirm = (index: number) => {
    afterPriceChoice(markPrompted(index));
  };

  const handleSaveAsCustomerPrice = async () => {
    if (priceConfirmIndex === null) return;
    const index = priceConfirmIndex;
    const riga = editRighe[index];
    if (!riga || !editFormData.cliente_id || !editFormData.azienda_id) {
      closePriceConfirm(index);
      return;
    }
    await upsertCustomPrice.mutateAsync({
      customer_id: editFormData.cliente_id,
      company_id: editFormData.azienda_id,
      product_id: riga.prodotto_id,
      custom_price: parseDecimalInput(riga.prezzo_unitario),
    });
    closePriceConfirm(index);
  };

  const rigaSubtotale = (riga: EditRiga): number => {
    const pezziTotali = riga.quantita_pezzi + riga.quantita_cartoni * riga.pezzi_per_cartone;
    const prezzoBase = pezziTotali * parseDecimalInput(riga.prezzo_unitario);
    const sc1 = parseDecimalInput(riga.sc1);
    const sc2 = parseDecimalInput(riga.sc2);
    const sc3 = parseDecimalInput(riga.sc3);
    const scontoTotale = 1 - (1 - sc1 / 100) * (1 - sc2 / 100) * (1 - sc3 / 100);
    return prezzoBase * (1 - scontoTotale);
  };

  const calcolaEditTotale = () => {
    const subtotale = editRighe.reduce((sum, riga) => sum + rigaSubtotale(riga), 0);
    const sconto = parseDecimalInput(editFormData.sconto);
    const scontoMerce = parseDecimalInput(editFormData.sconto_merce);
    const afterSconto = subtotale * (1 - sconto / 100);
    return Math.max(0, afterSconto - scontoMerce);
  };

  const calcolaEditProdottiTotali = () =>
    editRighe.reduce((sum, riga) => sum + riga.quantita_pezzi + riga.quantita_cartoni * riga.pezzi_per_cartone, 0);

  // Se il prezzo è stato modificato e si tocca subito "Salva Modifiche", la
  // domanda viene posta qui prima di scrivere sull'ordine.
  const handleSaveEdit = async () => {
    if (!ordine) return;
    const dirtyIndex = editRighe.findIndex((r) => isPrezzoDirty(r));
    if (dirtyIndex >= 0) {
      setPendingSubmit(true);
      setPriceConfirmIndex(dirtyIndex);
      return;
    }
    await doSaveEdit(editRighe);
  };

  const doSaveEdit = async (righe: EditRiga[]) => {
    if (!ordine) return;
    // Un campo vuoto non deve mai cancellare cliente, azienda, data o
    // pagamento già registrati sull'ordine.
    const clienteId = editFormData.cliente_id || ordine.cliente_id || null;
    const aziendaId = editFormData.azienda_id || ordine.azienda_id || null;
    const dataOrdine = editFormData.data_ordine || ordine.data_ordine || null;
    const tipoPagamento = editFormData.tipo_pagamento || ordine.tipo_pagamento;
    if (!clienteId || !aziendaId) {
      toast.error("Scegli cliente e azienda prima di salvare.");
      return;
    }
    const vuote = righe.filter((r) => r.isNew && r.quantita_pezzi + r.quantita_cartoni === 0);
    if (vuote.length > 0) {
      toast.error(`Inserisci le quantità di "${vuote[0].prodotto_nome}" o toglilo dall'ordine.`);
      return;
    }

    try {
      for (const riga of righe) {
        if (riga.isNew) {
          await createRigaMutation.mutateAsync({
            ordine_id: ordine.id,
            prodotto_id: riga.prodotto_id,
            quantita_pezzi: riga.quantita_pezzi,
            quantita_cartoni: riga.quantita_cartoni,
            prezzo_unitario: parseDecimalInput(riga.prezzo_unitario),
            sc1: parseDecimalInput(riga.sc1),
            sc2: parseDecimalInput(riga.sc2),
            sc3: parseDecimalInput(riga.sc3),
            is_omaggio: !!riga.is_omaggio,
            ...(accisaValida(riga.accisa_pezzo) ? { accisa_pezzo: accisaValida(riga.accisa_pezzo) } : {}),
          });
        } else {
          await updateRigaMutation.mutateAsync({
            id: riga.id,
            quantita_pezzi: riga.quantita_pezzi,
            quantita_cartoni: riga.quantita_cartoni,
            prezzo_unitario: parseDecimalInput(riga.prezzo_unitario),
            sc1: parseDecimalInput(riga.sc1),
            sc2: parseDecimalInput(riga.sc2),
            sc3: parseDecimalInput(riga.sc3),
          });
        }
      }

      await updateOrdine.mutateAsync({
        id: ordine.id,
        cliente_id: clienteId,
        azienda_id: aziendaId,
        sconto: parseDecimalInput(editFormData.sconto),
        sconto_merce: parseDecimalInput(editFormData.sconto_merce),
        tipo_pagamento: tipoPagamento,
        note: editFormData.note || null,
        data_ordine: dataOrdine,
        totale: calcolaEditTotale(),
        prodotti: calcolaEditProdottiTotali(),
      });

      toast.success(`Ordine ${ordine.codice} aggiornato`);
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving order:", error);
    }
  };

  const isSubmitting = updateRigaMutation.isPending || createRigaMutation.isPending || updateOrdine.isPending;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-4 py-4 sm:px-6">
          <DialogTitle>Modifica Ordine {ordine?.codice}</DialogTitle>
          <DialogDescription>Modifica tutti i dettagli dell'ordine</DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4 sm:px-6">
          <section className="space-y-3">
            <h4 className="text-sm font-semibold">Cliente e azienda</h4>
            <div className="space-y-2">
              <Label className="text-sm">Data Ordine</Label>
              <Input
                type="date"
                value={editFormData.data_ordine}
                onChange={(e) => e.target.value && setField("data_ordine", e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-sm">Cliente</Label>
                <Select
                  value={editFormData.cliente_id}
                  onValueChange={(v) => v && setField("cliente_id", v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientiOptions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">Azienda Fornitrice</Label>
                <Select
                  value={editFormData.azienda_id}
                  onValueChange={(v) => v && setField("azienda_id", v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona azienda" />
                  </SelectTrigger>
                  <SelectContent>
                    {aziendeOptions.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold">Prodotti</h4>
              {editRighe.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{editRighe.length} righe</span>}
            </div>
            {editRighe.length === 0 && !righeForEdit ? (
              <div className="space-y-3" aria-label="Caricamento prodotti">
                <div className="h-40 animate-pulse rounded-xl bg-muted" />
                <div className="h-40 animate-pulse rounded-xl bg-muted" />
              </div>
            ) : editRighe.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                Nessun prodotto nell'ordine. Aggiungine uno qui sotto.
              </p>
            ) : (
              <div className="space-y-3">
                {editRighe.map((riga, index) => (
                  <OrdineRigaEditor
                    key={riga.id}
                    prodottoNome={riga.prodotto_nome}
                    pezziPerCartone={riga.pezzi_per_cartone}
                    prezzoUnitario={riga.prezzo_unitario}
                    quantitaPezzi={riga.quantita_pezzi}
                    quantitaCartoni={riga.quantita_cartoni}
                    sc1={riga.sc1}
                    sc2={riga.sc2}
                    sc3={riga.sc3}
                    subtotale={rigaSubtotale(riga)}
                    prezzoSourceLabel={riga.prezzo_source ? PRICE_SOURCE_LABELS[riga.prezzo_source] : undefined}
                    prezzoSourceInfo={riga.prezzo_source_info}
                    onBlurPrezzo={() => handlePrezzoBlur(index)}
                    onChangePrezzo={(v) => updateEditRiga(index, "prezzo_unitario", v)}
                    onChangeQuantitaPezzi={(v) => updateEditRiga(index, "quantita_pezzi", v)}
                    onChangeQuantitaCartoni={(v) => updateEditRiga(index, "quantita_cartoni", v)}
                    onChangeSc1={(v) => updateEditRiga(index, "sc1", v)}
                    onChangeSc2={(v) => updateEditRiga(index, "sc2", v)}
                    onChangeSc3={(v) => updateEditRiga(index, "sc3", v)}
                    isOmaggio={riga.is_omaggio}
                    onRemove={riga.isNew ? () => removeEditRiga(index) : undefined}
                    onAddOmaggio={riga.is_omaggio ? undefined : () => addOmaggioFromRiga(index)}
                  />
                ))}
              </div>
            )}

            {/* Prodotti dimenticati: stesso selettore del nuovo ordine. */}
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full gap-2"
              onClick={() => setPickerOpen(true)}
              disabled={!aziendaCorrente}
            >
              <PackagePlus className="h-4 w-4" /> Aggiungi prodotto
            </Button>
            {!aziendaCorrente && <p className="text-xs text-muted-foreground">Scegli prima l'azienda fornitrice.</p>}
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <h4 className="text-sm font-semibold">Pagamento e sconti</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label className="text-sm">Tipo Pagamento</Label>
                <Select
                  value={editFormData.tipo_pagamento}
                  onValueChange={(v) => v && setField("tipo_pagamento", v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tipiPagamento.map((tipo) => (
                      <SelectItem key={tipo} value={tipo}>
                        {tipo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">Sconto (%)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={editFormData.sconto}
                  onChange={(e) => setField("sconto", e.target.value)}
                  placeholder="es. 10"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-sm">Sconto Merce (€)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={editFormData.sconto_merce}
                  onChange={(e) => setField("sconto_merce", e.target.value)}
                  placeholder="es. 50"
                />
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <Label>Note</Label>
            <Textarea
              value={editFormData.note}
              onChange={(e) => setField("note", e.target.value)}
              placeholder="Note aggiuntive..."
            />
          </section>
        </div>

        <div className="border-t border-border bg-card px-4 py-3 sm:px-6">
          <div className="mb-3 flex items-end justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              <p>{calcolaEditProdottiTotali()} pezzi</p>
              {(parseDecimalInput(editFormData.sconto) > 0 || parseDecimalInput(editFormData.sconto_merce) > 0) && (
                <p>
                  Sconto: {editFormData.sconto}% + {formatCurrency(parseDecimalInput(editFormData.sconto_merce))}
                </p>
              )}
            </div>
            <p className="text-xl font-bold tabular-nums">{formatCurrency(calcolaEditTotale())}</p>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Annulla
            </Button>
            <Button onClick={handleSaveEdit} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salva Modifiche
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>

      <ProductPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        products={pickerProducts}
        inOrder={prodottiInOrdine}
        onPick={(id) => addProdottoToOrder(id)}
      />

      <AlertDialog open={priceConfirmIndex !== null} onOpenChange={(v) => !v && priceConfirmIndex !== null && closePriceConfirm(priceConfirmIndex)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Prezzo modificato</AlertDialogTitle>
            <AlertDialogDescription>
              {priceConfirmIndex !== null && (
                <>
                  Hai cambiato il prezzo di <strong>{editRighe[priceConfirmIndex]?.prodotto_nome}</strong> rispetto a
                  quello di questo ordine. Vuoi applicarlo solo qui o salvarlo come prezzo riservato per il cliente?
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => priceConfirmIndex !== null && closePriceConfirm(priceConfirmIndex)}>
              Solo questo ordine
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleSaveAsCustomerPrice} disabled={upsertCustomPrice.isPending}>
              Salva come prezzo cliente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
