import {Link as Strumento} from "react-router-dom";
import { isAwaitingVerification } from "@/lib/orderVerification";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useOrderDrafts } from "@/hooks/useOrderDrafts";
import { OrdineDettaglioNotifica } from "@/components/ordini/OrdineDettaglioNotifica";
import { toast } from "sonner";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Upload,
  FileText,
  Edit,
  CheckCircle2,
  FileCheck2,
  PauseCircle,
  PlayCircle,
  Ban,
  RotateCcw,
  ShoppingCart,
  SearchX,
  Clock,
  ListChecks,
  X,
  PackageX,
  Truck,
} from "lucide-react";
import {
  useOrdini,
  useCreateOrdine,
  useUpdateOrdineStatus,
  useConfermaOrdineDaStandBy,
  useBulkSetVerificatoConferma,
  useBulkUpdateOrdiniStatus,
  type Ordine,
} from "@/hooks/useOrdini";
import { useCreateOrdineRigheBatch } from "@/hooks/useOrdiniRighe";
import { useClienti } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { useProdotti } from "@/hooks/useProdotti";
import { useBrands } from "@/hooks/useBrands";
import { supabase } from "@/integrations/supabase/client";
import { FiltroInvii } from "@/components/ordini/StatoEmailOrdine";
import { useStatiEmail } from "@/hooks/useOrderEmail";
import { etichetteEmail, statoEmail, mancataConsegna, type FiltroEmail } from "@/lib/statiEmail";
import { OrdiniStatsRow } from "@/components/ordini/OrdiniStatsRow";
import { OrdiniFilters } from "@/components/ordini/OrdiniFilters";
import { OrdiniList } from "@/components/ordini/OrdiniList";
import { OrdiniSection } from "@/components/ordini/OrdiniSection";
import { OrdiniSelectionBar } from "@/components/ordini/OrdiniSelectionBar";
import type { OrdiniTableRow } from "@/components/ordini/ordiniShared";
import type { OrdineCardAction } from "@/components/ordini/OrdineCard";
import { verificaRigheCreate, RigheDaVerificare } from "@/lib/salvataggioOrdine";
import { useConfermaOrdine } from "@/components/ordini/ConfermaOrdine";
import { NuovoOrdineDialog, type OrdinePrefill } from "@/components/ordini/NuovoOrdineDialog";
import { OrderDraftsPanel } from "@/components/ordini/OrderDraftsPanel";
import type { OrderDraftRow } from "@/hooks/useOrderDrafts";
import { ModificaOrdineDialog } from "@/components/ordini/ModificaOrdineDialog";
import { ProformaDialog, type ProformaData } from "@/components/ordini/ProformaDialog";
import { ImportPDFDialog } from "@/components/ordini/ImportPDFDialog";
import { MultiFileImportDialog } from "@/components/ordini/MultiFileImportDialog";
import { StandByDialog } from "@/components/ordini/StandByDialog";
import { StralcioDialog } from "@/components/ordini/StralcioDialog";
import { useTogliStralcio } from "@/hooks/useStralcio";
import { ConfermaOrdineDialog } from "@/components/ordini/ConfermaOrdineDialog";
import { formatCurrency } from "@/components/ordini/ordiniShared";
import { exportOrdiniToCSV } from "@/lib/exportOrdiniCsv";
import { usePeriodoFiltro, usePrimoAnnoOrdini } from "@/hooks/usePeriodoFiltro";
import { isDefaultPeriodo, periodoLabel } from "@/lib/periodFilter";
import { negliUltimi12Mesi } from "@/lib/ordiniDaGestire";
import { dataRoma } from "@/lib/oggi";
import { Bump } from "@/components/ui/moments";
import { OrderAudit } from "@/components/metrics/OrderAudit";
import { usePersistentState, oneOf } from "@/hooks/usePersistentState";
import { useRipristinoScorrimento, azzeraScorrimento } from "@/hooks/useRipristinoScorrimento";

const STATI_ORDINE = ["in_attesa", "spedito", "completato", "annullato", "stand_by"] as const;
const isStato = oneOf(...STATI_ORDINE);
/** Il filtro stato prima era uno solo ("ordini:stato"): si riparte da quello. */
function statiSalvatiPrima(): Ordine["status"][] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem("filtri:ordini:stato") ?? "null");
    return isStato(v) ? [v] : [];
  } catch {
    return [];
  }
}

