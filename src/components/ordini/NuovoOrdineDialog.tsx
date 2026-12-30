import { creaOmaggio, totaleNetto } from "@/lib/simulazione";
import { Simulatore } from "./Simulatore";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { SearchableSelect } from "@/components/ui/searchable-select";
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
import {
  Plus,
  Loader2,
  RefreshCw,
  Gift,
  UserRound,
  PackagePlus,
  ReceiptText,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  CalendarDays,
  Check,
  Search,
  SlidersHorizontal,
  CloudOff,
  CloudUpload,
  CircleCheck,
  AlertTriangle,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useClienti, useClienteOrdini } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { useOpzioniAnagrafica } from "@/hooks/useOpzioniAnagrafica";
import { useProdotti, type Prodotto } from "@/hooks/useProdotti";
import { useBrands } from "@/hooks/useBrands";
import { useCanvassAttive, type Canvass } from "@/hooks/useCanvass";
import { useClientProductHistory } from "@/hooks/useClientProductHistory";
import { useCreateOrdine } from "@/hooks/useOrdini";
import { useCreateOrdineRigheBatch } from "@/hooks/useOrdiniRighe";
import { useCustomerProductPrices, useUpsertCustomerProductPrice } from "@/hooks/useCustomerProductPrices";
import {
  resolveProductPrice,
  PRICE_SOURCE_LABELS,
  type PriceSource,
  type LastOrderPriceInfo,
} from "@/lib/priceResolver";
import type { OrdineCreato } from "./ConfermaOrdine";
import { OrdineRigaEditor } from "./OrdineRigaEditor";
import { Bump } from "@/components/ui/moments";
import { PromozioniAttiveAlert } from "./PromozioniAttiveAlert";
import { ProductPicker } from "./ProductPicker";
import { NuovoProdottoRapidoDialog } from "./NuovoProdottoRapidoDialog";
import { formatCurrency, parseDecimalInput, TIPI_PAGAMENTO } from "./ordiniShared";
import { orderTotals, rowProblems } from "@/lib/orderTotals";
import { cartoniProdotto } from "@/lib/pallet";
import { accisaTotale, accisaValida } from "@/lib/accisa";
import { supabase } from "@/integrations/supabase/client";
import { saveOrderDraft, deleteOrderDraft, invalidateOrderDrafts, type OrderDraftRow } from "@/hooks/useOrderDrafts";
import { useQueryClient } from "@tanstack/react-query";
import { nuovoIdOrdine, righeGiaPresenti, verificaRigheCreate, RigheDaVerificare, messaggioErroreSalvataggio, type StatoSalvataggio } from "@/lib/salvataggioOrdine";

type RigaOrdine = {
  prodotto_id: string;
  prodotto_nome: string;
  prodotto_codice?: string;
  prodotto_brand_id?: string;
  prezzo_unitario: string;
  quantita_pezzi: number;
  quantita_cartoni: number;
  pezzi_per_cartone: number;
  sc1: string;
  sc2: string;
  sc3: string;
  is_omaggio?: boolean;
  strati: number;
  cartoni_per_strato: number;
  formato: string | null;
  prezzo_source: PriceSource;
  prezzo_source_info?: LastOrderPriceInfo;
  prezzo_baseline: string;
  prezzo_dirty_prompted?: boolean;
  /** Accisa € a pezzo del prodotto (null se il prodotto non ha accisa). */
  accisa_pezzo?: number | null;
};

const emptyFormData = () => ({
  cliente_id: "",
  azienda_id: "",
  note: "",
  sconto: "0",
  sconto_merce: "0",
  tipo_pagamento: "Come precedente ordine",
  data_ordine: format(new Date(), "yyyy-MM-dd"),
  condizioni_commerciali: "",
  data_consegna_prevista: "",
  destinazione_consegna: "",
  note_consegna: "",
});

type FormState = ReturnType<typeof emptyFormData>;
type DraftPayload = { v: 1; formData: FormState; righe: RigaOrdine[]; step: number; appliedPromos: string[] };
type SaveState = "idle" | "saving" | "saved" | "error";

/** Pre-riempimento per il flusso Riordino → Ordina: cliente, azienda e
 *  prodotti con quantità suggerita arrivano dalla pagina Riordino. */
export interface OrdinePrefill {
  cliente_id: string;
  azienda_id: string;
  righe: Array<{
    prodotto_id: string;
    quantita_cartoni: number;
    /** Solo da import documento: prezzo a PEZZO (lordo), sconti di riga, sfusi, omaggio. */
    quantita_pezzi?: number;
    prezzo_unitario?: number;
    sc1?: number;
    sc2?: number;
    sc3?: number;
    is_omaggio?: boolean;
  }>;
  /** Campi testata dall'import documento (assenti nel flusso Riordino → Ordina). */
  data_ordine?: string;
  note?: string;
  sconto?: number;
  sconto_merce?: number;
  tipo_pagamento?: string;
  /** Imponibile dichiarato nel documento: solo riferimento per la revisione. */
  totale_documento?: number;
  /** "chat": ordine dettato all'assistente; quantità in cartoni + pezzi sfusi, prezzi dal modulo. */
  origine?: "riordino" | "import" | "chat";
}

const decimalIt = (n: number) => String(Number(n.toFixed(4))).replace(".", ",");

interface NuovoOrdineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOrderCreated: (data: OrdineCreato) => void;
  prefill?: OrdinePrefill | null;
  /** Bozza da riprendere: ripristina dati, righe e sezione. */
  draft?: OrderDraftRow | null;
  /** Cliente già scelto (nuovo ordine aperto dalla scheda cliente). */
  clienteIniziale?: string | null;
}

