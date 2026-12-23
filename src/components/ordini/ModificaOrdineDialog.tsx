import { useEffect, useMemo, useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
import { SearchableSelect } from "@/components/ui/searchable-select";
import { AlertTriangle, Gift, Loader2, PackagePlus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useOpzioniAnagrafica } from "@/hooks/useOpzioniAnagrafica";
import { useProdotti } from "@/hooks/useProdotti";
import { cartoniProdotto } from "@/lib/pallet";
import { useBrands } from "@/hooks/useBrands";
import { useOrdiniRighe } from "@/hooks/useOrdiniRighe";
import type { Ordine } from "@/hooks/useOrdini";
import { useClientProductHistory } from "@/hooks/useClientProductHistory";
import { useCustomerProductPrices } from "@/hooks/useCustomerProductPrices";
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
import {
  confezioneRiga,
  differenzePrezzoCliente,
  differenzeRighe,
  righeIncompatibili,
  subtotaleRiga,
  totaleDaSalvare,
  totaleMerce,
  pezziVenduti,
  type RigaModifica,
} from "@/lib/modificaOrdine";
import { messaggioErroreSalvataggio, nuovoIdOrdine } from "@/lib/salvataggioOrdine";
import { registraErrore } from "@/lib/registroErrori";
import { useStatiEmail } from "@/hooks/useOrderEmail";
import { statoEmail } from "@/lib/statiEmail";

type EditRiga = {
  id: string;
  prodotto_id: string;
  prodotto_nome: string;
  quantita_pezzi: number;
  quantita_cartoni: number;
  prezzo_unitario: string;
  /** Confezione registrata nella riga alla vendita (catalogo solo come ripiego). */
  pezzi_per_cartone: number;
  /** Riga storica senza confezione registrata: si usa il catalogo attuale. */
  confezione_da_catalogo?: boolean;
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

const numerica = (r: EditRiga): RigaModifica => ({
  id: r.id,
  prodotto_id: r.prodotto_id,
  isNew: r.isNew,
  is_omaggio: !!r.is_omaggio,
  quantita_pezzi: r.quantita_pezzi,
  quantita_cartoni: r.quantita_cartoni,
  pezzi_per_cartone: r.pezzi_per_cartone,
  prezzo_unitario: parseDecimalInput(r.prezzo_unitario),
  sc1: parseDecimalInput(r.sc1),
  sc2: parseDecimalInput(r.sc2),
  sc3: parseDecimalInput(r.sc3),
  accisa_pezzo: r.accisa_pezzo ?? null,
});

/** La funzione atomica non è ancora nel database (migrazione 0056 non applicata). */
const rpcAssente = (e: unknown) => {
  const x = e as { code?: string; message?: string; status?: number } | null;
  return !!x && (x.code === "PGRST202" || x.code === "42883" || /Could not find the function|salva_modifica_ordine/i.test(x.message ?? ""));
};

export function ModificaOrdineDialog({ ordine, open, onOpenChange }: ModificaOrdineDialogProps) {
  const queryClient = useQueryClient();
  // Il modulo nasce già con i dati dell'ordine: non esiste un istante con i
  // campi vuoti che un evento del selettore (Safari su iPhone) possa salvare.
  const [editFormData, setEditFormData] = useState<EditForm>(() => formFromOrdine(ordine));
  const [pickerOpen, setPickerOpen] = useState(false);
  // Riga incompatibile da sostituire con un prodotto della nuova azienda.
  const [sostituisciId, setSostituisciId] = useState<string | null>(null);
  const [editRighe, setEditRighe] = useState<EditRiga[]>([]);
  const [selectedProdotto, setSelectedProdotto] = useState("");
  const [priceConfirmIndex, setPriceConfirmIndex] = useState<number | null>(null);
  // true quando la conferma prezzo è stata aperta dal salvataggio.
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [salvando, setSalvando] = useState(false);
  // Pannello di ricerca aperto: su iPhone il riquadro dei pulsanti si nasconde
  // per lasciare all'elenco lo spazio sopra la tastiera.
  const [ricercaAperta, setRicercaAperta] = useState(false);
  const [erroreSalvataggio, setErroreSalvataggio] = useState<string | null>(null);
  const [conflitto, setConflitto] = useState(false);
  // Prezzi riservati scelti in modifica: si scrivono solo se l'ordine viene
  // salvato (Annulla lascia intatti i listini).
  const [prezziRiservati, setPrezziRiservati] = useState<Map<string, number>>(new Map());

  // Una sola operazione per serie di tentativi: un doppio tocco o un nuovo
  // tentativo dopo una risposta persa non salvano due volte.
  const opIdRef = useRef<string | null>(null);
  const inCorsoRef = useRef(false);
  const versioneRef = useRef<number | null>(ordine?.version ?? null);
  const formIniziale = useRef<EditForm>(formFromOrdine(ordine));
  const righeOriginali = useRef<RigaModifica[]>([]);

  const toccato = () => {
    opIdRef.current = null;
    setErroreSalvataggio(null);
  };
  // Aggiornamento di un solo campo sullo stato più recente: un evento in
  // ritardo non può riportare gli altri campi ai valori vecchi.
  const setField = <K extends keyof EditForm>(key: K, value: EditForm[K]) => {
    toccato();
    setEditFormData((prev) => ({ ...prev, [key]: value }));
  };

  const { clienti, aziende, clientiOptions, aziendeOptions, statoClienti, statoAziende } = useOpzioniAnagrafica();
  const righeQuery = useOrdiniRighe(open ? ordine?.id : undefined);
  const { data: righeForEdit } = righeQuery;
  const { data: allProdotti } = useProdotti();
  const { data: brands } = useBrands();
  const { data: productHistory } = useClientProductHistory(
    editFormData.cliente_id || undefined,
    editFormData.azienda_id || undefined
  );
  const { data: customPrices } = useCustomerProductPrices(
    editFormData.cliente_id || undefined,
    editFormData.azienda_id || undefined
  );
  // Condizioni riservate del cliente originale: servono solo a riconoscerle
  // (mai trasferite al nuovo cliente).
  const { data: prezziClienteOriginale } = useCustomerProductPrices(
    ordine?.cliente_id || undefined,
    ordine?.azienda_id || undefined
  );

  const customPriceMap = useMemo(
    () => new Map((customPrices ?? []).map((cp) => [cp.product_id, cp])),
    [customPrices]
  );
  const lastOrderMap = useMemo(
    () => new Map((productHistory?.products ?? []).map((p) => [p.prodotto_id, p])),
    [productHistory]
  );

  // Inizializza una sola volta per apertura: un aggiornamento in background
  // dell'elenco ordini non deve riportare i campi ai valori vecchi.
  const inizializzatoRef = useRef<string | null>(null);
  const righeCaricateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      inizializzatoRef.current = null;
      righeCaricateRef.current = null;
      setPendingSubmit(false);
      setPriceConfirmIndex(null);
      return;
    }
    if (!ordine || inizializzatoRef.current === ordine.id) return;
    inizializzatoRef.current = ordine.id;
    const f = formFromOrdine(ordine);
    formIniziale.current = f;
    versioneRef.current = ordine.version ?? null;
    opIdRef.current = null;
    setEditFormData(f);
    setEditRighe([]);
    setPrezziRiservati(new Map());
    setConflitto(false);
    setErroreSalvataggio(null);
    // Righe sempre fresche all'apertura (mai quelle in cache di un'altra sessione).
    void queryClient.invalidateQueries({ queryKey: ["ordini_righe", ordine.id] });
  }, [ordine, open, queryClient]);

  // Righe caricate una sola volta per ordine, solo da una lettura completa e
  // aggiornata: un refetch in background non sovrascrive prezzi e quantità.
  useEffect(() => {
    if (!open || !ordine || righeCaricateRef.current === ordine.id) return;
    if (!righeForEdit || righeQuery.isFetching || righeQuery.isError) return;
    righeCaricateRef.current = ordine.id;
    const righe = righeForEdit.map((r): EditRiga => {
      const conf = confezioneRiga(r.pezzi_per_cartone, r.prodotti?.pezzi_per_cartone);
      return {
        id: r.id,
        prodotto_id: r.prodotto_id,
        prodotto_nome: r.prodotti?.nome || "Prodotto",
        quantita_pezzi: r.quantita_pezzi,
        quantita_cartoni: r.quantita_cartoni,
        prezzo_unitario: String(r.prezzo_unitario).replace(".", ","),
        pezzi_per_cartone: conf.ppc,
        confezione_da_catalogo: conf.daCatalogo,
        sc1: String(r.sc1 || 0).replace(".", ","),
        sc2: String(r.sc2 || 0).replace(".", ","),
        sc3: String(r.sc3 || 0).replace(".", ","),
        is_omaggio: !!r.is_omaggio,
        accisa_pezzo: r.accisa_pezzo ?? null,
        prezzo_baseline: String(r.prezzo_unitario).replace(".", ","),
      };
    });
    righeOriginali.current = righe.map(numerica);
    setEditRighe(righe);
  }, [righeForEdit, righeQuery.isFetching, righeQuery.isError, open, ordine]);

  const righePronte = !!ordine && righeCaricateRef.current === ordine.id;

  const updateEditRiga = (index: number, field: keyof EditRiga, value: number | string) => {
    toccato();
    setEditRighe((prev) => prev.map((r, i) => (i === index ? ({ ...r, [field]: value } as EditRiga) : r)));
  };

  const removeEditRiga = (index: number) => {
    toccato();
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
      id: nuovoIdOrdine(),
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
    toccato();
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

  // Azienda di ogni prodotto delle righe (dalla riga caricata o dal catalogo).
  const aziendaProdotto = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const p of allProdotti ?? []) m.set(p.id, p.azienda_id);
    for (const r of righeForEdit ?? []) if (r.prodotti?.azienda_id) m.set(r.prodotto_id, r.prodotti.azienda_id);
    return m;
  }, [allProdotti, righeForEdit]);
  // Ordine già spedito all'azienda: le modifiche restano nel CRM e non partono
  // da sole; l'agente decide se mandare una rettifica.
  const statiEmail = useStatiEmail(ordine?.id ? [ordine.id] : []);
  const statoInvio = ordine?.id && !statiEmail.isError ? statoEmail(statiEmail.data?.[ordine.id]) : null;
  const giaInviato = statoInvio === "inviata" || statoInvio === "confermata" || statoInvio === "incerta";

  const incompatibili = useMemo(
    () => (righePronte ? righeIncompatibili(editRighe, editFormData.azienda_id, (id) => aziendaProdotto.get(id)) : []),
    [righePronte, editRighe, editFormData.azienda_id, aziendaProdotto]
  );

  // Cambio cliente: righe con prezzi legati a condizioni riservate.
  const clienteCambiato = !!ordine && editFormData.cliente_id !== (ordine.cliente_id || "");
  const differenzePrezzo = useMemo(() => {
    if (!clienteCambiato || !righePronte) return [];
    const listino = new Map((allProdotti ?? []).map((p) => [p.id, p.prezzo_listino]));
    return differenzePrezzoCliente({
      righe: editRighe.map((r) => ({ id: r.id, prodotto_id: r.prodotto_id, prezzo_unitario: parseDecimalInput(r.prezzo_unitario), is_omaggio: r.is_omaggio })),
      riservatiNuovo: new Map((customPrices ?? []).map((c) => [c.product_id, Number(c.custom_price)])),
      riservatiVecchio: new Map((prezziClienteOriginale ?? []).map((c) => [c.product_id, Number(c.custom_price)])),
      prezzoSenzaRiservati: (id) => {
        const l = listino.get(id);
        if (l == null && !lastOrderMap.has(id)) return null;
        return resolveProductPrice({ productId: id, listPrice: Number(l ?? 0), customPricesByProduct: new Map(), lastOrderByProduct: lastOrderMap }).price;
      },
    });
  }, [clienteCambiato, righePronte, editRighe, customPrices, prezziClienteOriginale, allProdotti, lastOrderMap]);

  const applicaPrezzi = (ids: string[]) => {
    const proposti = new Map(differenzePrezzo.map((d) => [d.id, d.proposto]));
    toccato();
    setEditRighe((prev) =>
      prev.map((r) => {
        const p = proposti.get(r.id);
        if (p == null || !ids.includes(r.id)) return r;
        const s = String(p).replace(".", ",");
        return { ...r, prezzo_unitario: s, prezzo_baseline: s, prezzo_dirty_prompted: true };
      })
    );
  };

  // Cliente e azienda dell'ordine: se non sono più tra le scelte (es. nel
  // cestino) il campo mostra comunque il nome storico, ma non vengono proposti.
  const nomeCliente = clienti?.find((c) => c.id === editFormData.cliente_id)?.nome
    ?? (editFormData.cliente_id === ordine?.cliente_id ? ordine?.clienti?.nome || "Cliente dell'ordine" : undefined);
  const nomeAzienda = aziende?.find((a) => a.id === editFormData.azienda_id)?.nome
    ?? (editFormData.azienda_id === ordine?.azienda_id ? ordine?.aziende?.nome || "Azienda dell'ordine" : undefined);
  const tipiPagamento = useMemo(
    () => (editFormData.tipo_pagamento && !TIPI_PAGAMENTO.includes(editFormData.tipo_pagamento) ? [editFormData.tipo_pagamento, ...TIPI_PAGAMENTO] : TIPI_PAGAMENTO),
    [editFormData.tipo_pagamento]
  );

  const nuovaRigaDaProdotto = (prodottoId: string): EditRiga | null => {
    const prodotto = prodottiAzienda.find((p) => p.id === prodottoId);
    if (!prodotto) return null;
    const resolved = resolveProductPrice({
      productId: prodotto.id,
      listPrice: prodotto.prezzo_listino,
      customPricesByProduct: customPriceMap,
      lastOrderByProduct: lastOrderMap,
    });
    const prezzoIniziale = String(resolved.price).replace(".", ",");
    return {
      id: nuovoIdOrdine(),
      prodotto_id: prodotto.id,
      prodotto_nome: prodotto.nome,
      quantita_pezzi: 0,
      quantita_cartoni: 0,
      prezzo_unitario: prezzoIniziale,
      // Confezione fissata ora: un cambio successivo del catalogo non la tocca.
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
  };

  const addProdottoToOrder = (prodottoId: string = selectedProdotto) => {
    if (!prodottoId) return;
    // Sostituzione di una riga incompatibile: stesse quantità, nuovo prodotto.
    if (sostituisciId) {
      const vecchia = editRighe.find((r) => r.id === sostituisciId);
      const nuova = nuovaRigaDaProdotto(prodottoId);
      setSostituisciId(null);
      if (!vecchia || !nuova) return;
      toccato();
      setEditRighe((prev) => prev.map((r) => (r.id === vecchia.id ? { ...nuova, quantita_cartoni: vecchia.quantita_cartoni, quantita_pezzi: vecchia.quantita_pezzi, is_omaggio: vecchia.is_omaggio, prezzo_unitario: vecchia.is_omaggio ? "0" : nuova.prezzo_unitario } : r)));
      toast.success(`"${vecchia.prodotto_nome}" sostituito con "${nuova.prodotto_nome}": controlla le quantità`);
      return;
    }
    const nuovaRiga = nuovaRigaDaProdotto(prodottoId);
    if (!nuovaRiga) return;
    if (editRighe.some((r) => r.prodotto_id === nuovaRiga.prodotto_id && !r.is_omaggio)) {
      toast.warning(`"${nuovaRiga.prodotto_nome}" è già nell'ordine: modifica le quantità della sua riga.`);
      return;
    }
    toccato();
    setEditRighe((prev) => [...prev, nuovaRiga]);
    setSelectedProdotto("");
    toast.success(`Aggiunto "${nuovaRiga.prodotto_nome}": inserisci le quantità`);
  };

  const isPrezzoDirty = (riga?: EditRiga) =>
    !!riga &&
    !riga.is_omaggio &&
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

  // Il prezzo riservato si registra solo quando l'ordine viene salvato.
  const handleSaveAsCustomerPrice = () => {
    if (priceConfirmIndex === null) return;
    const index = priceConfirmIndex;
    const riga = editRighe[index];
    if (riga && editFormData.cliente_id && editFormData.azienda_id) {
      setPrezziRiservati((prev) => new Map(prev).set(riga.prodotto_id, parseDecimalInput(riga.prezzo_unitario)));
    }
    closePriceConfirm(index);
  };

  const editNumeriche = editRighe.map(numerica);
  const rigaSubtotale = (riga: EditRiga): number => subtotaleRiga(numerica(riga));
  const calcolaEditTotale = () =>
    totaleMerce(editNumeriche, parseDecimalInput(editFormData.sconto), parseDecimalInput(editFormData.sconto_merce));
  // Anteprima di "Completa strato/pallet": stesso calcolo del totale, con i cartoni proposti.
  const variazioneTotalePallet = (index: number, cartoni: number): number =>
    totaleMerce(editNumeriche.map((r, i) => (i === index ? { ...r, quantita_cartoni: cartoni } : r)), parseDecimalInput(editFormData.sconto), parseDecimalInput(editFormData.sconto_merce)) - calcolaEditTotale();
  const catalogoPallet = (prodottoId: string) => allProdotti?.find((p) => p.id === prodottoId);
  const calcolaEditProdottiTotali = () => pezziVenduti(editNumeriche);
  const senzaRigheStoriche = righePronte && righeOriginali.current.length === 0 && editRighe.length === 0;
  // Ordine storico senza righe analitiche: il totale resta quello registrato.
  const totaleMostrato = senzaRigheStoriche ? Number(ordine?.totale ?? 0) : calcolaEditTotale();

  // Se il prezzo è stato modificato e si tocca subito "Salva Modifiche", la
  // domanda viene posta qui prima di scrivere sull'ordine.
  const handleSaveEdit = async () => {
    if (!ordine || inCorsoRef.current) return;
    const dirtyIndex = editRighe.findIndex((r) => isPrezzoDirty(r));
    if (dirtyIndex >= 0) {
      setPendingSubmit(true);
      setPriceConfirmIndex(dirtyIndex);
      return;
    }
    await doSaveEdit(editRighe);
  };

  const doSaveEdit = async (righe: EditRiga[]) => {
    if (!ordine || inCorsoRef.current) return;
    if (!righePronte) {
      toast.error("Prodotti dell'ordine non ancora caricati: attendi o tocca Riprova.");
      return;
    }
    // Un campo vuoto non deve mai cancellare cliente, azienda, data o
    // pagamento già registrati sull'ordine.
    const clienteId = editFormData.cliente_id || ordine.cliente_id || null;
    const aziendaId = editFormData.azienda_id || ordine.azienda_id || null;
    if (!clienteId || !aziendaId) {
      toast.error("Scegli cliente e azienda prima di salvare.");
      return;
    }
    if (incompatibili.length > 0) {
      toast.error(`${incompatibili.length === 1 ? "Un prodotto non è" : `${incompatibili.length} prodotti non sono`} della nuova azienda: sostituiscili o toglili prima di salvare.`);
      return;
    }
    const vuote = righe.filter((r) => r.isNew && r.quantita_pezzi + r.quantita_cartoni === 0);
    if (vuote.length > 0) {
      toast.error(`Inserisci le quantità di "${vuote[0].prodotto_nome}" o toglilo dall'ordine.`);
      return;
    }

    const correnti = righe.map(numerica);
    const diff = differenzeRighe(righeOriginali.current, correnti);
    const f0 = formIniziale.current;
    const sconto = parseDecimalInput(editFormData.sconto);
    const scontoMerce = parseDecimalInput(editFormData.sconto_merce);
    const tot = totaleDaSalvare({
      righe: correnti,
      righeCambiate: diff.cambiate,
      scontoPct: sconto,
      scontoMerce,
      scontoPctPrima: parseDecimalInput(f0.sconto),
      scontoMercePrima: parseDecimalInput(f0.sconto_merce),
    });
    // Solo i campi davvero cambiati: nessuna riscrittura inutile.
    const testata: Record<string, string | number | null> = {};
    if (clienteId !== (ordine.cliente_id || null)) testata.cliente_id = clienteId;
    if (aziendaId !== (ordine.azienda_id || null)) testata.azienda_id = aziendaId;
    if (editFormData.data_ordine && editFormData.data_ordine !== f0.data_ordine) testata.data_ordine = editFormData.data_ordine;
    if (editFormData.tipo_pagamento && editFormData.tipo_pagamento !== f0.tipo_pagamento) testata.tipo_pagamento = editFormData.tipo_pagamento;
    if (editFormData.note !== f0.note) testata.note = editFormData.note;
    if (editFormData.sconto !== f0.sconto) testata.sconto = sconto;
    if (editFormData.sconto_merce !== f0.sconto_merce) testata.sconto_merce = scontoMerce;
    if (tot) {
      testata.totale = Math.round(tot.totale * 100) / 100;
      testata.prodotti = tot.prodotti;
    }
    if (!diff.cambiate && Object.keys(testata).length === 0 && prezziRiservati.size === 0) {
      toast.info("Nessuna modifica da salvare.");
      onOpenChange(false);
      return;
    }

    inCorsoRef.current = true;
    setSalvando(true);
    setErroreSalvataggio(null);
    opIdRef.current ??= nuovoIdOrdine();
    const nuoveJson = diff.nuove.map((r) => ({
      id: r.id,
      prodotto_id: r.prodotto_id,
      quantita_pezzi: r.quantita_pezzi,
      quantita_cartoni: r.quantita_cartoni,
      pezzi_per_cartone: r.pezzi_per_cartone || null,
      prezzo_unitario: r.is_omaggio ? 0 : r.prezzo_unitario,
      sc1: r.sc1,
      sc2: r.sc2,
      sc3: r.sc3,
      is_omaggio: !!r.is_omaggio,
      accisa_pezzo: accisaValida(r.accisa_pezzo) ?? null,
    }));
    const aggiornateJson = diff.aggiornate.map((r) => ({
      id: r.id,
      quantita_pezzi: r.quantita_pezzi,
      quantita_cartoni: r.quantita_cartoni,
      prezzo_unitario: r.is_omaggio ? 0 : r.prezzo_unitario,
      sc1: r.sc1,
      sc2: r.sc2,
      sc3: r.sc3,
    }));

    try {
      let fonti: unknown[] = [];
      const { data, error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>)(
        "salva_modifica_ordine",
        {
          p_operazione: opIdRef.current,
          p_ordine_id: ordine.id,
          p_versione_attesa: versioneRef.current,
          p_testata: testata,
          p_righe_aggiornate: aggiornateJson,
          p_righe_nuove: nuoveJson,
          p_righe_rimosse: diff.rimosse,
        }
      );
      if (error && rpcAssente(error)) {
        // Migrazione 0056 non ancora applicata: stesso salvataggio a passi,
        // con le stesse regole (solo righe cambiate, totale registrato se invariato).
        const { data: attuale, error: errVer } = await supabase.from("ordini").select("version").eq("id", ordine.id).single();
        if (errVer) throw errVer;
        const v = (attuale as { version?: number } | null)?.version ?? null;
        if (versioneRef.current != null && v != null && v !== versioneRef.current) {
          setConflitto(true);
          return;
        }
        await salvaAPassi(ordine.id, testata, aggiornateJson, nuoveJson, diff.rimosse);
      } else if (error) {
        throw error;
      } else {
        const esito = data as { esito: string; fonti_da_verificare?: unknown[] };
        if (esito.esito === "conflitto") {
          setConflitto(true);
          return;
        }
        fonti = esito.fonti_da_verificare ?? [];
      }

      // Prezzi riservati scelti in modifica: solo ora che l'ordine è salvato.
      if (prezziRiservati.size > 0) {
        const { data: { user } } = await supabase.auth.getUser();
        const { error: errPrezzi } = await (supabase as unknown as { from: (t: string) => { upsert: (v: unknown, o: unknown) => Promise<{ error: unknown }> } })
          .from("customer_product_prices")
          .upsert(
            [...prezziRiservati].map(([product_id, custom_price]) => ({ customer_id: clienteId, company_id: aziendaId, product_id, custom_price, user_id: user?.id })),
            { onConflict: "customer_id,company_id,product_id" }
          );
        if (errPrezzi) toast.warning("Ordine salvato, ma il prezzo riservato non è stato registrato: riprova dal listino del cliente.");
      }

      opIdRef.current = null;
      // Schede, elenchi, ricerca, storico prezzi, statistiche, KPI, riordino e
      // anteprima PDF leggono di nuovo i dati.
      void queryClient.invalidateQueries();
      toast.success(`Ordine ${ordine.codice ?? ""} aggiornato`.replace("  ", " "), giaInviato ? { description: "Già inviato all'azienda: nessun nuovo invio automatico." } : undefined);
      if (fonti.length > 0) {
        toast.warning(`${fonti.length === 1 ? "Un documento email collegato indica" : `${fonti.length} documenti email collegati indicano`} un altro cliente o un'altra azienda: verificalo in Mail.`);
      }
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving order:", error);
      registraErrore("modifica-ordine", (error as { message?: string } | null)?.message ?? String(error), { ordine: ordine.id });
      // L'operazione resta la stessa: il nuovo tentativo non salva due volte.
      setErroreSalvataggio(messaggioErroreSalvataggio(error));
    } finally {
      inCorsoRef.current = false;
      setSalvando(false);
    }
  };

  const ricaricaOrdine = async () => {
    if (!ordine) return;
    const { data, error } = await supabase.from("ordini").select("*, clienti (nome, azienda), aziende (nome, logo_url)").eq("id", ordine.id).single();
    if (error || !data) {
      toast.error("Non riesco a ricaricare l'ordine. Riprova.");
      return;
    }
    const fresco = data as unknown as Ordine;
    const f = formFromOrdine(fresco);
    formIniziale.current = f;
    versioneRef.current = fresco.version ?? null;
    opIdRef.current = null;
    righeCaricateRef.current = null;
    setEditFormData(f);
    setEditRighe([]);
    setConflitto(false);
    await queryClient.invalidateQueries({ queryKey: ["ordini_righe", ordine.id] });
    await queryClient.invalidateQueries({ queryKey: ["ordini"] });
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => !salvando && onOpenChange(v)}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden p-0">
        <DialogHeader data-nascondi-in-ricerca className="border-b border-border px-4 py-4 sm:px-6">
          <DialogTitle>Modifica Ordine {ordine?.codice}</DialogTitle>
          <DialogDescription>Modifica tutti i dettagli dell'ordine</DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {giaInviato && (
            <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 p-3 text-sm" role="status">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden />
              <p>
                {statoInvio === "confermata" ? "L'azienda ha già confermato questo ordine." : statoInvio === "incerta" ? "L'invio di questo ordine è da verificare." : "Questo ordine è già stato inviato all'azienda."}{" "}
                Le modifiche si salvano nel CRM ma non vengono reinviate: se servono, manda tu una rettifica dall'ordine.
              </p>
            </div>
          )}
          {conflitto && (
            <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between" role="alert">
              <p>Un collega ha salvato questo ordine mentre lo modificavi: le tue modifiche non sono state scritte. Ricarica per vedere la versione aggiornata.</p>
              <Button type="button" variant="outline" className="h-11 shrink-0 gap-2" onClick={() => void ricaricaOrdine()}>
                <RefreshCw className="h-4 w-4" /> Ricarica ordine
              </Button>
            </div>
          )}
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
              <div className="min-w-0 space-y-2">
                <Label htmlFor="modifica-ordine-cliente" className="text-sm">Cliente</Label>
                <SearchableSelect
                  modalita="inline"
                  id="modifica-ordine-cliente"
                  ariaLabel="Cliente"
                  options={clientiOptions}
                  value={editFormData.cliente_id}
                  selectedLabel={nomeCliente}
                  onValueChange={(v) => v && setField("cliente_id", v)}
                  placeholder="Cerca e seleziona il cliente"
                  searchPlaceholder="Nome, città, P.IVA…"
                  emptyMessage="Nessun cliente trovato"
                  className="h-11"
                  onAperturaChange={setRicercaAperta}
                  {...statoClienti}
                />
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="modifica-ordine-azienda" className="text-sm">Azienda Fornitrice</Label>
                <SearchableSelect
                  modalita="inline"
                  id="modifica-ordine-azienda"
                  ariaLabel="Azienda fornitrice"
                  options={aziendeOptions}
                  value={editFormData.azienda_id}
                  selectedLabel={nomeAzienda}
                  onValueChange={(v) => v && setField("azienda_id", v)}
                  placeholder="Seleziona fornitore"
                  searchPlaceholder="Cerca fornitore…"
                  emptyMessage="Nessuna azienda trovata"
                  className="h-11"
                  onAperturaChange={setRicercaAperta}
                  {...statoAziende}
                />
              </div>
            </div>
            {differenzePrezzo.length > 0 && (
              <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
                <p className="font-medium">Prezzi da verificare per {nomeCliente ?? "il nuovo cliente"}</p>
                <ul className="space-y-1">
                  {differenzePrezzo.map((d) => {
                    const r = editRighe.find((x) => x.id === d.id);
                    return (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate">{r?.prodotto_nome}</span>
                          <span className="block text-xs text-muted-foreground">
                            {d.motivo === "riservato_nuovo" ? "Prezzo riservato del nuovo cliente" : "Prezzo riservato del cliente precedente"}
                          </span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          {formatCurrency(d.attuale)} → {formatCurrency(d.proposto)}
                          <Button type="button" variant="ghost" size="sm" className="ml-1 h-11" onClick={() => applicaPrezzi([d.id])}>Applica</Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {differenzePrezzo.length > 1 && (
                  <Button type="button" variant="outline" className="h-11 w-full" onClick={() => applicaPrezzi(differenzePrezzo.map((d) => d.id))}>Applica tutti</Button>
                )}
                <p className="text-xs text-muted-foreground">Se non applichi nulla restano i prezzi registrati nell'ordine.</p>
              </div>
            )}
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold">Prodotti</h4>
              {editRighe.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{editRighe.length} righe</span>}
            </div>
            {incompatibili.length > 0 && (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                  {incompatibili.length === 1 ? "Un prodotto non è" : `${incompatibili.length} prodotti non sono`} di {nomeAzienda ?? "questa azienda"}
                </p>
                <ul className="space-y-1">
                  {incompatibili.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 truncate">{r.prodotto_nome}{r.is_omaggio ? " (omaggio)" : ""}</span>
                      <span className="flex shrink-0 gap-2">
                        <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => { setSostituisciId(r.id); setPickerOpen(true); }} disabled={prodottiAzienda.length === 0}>Sostituisci</Button>
                        <Button type="button" variant="outline" size="sm" className="h-11 text-destructive" onClick={() => removeEditRiga(editRighe.findIndex((x) => x.id === r.id))}>Togli</Button>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">Il salvataggio resta bloccato finché ogni prodotto non è della nuova azienda.</p>
              </div>
            )}
            {righeQuery.isError ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-4 text-center text-sm" role="alert">
                <p className="text-muted-foreground">Prodotti dell'ordine non caricati: controlla la connessione. Il salvataggio è bloccato finché non si caricano.</p>
                <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => void righeQuery.refetch()}>
                  <RefreshCw className="h-4 w-4" /> Riprova
                </Button>
              </div>
            ) : !righePronte ? (
              <div className="space-y-3" aria-label="Caricamento prodotti" role="status">
                <div className="h-40 animate-pulse rounded-xl bg-muted" />
                <div className="h-40 animate-pulse rounded-xl bg-muted" />
              </div>
            ) : editRighe.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                {senzaRigheStoriche
                  ? `Ordine senza righe prodotto: resta il totale registrato di ${formatCurrency(Number(ordine?.totale ?? 0))}. Puoi aggiungere prodotti qui sotto.`
                  : "Nessun prodotto nell'ordine. Aggiungine uno qui sotto."}
              </p>
            ) : (
              <div className="space-y-3">
                {editRighe.map((riga, index) => (
                  <div key={riga.id} className="space-y-1">
                    <OrdineRigaEditor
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
                      strati={catalogoPallet(riga.prodotto_id)?.strati}
                      cartoniPerStrato={catalogoPallet(riga.prodotto_id)?.cartoni_per_strato}
                      pallet={{ ...cartoniProdotto(editRighe, riga.prodotto_id), daCatalogo: true, variazioneTotale: (c) => variazioneTotalePallet(index, c) }}
                    />
                    {riga.confezione_da_catalogo && riga.quantita_cartoni > 0 && (
                      <p className="px-1 text-xs text-muted-foreground">Confezione non registrata in questa riga storica: uso quella attuale del catalogo ({riga.pezzi_per_cartone} pz).</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Prodotti dimenticati: stesso selettore del nuovo ordine. */}
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full gap-2"
              onClick={() => { setSostituisciId(null); setPickerOpen(true); }}
              disabled={!aziendaCorrente || !righePronte}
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

        <div data-nascondi-in-ricerca className={`border-t border-border bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 ${ricercaAperta ? "max-sm:hidden" : ""}`}>
          {erroreSalvataggio && (
            <p className="mb-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive" role="alert">{erroreSalvataggio}</p>
          )}
          <div className="mb-3 flex items-end justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              <p className="tabular-nums">{senzaRigheStoriche ? Number(ordine?.prodotti ?? 0) : calcolaEditProdottiTotali()} pezzi</p>
              {(parseDecimalInput(editFormData.sconto) > 0 || parseDecimalInput(editFormData.sconto_merce) > 0) && (
                <p>
                  Sconto: {editFormData.sconto}% + {formatCurrency(parseDecimalInput(editFormData.sconto_merce))}
                </p>
              )}
            </div>
            <p className="text-xl font-bold tabular-nums">{formatCurrency(totaleMostrato)}</p>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
              Annulla
            </Button>
            <Button onClick={handleSaveEdit} disabled={salvando || !righePronte || righeQuery.isError || conflitto || incompatibili.length > 0}>
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {erroreSalvataggio ? "Riprova" : "Salva Modifiche"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>

      <ProductPicker
        open={pickerOpen}
        onOpenChange={(v) => { setPickerOpen(v); if (!v) setSostituisciId(null); }}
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
                  Il prezzo riservato si registra solo quando salvi l'ordine.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => priceConfirmIndex !== null && closePriceConfirm(priceConfirmIndex)}>
              Solo questo ordine
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleSaveAsCustomerPrice}>
              Salva come prezzo cliente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * Salvataggio a passi, usato solo finché la migrazione 0056 non è applicata.
 * Stesse regole del salvataggio atomico, ma senza transazione: un errore a
 * metà può lasciare righe aggiornate e testata no (il nuovo tentativo le
 * riscrive con gli stessi valori, quindi senza doppioni).
 */
async function salvaAPassi(
  ordineId: string,
  testata: Record<string, string | number | null>,
  aggiornate: Record<string, unknown>[],
  nuove: Record<string, unknown>[],
  rimosse: string[]
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelle con colonne non ancora nei tipi generati
  const db = supabase as unknown as { from: (t: string) => any };
  const { data: { user } } = await supabase.auth.getUser();
  if (rimosse.length) {
    const { error } = await db.from("ordini_righe").delete().eq("ordine_id", ordineId).in("id", rimosse);
    if (error) throw error;
  }
  for (const r of aggiornate) {
    const { id, ...campi } = r as { id: string };
    const { error } = await db.from("ordini_righe").update(campi).eq("id", id).eq("ordine_id", ordineId);
    if (error) throw error;
  }
  if (nuove.length) {
    const { error } = await db.from("ordini_righe").upsert(nuove.map((r) => ({ ...r, ordine_id: ordineId, user_id: user?.id })), { onConflict: "id", ignoreDuplicates: true });
    if (error) throw error;
  }
  if (Object.keys(testata).length) {
    const { error } = await db.from("ordini").update(testata).eq("id", ordineId);
    if (error) throw error;
  }
}