const Ordini = () => {
  // Ricerca, clienti e fornitori scelti restano finché l'app è aperta: tornando
  // da un ordine o da un cliente la lista è come la si era lasciata.
  const [searchTerm, setSearchTerm] = usePersistentState<string>("ordini:ricerca", "", (v): v is string => typeof v === "string", "sessione");
  // Più stati insieme (vuoto = tutti), memorizzati sul dispositivo.
  const [statusFilter, setStatusFilter] = usePersistentState<Ordine["status"][]>(
    "ordini:stati",
    statiSalvatiPrima(),
    (v): v is Ordine["status"][] => Array.isArray(v) && v.every((x) => isStato(x)),
  );
  const { periodo, setPeriodo, resetPeriodo } = usePeriodoFiltro();
  const { data: primoAnno } = usePrimoAnnoOrdini();
  // Più clienti e più fornitori insieme (vuoto = tutti).
  const soloTesti = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
  const [clienteFilter, setClienteFilter] = usePersistentState<string[]>("ordini:clienti", [], soloTesti, "sessione");
  const [aziendaFilter, setAziendaFilter] = usePersistentState<string[]>("ordini:aziende", [], soloTesti, "sessione");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  // Cliente già scelto quando il nuovo ordine parte dalla scheda cliente.
  const [nuovoClienteId, setNuovoClienteId] = useState<string | null>(null);
  const [resumeDraft, setResumeDraft] = useState<OrderDraftRow | null>(null);
  // Ordine letto dall'AI da un documento: si apre nel modulo per la revisione.
  const [importPrefill, setImportPrefill] = useState<OrdinePrefill | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingOrdine, setEditingOrdine] = useState<Ordine | null>(null);
  const [isProformaOpen, setIsProformaOpen] = useState(false);
  const { confermaOrdine, mostraConferma } = useConfermaOrdine();
  const [proformaData, setProformaData] = useState<ProformaData | null>(null);
  const [isImportPDFOpen, setIsImportPDFOpen] = useState(false);
  const [isMultiImportOpen, setIsMultiImportOpen] = useState(false);
  const [standByTarget, setStandByTarget] = useState<{ id: string; codice?: string } | null>(null);
  const [confermaTarget, setConfermaTarget] = useState<{ id: string; codice?: string } | null>(null);
  const [stralcioTarget, setStralcioTarget] = useState<{ id: string; codice?: string } | null>(null);
  const togliStralcio = useTogliStralcio();

  // Selezione multipla
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmAction, setConfirmAction] = useState<null | "verifica" | "annulla">(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  // Apertura automatica da azione rapida globale (FAB "+" nel layout): arriva
  // come /ordini?nuovo=1, apre la scheda e ripulisce l'URL.
  useEffect(() => {
    if (searchParams.get("cliente") || searchParams.get("azienda")) {
      setClienteFilter(searchParams.get("cliente") ? [searchParams.get("cliente")!] : []);setAziendaFilter(searchParams.get("azienda") ? [searchParams.get("azienda")!] : []);setStatusFilter([]);
      if(searchParams.get("storico")==="1")setPeriodo({kind:"year",year:new Date().getFullYear()});
    }
    if (searchParams.get("ricerca")) {
      setSearchTerm(searchParams.get("ricerca") ?? "");
      const year = Number(searchParams.get("anno"));
      if (Number.isInteger(year) && year > 1900) setPeriodo({ kind: "year", year });
      else resetPeriodo();
      setStatusFilter([]);
      setClienteFilter([]);
      setAziendaFilter([]);
      const next = new URLSearchParams(searchParams);
      next.delete("ricerca");
      next.delete("anno");
      setSearchParams(next, { replace: true });
    }
    // Da "Da gestire": ?ultimi=12&stato=… apre la lista pulita sullo stesso insieme del conteggio.
    const stato = searchParams.get("stato");
    if (stato) {
      setStatusFilter(isStato(stato) ? [stato] : []);
      setClienteFilter([]);
      setAziendaFilter([]);
      setSearchTerm("");
      const next = new URLSearchParams(searchParams);
      next.delete("stato");
      setSearchParams(next, { replace: true });
    }
    if (searchParams.get("nuovo") === "1") {
      setNuovoClienteId(searchParams.get("cliente"));
      // Dalla presentazione in visita: prodotti scelti già nel modulo, a zero cartoni.
      const daVisita = (location.state as { prefill?: OrdinePrefill } | null)?.prefill;
      if (daVisita?.cliente_id && daVisita.azienda_id && Array.isArray(daVisita.righe)) setImportPrefill(daVisita);
      setIsDialogOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("nuovo");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Dalla notifica dell'agente email: /ordini?bozza=… riapre la bozza da completare.
  const bozze = useOrderDrafts();
  const bozzaDaAprire = searchParams.get("bozza");
  useEffect(() => {
    if (!bozzaDaAprire || !bozze.data) return;
    const d = bozze.data.find((x) => x.id === bozzaDaAprire);
    if (d) { setResumeDraft(d); setIsDialogOpen(true); }
    else toast.message("Bozza non più disponibile", { description: "Probabilmente è già stata completata o eliminata." });
    const next = new URLSearchParams(searchParams);
    next.delete("bozza");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bozzaDaAprire, bozze.data]);

  const { data: ordini, isLoading, isError, refetch } = useOrdini(searchTerm, statusFilter.length === 1 ? statusFilter[0] : "tutti");
  useRipristinoScorrimento("ordini", !isLoading && !!ordini);
  const { data: clienti } = useClienti();
  const { data: aziende } = useAziende();
  const { data: allProdotti, refetch: refetchProdotti } = useProdotti();
  const { data: brands } = useBrands();
  const createOrdine = useCreateOrdine();
  const createRigheBatch = useCreateOrdineRigheBatch();
  const updateStatus = useUpdateOrdineStatus();
  const confermaStandBy = useConfermaOrdineDaStandBy();
  const bulkSetVerificato = useBulkSetVerificatoConferma();
  const bulkUpdateStatus = useBulkUpdateOrdiniStatus();

  const openEditDialog = (ordine: Ordine) => {
    setEditingOrdine(ordine);
    setIsEditDialogOpen(true);
  };

  // Recupera le righe di un ordine esistente per mostrarne la proforma
  const handleShowProforma = async (ordine: Ordine) => {
    const cliente = clienti?.find((c) => c.id === ordine.cliente_id);
    const azienda = aziende?.find((a) => a.id === ordine.azienda_id);

    const { data: righeData } = await supabase
      .from("ordini_righe")
      .select(`
        *,
        prodotti (nome, codice, pezzi_per_cartone, brand_id)
      `)
      .eq("ordine_id", ordine.id);

    setProformaData({
      ordine_id: ordine.id,
      azienda_id: ordine.azienda_id,
      codice: ordine.codice || `ORD-${ordine.id.slice(0, 8)}`,
      created_at: ordine.created_at,
      data_ordine: ordine.data_ordine,
      cliente_nome: cliente?.nome || ordine.clienti?.nome || "N/A",
      cliente_indirizzo: cliente?.indirizzo || undefined,
      cliente_citta: cliente?.citta || undefined,
      cliente_cap: cliente?.cap || undefined,
      cliente_piva: cliente?.partita_iva || undefined,
      azienda_nome: azienda?.nome || ordine.aziende?.nome || "N/A",
      azienda_indirizzo: azienda?.indirizzo || undefined,
      azienda_citta: azienda?.citta || undefined,
      tipo_pagamento: ordine.tipo_pagamento || "Contanti",
      sconto: Number(ordine.sconto) || 0,
      sconto_merce: Number(ordine.sconto_merce) || 0,
      totale: Number(ordine.totale),
      note: ordine.note || undefined,
      condizioni_commerciali: (ordine as { condizioni_commerciali?: string | null }).condizioni_commerciali ?? null,
      data_consegna_prevista: (ordine as { data_consegna_prevista?: string | null }).data_consegna_prevista ?? null,
      destinazione_consegna: (ordine as { destinazione_consegna?: string | null }).destinazione_consegna ?? null,
      note_consegna: (ordine as { note_consegna?: string | null }).note_consegna ?? null,
      righe: (righeData || []).map((r: any) => {
        const brandName = brands?.find((b) => b.id === r.prodotti?.brand_id)?.name;
        return {
          prodotto_codice: r.prodotti?.codice || undefined,
          prodotto_nome: r.prodotti?.nome || "Prodotto",
          prodotto_brand: brandName,
          prezzo_unitario: Number(r.prezzo_unitario),
          quantita_pezzi: r.quantita_pezzi,
          quantita_cartoni: r.quantita_cartoni,
          pezzi_per_cartone: Number(r.pezzi_per_cartone) || r.prodotti?.pezzi_per_cartone || 1,
          sc1: Number(r.sc1) || 0,
          sc2: Number(r.sc2) || 0,
          sc3: Number(r.sc3) || 0,
          is_omaggio: !!r.is_omaggio,
        };
      }),
    });
    setIsProformaOpen(true);
  };

  // Filtri Cliente/Azienda/Periodo: si combinano in AND con ricerca e stato.
  // Elenco e riepiloghi derivano sempre da questo stesso insieme filtrato.
  // Il periodo si applica su data_ordine (fallback created_at) confrontando
  // direttamente anno/mese della stringa ISO: nessuno slittamento di fuso.
  const [filtroEmail, setFiltroEmail] = useState<FiltroEmail>("tutte");
  // Dalla Dashboard ("Da gestire"): /ordini?email=daInviare apre la lista già filtrata.
  useEffect(() => {
    const e = searchParams.get("email");
    if (!e) return;
    if (e === "tutte" || e in etichetteEmail) setFiltroEmail(e as FiltroEmail);
    const next = new URLSearchParams(searchParams);
    next.delete("email");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  // I collegamenti possono aprire un periodo fuori elenco, scritto nell'indirizzo.
  const storico = searchParams.get("storico") === "1";
  const ultimi12 = !storico && searchParams.get("ultimi") === "12";
  const periodoSpeciale = storico ? "Storico completo" : ultimi12 ? "Ultimi 12 mesi" : null;
  const togliPeriodoSpeciale = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("storico");
    next.delete("ultimi");
    setSearchParams(next, { replace: true });
  };
  const ordineScelto = searchParams.get("ordine");
  const oggi = dataRoma(new Date());
  const ordiniSceltiSenzaPeriodo = useMemo(
    () =>
      (ordini || []).filter(
        (o) =>
          (!clienteFilter.length || clienteFilter.includes(o.cliente_id)) &&
          (!aziendaFilter.length || aziendaFilter.includes(o.azienda_id)) &&
          (!statusFilter.length || (statusFilter.includes(o.status) && (o.status !== "in_attesa" || isAwaitingVerification(o)))) &&
          (!ordineScelto || o.id === ordineScelto)
      ),
    [ordini, clienteFilter, aziendaFilter, statusFilter, ordineScelto]
  );
  const ordiniPeriodo = useMemo(() => {
    if (storico) return ordiniSceltiSenzaPeriodo;
    if (ultimi12) return ordiniSceltiSenzaPeriodo.filter((o) => negliUltimi12Mesi(o, oggi));
    const prefix =
      periodo.kind === "year"
        ? `${periodo.year}-`
        : `${periodo.year}-${String(periodo.month).padStart(2, "0")}-`;
    return ordiniSceltiSenzaPeriodo.filter((o) => (o.data_ordine || o.created_at || "").startsWith(prefix));
  }, [ordiniSceltiSenzaPeriodo, periodo, storico, ultimi12, oggi]);
  // Cambio d'anno: la lista parte dall'anno in corso, ma gli ordini aperti dell'anno prima vanno ricordati.
  const annoPrima = Number(oggi.slice(0, 4)) - 1;
  const apertiAnnoPrima = useMemo(
    () =>
      periodoSpeciale || !isDefaultPeriodo(periodo)
        ? 0
        : ordiniSceltiSenzaPeriodo.filter(
            (o) =>
              (isAwaitingVerification(o) || o.status === "stand_by") &&
              (o.data_ordine || o.created_at || "").startsWith(`${annoPrima}-`) &&
              negliUltimi12Mesi(o, oggi)
          ).length,
    [ordiniSceltiSenzaPeriodo, periodo, periodoSpeciale, annoPrima, oggi]
  );
  const mostraApertiAnnoPrima = () => {
    setStatusFilter(["in_attesa", "stand_by"]);
    const next = new URLSearchParams(searchParams);
    next.set("ultimi", "12");
    setSearchParams(next, { replace: true });
  };

  const idsEmail = useMemo(() => {
    const ids = new Set(ordiniPeriodo.map(o => o.id));
    const dettaglio = searchParams.get("ordine");
    if (dettaglio) ids.add(dettaglio);
    return [...ids];
  }, [ordiniPeriodo, searchParams]);
  const stati = useStatiEmail(idsEmail);
  const esiti = stati.isError ? undefined : stati.data;
  const mancate = ordiniPeriodo.filter(o => mancataConsegna(esiti?.[o.id])).length;
  const ordiniFiltrati = useMemo(() => {
    if (filtroEmail === "tutte" || !esiti) return ordiniPeriodo;
    return ordiniPeriodo.filter(o => {
      const esito = esiti[o.id];
      if (filtroEmail === "respinta") return mancataConsegna(esito);
      if (filtroEmail === "incerta" && esito?.status === "sending" && !mancataConsegna(esito)) return true;
      return statoEmail(esito) === filtroEmail;
    });
  }, [ordiniPeriodo, filtroEmail, esiti]);

  // Sezioni per stato
  const ordiniAttivi = useMemo(
    () => ordiniFiltrati.filter((o) => o.status !== "annullato" && o.status !== "stand_by"),
    [ordiniFiltrati]
  );
  const ordiniStandBy = useMemo(() => ordiniFiltrati.filter((o) => o.status === "stand_by"), [ordiniFiltrati]);
  const ordiniAnnullati = useMemo(() => ordiniFiltrati.filter((o) => o.status === "annullato"), [ordiniFiltrati]);

  const stats = {
    totale: ordiniAttivi.length,
    inAttesa: ordiniAttivi.filter(isAwaitingVerification).length,
    completati: ordiniAttivi.filter((o) => o.status === "completato").length,
    daVerificare: ordiniAttivi.filter((o) => o.status === "completato" && !o.verificato_conferma).length,
    inStralcio: ordiniAttivi.filter((o) => (Number(o.righe_stralcio) || 0) > 0).length,
    valoreTotale: ordiniAttivi.reduce((sum, o) => sum + Number(o.totale), 0),
    annullati: ordiniAnnullati.length,
    valoreAnnullato: ordiniAnnullati.reduce((sum, o) => sum + Number(o.totale), 0),
    standBy: ordiniStandBy.length,
    valoreStandBy: ordiniStandBy.reduce((sum, o) => sum + Number(o.totale), 0),
  };

  // Azioni per riga, condivise fra vista mobile (card) e desktop (tabella)
  // Menu "tre puntini" volutamente corto: solo le azioni di tutti i giorni.
  const stralcioActions = (ordine: Ordine): OrdineCardAction[] => {
    const aperto = (Number(ordine.righe_stralcio) || 0) > 0;
    const apri = () => setStralcioTarget({ id: ordine.id, codice: ordine.codice });
    return aperto
      ? [
          { label: "Merce partita (togli stralcio)", icon: Truck, onClick: () => togliStralcio.mutate(ordine.id) },
          { label: "Modifica stralcio", icon: PackageX, onClick: apri },
        ]
      : [{ label: "Stralcio prodotti", icon: PackageX, onClick: apri }];
  };

  const buildAttiviActions = (ordine: Ordine): OrdineCardAction[] => [
    { label: "Visualizza proforma", icon: FileText, onClick: () => handleShowProforma(ordine) },
    { label: "Documenti azienda", icon: FileCheck2, onClick: () => setConfermaTarget({ id: ordine.id, codice: ordine.codice }) },
    { label: "Modifica ordine", icon: Edit, onClick: () => openEditDialog(ordine) },
    // Stralcio: prodotti che l'azienda spedirà dopo. Con stralcio aperto,
    // "Merce partita" lo chiude in un tocco.
    ...stralcioActions(ordine),
    // Stand-by: ordine sospeso (es. prodotto non disponibile). Esce dai totali
    // finché non viene confermato; i dati restano.
    ...(ordine.status === "stand_by" || ordine.status === "annullato"
      ? []
      : [{ label: "Metti in stand-by", icon: PauseCircle, onClick: () => setStandByTarget({ id: ordine.id, codice: ordine.codice }) }]),
    ...(ordine.verificato_conferma
      ? []
      : [{
          label: "Segna come verificato",
          icon: CheckCircle2,
          onClick: () =>
            bulkSetVerificato.mutate([ordine.id], {
              onSuccess: (r) =>
                r.updatedCount > 0
                  ? toast.success(`Ordine ${ordine.codice} verificato`)
                  : toast.error("Ordine non aggiornato: permessi insufficienti o ordine non più presente."),
            }),
        }]),
    {
      label: "Annulla",
      icon: Ban,
      destructive: true,
      onClick: () => {
        const statoPrecedente = ordine.status;
        updateStatus.mutate(
          { id: ordine.id, status: "annullato" },
          {
            onSuccess: () =>
              toast(`Ordine ${ordine.codice} annullato`, {
                action: { label: "Ripristina", onClick: () => updateStatus.mutate({ id: ordine.id, status: statoPrecedente }) },
              }),
          },
        );
      },
    },
  ];

  const buildStandByActions = (ordine: Ordine): OrdineCardAction[] => [
    { label: "Visualizza Proforma", icon: FileText, onClick: () => handleShowProforma(ordine) },
    { label: "Modifica", icon: Edit, onClick: () => openEditDialog(ordine) },
    {
      label: "Documenti azienda",
      icon: FileCheck2,
      onClick: () => setConfermaTarget({ id: ordine.id, codice: ordine.codice }),
    },
    {
      label: "Annulla ordine",
      icon: Ban,
      destructive: true,
      onClick: () => updateStatus.mutate({ id: ordine.id, status: "annullato" }),
    },
  ];

  const buildAnnullatiActions = (ordine: Ordine): OrdineCardAction[] => [
    { label: "Visualizza Proforma", icon: FileText, onClick: () => handleShowProforma(ordine) },
    {
      label: "Documenti azienda",
      icon: FileCheck2,
      onClick: () => setConfermaTarget({ id: ordine.id, codice: ordine.codice }),
    },
    {
      label: "Riattiva Ordine",
      icon: RotateCcw,
      onClick: () => updateStatus.mutate({ id: ordine.id, status: "in_attesa" }),
    },
  ];

  const attiviRows: OrdiniTableRow[] = ordiniAttivi.map((ordine) => ({
    ordine,
    esitoEmail: esiti?.[ordine.id],
    actions: buildAttiviActions(ordine),
  }));

  const standByRows: OrdiniTableRow[] = ordiniStandBy.map((ordine) => ({
    ordine,
    esitoEmail: esiti?.[ordine.id],
    actions: buildStandByActions(ordine),
    giorniInStandBy: ordine.stand_by_data_inizio
      ? Math.floor((Date.now() - new Date(ordine.stand_by_data_inizio).getTime()) / 86400000)
      : 0,
    primaryAction: {
      label: "Conferma",
      icon: PlayCircle,
      onClick: () => confermaStandBy.mutate({ id: ordine.id }),
      pending: confermaStandBy.isPending,
    },
  }));

  const annullatiRows: OrdiniTableRow[] = ordiniAnnullati.map((ordine) => ({
    ordine,
    esitoEmail: esiti?.[ordine.id],
    muted: true,
    actions: buildAnnullatiActions(ordine),
  }));

  const hasActiveFilters =
    filtroEmail !== "tutte" ||
    searchTerm.trim().length > 0 ||
    statusFilter.length > 0 ||
    !!periodoSpeciale ||
    !isDefaultPeriodo(periodo) ||
    clienteFilter.length > 0 ||
    aziendaFilter.length > 0;
  const resetFilters = () => {
    setFiltroEmail("tutte");
    const next = new URLSearchParams(searchParams);
    next.delete('storico'); next.delete('ultimi'); next.delete('ordine'); next.delete('cliente'); next.delete('azienda');
    setSearchParams(next, { replace: true });
    setSearchTerm("");
    setStatusFilter([]);
    resetPeriodo();
    setClienteFilter([]);
    setAziendaFilter([]);
    azzeraScorrimento("ordini");
    window.scrollTo({ top: 0 });
  };

  // Intestazione di contesto: rende evidente a quali ordini si riferiscono
  // elenco e riepiloghi ("Fatturato · Bar Rossi · Casoni Liquori").
  const clienteNome = clienteFilter.length === 1 ? clienti?.find((c) => c.id === clienteFilter[0])?.nome : clienteFilter.length > 1 ? `${clienteFilter.length} clienti` : null;
  const aziendaNome = aziendaFilter.length === 1 ? aziende?.find((a) => a.id === aziendaFilter[0])?.nome : aziendaFilter.length > 1 ? `${aziendaFilter.length} fornitori` : null;
  const contestoLabel = hasActiveFilters
    ? ["Fatturato", clienteNome, aziendaNome, periodoSpeciale ?? periodoLabel(periodo)].filter(Boolean).join(" · ")
    : null;

  // Selezione multipla: "visibili" = tutti gli ordini che passano i filtri
  // correnti (attivi + stand-by + annullati insieme, stessa fonte filtrata).
  const totalVisibile = ordiniFiltrati.length;
  const selectedOrdini = useMemo(
    () => ordiniFiltrati.filter((o) => selectedIds.has(o.id)),
    [ordiniFiltrati, selectedIds]
  );
  const excludedAnnullatiCount = selectedOrdini.filter((o) => o.status === "annullato").length;
  // Già verificati: non serve riscriverli (meno lavoro e nessun falso "non aggiornato").
  const giaVerificatiCount = selectedOrdini.filter((o) => o.status !== "annullato" && o.verificato_conferma).length;
  const idsDaVerificare = selectedOrdini
    .filter((o) => o.status !== "annullato" && !o.verificato_conferma)
    .map((o) => o.id);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleDay = (ids: string[], select: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (select ? next.add(id) : next.delete(id)));
      return next;
    });
  };
  const selectAllVisible = () => setSelectedIds(new Set(ordiniFiltrati.map((o) => o.id)));
  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const executeVerify = async () => {
    setConfirmAction(null);
    let result;
    try {
      result = await bulkSetVerificato.mutateAsync(idsDaVerificare);
    } catch {
      return; // messaggio già mostrato; la selezione resta per riprovare
    }
    const extra =
      (giaVerificatiCount > 0 ? ` · ${giaVerificatiCount} erano già verificati` : "") +
      (excludedAnnullatiCount > 0 ? ` · ${excludedAnnullatiCount} annullati esclusi` : "");
    if (result.failedIds.length > 0) {
      toast.error(
        `${result.updatedCount} ordini verificati, ${result.failedIds.length} non aggiornati` +
          (result.errore ? " (interruzione: riprova sugli ordini rimasti selezionati)" : " (permessi o ordine non più presente)") +
          extra
      );
      // Restano selezionati solo quelli da rifare.
      setSelectedIds(new Set(result.failedIds));
      return;
    }
    toast.success(`${result.updatedCount} ordini segnati come verificati` + extra);
    exitSelectionMode();
  };

  const executeCancelSelected = async () => {
    setConfirmAction(null);
    const result = await bulkUpdateStatus.mutateAsync({ ids: Array.from(selectedIds), status: "annullato" });
    if (result.failedIds.length > 0) {
      toast.error(`${result.updatedCount} ordini annullati, ${result.failedIds.length} non aggiornati.`);
    } else {
      toast.success(`${result.updatedCount} ordini annullati.`);
    }
    exitSelectionMode();
  };

  const executeWaitSelected = async () => {
    const result = await bulkUpdateStatus.mutateAsync({ ids: Array.from(selectedIds), status: "in_attesa" });
    if (result.failedIds.length > 0) {
      toast.error(`${result.updatedCount} ordini messi in attesa, ${result.failedIds.length} non aggiornati.`);
    } else {
      toast.success(`${result.updatedCount} ordini messi in attesa.`);
    }
    exitSelectionMode();
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-fade-in">

        {/* Direzione "Scatto": pannello con scope proprio (token --scatto-*,
            non tocca il tema globale dell'app). */}
        <div className={`space-y-6 ${selectionMode ? "pb-40 lg:pb-32" : ""}`}>
          {/* Intestazione */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h1 className="font-display text-2xl font-bold tracking-tight text-scatto-ink">Ordini</h1>
<div className="flex flex-wrap gap-4 text-sm font-medium"><Strumento className="inline-flex min-h-11 items-center" to="/lavoro/consegne">Consegne ↗</Strumento><Strumento className="inline-flex min-h-11 items-center" to="/lavoro/registro">Modifiche ↗</Strumento></div>
              <p className="text-sm text-scatto-muted">
                {isLoading ? "Caricamento…" : (
                  <>
                    <Bump value={ordiniFiltrati.length} className="font-semibold tabular-nums text-scatto-ink">{ordiniFiltrati.length}</Bump> {ordiniFiltrati.length === 1 ? "ordine" : "ordini"}
                    {" · "}
                    {contestoLabel ?? periodoLabel(periodo)}
                  </>
                )}
              </p>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button
                variant="outline"
                size="icon"
                aria-label={selectionMode ? "Esci da selezione" : "Seleziona ordini"}
                title={selectionMode ? "Esci da selezione" : "Seleziona ordini"}
                className={`h-11 w-11 shrink-0 rounded-lg border-scatto-line text-scatto-ink hover:bg-scatto-bg ${selectionMode ? "bg-scatto-accent/10" : "bg-scatto-surface"}`}
                onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
              >
                {selectionMode ? <X className="h-4 w-4" /> : <ListChecks className="h-4 w-4" />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-11 shrink-0 gap-2 rounded-lg border-scatto-line bg-scatto-surface text-scatto-ink hover:bg-scatto-bg">
                    <Upload className="h-4 w-4" />
                    {/* Sotto i 360px solo icona: "Nuovo ordine" resta intero */}
                    <span className="max-[359px]:sr-only">Importa</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="border-scatto-line bg-scatto-surface text-scatto-ink">
                  <DropdownMenuItem onClick={() => setIsMultiImportOpen(true)} className="min-h-11 focus:bg-scatto-bg focus:text-scatto-ink">
                    Carica più file ordini
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setIsImportPDFOpen(true)} className="min-h-11 focus:bg-scatto-bg focus:text-scatto-ink">
                    Importa singolo PDF/Excel
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                className="amg-order h-11 min-w-0 flex-1 gap-2 rounded-lg bg-scatto-accent font-semibold text-white hover:bg-scatto-accent/90 sm:flex-none sm:px-6"
                onClick={() => setIsDialogOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Nuovo ordine
              </Button>
            </div>
          </div>

          <FiltroInvii valore={filtroEmail} cambia={setFiltroEmail} mancate={mancate}
            caricamento={stati.isLoading} errore={stati.isError} riprova={() => void stati.refetch()} />
          <OrdiniStatsRow stats={stats} isLoading={isLoading} periodo={periodoSpeciale ?? periodoLabel(periodo)} />

          {apertiAnnoPrima > 0 && (
            <button
              type="button"
              onClick={mostraApertiAnnoPrima}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-2 text-left text-sm font-medium text-scatto-ink"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                {apertiAnnoPrima === 1 ? `1 ordine del ${annoPrima} è ancora aperto` : `${apertiAnnoPrima} ordini del ${annoPrima} sono ancora aperti`}
              </span>
              <span className="shrink-0 font-semibold underline underline-offset-4">Mostra</span>
            </button>
          )}

          <OrdiniFilters
            searchTerm={searchTerm}
            onSearchTermChange={setSearchTerm}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            periodo={periodo}
            onPeriodoChange={(p) => {
              setPeriodo(p);
              if (periodoSpeciale) togliPeriodoSpeciale();
            }}
            periodoSpeciale={periodoSpeciale}
            onTogliPeriodoSpeciale={togliPeriodoSpeciale}
            minYear={primoAnno ?? new Date().getFullYear()}
            clienteFilter={clienteFilter}
            onClienteFilterChange={setClienteFilter}
            aziendaFilter={aziendaFilter}
            onAziendaFilterChange={setAziendaFilter}
            clienteOptions={(clienti || []).map((c) => ({
              value: c.id,
              label: c.nome,
              searchTerms: c.azienda ? [c.azienda] : undefined,
            }))}
            aziendaOptions={(aziende || []).map((a) => ({ value: a.id, label: a.nome }))}
            onReset={hasActiveFilters ? resetFilters : undefined}
          />

          <OrderDraftsPanel
            clientNames={new Map((clienti ?? []).map((c) => [c.id, c.nome] as [string, string]))}
            companyNames={new Map((aziende ?? []).map((a) => [a.id, a.nome] as [string, string]))}
            onResume={(d) => { setResumeDraft(d); setIsDialogOpen(true); }}
          />

          <OrdiniSection title="Ordini attivi">
          <OrdiniList
            rows={attiviRows}
            isLoading={isLoading}
            isError={isError}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleDay={toggleDay}
            onRetry={() => refetch()}
            emptyState={
              hasActiveFilters
                ? {
                    icon: SearchX,
                    title: "Nessun ordine trovato con i filtri selezionati",
                    description: "Prova a modificare ricerca, cliente, azienda, stato o periodo.",
                    actionLabel: "Azzera filtri",
                    onAction: resetFilters,
                  }
                : {
                    icon: ShoppingCart,
                    title: `Nessun ordine nel ${periodoLabel(periodo)}`,
                    description: "Per quelli degli anni scorsi cambia il periodo nei filtri.",
                    actionLabel: "Crea ordine",
                    onAction: () => setIsDialogOpen(true),
                  }
            }
          />
          </OrdiniSection>

          {ordiniStandBy.length > 0 && (
            <OrdiniSection
              title={`In stand-by · ${ordiniStandBy.length}`}
              icon={<PauseCircle className="h-4 w-4" />}
              note={<>Valore sospeso, escluso dai totali: <span className="tabular-nums">{formatCurrency(stats.valoreStandBy)}</span></>}
            >
              <OrdiniList
                rows={standByRows}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleDay={toggleDay}
              />
            </OrdiniSection>
          )}

          {ordiniAnnullati.length > 0 && (
            <OrdiniSection
              title={`Annullati · ${ordiniAnnullati.length}`}
              icon={<Ban className="h-4 w-4" />}
              note={<>Valore perso: <span className="tabular-nums">{formatCurrency(stats.valoreAnnullato)}</span></>}
            >
              <OrdiniList
                rows={annullatiRows}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleDay={toggleDay}
              />
            </OrdiniSection>
          )}
          <details className="min-w-0 rounded-xl border border-scatto-line bg-scatto-surface px-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-scatto-ink">Controllo dati del periodo e dei filtri attivi</summary>
            <div className="pb-4"><OrderAudit ids={ordiniFiltrati.map(o => o.id)} /></div>
          </details>
        </div>

        <NuovoOrdineDialog
          open={isDialogOpen}
          onOpenChange={(v) => { setIsDialogOpen(v); if (!v) { setResumeDraft(null); setImportPrefill(null); setNuovoClienteId(null); } }}
          draft={resumeDraft}
          prefill={importPrefill}
          clienteIniziale={nuovoClienteId}
          onOrderCreated={mostraConferma}
        />
        {confermaOrdine}

        <ModificaOrdineDialog
          key={editingOrdine?.id ?? "nessun-ordine"}
          ordine={editingOrdine}
          open={isEditDialogOpen}
          onOpenChange={(v) => {
            setIsEditDialogOpen(v);
            if (!v) setEditingOrdine(null);
          }}
        />

        <ProformaDialog open={isProformaOpen} onOpenChange={setIsProformaOpen} data={proformaData} />

        <OrdineDettaglioNotifica
          ordineId={searchParams.get("ordine")}
          esitoEmail={esiti?.[searchParams.get("ordine") ?? ""]}
          onClose={() => { const next = new URLSearchParams(searchParams); next.delete("ordine"); setSearchParams(next, { replace: true }); }}
          onShowProforma={handleShowProforma}
          onEdit={openEditDialog}
        />

        <ImportPDFDialog
          open={isImportPDFOpen}
          onOpenChange={setIsImportPDFOpen}
          clienti={clienti || []}
          aziende={aziende || []}
          prodotti={allProdotti || []}
          onProductsCreated={() => refetchProdotti()}
          onReview={(prefill) => {
            setResumeDraft(null);
            setImportPrefill(prefill);
            setIsDialogOpen(true);
            toast.message("Controlla i dati letti dal documento", { description: "Correggi quello che serve e salva l'ordine." });
          }}
          onImportComplete={async (data) => {
            try {
              const ordine = await createOrdine.mutateAsync({
                cliente_id: data.cliente_id,
                azienda_id: data.azienda_id,
                prodotti: data.righe.reduce((sum, r) => sum + r.quantita_pezzi + r.quantita_cartoni, 0),
                totale: data.totale,
                note: data.note || undefined,
                sconto: data.sconto,
                sconto_merce: data.sconto_merce,
                tipo_pagamento: data.tipo_pagamento,
                data_ordine: data.data_ordine,
              });

              const salvate = await createRigheBatch.mutateAsync(
                data.righe.map((riga) => ({
                  ordine_id: ordine.id,
                  prodotto_id: riga.prodotto_id,
                  quantita_pezzi: riga.quantita_pezzi,
                  quantita_cartoni: riga.quantita_cartoni,
                  prezzo_unitario: riga.prezzo_unitario,
                  sc1: 0,
                  sc2: 0,
                  sc3: 0,
                }))
              );
              verificaRigheCreate(ordine.id, data.righe.length, salvate);
              toast.success("Ordine creato con successo!");
            } catch (error) {
              if (error instanceof RigheDaVerificare) toast.error(error.message);
              console.error("Error importing order:", error);
            }
          }}
        />

        <MultiFileImportDialog
          open={isMultiImportOpen}
          onOpenChange={setIsMultiImportOpen}
          clienti={clienti || []}
          aziende={aziende || []}
          prodotti={allProdotti || []}
          onProductsCreated={() => refetchProdotti()}
          onCreateOrder={async (data) => {
            const ordine = await createOrdine.mutateAsync({
              cliente_id: data.cliente_id,
              azienda_id: data.azienda_id,
              prodotti: data.righe.reduce((s, r) => s + r.quantita_cartoni, 0),
              totale: data.totale,
              note: data.note || undefined,
              sconto: data.sconto,
              sconto_merce: data.sconto_merce,
              tipo_pagamento: data.tipo_pagamento,
              data_ordine: data.data_ordine,
            });
            const salvate = await createRigheBatch.mutateAsync(
              data.righe.map((r) => ({
                ordine_id: ordine.id,
                prodotto_id: r.prodotto_id,
                quantita_pezzi: 0,
                quantita_cartoni: r.quantita_cartoni,
                prezzo_unitario: r.prezzo_unitario,
                sc1: r.sc1 || 0,
                sc2: r.sc2 || 0,
                sc3: r.sc3 || 0,
              }))
            );
            verificaRigheCreate(ordine.id, data.righe.length, salvate);
            toast.success("Ordine creato con successo!");
          }}
        />

        <StandByDialog
          open={!!standByTarget}
          onOpenChange={(v) => {
            if (!v) setStandByTarget(null);
          }}
          ordineId={standByTarget?.id || null}
          ordineCodice={standByTarget?.codice}
        />

        <StralcioDialog
          open={!!stralcioTarget}
          onOpenChange={(v) => {
            if (!v) setStralcioTarget(null);
          }}
          ordineId={stralcioTarget?.id || null}
          ordineCodice={stralcioTarget?.codice}
        />

        <ConfermaOrdineDialog
          open={!!confermaTarget}
          onOpenChange={(v) => {
            if (!v) setConfermaTarget(null);
          }}
          ordineId={confermaTarget?.id || null}
          ordineCodice={confermaTarget?.codice}
        />

        {selectionMode && (
          <OrdiniSelectionBar
            count={selectedIds.size}
            totalVisible={totalVisibile}
            allSelected={selectedIds.size > 0 && selectedIds.size === totalVisibile}
            onSelectAll={selectAllVisible}
            onCancel={exitSelectionMode}
            onVerify={() => setConfirmAction("verifica")}
            onWait={executeWaitSelected}
            onCancelOrders={() => setConfirmAction("annulla")}
            onExportCSV={() => exportOrdiniToCSV(selectedOrdini)}
            onExportPDF={async () => {
              const { exportOrdiniToPDF } = await import("@/lib/exportOrdiniPdf");
              exportOrdiniToPDF(selectedOrdini);
            }}
            pending={bulkSetVerificato.isPending || bulkUpdateStatus.isPending}
          />
        )}

        <AlertDialog open={confirmAction === "verifica"} onOpenChange={(v) => !v && setConfirmAction(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Segnare {idsDaVerificare.length} ordini come verificati?</AlertDialogTitle>
              <AlertDialogDescription>
                {`${idsDaVerificare.length} ordini diventeranno verificati.`}
                {giaVerificatiCount > 0 && ` ${giaVerificatiCount} erano già verificati.`}
                {excludedAnnullatiCount > 0 && ` ${excludedAnnullatiCount} annullati vengono esclusi.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>
              <AlertDialogAction onClick={executeVerify}>Conferma</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={confirmAction === "annulla"} onOpenChange={(v) => !v && setConfirmAction(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Annullare {selectedIds.size} ordini?</AlertDialogTitle>
              <AlertDialogDescription>
                Gli ordini selezionati passeranno allo stato Annullato. Puoi riattivarli singolarmente in seguito.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Indietro</AlertDialogCancel>
              <AlertDialogAction
                onClick={executeCancelSelected}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Annulla ordini
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </MainLayout>
  );
};

export default Ordini;