export function NuovoOrdineDialog({ open, onOpenChange, onOrderCreated, prefill, draft, clienteIniziale }: NuovoOrdineDialogProps) {
  const [formData, setFormData] = useState<FormState>(emptyFormData());
  const [righeOrdine, setRigheOrdine] = useState<RigaOrdine[]>([]);
  const [selectedProdotto, setSelectedProdotto] = useState("");
  const [appliedPromos, setAppliedPromos] = useState<string[]>([]);
  const [priceConfirmIndex, setPriceConfirmIndex] = useState<number | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  // true quando la conferma prezzo è stata aperta dal salvataggio: dopo la
  // scelta l'ordine prosegue automaticamente.
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quickProductOpen, setQuickProductOpen] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [exitConfirm, setExitConfirm] = useState(false);
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);
  // Cambio fornitore con prodotti già inseriti: le righe si tolgono solo dopo conferma.
  const [aziendaInAttesa, setAziendaInAttesa] = useState<string | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const submitLock = useRef(false);
  const idOrdineRef = useRef<string | null>(null);
  const [statoSalvataggio, setStatoSalvataggio] = useState<StatoSalvataggio>("pronto");
  const [erroreSalvataggio, setErroreSalvataggio] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const restoredRef = useRef<string | null>(null);
  const skipAutosave = useRef(false);
  const queryClient = useQueryClient();

  const { data: clienti } = useClienti();
  const { data: aziende } = useAziende();
  const { data: allProdotti } = useProdotti();
  const { data: canvassAttive = [] } = useCanvassAttive();
  const { data: brands } = useBrands();
  const createOrdine = useCreateOrdine();
  const createRigheBatch = useCreateOrdineRigheBatch();
  const { data: productHistory } = useClientProductHistory(
    formData.cliente_id || undefined,
    formData.azienda_id || undefined
  );
  const { data: customPrices } = useCustomerProductPrices(
    formData.cliente_id || undefined,
    formData.azienda_id || undefined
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

  const resetForm = () => {
    idOrdineRef.current = null;
    setStatoSalvataggio("pronto");
    setErroreSalvataggio(null);
    setFormData(emptyFormData());
    setRigheOrdine([]);
    setSelectedProdotto("");
    setAppliedPromos([]);
    setPendingSubmit(false);
    setPriceConfirmIndex(null);
    setCurrentStep(0);
    setDraftId(null);
    setSaveState("idle");
    setShowProblems(false);
    dirtyRef.current = false;
    restoredRef.current = null;
  };

  const hasContent = !!(formData.cliente_id || formData.azienda_id || righeOrdine.length || formData.note.trim());

  const closeNow = () => {
    onOpenChange(false);
    resetForm();
  };

  // Uscita protetta: con dati inseriti si chiede conferma (la bozza resta salvata).
  const handleOpenChange = (v: boolean) => {
    if (v) { onOpenChange(true); return; }
    if (submitLock.current) return;
    if (hasContent && dirtyRef.current) { setExitConfirm(true); return; }
    closeNow();
  };

  // Nuovo ordine dalla scheda cliente: il cliente è già selezionato.
  useEffect(() => {
    if (!open || prefill || draft || !clienteIniziale) return;
    setFormData((prev) => (prev.cliente_id ? prev : { ...prev, cliente_id: clienteIniziale }));
  }, [open, prefill, draft, clienteIniziale]);

  // Fornitori da cui il cliente ha già comprato (dal più recente): scelta con un tocco.
  const { data: ordiniCliente } = useClienteOrdini(formData.cliente_id || undefined);
  const fornitoriAbituali = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; nome: string }[] = [];
    const sorted = [...(ordiniCliente ?? [])].sort((a, b) => (b.data_ordine ?? b.created_at ?? "").localeCompare(a.data_ordine ?? a.created_at ?? ""));
    for (const o of sorted) {
      if (!o.azienda_id || seen.has(o.azienda_id)) continue;
      const az = aziende?.find((a) => a.id === o.azienda_id);
      if (!az) continue;
      seen.add(o.azienda_id);
      out.push({ id: az.id, nome: az.nome });
    }
    return out.slice(0, 4);
  }, [ordiniCliente, aziende]);

  // ── Bozze ────────────────────────────────────────────────────────
  // Ripristino di una bozza esistente all'apertura.
  useEffect(() => {
    if (!open || !draft || restoredRef.current === draft.id) return;
    const p = draft.payload as unknown as DraftPayload | null;
    if (!p || p.v !== 1) return;
    restoredRef.current = draft.id;
    skipAutosave.current = true;
    dirtyRef.current = true;
    setDraftId(draft.id);
    setFormData({ ...emptyFormData(), ...p.formData });
    setRigheOrdine(p.righe ?? []);
    setAppliedPromos(p.appliedPromos ?? []);
    setCurrentStep(Math.min(3, Math.max(0, p.step ?? 1)));
    setSaveState("saved");
  }, [open, draft]);

  // Salvataggio automatico (1,2 s dopo l'ultima modifica) in una tabella separata:
  // le bozze non entrano mai in KPI, statistiche, riordino o provvigioni.
  const saveSeq = useRef(0);
  const pendingSaveRef = useRef(false);
  const draftIdRef = useRef<string | null>(null);
  draftIdRef.current = draftId;
  const persistDraft = async () => {
    if (!navigator.onLine) { setSaveState("error"); return; }
    const seq = ++saveSeq.current;
    setSaveState("saving");
    try {
      const payload: DraftPayload = { v: 1, formData, righe: righeOrdine, step: currentStep, appliedPromos };
      const id = await saveOrderDraft({ id: draftIdRef.current, cliente_id: formData.cliente_id || null, azienda_id: formData.azienda_id || null, payload, righe_count: righeOrdine.length, totale: calcolaTotale() });
      if (seq !== saveSeq.current) return;
      draftIdRef.current = id;
      setDraftId(id);
      setSaveState("saved");
      void invalidateOrderDrafts(queryClient);
    } catch {
      if (seq === saveSeq.current) setSaveState("error");
    }
  };
  useEffect(() => {
    if (!open) return;
    if (!hasContent) return;
    if (skipAutosave.current) { skipAutosave.current = false; return; }
    dirtyRef.current = true;
    pendingSaveRef.current = true;
    const t = setTimeout(() => { pendingSaveRef.current = false; void persistDraft(); }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, formData, righeOrdine, currentStep, appliedPromos]);

  // iPhone: se si passa a un'altra app o si blocca lo schermo prima che scatti
  // il salvataggio automatico, la bozza si salva subito (altrimenti l'ultima
  // modifica, es. la quantità appena scritta, andava persa).
  const persistRef = useRef(persistDraft);
  persistRef.current = persistDraft;
  useEffect(() => {
    if (!open) return;
    const flush = () => {
      if (document.visibilityState !== "hidden" || !pendingSaveRef.current) return;
      pendingSaveRef.current = false;
      void persistRef.current();
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [open]);

  // Riprende solo la bozza ancora aperta, mai l'invio o la creazione di un ordine.
  useEffect(() => {
    if (!open || !hasContent || saveState !== "error") return;
    const riprendi = () => { if (!pendingSaveRef.current) void persistRef.current(); };
    window.addEventListener("online", riprendi);
    return () => window.removeEventListener("online", riprendi);
  }, [open, hasContent, saveState]);

  // Avviso del browser se si chiude la scheda con salvataggio in corso o fallito.
  useEffect(() => {
    if (!open) return;
    const h = (e: BeforeUnloadEvent) => { if (pendingSaveRef.current || saveState === "saving" || saveState === "error") { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [open, saveState]);

  // ── Pre-riempimento Riordino → Ordina ──────────────────────────────
  // Fase 1: imposta cliente e azienda. Fase 2: quando lo storico prezzi del
  // cliente è caricato, costruisce le righe con i prezzi attuali (mai prezzi
  // storici non più validi: vale la stessa priorità dell'aggiunta manuale).
  const prefillAppliedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      prefillAppliedRef.current = false;
      return;
    }
    if (!prefill) return;
    if (formData.cliente_id !== prefill.cliente_id || formData.azienda_id !== prefill.azienda_id) {
      setFormData((prev) => ({
        ...prev,
        cliente_id: prefill.cliente_id,
        azienda_id: prefill.azienda_id,
        ...(prefill.data_ordine ? { data_ordine: prefill.data_ordine } : {}),
        ...(prefill.note != null ? { note: prefill.note } : {}),
        ...(prefill.sconto != null ? { sconto: decimalIt(prefill.sconto) } : {}),
        ...(prefill.sconto_merce != null ? { sconto_merce: decimalIt(prefill.sconto_merce) } : {}),
        ...(prefill.tipo_pagamento ? { tipo_pagamento: prefill.tipo_pagamento } : {}),
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill]);

  useEffect(() => {
    if (!open || !prefill || prefillAppliedRef.current) return;
    if (formData.cliente_id !== prefill.cliente_id || formData.azienda_id !== prefill.azienda_id) return;
    if (!allProdotti || productHistory === undefined || customPrices === undefined) return;

    const prodottiValidi = allProdotti.filter((p) => p.azienda_id === prefill.azienda_id);
    const righe: RigaOrdine[] = [];
    const mancanti: string[] = [];
    for (const r of prefill.righe) {
      const prodotto = prodottiValidi.find((p) => p.id === r.prodotto_id);
      if (!prodotto) {
        const altrove = allProdotti.find((p) => p.id === r.prodotto_id);
        mancanti.push(altrove ? `${altrove.nome} (non più dell'azienda selezionata)` : "un prodotto non più disponibile");
        continue;
      }
      if (righe.some((x) => x.prodotto_id === prodotto.id && !!x.is_omaggio === !!r.is_omaggio)) continue;
      const base = buildRiga(prodotto, Math.max(0, Math.round(r.quantita_cartoni)));
      if (prefill.origine !== "import") {
        righe.push(prefill.origine === "chat" && r.quantita_pezzi ? { ...base, quantita_pezzi: Math.max(0, Math.round(r.quantita_pezzi)) } : base);
        continue;
      }
      // Import documento: si tengono i valori letti dal file, tutti modificabili nel modulo.
      const prezzo = r.is_omaggio ? "0" : r.prezzo_unitario != null ? decimalIt(r.prezzo_unitario) : base.prezzo_unitario;
      righe.push({
        ...base,
        quantita_pezzi: Math.max(0, Math.round(r.quantita_pezzi ?? 0)),
        prezzo_unitario: prezzo,
        prezzo_baseline: prezzo,
        prezzo_source: r.is_omaggio || r.prezzo_unitario == null ? base.prezzo_source : "document",
        prezzo_source_info: r.prezzo_unitario == null ? base.prezzo_source_info : undefined,
        prezzo_dirty_prompted: r.is_omaggio ? true : base.prezzo_dirty_prompted,
        sc1: r.sc1 != null ? decimalIt(r.sc1) : base.sc1,
        sc2: r.sc2 != null ? decimalIt(r.sc2) : base.sc2,
        sc3: r.sc3 != null ? decimalIt(r.sc3) : base.sc3,
        is_omaggio: !!r.is_omaggio,
      });
    }
    setRigheOrdine(righe);
    if (righe.length > 0) setCurrentStep(1);
    if (mancanti.length > 0) {
      toast.warning(`Alcuni prodotti non sono stati caricati: ${mancanti.join(", ")}.`);
    }
    prefillAppliedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill, formData.cliente_id, formData.azienda_id, allProdotti, productHistory, customPrices]);

  // Cliente e Azienda: intera anagrafica (a blocchi), senza cestino, con alias
  // verificati, città e P.IVA nella ricerca.
  const { clientiOptions, aziendeOptions, statoClienti, statoAziende } = useOpzioniAnagrafica();

  const prodottiOptions = useMemo(() => {
    if (!formData.azienda_id || !allProdotti) return [];
    const prodotti = allProdotti.filter((p) => p.azienda_id === formData.azienda_id);
    return prodotti.map((p) => {
      const brand = brands?.find((b) => b.id === p.brand_id);
      return {
        value: p.id,
        label: `${p.nome} - ${formatCurrency(p.prezzo_listino)}`,
        searchTerms: [
          p.codice || "",
          p.formato || "",
          brand?.name || "",
          aziende?.find((a) => a.id === p.azienda_id)?.nome || "",
        ],
      };
    });
  }, [formData.azienda_id, allProdotti, brands, aziende]);

  const prodottiAzienda = useMemo(() => {
    if (!formData.azienda_id || !allProdotti) return [];
    return allProdotti.filter((p) => p.azienda_id === formData.azienda_id);
  }, [formData.azienda_id, allProdotti]);

  // Promozioni attive per il cliente/azienda selezionati
  const promozioniRilevanti = useMemo(() => {
    if (!formData.azienda_id) return [];
    return canvassAttive.filter(
      (c) =>
        c.azienda_id === formData.azienda_id &&
        (c.tutti_clienti || c.canvass_clienti?.some((cc) => cc.cliente_id === formData.cliente_id))
    );
  }, [formData.azienda_id, formData.cliente_id, canvassAttive]);

  // Promozioni che si applicano a prodotti specifici già nell'ordine
  const promozioniProdotti = useMemo(() => {
    if (righeOrdine.length === 0 || promozioniRilevanti.length === 0) return [];
    const prodottiInOrdine = righeOrdine.map((r) => r.prodotto_id);
    return promozioniRilevanti.filter((promo) =>
      promo.canvass_prodotti?.some((cp) => prodottiInOrdine.includes(cp.prodotto_id))
    );
  }, [righeOrdine, promozioniRilevanti]);

  const getPromoScSlot = (): "sc1" | "sc2" | "sc3" => {
    const azienda = aziende?.find((a) => a.id === formData.azienda_id);
    if (!azienda) return "sc1";
    const hasSc1 = (azienda.default_sc1 || 0) > 0;
    const hasSc2 = (azienda.default_sc2 || 0) > 0;
    if (hasSc1 && hasSc2) return "sc3";
    if (hasSc1) return "sc2";
    return "sc1";
  };

  const handleApplyPromo = (promo: Canvass) => {
    if (appliedPromos.includes(promo.id)) return;
    if (promo.proposal_id && !(promo.valore > 0)) {
      toast.info('Condizione omaggio concordata: aggiungi la riga omaggio dopo aver verificato quantità e minimo indicati.');
      return;
    }

    if (promo.tipo === "sconto_percentuale") {
      if (promo.canvass_prodotti && promo.canvass_prodotti.length > 0) {
        const scSlot = getPromoScSlot();
        const updatedRighe = righeOrdine.map((riga) => {
          const promoProduct = promo.canvass_prodotti?.find((cp) => cp.prodotto_id === riga.prodotto_id);
          if (promoProduct) {
            const scontoValue = promoProduct.valore_override ?? promo.valore;
            return { ...riga, [scSlot]: String(scontoValue).replace(".", ",") };
          }
          return riga;
        });
        setRigheOrdine(updatedRighe);
      } else {
        setFormData((prev) => ({
          ...prev,
          sconto: String(promo.valore).replace(".", ","),
        }));
      }
    } else if (promo.tipo === "prezzo_fisso") {
      if (promo.canvass_prodotti && promo.canvass_prodotti.length > 0) {
        const updatedRighe = righeOrdine.map((riga) => {
          const promoProduct = promo.canvass_prodotti?.find((cp) => cp.prodotto_id === riga.prodotto_id);
          if (promoProduct) {
            const prezzoFisso = promoProduct.valore_override ?? promo.valore;
            const prezzoStr = String(prezzoFisso).replace(".", ",");
            return { ...riga, prezzo_unitario: prezzoStr, prezzo_baseline: prezzoStr };
          }
          return riga;
        });
        setRigheOrdine(updatedRighe);
      }
    }

    setAppliedPromos((prev) => [...prev, promo.id]);
    toast.success(`Promozione "${promo.nome}" applicata!`);
  };

  // Applica automaticamente eventuali promozioni note quando si aggiunge un nuovo prodotto
  const applyPromoToNewProduct = (riga: RigaOrdine): RigaOrdine => {
    const scSlot = getPromoScSlot();
    for (const promo of promozioniRilevanti) {
      if (promo.proposal_id) continue;
      const promoProduct = promo.canvass_prodotti?.find((cp) => cp.prodotto_id === riga.prodotto_id);
      if (promoProduct) {
        const scontoValue = promoProduct.valore_override ?? promo.valore;
        if (promo.tipo === "sconto_percentuale") {
          return { ...riga, [scSlot]: String(scontoValue).replace(".", ",") };
        } else if (promo.tipo === "prezzo_fisso") {
          return { ...riga, prezzo_unitario: String(scontoValue).replace(".", ",") };
        }
      }
    }
    return riga;
  };

  // Costruisce una riga ordine per un prodotto: prezzo risolto con la stessa
  // priorità ovunque (prezzo personalizzato cliente → ultimo ordine → listino),
  // sconti da prodotto o da azienda. Usata sia dall'aggiunta manuale sia dal
  // pre-riempimento Riordino → Ordina.
  const buildRiga = (prodotto: (typeof prodottiAzienda)[number], quantitaCartoni = 0): RigaOrdine => {
    const azienda = aziende?.find((a) => a.id === formData.azienda_id);

    const getSc1 = () => (prodotto.sc1_default > 0 ? prodotto.sc1_default : azienda?.default_sc1 || 0);
    const getSc2 = () => (prodotto.sc2_default > 0 ? prodotto.sc2_default : azienda?.default_sc2 || 0);
    const getSc3 = () => (prodotto.sc3_default > 0 ? prodotto.sc3_default : azienda?.default_sc3 || 0);

    const resolved = resolveProductPrice({
      productId: prodotto.id,
      listPrice: prodotto.prezzo_listino,
      customPricesByProduct: customPriceMap,
      lastOrderByProduct: lastOrderMap,
    });
    const prezzoIniziale = String(resolved.price).replace(".", ",");

    return {
      prodotto_id: prodotto.id,
      prodotto_nome: prodotto.nome,
      prodotto_codice: prodotto.codice || undefined,
      prodotto_brand_id: prodotto.brand_id || undefined,
      prezzo_unitario: prezzoIniziale,
      quantita_pezzi: 0,
      quantita_cartoni: quantitaCartoni,
      pezzi_per_cartone: prodotto.pezzi_per_cartone,
      sc1: String(getSc1()).replace(".", ","),
      sc2: String(getSc2()).replace(".", ","),
      sc3: String(getSc3()).replace(".", ","),
      strati: prodotto.strati,
      cartoni_per_strato: prodotto.cartoni_per_strato,
      formato: prodotto.formato || null,
      prezzo_source: resolved.source,
      prezzo_source_info: resolved.lastOrderInfo,
      prezzo_baseline: prezzoIniziale,
      accisa_pezzo: prodotto.ha_accisa ? accisaValida(prodotto.accisa_pezzo) : null,
    };
  };

  const addProdottoObjectToOrder = (prodotto: Prodotto) => {
    if (righeOrdine.some((r) => r.prodotto_id === prodotto.id && !r.is_omaggio)) {
      toast.warning(`"${prodotto.nome}" è già nell'ordine: modifica la quantità della riga esistente.`);
      return;
    }
    const newRiga = buildRiga(prodotto);

    const availablePromo = promozioniRilevanti.find((promo) =>
      promo.canvass_prodotti?.some((cp) => cp.prodotto_id === prodotto.id)
    );
    if (availablePromo) {
      toast.info(`Promozione "${availablePromo.nome}" disponibile per questo prodotto. Clicca "Applica" nella sezione promozioni.`, {
        icon: <Gift className="h-4 w-4 text-primary" />,
        duration: 4000,
      });
    }

    setRigheOrdine((prev) => [...prev, newRiga]);
    setSelectedProdotto("");
  };

  const addProdottoToOrder = (id: string = selectedProdotto) => {
    if (!id) return;
    const prodotto = prodottiAzienda.find((p) => p.id === id);
    if (!prodotto) return;
    addProdottoObjectToOrder(prodotto);
  };

  // Creazione rapida dal selettore: richiede l'azienda, poi il prodotto
  // salvato nel catalogo viene aggiunto subito come riga modificabile.
  const openQuickProduct = () => {
    if (!formData.azienda_id) {
      toast.error("Seleziona prima l'azienda dell'ordine per creare un nuovo prodotto.");
      return;
    }
    setPickerOpen(false);
    setQuickProductOpen(true);
  };

  const handleQuickProductSaved = (prodotto: Prodotto) => {
    setQuickProductOpen(false);
    addProdottoObjectToOrder(prodotto);
    toast.success(`"${prodotto.nome}" aggiunto al catalogo e all'ordine. Ora imposta quantità, prezzo e sconti.`);
  };

  const updateRiga = (index: number, field: keyof RigaOrdine, value: number | string | boolean) => {
    const updated = [...righeOrdine];
    updated[index] = { ...updated[index], [field]: value } as RigaOrdine;
    setRigheOrdine(updated);
  };

  const removeRiga = (index: number) => {
    setRigheOrdine(righeOrdine.filter((_, i) => i !== index));
    setRemoveIndex(null);
  };

  // Una riga è "prezzo modificato" quando il valore digitato differisce da
  // quello proposto (personalizzato, ultimo applicato o listino) e non è già
  // stata posta la domanda per quella riga.
  const isPrezzoDirty = (riga?: RigaOrdine) =>
    !!riga &&
    !riga.is_omaggio &&
    !riga.prezzo_dirty_prompted &&
    parseDecimalInput(riga.prezzo_unitario) !== parseDecimalInput(riga.prezzo_baseline);

  const handlePrezzoBlur = (index: number) => {
    if (!isPrezzoDirty(righeOrdine[index])) return;
    setPriceConfirmIndex(index);
  };

  const markPrompted = (index: number) => {
    const updated = righeOrdine.map((r, i) => (i === index ? { ...r, prezzo_dirty_prompted: true } : r));
    setRigheOrdine(updated);
    setPriceConfirmIndex(null);
    return updated;
  };

  // Dopo la scelta: se restano altre righe con prezzo modificato le chiede in
  // sequenza, altrimenti prosegue con la creazione dell'ordine se in attesa.
  const afterPriceChoice = (updated: RigaOrdine[]) => {
    if (!pendingSubmit) return;
    const next = updated.findIndex((r) => isPrezzoDirty(r));
    if (next >= 0) {
      setPriceConfirmIndex(next);
      return;
    }
    setPendingSubmit(false);
    void doSubmit(updated);
  };

  const closePriceConfirm = (index: number) => {
    afterPriceChoice(markPrompted(index));
  };

  const handleSaveAsCustomerPrice = async () => {
    if (priceConfirmIndex === null) return;
    const index = priceConfirmIndex;
    const riga = righeOrdine[index];
    if (!riga || !formData.cliente_id || !formData.azienda_id) {
      closePriceConfirm(index);
      return;
    }
    await upsertCustomPrice.mutateAsync({
      customer_id: formData.cliente_id,
      company_id: formData.azienda_id,
      product_id: riga.prodotto_id,
      custom_price: parseDecimalInput(riga.prezzo_unitario),
    });
    closePriceConfirm(index);
  };

  const addOmaggioFromRiga = (index: number) => {
    const src = righeOrdine[index];
    if (!src) return;
    if (righeOrdine.some((r) => r.is_omaggio && r.prodotto_id === src.prodotto_id)) {
      toast.warning(`C'è già una riga omaggio per "${src.prodotto_nome}": modifica quella.`);
      return;
    }
    const omaggioRiga = creaOmaggio(src);
    const updated = [...righeOrdine];
    updated.splice(index + 1, 0, omaggioRiga);
    setRigheOrdine(updated);
    toast.success(`Aggiunta riga omaggio per "${src.prodotto_nome}"`, {
      icon: <Gift className="h-4 w-4 text-success" />,
    });
  };

  const rigaSubtotale = (riga: RigaOrdine): number => {
    if (riga.is_omaggio) return 0;
    const pezziTotali = riga.quantita_pezzi + riga.quantita_cartoni * riga.pezzi_per_cartone;
    const prezzoBase = pezziTotali * parseDecimalInput(riga.prezzo_unitario);
    const sc1 = parseDecimalInput(riga.sc1);
    const sc2 = parseDecimalInput(riga.sc2);
    const sc3 = parseDecimalInput(riga.sc3);
    const scontoTotale = 1 - (1 - sc1 / 100) * (1 - sc2 / 100) * (1 - sc3 / 100);
    return prezzoBase * (1 - scontoTotale);
  };

  const calcolaTotale = () => {
    const subtotale = righeOrdine.reduce((sum, riga) => sum + rigaSubtotale(riga), 0);
    const sconto = parseDecimalInput(formData.sconto);
    const scontoMerce = parseDecimalInput(formData.sconto_merce);
    return totaleNetto(subtotale, sconto, scontoMerce);
  };

  // Anteprima di "Completa strato/pallet": stesso calcolo del totale, con i cartoni proposti.
  const variazioneTotalePallet = (index: number, cartoni: number): number => {
    const subtotale = righeOrdine.reduce((sum, riga, i) => sum + rigaSubtotale(i === index ? { ...riga, quantita_cartoni: cartoni } : riga), 0);
    const nuovo = totaleNetto(subtotale, parseDecimalInput(formData.sconto), parseDecimalInput(formData.sconto_merce));
    return nuovo - calcolaTotale();
  };

  const calcolaProdottiTotali = () =>
    righeOrdine.reduce((sum, riga) => sum + riga.quantita_pezzi + riga.quantita_cartoni * riga.pezzi_per_cartone, 0);

  const problemsOf = (r: RigaOrdine) =>
    rowProblems({ ...r, prezzo: parseDecimalInput(r.prezzo_unitario), sc: [r.sc1, r.sc2, r.sc3].map(parseDecimalInput) });
  const righeConProblemi = righeOrdine.map((r, i) => ({ i, p: problemsOf(r) })).filter((x) => x.p.length > 0);

  const handleRiassortimento = () => {
    if (!productHistory || productHistory.products.length === 0) {
      toast.error("Nessun prodotto acquistato precedentemente da questo cliente/azienda");
      return;
    }

    // Solo prodotti ancora a catalogo: quelli eliminati restano negli ordini
    // passati ma non si possono più scegliere per i nuovi.
    const attivi = new Set((allProdotti ?? []).map((p) => p.id));
    const products = productHistory.products.filter((p) => attivi.has(p.prodotto_id));
    const esclusi = productHistory.products.length - products.length;
    const { defaults } = productHistory;
    if (products.length === 0) {
      toast.error("I prodotti degli ordini precedenti non sono più a catalogo");
      return;
    }

    setFormData((prev) => ({
      ...prev,
      sconto: String(defaults.sconto || 0).replace(".", ","),
      sconto_merce: String(defaults.sconto_merce || 0).replace(".", ","),
      // Nessun recupero del pagamento precedente: resta la dicitura scelta.
      tipo_pagamento: prev.tipo_pagamento,
    }));

    const newRighe: RigaOrdine[] = products.map((p) => {
      const custom = customPriceMap.get(p.prodotto_id);
      const prezzo = custom ? custom.custom_price : p.last_prezzo_unitario;
      const prezzoStr = String(prezzo).replace(".", ",");
      return {
        prodotto_id: p.prodotto_id,
        prodotto_nome: p.prodotto_nome,
        prodotto_codice: p.prodotto_codice || undefined,
        prodotto_brand_id: p.brand_id || undefined,
        prezzo_unitario: prezzoStr,
        quantita_pezzi: 0,
        quantita_cartoni: 0,
        pezzi_per_cartone: p.pezzi_per_cartone,
        sc1: String(p.last_sc1).replace(".", ","),
        sc2: String(p.last_sc2).replace(".", ","),
        sc3: String(p.last_sc3).replace(".", ","),
        strati: p.strati,
        cartoni_per_strato: p.cartoni_per_strato,
        formato: p.formato,
        prezzo_source: custom ? ("custom" as const) : ("last_order" as const),
        prezzo_source_info: custom
          ? undefined
          : {
              date: p.last_order_date,
              orderCode: p.last_ordine_codice,
              price: p.last_prezzo_unitario,
              quantitaCartoni: p.last_quantita_cartoni,
              quantitaPezzi: p.last_quantita_pezzi,
            },
        prezzo_baseline: prezzoStr,
      };
    });

    setRigheOrdine(newRighe);
    toast.success(`${products.length} prodotti caricati da ${productHistory.totalOrders} ordini precedenti`, {
      description: esclusi > 0 ? `${esclusi} ${esclusi === 1 ? "prodotto eliminato dal catalogo è stato escluso" : "prodotti eliminati dal catalogo sono stati esclusi"}.` : undefined,
    });
  };

  // Se l'utente ha modificato un prezzo e ha toccato direttamente "Crea Ordine"
  // (senza che il blur facesse in tempo a mostrare il pannello), la domanda
  // viene posta qui prima di salvare.
  const handleSubmit = async () => {
    if (righeOrdine.length === 0) return;
    if (righeConProblemi.length > 0) {
      setShowProblems(true);
      setCurrentStep(1);
      toast.error(`Correggi ${righeConProblemi.length} ${righeConProblemi.length === 1 ? "riga" : "righe"} prima di creare l'ordine.`);
      return;
    }
    const dirtyIndex = righeOrdine.findIndex((r) => isPrezzoDirty(r));
    if (dirtyIndex >= 0) {
      setPendingSubmit(true);
      setPriceConfirmIndex(dirtyIndex);
      return;
    }
    await doSubmit(righeOrdine);
  };

  const doSubmit = async (righe: RigaOrdine[]) => {
    if (righe.length === 0 || submitLock.current) return;
    submitLock.current = true;
    try {

    const totale = calcolaTotale();
    const prodottiCount = calcolaProdottiTotali();



    setStatoSalvataggio("salvataggio");
    setErroreSalvataggio(null);
    // Stesso ID a ogni tentativo: doppio tocco o risposta persa = un solo ordine.
    if (!idOrdineRef.current) idOrdineRef.current = nuovoIdOrdine();
    const ordine = await createOrdine.mutateAsync({
      id: idOrdineRef.current,
      cliente_id: formData.cliente_id || undefined,
      azienda_id: formData.azienda_id || undefined,
      prodotti: prodottiCount,
      totale,
      note: formData.note || undefined,
      sconto: parseDecimalInput(formData.sconto),
      sconto_merce: parseDecimalInput(formData.sconto_merce),
      tipo_pagamento: formData.tipo_pagamento,
      data_ordine: formData.data_ordine,
      condizioni_commerciali: formData.condizioni_commerciali.trim() || null,
      data_consegna_prevista: formData.data_consegna_prevista || null,
      destinazione_consegna: formData.destinazione_consegna.trim() || null,
      note_consegna: formData.note_consegna.trim() || null,
    });

    // Se l'ordine era già salvato da un tentativo precedente, le righe (salvate
    // tutte insieme o nessuna) potrebbero esserci già: non si duplicano.
    if (!ordine.id || ordine.id !== idOrdineRef.current) throw new RigheDaVerificare();
    const righeGiaSalvate = ordine.gia_salvato && righeGiaPresenti(
      await supabase.from("ordini_righe").select("id", { count: "exact", head: true }).eq("ordine_id", ordine.id),
      righe.length,
    );
    if (!righeGiaSalvate) {
      const salvate = await createRigheBatch.mutateAsync(
        righe.map((riga) => ({
          ordine_id: ordine.id,
          prodotto_id: riga.prodotto_id,
          quantita_pezzi: riga.quantita_pezzi,
          quantita_cartoni: riga.quantita_cartoni,
          // Confezione al momento della vendita: le modifiche future al catalogo non riscrivono lo storico.
          pezzi_per_cartone: riga.pezzi_per_cartone > 0 ? riga.pezzi_per_cartone : null,
          prezzo_unitario: riga.is_omaggio ? 0 : parseDecimalInput(riga.prezzo_unitario),
          sc1: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc1),
          sc2: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc2),
          sc3: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc3),
          is_omaggio: !!riga.is_omaggio,
          // Inviata solo se presente: senza prodotti con accisa il salvataggio resta identico.
          ...(accisaValida(riga.accisa_pezzo) ? { accisa_pezzo: accisaValida(riga.accisa_pezzo) } : {}),
        }))
      );
      verificaRigheCreate(ordine.id, righe.length, salvate);
    }

    const cliente = clienti?.find((c) => c.id === formData.cliente_id);
    const azienda = aziende?.find((a) => a.id === formData.azienda_id);

    const promozioniApplicate = appliedPromos
      .map((promoId) => {
        const promo = canvassAttive.find((c) => c.id === promoId);
        return promo ? { nome: promo.nome, tipo: promo.tipo, valore: promo.valore } : null;
      })
      .filter(Boolean) as { nome: string; tipo: string; valore: number }[];

    const proforma: OrdineCreato["proforma"] = {
      ordine_id: ordine.id,
      azienda_id: ordine.azienda_id,
      codice: ordine.codice || `ORD-${ordine.id.slice(0, 8)}`,
      created_at: ordine.created_at,
      data_ordine: formData.data_ordine,
      cliente_nome: cliente?.nome || "N/A",
      cliente_indirizzo: cliente?.indirizzo || undefined,
      cliente_citta: cliente?.citta || undefined,
      cliente_cap: cliente?.cap || undefined,
      cliente_piva: cliente?.partita_iva || undefined,
      azienda_nome: azienda?.nome || "N/A",
      azienda_indirizzo: azienda?.indirizzo || undefined,
      azienda_citta: azienda?.citta || undefined,
      tipo_pagamento: formData.tipo_pagamento,
      sconto: parseDecimalInput(formData.sconto),
      sconto_merce: parseDecimalInput(formData.sconto_merce),
      totale,
      note: formData.note || undefined,
      condizioni_commerciali: formData.condizioni_commerciali.trim() || null,
      data_consegna_prevista: formData.data_consegna_prevista || null,
      destinazione_consegna: formData.destinazione_consegna.trim() || null,
      note_consegna: formData.note_consegna.trim() || null,
      righe: righe.map((riga) => {
        const promoForProduct = promozioniRilevanti.find((promo) =>
          promo.canvass_prodotti?.some((cp) => cp.prodotto_id === riga.prodotto_id)
        );
        const brandName = brands?.find((b) => b.id === riga.prodotto_brand_id)?.name;
        return {
          prodotto_codice: riga.prodotto_codice,
          prodotto_nome: riga.prodotto_nome,
          prodotto_brand: brandName,
          prezzo_unitario: riga.is_omaggio ? 0 : parseDecimalInput(riga.prezzo_unitario),
          quantita_pezzi: riga.quantita_pezzi,
          quantita_cartoni: riga.quantita_cartoni,
          pezzi_per_cartone: riga.pezzi_per_cartone,
          sc1: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc1),
          sc2: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc2),
          sc3: riga.is_omaggio ? 0 : parseDecimalInput(riga.sc3),
          is_omaggio: !!riga.is_omaggio,
          promo_applicata: promoForProduct?.nome,
          promo_tipo: promoForProduct?.tipo,
          promo_valore: promoForProduct?.valore,
        };
      }),
      promozioni_applicate: promozioniApplicate.length > 0 ? promozioniApplicate : undefined,
    };

    // L'ordine è salvato: la bozza non serve più.
    saveSeq.current += 1;
    const id = draftIdRef.current;
    if (id) {
      // Bozza nata da un'email: l'origine passa all'ordine salvato (prima che la bozza sparisca).
      // Senza la migrazione 0040 la funzione non esiste: si ignora, l'ordine è comunque salvato.
      try { await supabase.rpc("agente_email_bozza_convertita" as never, { p_bozza: id, p_ordine: ordine.id } as never); } catch { /* nessuna origine da aggiornare */ }
    }
    if (id) { try { await deleteOrderDraft(id); } catch { /* la bozza resta visibile e si può eliminare a mano */ } void invalidateOrderDrafts(queryClient); }
    idOrdineRef.current = null;
    setStatoSalvataggio("salvato");
    closeNow();
    onOrderCreated({
      proforma,
      cliente: cliente?.nome,
      azienda: azienda?.nome,
      codice: ordine.codice,
      totale: ordine.totale,
    });
    } catch (err) {
      // I dati del modulo restano: si può riprovare, con lo stesso ID ordine.
      setStatoSalvataggio("errore");
      setErroreSalvataggio(err instanceof RigheDaVerificare ? err.message : messaggioErroreSalvataggio(err));
    } finally {
      submitLock.current = false;
    }
  };

  const isSubmitting = statoSalvataggio === "salvataggio" || createOrdine.isPending || createRigheBatch.isPending;
  // Il catalogo dipende dal fornitore: con prodotti già inseriti il cambio
  // chiede conferma, mai una cancellazione silenziosa delle righe.
  const applicaAzienda = (id: string) => {
    setFormData((prev) => ({ ...prev, azienda_id: id }));
    setRigheOrdine([]);
    setSelectedProdotto("");
  };
  const cambiaAzienda = (id: string) => {
    if (!id || id === formData.azienda_id) return;
    if (righeOrdine.length > 0) setAziendaInAttesa(id);
    else applicaAzienda(id);
  };

  const selectedClienteName = clienti?.find((c) => c.id === formData.cliente_id)?.nome;
  const selectedAziendaName = aziende?.find((a) => a.id === formData.azienda_id)?.nome;
  const selectedCliente = clienti?.find((c) => c.id === formData.cliente_id);
  const clienteStatusLabel = selectedCliente?.status === "premium" ? "Premium" : selectedCliente?.status === "nuovo" ? "Nuovo" : "Standard";
  const steps = [
    { label: "Cliente e azienda", short: "Cliente", icon: UserRound },
    { label: "Prodotti e quantità", short: "Prodotti", icon: PackagePlus },
    { label: "Condizioni e consegna", short: "Condizioni", icon: SlidersHorizontal },
    { label: "Riepilogo e invio", short: "Riepilogo", icon: ReceiptText },
  ];
  const LAST_STEP = steps.length - 1;
  const canGoTo = (index: number) => index === 0 || (!!formData.azienda_id && (index === 1 || righeOrdine.length > 0));
  const qty = orderTotals(righeOrdine.map((r) => ({ ...r, pezzi_per_cartone: r.pezzi_per_cartone })));
  const nf = (n: number) => n.toLocaleString("it-IT");
  const saveBadge =
    saveState === "saving" ? { icon: CloudUpload, text: "Salvataggio in corso", cls: "text-order-muted" }
    : saveState === "saved" ? { icon: CircleCheck, text: "Bozza salvata", cls: "text-success" }
    : saveState === "error" ? { icon: CloudOff, text: "Errore di salvataggio", cls: "text-destructive" }
    : null;
  const subtotaleRighe = righeOrdine.reduce((sum, r) => sum + rigaSubtotale(r), 0);
  const totale = calcolaTotale();
  const scontoPct = parseDecimalInput(formData.sconto);
  const scontoMerce = parseDecimalInput(formData.sconto_merce);
  const omaggiCount = righeOrdine.filter((r) => r.is_omaggio).length;
  const prodottiIdsInOrdine = new Set(righeOrdine.map((r) => r.prodotto_id));
  const pickerProducts = prodottiAzienda.map((p) => ({
    id: p.id,
    nome: p.nome,
    codice: p.codice,
    formato: p.formato,
    pezzi_per_cartone: p.pezzi_per_cartone,
    prezzo_listino: p.prezzo_listino,
    brand: brands?.find((b) => b.id === p.brand_id)?.name,
  }));
  const fieldCls = "h-11 w-full min-w-0 rounded-lg border-order-line bg-order-paper text-base sm:text-sm";

  const SectionTitle = ({ n, title, hint }: { n: string; title: string; hint?: string }) => (
    <div className="mb-3 flex items-baseline gap-2">
      <span className="text-xs font-semibold tabular-nums text-order-muted">{n}</span>
      <h3 className="text-base font-semibold">{title}</h3>
      {hint && <span className="ml-auto text-xs text-order-muted">{hint}</span>}
    </div>
  );

  // Il totale è il dato protagonista: su iPhone ha una riga sua (prima era in
  // un terzo di riga e veniva troncato, es. "93,24…"); da sm affianca i conteggi.
  const TotalsStrip = ({ compact }: { compact?: boolean }) => compact ? (
    // Barra sopra i pulsanti (telefono/tablet): una riga sola, il totale prende lo spazio che serve.
    <div className="flex items-end justify-between gap-3" aria-live="polite">
      <p className="min-w-0 text-xs text-order-muted">
        <span className="block font-bold uppercase tracking-wide text-order-ink">Cartoni · pezzi</span>
        <span className={`text-base font-bold tabular-nums ${qty.completo ? "text-order-ink" : "text-warning"}`}>{nf(qty.cartoni)} · {nf(qty.pezzi)}{!qty.completo && "*"}</span>
      </p>
      <p className="shrink-0 text-right text-xs">
        <span className="block font-bold uppercase tracking-wide text-order-ink">Totale ordine</span>
        <span className="whitespace-nowrap text-xl font-bold tracking-tight tabular-nums text-order-blue">{formatCurrency(totale)}</span>
      </p>
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-live="polite">
      <div className="col-span-2 min-w-0 sm:order-last sm:col-span-1 sm:text-right">
        <p className="text-xs font-bold uppercase tracking-wide text-order-ink">Totale ordine</p>
        <p className="whitespace-nowrap text-3xl font-bold leading-tight tracking-tight tabular-nums text-order-blue">{formatCurrency(totale)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-order-ink">Cartoni totali</p>
        <p className="text-3xl font-bold leading-tight tracking-tight tabular-nums text-order-ink">{nf(qty.cartoni)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-order-ink">Pezzi totali</p>
        <p className={`text-3xl font-bold leading-tight tracking-tight tabular-nums ${qty.completo ? "text-order-ink" : "text-warning"}`}>{nf(qty.pezzi)}{!qty.completo && "*"}</p>
      </div>
    </div>
  );

  const QtyNotes = () => (
    <div className="space-y-1 text-xs text-order-muted">
      <p className="tabular-nums">{qty.referenze} {qty.referenze === 1 ? "referenza" : "referenze"}{qty.pezziSfusi > 0 ? ` · di cui ${nf(qty.pezziSfusi)} pz sfusi` : ""} · omaggi esclusi dai totali venduti</p>
      {(qty.omaggioCartoni > 0 || qty.omaggioPezzi > 0) && (
        <p className="tabular-nums text-success">Omaggi: {nf(qty.omaggioCartoni)} ct · {nf(qty.omaggioPezzi)} pz — da consegnare in tutto {nf(qty.daConsegnarePezzi)} pz</p>
      )}
      {!qty.completo && <p className="text-warning">* Pezzi per cartone mancanti su {qty.righeSenzaConfezione} {qty.righeSenzaConfezione === 1 ? "riga" : "righe"}: totale pezzi incompleto.</p>}
    </div>
  );

  const accisaOrdine = accisaTotale(righeOrdine);
  const AccisaNote = () =>
    accisaOrdine > 0 ? (
      <div className="mt-3 space-y-1 border-t border-order-line pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-order-muted">Accisa (a parte, omaggi esclusi)</span>
          <span className="tabular-nums text-order-ink">{formatCurrency(accisaOrdine)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-order-muted">Totale con accisa</span>
          <span className="font-semibold tabular-nums text-order-ink">{formatCurrency(totale + accisaOrdine)}</span>
        </div>
        <p className="text-xs text-order-muted">Il totale ordine resta l'imponibile: fatturato e provvigioni non includono l'accisa.</p>
      </div>
    ) : null;

  const SummaryRow = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-order-muted">{label}</span>
      <span className={`tabular-nums ${strong ? "font-semibold text-order-ink" : "text-order-ink"}`}>{value}</span>
    </div>
  );

  const ReviewBlock = ({ title, step, children }: { title: string; step: number; children: React.ReactNode }) => (
    <div className="min-w-0 rounded-xl border border-order-line bg-order-surface p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-order-muted">{title}</h4>
        <Button type="button" variant="ghost" size="sm" className="h-9 px-2 text-xs font-semibold text-order-blue hover:bg-order-blue/10" onClick={() => setCurrentStep(step)}>
          Modifica
        </Button>
      </div>
      {children}
    </div>
  );

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="inset-0 left-0 top-0 flex h-[100dvh] max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-order-paper p-0 text-order-ink sm:left-1/2 sm:top-1/2 sm:h-[min(92dvh,900px)] sm:w-[calc(100vw-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border sm:border-order-line lg:max-w-6xl">
        {/* Intestazione compatta: titolo, totale, avanzamento */}
        <DialogHeader data-nascondi-in-ricerca className="shrink-0 space-y-4 border-b border-order-line bg-order-paper px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-left sm:px-6 sm:pt-6">
          <div className="flex items-start justify-between gap-4 pr-10">
            <div className="min-w-0">
              <DialogTitle className="text-xl font-bold sm:text-2xl">Nuovo ordine</DialogTitle>
              <DialogDescription className="mt-0.5 truncate text-xs text-order-muted sm:text-sm">
                {selectedClienteName || "Nessun cliente"}{selectedAziendaName ? ` · ${selectedAziendaName}` : ""} · {format(new Date(`${formData.data_ordine}T12:00:00`), "dd/MM/yyyy")}
              </DialogDescription>
            </div>
            {saveBadge && (
              <span className={`flex shrink-0 items-center gap-1 text-xs font-medium ${saveBadge.cls}`} role="status">
                <saveBadge.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{saveBadge.text}</span>
              </span>
            )}
          </div>
          {saveState === "error" && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs">
              <span className="text-destructive">Bozza non salvata. Tieni aperto il modulo fino al salvataggio.</span>
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => void persistDraft()}>Riprova</Button>
            </div>
          )}

          <ol className="flex items-center gap-2" aria-label="Avanzamento ordine">
            {steps.map((step, index) => {
              const active = index === currentStep;
              const complete = index < currentStep;
              const enabled = canGoTo(index);
              return (
                <li key={step.label} className={`flex min-w-0 items-center gap-2 ${active ? "flex-[2]" : "flex-1"}`}>
                  <button
                    type="button"
                    disabled={!enabled}
                    onClick={() => enabled && setCurrentStep(index)}
                    aria-current={active ? "step" : undefined}
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg pr-2 text-left disabled:cursor-not-allowed"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors duration-200 ${
                        active
                          ? "border-order-blue bg-order-blue text-primary-foreground"
                          : complete
                            ? "border-order-blue/40 bg-order-blue/10 text-order-blue"
                            : "border-order-line bg-order-surface text-order-muted"
                      }`}
                    >
                      {complete ? <Check className="h-3.5 w-3.5" /> : index + 1}
                    </span>
                    <span className={`truncate text-sm ${active ? "font-semibold text-order-ink" : complete ? "text-order-ink" : "text-order-muted"} ${active ? "" : "hidden sm:inline"}`}>
                      <span className="lg:hidden">{step.short}</span><span className="hidden lg:inline">{step.label}</span>
                    </span>
                  </button>
                  {index < steps.length - 1 && (
                    // "Step Track": il tratto si riempie quando il passaggio è completato.
                    <span className="relative h-px flex-1 overflow-hidden bg-order-line">
                      <span className={`absolute inset-0 origin-left bg-order-blue/40 transition-transform duration-200 ease-out ${complete ? "scale-x-100" : "scale-x-0"}`} />
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
            <div className="mx-auto max-w-3xl px-4 py-4 sm:px-6 sm:py-6">
            {/* ── 1. Cliente ─────────────────────────────── */}
            <section className={currentStep === 0 ? "space-y-6" : "hidden"}>
              <div>
                <SectionTitle n="01" title="Cliente" hint="Facoltativo" />
                <div className="min-w-0 space-y-3 rounded-xl border border-order-line bg-order-surface p-4 shadow-sm sm:p-6">
                  <SearchableSelect modalita="inline" id="nuovo-ordine-cliente" ariaLabel="Cliente" options={clientiOptions} value={formData.cliente_id} onValueChange={(v) => setFormData((prev) => ({ ...prev, cliente_id: v }))} selectedLabel={selectedClienteName} placeholder="Cerca e seleziona il cliente" searchPlaceholder="Nome, città, P.IVA…" emptyMessage="Nessun cliente trovato" className={fieldCls} {...statoClienti} />
                  {selectedCliente && (
                    <div className="min-w-0 rounded-lg bg-order-paper p-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 break-words text-sm font-semibold leading-snug">{selectedCliente.nome}</p>
                        <span className="shrink-0 rounded-full bg-order-blue/10 px-2 py-0.5 text-xs font-semibold text-order-blue">{clienteStatusLabel}</span>
                      </div>
                      <p className="mt-1 break-words text-xs text-order-muted">
                        {[selectedCliente.indirizzo, selectedCliente.citta, selectedCliente.provincia].filter(Boolean).join(" · ") || "Indirizzo N/D"}
                      </p>
                      <p className="mt-2 text-xs tabular-nums text-order-muted">
                        {selectedCliente.ordini_count ?? 0} ordini nello storico
                        {selectedCliente.partita_iva && ` · P.IVA ${selectedCliente.partita_iva}`}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <SectionTitle n="02" title="Fornitore e data" />
                <div className="grid min-w-0 gap-4 rounded-xl border border-order-line bg-order-surface p-4 shadow-sm sm:grid-cols-2 sm:p-6">
                  <div className="min-w-0 space-y-2">
                    <Label className="text-xs text-order-muted">Azienda fornitrice <span className="text-destructive">*</span></Label>
                    <SearchableSelect
                      modalita="inline"
                      id="nuovo-ordine-azienda"
                      ariaLabel="Azienda fornitrice"
                      options={aziendeOptions}
                      value={formData.azienda_id}
                      onValueChange={cambiaAzienda}
                      selectedLabel={selectedAziendaName}
                      {...statoAziende}
                      placeholder="Seleziona fornitore"
                      searchPlaceholder="Cerca fornitore…"
                      emptyMessage="Nessuna azienda trovata"
                      className={`${fieldCls} ${!formData.azienda_id ? "border-order-line" : ""}`}
                    />
                    {!formData.azienda_id && fornitoriAbituali.length === 0 && <p className="text-xs text-order-muted">Necessaria per scegliere i prodotti.</p>}
                    {fornitoriAbituali.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs text-order-muted">Fornitori del cliente</p>
                        <div className="flex flex-wrap gap-2">
                          {fornitoriAbituali.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={formData.azienda_id === f.id}
                              onClick={() => cambiaAzienda(f.id)}
                              className="chip min-h-11 max-w-full"
                            >
                              <span className="truncate">{f.nome}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="nuovo-ordine-data" className="text-xs text-order-muted">Data ordine</Label>
                    <div className="relative min-w-0">
                      <CalendarDays className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-order-muted" />
                      <Input id="nuovo-ordine-data" type="date" className={`${fieldCls} block appearance-none pl-10 text-left [&::-webkit-date-and-time-value]:text-left`} value={formData.data_ordine} onChange={(e) => setFormData({ ...formData, data_ordine: e.target.value })} />
                    </div>
                  </div>
                </div>
              </div>

            </section>

            {/* ── 2. Prodotti ────────────────────────────── */}
            <section className={currentStep === 1 ? "space-y-4" : "hidden"}>
              {promozioniRilevanti.length > 0 && <PromozioniAttiveAlert promozioni={promozioniRilevanti} appliedPromos={appliedPromos} onApply={handleApplyPromo} />}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  disabled={prodottiAzienda.length === 0}
                  className="flex h-12 min-w-0 shrink-0 items-center sm:flex-1 gap-3 rounded-xl border border-order-line bg-order-surface px-4 text-left text-base text-order-muted shadow-sm transition-colors duration-150 hover:border-order-blue/50 disabled:opacity-50 sm:text-sm"
                >
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="truncate">Cerca e aggiungi prodotti…</span>
                  <span className="ml-auto shrink-0 text-xs tabular-nums">{prodottiAzienda.length}</span>
                </button>
                {formData.cliente_id && productHistory && productHistory.products.length > 0 && (
                  <Button type="button" variant="outline" className="h-12 shrink-0 gap-2 rounded-xl border-order-line bg-order-surface text-order-ink hover:bg-order-paper" onClick={handleRiassortimento}>
                    <RefreshCw className="h-4 w-4" />
                    Riassortimento ({productHistory.products.length})
                  </Button>
                )}
              </div>
              {prodottiAzienda.length === 0 && <p className="text-sm text-order-muted">Nessun prodotto in catalogo per questo fornitore: aprilo e usa “Nuovo prodotto”.</p>}

              {righeOrdine.length === 0 ? (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-order-line p-6 text-center">
                  <ShoppingBag className="mb-3 h-6 w-6 text-order-muted" />
                  <p className="text-sm font-semibold">L’ordine è ancora vuoto</p>
                  <p className="mt-1 text-xs text-order-muted">Aggiungi i prodotti con la ricerca qui sopra.</p>
                  <Button type="button" className="mt-4 h-11 gap-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90" onClick={() => setPickerOpen(true)}>
                    <Plus className="h-4 w-4" /> Aggiungi prodotto
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between px-1 text-xs text-order-muted">
                    <span><Bump value={righeOrdine.length} className="tabular-nums">{righeOrdine.length}</Bump> righe{omaggiCount > 0 ? ` · ${omaggiCount} omaggi` : ""}</span>
                    {showProblems && righeConProblemi.length > 0 && <span className="flex items-center gap-1 font-medium text-destructive"><AlertTriangle className="h-3 w-3" /> {righeConProblemi.length} da correggere</span>}
                  </div>
                  {righeOrdine.map((riga, index) => (
                    <OrdineRigaEditor
                      key={`${riga.prodotto_id}-${index}`}
                      prodottoNome={riga.prodotto_nome} prodottoCodice={riga.prodotto_codice} formato={riga.formato} pezziPerCartone={riga.pezzi_per_cartone}
                      problems={showProblems ? problemsOf(riga) : problemsOf(riga).filter((p) => p === "Pezzi per cartone da completare")}
                      strati={riga.strati} cartoniPerStrato={riga.cartoni_per_strato} isOmaggio={riga.is_omaggio}
                      prezzoUnitario={riga.prezzo_unitario} quantitaPezzi={riga.quantita_pezzi} quantitaCartoni={riga.quantita_cartoni}
                      sc1={riga.sc1} sc2={riga.sc2} sc3={riga.sc3} subtotale={rigaSubtotale(riga)}
                      prezzoSourceLabel={riga.is_omaggio ? undefined : PRICE_SOURCE_LABELS[riga.prezzo_source]} prezzoSourceInfo={riga.prezzo_source_info}
                      onBlurPrezzo={() => handlePrezzoBlur(index)} onChangePrezzo={(v) => updateRiga(index, "prezzo_unitario", v)}
                      onChangeQuantitaPezzi={(v) => updateRiga(index, "quantita_pezzi", v)} onChangeQuantitaCartoni={(v) => updateRiga(index, "quantita_cartoni", v)}
                      onChangeSc1={(v) => updateRiga(index, "sc1", v)} onChangeSc2={(v) => updateRiga(index, "sc2", v)} onChangeSc3={(v) => updateRiga(index, "sc3", v)}
                      onRemove={() => setRemoveIndex(index)} onAddOmaggio={riga.is_omaggio ? undefined : () => addOmaggioFromRiga(index)}
                      pallet={{ ...cartoniProdotto(righeOrdine, riga.prodotto_id), variazioneTotale: (c) => variazioneTotalePallet(index, c) }}
                    />
                  ))}
                  <Button type="button" variant="outline" className="h-12 w-full gap-2 rounded-xl border-dashed border-order-line bg-transparent text-order-ink hover:bg-order-surface" onClick={() => setPickerOpen(true)}>
                    <Plus className="h-4 w-4" /> Aggiungi altro prodotto
                  </Button>
                </div>
              )}
            </section>

            {/* ── 3. Condizioni, pagamento e consegna ─────── */}
            <section className={currentStep === 2 ? "space-y-6" : "hidden"}>
              <div>
                <SectionTitle n="01" title="Pagamento e sconti" />
                <div className="grid min-w-0 grid-cols-2 gap-3 rounded-xl border border-order-line bg-order-surface p-4 shadow-sm sm:p-6">
                  <div className="col-span-2 min-w-0 space-y-2">
                    <Label className="text-xs text-order-muted">Pagamento</Label>
                    <Select value={formData.tipo_pagamento} onValueChange={(v) => setFormData({ ...formData, tipo_pagamento: v })}>
                      <SelectTrigger className={fieldCls} aria-label="Tipo pagamento"><SelectValue /></SelectTrigger>
                      <SelectContent>{TIPI_PAGAMENTO.map((tipo) => <SelectItem key={tipo} value={tipo} className="min-h-11">{tipo}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-2"><Label htmlFor="no-sconto" className="text-xs text-order-muted">Sconto in fattura %</Label><Input id="no-sconto" type="text" inputMode="decimal" className={`${fieldCls} text-right tabular-nums`} value={formData.sconto} onChange={(e) => setFormData({ ...formData, sconto: e.target.value })} placeholder="0" /></div>
                  <div className="min-w-0 space-y-2"><Label htmlFor="no-merce" className="text-xs text-order-muted">Sconto merce €</Label><Input id="no-merce" type="text" inputMode="decimal" className={`${fieldCls} text-right tabular-nums`} value={formData.sconto_merce} onChange={(e) => setFormData({ ...formData, sconto_merce: e.target.value })} placeholder="0,00" /></div>
                  {(parseDecimalInput(formData.sconto) < 0 || parseDecimalInput(formData.sconto) >= 100) && <p className="col-span-2 text-xs text-destructive">Lo sconto in fattura deve essere tra 0 e 99,99%.</p>}
                  <div className="col-span-2 min-w-0 space-y-2"><Label htmlFor="no-cond" className="text-xs text-order-muted">Condizioni commerciali</Label><Textarea id="no-cond" className="min-h-20 rounded-lg border-order-line bg-order-paper text-base sm:text-sm" value={formData.condizioni_commerciali} onChange={(e) => setFormData({ ...formData, condizioni_commerciali: e.target.value })} placeholder="Es. promo in corso, premi, accordi particolari" /></div>
                </div>
              </div>
              {currentStep === 2 && righeOrdine.some(r => !r.is_omaggio) && (
                <Simulatore key={JSON.stringify([formData.azienda_id, formData.cliente_id, formData.sconto, formData.sconto_merce, righeOrdine.map(r => [r.prodotto_id, r.quantita_cartoni])])}
                  righe={righeOrdine} sconto={formData.sconto} abbuono={scontoMerce}
                  subtotale={rigaSubtotale} totale={totale}
                  applica={(righe, sconto) => {
                    setRigheOrdine(righe);
                    setFormData(prev => ({ ...prev, sconto }));
                    toast.success("Simulazione applicata. Controlla il riepilogo prima di creare l’ordine.");
                  }} />
              )}
              <div>
                <SectionTitle n="02" title="Consegna" hint="Facoltativo" />
                <div className="grid min-w-0 gap-3 rounded-xl border border-order-line bg-order-surface p-4 shadow-sm sm:grid-cols-2 sm:p-6">
                  <div className="min-w-0 space-y-2"><Label htmlFor="no-cons-data" className="text-xs text-order-muted">Data consegna prevista</Label><div className="min-w-0 overflow-hidden"><Input id="no-cons-data" type="date" className={`${fieldCls} block min-w-0 max-w-full appearance-none text-left`} value={formData.data_consegna_prevista} onChange={(e) => setFormData({ ...formData, data_consegna_prevista: e.target.value })} /></div></div>
                  <div className="min-w-0 space-y-2"><Label htmlFor="no-cons-dest" className="text-xs text-order-muted">Destinazione</Label><Input id="no-cons-dest" className={fieldCls} value={formData.destinazione_consegna} onChange={(e) => setFormData({ ...formData, destinazione_consegna: e.target.value })} placeholder="Se diversa dalla sede del cliente" /></div>
                  <div className="min-w-0 space-y-2 sm:col-span-2"><Label htmlFor="no-cons-note" className="text-xs text-order-muted">Note di consegna</Label><Input id="no-cons-note" className={fieldCls} value={formData.note_consegna} onChange={(e) => setFormData({ ...formData, note_consegna: e.target.value })} placeholder="Orari, scarico, referente" /></div>
                  <div className="min-w-0 space-y-2 sm:col-span-2"><Label htmlFor="no-note" className="text-xs text-order-muted">Note per il fornitore</Label><Textarea id="no-note" className="min-h-20 rounded-lg border-order-line bg-order-paper text-base sm:text-sm" value={formData.note} onChange={(e) => setFormData({ ...formData, note: e.target.value })} placeholder="Indicazioni riportate sulla proforma" /></div>
                </div>
              </div>
            </section>

            {/* ── 4. Riepilogo e invio ───────────────────── */}
            <section className={currentStep === 3 ? "space-y-4" : "hidden"}>
              <div className="rounded-xl border border-order-blue/30 bg-order-surface p-4 shadow-sm sm:p-6">
                <TotalsStrip />
                <div className="mt-3"><QtyNotes /></div>
                <AccisaNote />
              </div>
              {prefill?.origine === "import" && prefill.totale_documento != null && prefill.totale_documento > 0 && (() => {
                const diff = calcolaTotale() - prefill.totale_documento;
                const ok = Math.abs(diff) < 0.05;
                return (
                  <div className={`rounded-xl border p-4 text-sm ${ok ? "border-success/30 bg-success/10" : "border-warning/30 bg-warning/10"}`}>
                    <p className="font-semibold">{ok ? "Totale uguale al documento importato" : "Il totale è diverso dal documento importato"}</p>
                    <p className="mt-1 text-xs tabular-nums text-order-muted">
                      Documento: {formatCurrency(prefill.totale_documento)} · Ordine: {formatCurrency(calcolaTotale())}
                      {!ok && ` · Differenza: ${diff > 0 ? "+" : ""}${formatCurrency(diff)}`}
                    </p>
                    {!ok && <p className="mt-1 text-xs text-order-muted">Controlla cartoni, prezzi, sconti e omaggi prima di salvare.</p>}
                  </div>
                );
              })()}
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <ReviewBlock title="Cliente" step={0}>
                  <p className="break-words text-sm font-semibold leading-snug">{selectedClienteName || "Nessun cliente"}</p>
                  {selectedCliente?.citta && <p className="mt-0.5 text-xs text-order-muted">{selectedCliente.citta}</p>}
                </ReviewBlock>
                <ReviewBlock title="Fornitore" step={0}>
                  <p className="break-words text-sm font-semibold leading-snug">{selectedAziendaName || "—"}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-order-muted">
                    {format(new Date(`${formData.data_ordine}T12:00:00`), "dd/MM/yyyy")} · {formData.tipo_pagamento}
                  </p>
                </ReviewBlock>
              </div>

              <ReviewBlock title={`Prodotti · ${righeOrdine.length}`} step={1}>
                <ul className="divide-y divide-order-line">
                  {righeOrdine.map((r, i) => (
                    <li key={`${r.prodotto_id}-${i}`} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm leading-snug">{r.prodotto_nome}</p>
                        <p className="mt-0.5 text-xs tabular-nums text-order-muted">
                          {r.quantita_cartoni > 0 && `${nf(r.quantita_cartoni)} ${r.quantita_cartoni === 1 ? "cartone" : "cartoni"}${r.pezzi_per_cartone > 0 ? ` × ${r.pezzi_per_cartone} pz` : ""}`}
                          {r.quantita_cartoni > 0 && r.quantita_pezzi > 0 && " + "}
                          {r.quantita_pezzi > 0 && `${nf(r.quantita_pezzi)} sfusi`}
                          {r.quantita_cartoni === 0 && r.quantita_pezzi === 0 && "Quantità 0"}
                          {r.pezzi_per_cartone > 0 ? ` = ${nf(r.quantita_pezzi + r.quantita_cartoni * r.pezzi_per_cartone)} pz` : r.quantita_cartoni > 0 ? " · pezzi N/D" : ""}
                          {!r.is_omaggio && ` · ${r.prezzo_unitario} € a pezzo`}
                        </p>
                      </div>
                      <span className={`shrink-0 text-sm font-semibold tabular-nums ${r.is_omaggio ? "text-success" : ""}`}>
                        {r.is_omaggio ? "Omaggio" : formatCurrency(rigaSubtotale(r))}
                      </span>
                    </li>
                  ))}
                </ul>
              </ReviewBlock>

              <ReviewBlock title="Condizioni e consegna" step={2}>
                <div className="space-y-1 text-sm">
                  <p>{formData.tipo_pagamento}</p>
                  {formData.condizioni_commerciali.trim() && <p className="whitespace-pre-wrap text-order-muted">{formData.condizioni_commerciali}</p>}
                  {formData.data_consegna_prevista && <p className="text-order-muted">Consegna prevista {format(new Date(`${formData.data_consegna_prevista}T12:00:00`), "dd/MM/yyyy")}</p>}
                  {formData.destinazione_consegna.trim() && <p className="text-order-muted">{formData.destinazione_consegna}</p>}
                  {formData.note_consegna.trim() && <p className="text-order-muted">{formData.note_consegna}</p>}
                  {formData.note.trim() && <p className="whitespace-pre-wrap text-order-muted">Note: {formData.note}</p>}
                </div>
              </ReviewBlock>

              <div className="space-y-2 rounded-xl border border-order-blue/30 bg-order-surface p-4 shadow-sm lg:hidden">
                <SummaryRow label="Subtotale righe" value={formatCurrency(subtotaleRighe)} />
                {scontoPct > 0 && <SummaryRow label={`Sconto ${formData.sconto}%`} value={`-${formatCurrency(subtotaleRighe * scontoPct / 100)}`} />}
                {scontoMerce > 0 && <SummaryRow label="Sconto merce" value={`-${formatCurrency(scontoMerce)}`} />}
                <div className="flex items-baseline justify-between border-t border-order-line pt-2">
                  <span className="text-sm font-semibold">Totale ordine</span>
                  <span className="text-2xl font-bold tabular-nums text-order-blue">{formatCurrency(totale)}</span>
                </div>
              </div>
            </section>
            </div>
          </div>

          {/* Riepilogo laterale (solo computer) */}
          <aside className="hidden w-80 shrink-0 flex-col border-l border-order-line bg-order-surface lg:flex">
            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-order-muted">Riepilogo</p>
                <p className="mt-2 break-words text-sm font-semibold leading-snug">{selectedClienteName || "Nessun cliente"}</p>
                <p className="mt-0.5 break-words text-xs text-order-muted">{selectedAziendaName || "Fornitore da scegliere"}</p>
              </div>
              <div className="space-y-4">
                <div><p className="text-xs font-bold uppercase tracking-wide">Cartoni totali</p><p className="text-4xl font-bold tracking-tight tabular-nums">{nf(qty.cartoni)}</p></div>
                <div><p className="text-xs font-bold uppercase tracking-wide">Pezzi totali</p><p className={`text-4xl font-bold tracking-tight tabular-nums ${qty.completo ? "" : "text-warning"}`}>{nf(qty.pezzi)}{!qty.completo && "*"}</p></div>
                <QtyNotes />
                <AccisaNote />
                <SummaryRow label="Pagamento" value={formData.tipo_pagamento} />
              </div>
              <div className="space-y-2 border-t border-order-line pt-4">
                <SummaryRow label="Subtotale" value={formatCurrency(subtotaleRighe)} />
                {scontoPct > 0 && <SummaryRow label={`Sconto ${formData.sconto}%`} value={`-${formatCurrency(subtotaleRighe * scontoPct / 100)}`} />}
                {scontoMerce > 0 && <SummaryRow label="Sconto merce" value={`-${formatCurrency(scontoMerce)}`} />}
              </div>
            </div>
            <div className="border-t border-order-line p-6">
              <p className="text-xs text-order-muted">Totale ordine</p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-order-blue">{formatCurrency(totale)}</p>
            </div>
          </aside>
        </div>

        {/* Totali sempre visibili su telefono e tablet, sopra i pulsanti */}
        {currentStep > 0 && currentStep < LAST_STEP && (
          <div data-nascondi-in-ricerca className="shrink-0 border-t border-order-line bg-order-paper px-4 py-3 sm:px-6 lg:hidden">
            <TotalsStrip compact />
          </div>
        )}
        {/* Barra azioni fissa, rispetta la safe area */}
        <div data-nascondi-in-ricerca className="shrink-0 border-t border-order-line bg-order-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-4">
          {statoSalvataggio === "errore" && erroreSalvataggio && currentStep === LAST_STEP && (
            <p role="alert" className="mb-2 flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{erroreSalvataggio}
            </p>
          )}
          <DialogFooter className="flex flex-row items-center gap-2 sm:justify-between sm:space-x-0">
            {currentStep === 0 ? (
              <Button variant="outline" className="h-11 rounded-lg border-order-line" onClick={() => handleOpenChange(false)}>Annulla</Button>
            ) : (
              <Button variant="outline" className="h-11 rounded-lg border-order-line" onClick={() => setCurrentStep((step) => Math.max(0, step - 1))}><ChevronLeft className="h-4 w-4" />Indietro</Button>
            )}
            <div className="hidden min-w-0 flex-1 sm:block" />
            {currentStep < LAST_STEP ? (
              <Button className="h-11 flex-1 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 sm:flex-none sm:px-6" onClick={() => setCurrentStep((step) => Math.min(LAST_STEP, step + 1))} disabled={currentStep === 0 ? !formData.azienda_id : righeOrdine.length === 0}>
                {currentStep === 0 ? "Prodotti" : currentStep === 1 ? "Condizioni" : "Riepilogo"}<ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button className="h-11 flex-1 gap-2 rounded-lg bg-order-blue font-semibold text-primary-foreground hover:bg-order-blue/90 sm:flex-none sm:px-6" onClick={handleSubmit} disabled={isSubmitting || righeOrdine.length === 0}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                <span className="truncate">{isSubmitting ? "Salvataggio in corso…" : statoSalvataggio === "errore" ? `Riprova · ${formatCurrency(totale)}` : `Crea ordine · ${formatCurrency(totale)}`}</span>
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>

    <ProductPicker
      open={pickerOpen}
      onOpenChange={setPickerOpen}
      products={pickerProducts}
      inOrder={prodottiIdsInOrdine}
      onPick={(id) => addProdottoToOrder(id)}
      onCreateNew={openQuickProduct}
    />

    <NuovoProdottoRapidoDialog
      open={quickProductOpen}
      onOpenChange={setQuickProductOpen}
      aziendaId={formData.azienda_id}
      aziendaNome={aziende?.find((a) => a.id === formData.azienda_id)?.nome}
      existingProducts={prodottiAzienda}
      onSaved={handleQuickProductSaved}
    />

      <AlertDialog open={removeIndex !== null} onOpenChange={(v) => !v && setRemoveIndex(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare la riga?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeIndex !== null && <>«{righeOrdine[removeIndex]?.prodotto_nome}»{righeOrdine[removeIndex]?.is_omaggio ? " (omaggio)" : ""} sarà tolto dall'ordine. Il prodotto resta nel catalogo.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Annulla</AlertDialogCancel>
            <AlertDialogAction className="h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => removeIndex !== null && removeRiga(removeIndex)}>Elimina riga</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aziendaInAttesa !== null} onOpenChange={(v) => !v && setAziendaInAttesa(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cambiare fornitore?</AlertDialogTitle>
            <AlertDialogDescription>
              {righeOrdine.length === 1 ? "La riga inserita è" : `Le ${righeOrdine.length} righe inserite sono`} del catalogo di {selectedAziendaName ?? "questo fornitore"}: passando a {aziende?.find((a) => a.id === aziendaInAttesa)?.nome ?? "un altro fornitore"} verranno tolte dall'ordine.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Tieni il fornitore</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={() => { if (aziendaInAttesa) applicaAzienda(aziendaInAttesa); setAziendaInAttesa(null); }}>Cambia e togli le righe</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={exitConfirm} onOpenChange={setExitConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Uscire dall'ordine?</AlertDialogTitle>
            <AlertDialogDescription>
              {saveState === "saved"
                ? "La bozza è salvata: la ritrovi in Ordini → Bozze e puoi riprenderla quando vuoi. Non viene conteggiata in statistiche e KPI."
                : saveState === "error"
                  ? "L'ultima modifica non è stata salvata. Se esci ora potresti perderla."
                  : "Salvataggio della bozza in corso…"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel className="h-11">Continua l'ordine</AlertDialogCancel>
            {saveState === "error" && <Button variant="outline" className="h-11" onClick={() => void persistDraft()}>Riprova salvataggio</Button>}
            <AlertDialogAction className="h-11" disabled={saveState === "saving"} onClick={() => { setExitConfirm(false); closeNow(); }}>
              {saveState === "error" ? "Esci senza salvare" : "Esci, la bozza resta"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={priceConfirmIndex !== null} onOpenChange={(v) => !v && priceConfirmIndex !== null && closePriceConfirm(priceConfirmIndex)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Prezzo modificato</AlertDialogTitle>
            <AlertDialogDescription>
              {priceConfirmIndex !== null && (
                <>
                  Hai cambiato il prezzo di <strong>{righeOrdine[priceConfirmIndex]?.prodotto_nome}</strong> rispetto
                  a quello proposto ({PRICE_SOURCE_LABELS[righeOrdine[priceConfirmIndex]?.prezzo_source ?? "list"]}).
                  Vuoi applicarlo solo a questo ordine o salvarlo come prezzo riservato per il cliente?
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
