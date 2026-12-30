import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { OrderCompactList } from "@/components/ordini/OrderCompactList";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentiEmail } from '@/components/documenti/DocumentiEmail';
import { AcceptedConditions } from '@/components/proposte/AcceptedConditions';

import { MainLayout } from "@/components/layout/MainLayout";
import { BackLink } from "@/components/layout/BackLink";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OrderStatusBadge, StatusBadge } from "@/components/ui/status-badge";
import { DashRevenueChart } from "@/components/dashboard/DashRevenueChart";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { VisitsSection } from "@/components/visite/VisitsSection";
import { CompetitorSection } from "@/components/visite/CompetitorSection";
import { ListinoPersonalizzatoSection } from "@/components/clienti/ListinoPersonalizzatoSection";
import { useCliente, useClienteOrdini } from "@/hooks/useClienti";
import { useStatisticheEsterne } from "@/hooks/useStatisticheEsterne";
import { useCanvassAttive, useCanvassScadute } from "@/hooks/useCanvass";
import { useClientReports } from "@/hooks/useDailyReports";
import { useClienteReorderTracking } from "@/hooks/useReorderTracking";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Building2,
  FileText,
  Euro,
  ShoppingCart,
  Loader2,
  Calendar,
  Gift,
  Percent,
  History,
  ChevronDown,
  ChevronUp,
  Target,
  TrendingUp,
  BookOpen,
  RefreshCw,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { useMemo, useState } from "react";
import { StatoCommerciale } from "@/components/clienti/StatoCommerciale";
import { formatEuro } from "@/lib/format";
import { PageSkeleton, ListSkeleton } from "@/components/ui/page-skeleton";
import { ClienteQuickActions } from "@/components/clienti/ClienteQuickActions";
import { ChatCliente, type DatiCommerciali } from "@/components/clienti/ChatCliente";
import { ClienteAgendaNote } from "@/components/clienti/ClienteAgendaNote";
import type { TipoAzione } from "@/lib/chatCliente";
import { isCounted, orderDate } from "@/lib/metricsEngine";
import { formatNumber } from "@/lib/format";
import { useAziende } from "@/hooks/useAziende";
import { useScadutePerCliente } from "@/hooks/useScadutePerCliente";
import { ScadutoCliente } from "@/components/clienti/SituazioneCliente";
import { FatturatoPerAzienda } from "@/components/clienti/FatturatoPerAzienda";
import { OrdineCardCompatta } from "@/components/ordini/OrdineVisuale";

const statusConfig = {
  completato: { label: "Completato", className: "bg-success/10 text-success hover:bg-success/20" },
  in_attesa: { label: "In Attesa", className: "bg-warning/10 text-warning hover:bg-warning/20" },
  spedito: { label: "Spedito", className: "bg-info/10 text-info hover:bg-info/20" },
  annullato: { label: "Annullato", className: "bg-destructive/10 text-destructive hover:bg-destructive/20" },
};

const formatCurrency = (value: number) =>
  formatEuro(value);

const ClienteDettaglio = () => {
  const { id } = useParams<{ id: string }>();
  const { data: cliente, isLoading } = useCliente(id);
  const { data: ordini, isLoading: ordiniLoading } = useClienteOrdini(id);
  const { data: statisticheAziende } = useStatisticheEsterne();
  const { data: promozioniAttive } = useCanvassAttive();
  const { data: promozioniScadute } = useCanvassScadute();
  const { data: clientReports = [] } = useClientReports(id);
  const { data: reorderData = [], isError: erroreRitmo, isLoading: caricoRitmo } = useClienteReorderTracking(id);
  const { data: aziendeTutte } = useAziende();
  const scadutePerCliente = useScadutePerCliente();
  const [expandedPromo, setExpandedPromo] = useState<string | null>(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const TAB_IDS = ["panoramica", "chat", "ordini", "condizioni", "visite", "documenti"];
  const tab = TAB_IDS.includes(searchParams.get("tab") ?? "") ? (searchParams.get("tab") as string) : "panoramica";
  const setTab = (t: string) => {
    const next = new URLSearchParams(searchParams);
    if (t === "panoramica") next.delete("tab"); else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };
  // Fatturato mensile del cliente: stesso motore di Analytics (ordini validi + statistiche aziende).
  const yoyFilters = useMemo(() => {
    const now = new Date();
    return { clienteIds: id ? [id] : [], aziendaIds: [], brandIds: [], startDate: new Date(now.getFullYear(), 0, 1), endDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()) };
  }, [id]);
  const { data: clienteYoY } = useKPIYoY(yoyFilters);

  // Filtra le promozioni applicabili a questo cliente
  const promozioniCliente = promozioniAttive?.filter(promo => 
    promo.tutti_clienti || 
    promo.canvass_clienti?.some(cc => cc.cliente_id === id)
  ) || [];

  // Filtra le promozioni scadute applicabili a questo cliente
  const promozioniScaduteCliente = promozioniScadute?.filter(promo => 
    promo.tutti_clienti || 
    promo.canvass_clienti?.some(cc => cc.cliente_id === id)
  ) || [];

  // Filtra gli ordini effettuati durante una promozione
  const getOrdiniDurantePromo = (promo: any) => {
    if (!ordini) return [];
    return ordini.filter(ordine => {
      const dataOrdine = ordine.data_ordine || ordine.created_at?.split("T")[0];
      if (!dataOrdine) return false;
      
      // Check main period
      if (dataOrdine >= promo.data_inizio && dataOrdine <= promo.data_fine) {
        // Check if order is from the same company
        return ordine.azienda_id === promo.azienda_id;
      }
      
      // Check additional periods
      return promo.canvass_periodi?.some((p: any) => 
        dataOrdine >= p.data_inizio && dataOrdine <= p.data_fine && ordine.azienda_id === promo.azienda_id
      );
    });
  };

  if (isLoading) {
    return (
      <MainLayout>
        <PageSkeleton />
      </MainLayout>
    );
  }

  if (!cliente) {
    return (
      <MainLayout>
        <div className="text-center py-12">
          <p className="text-muted-foreground">Cliente non trovato</p>
          <Link to="/clienti">
            <Button className="mt-4">Torna ai clienti</Button>
          </Link>
        </div>
      </MainLayout>
    );
  }

  // Stesse regole del resto dell'app (metricsEngine): data d'ordine, esclusi annullati e stand-by.
  const annoCorrente = new Date().getFullYear();
  const ordiniValidi = (ordini ?? []).filter((o) => isCounted(o));
  const ordiniAnno = ordiniValidi.filter((o) => (orderDate(o) ?? "").startsWith(String(annoCorrente)));
  // Statistiche delle aziende: la quota non coperta dagli ordini dell'app
  // (mai ordini nuovi, vedi lib/statisticheEsterne).
  const vociCliente = (statisticheAziende?.voci ?? []).filter((v) => v.cliente_id === cliente.id);
  const daStatisticheAnno = vociCliente.filter((v) => v.data_ordine.startsWith(String(annoCorrente))).reduce((t, v) => t + v.totale, 0);
  const vociAnnoPrec = vociCliente.filter((v) => v.data_ordine.startsWith(String(annoCorrente - 1)));
  // Un solo calcolo: lo stesso motore del confronto (useKPIYoY, 1 gen → oggi).
  // La somma locale serve solo finché quello non ha risposto.
  const fatturatoTotale = clienteYoY
    ? clienteYoY.curr.fatturato
    : ordiniAnno.reduce((sum, o) => sum + Number(o.totale), 0) + daStatisticheAnno;
  const ordiniCompletati = ordini?.filter((o) => o.status === "completato").length || 0;
  const ordiniEsclusi = (ordini?.length ?? 0) - ordiniValidi.length;
  const ultimoOrdine = ordiniValidi.map((o) => orderDate(o)).filter((d): d is string => !!d).sort().at(-1) ?? null;
  // Il campo storico del cliente è il fatturato 2025: confronto solo quando l'anno precedente è il 2025.
  // Senza quel campo, se ci sono statistiche dell'anno prima: ordini + statistiche di quell'anno.
  // Dal 2027 l'anno precedente è tutto nel CRM (ordini + statistiche aziende):
  // il campo manuale vale solo per il 2025, finché non viene convertito.
  const ordiniAnnoPrec = ordiniValidi.filter((o) => (orderDate(o) ?? "").startsWith(String(annoCorrente - 1)));
  const fatturatoAnnoPrec =
    annoCorrente - 1 === 2025 && cliente.fatturato_2025
      ? cliente.fatturato_2025
      : vociAnnoPrec.length > 0 || (annoCorrente - 1 > 2025 && ordiniAnnoPrec.length > 0)
        ? ordiniAnnoPrec.reduce((t, o) => t + Number(o.totale), 0) + vociAnnoPrec.reduce((t, v) => t + v.totale, 0)
        : null;

  const ordiniOrdinati = [...(ordini ?? [])].sort((a, b) =>
    (orderDate(b) ?? b.created_at ?? "").localeCompare(orderDate(a) ?? a.created_at ?? "")
  );
  const ultimoOrdineRec = ordiniOrdinati.find((o) => isCounted(o)) ?? null;
  const inRitardo = reorderData.filter((r) => r.da_ricontattare);
  const fatturatoDelta = clienteYoY && clienteYoY.prev.fatturato > 0
    ? ((clienteYoY.curr.fatturato - clienteYoY.prev.fatturato) / clienteYoY.prev.fatturato) * 100
    : null;
  const tabs = [
    { id: "panoramica", label: "Panoramica" },
    { id: "chat", label: "Chat" },
    { id: "ordini", label: `Ordini${ordini?.length ? ` (${ordini.length})` : ""}` },
    { id: "condizioni", label: "Condizioni" },
    { id: "visite", label: "Visite" },
    { id: "documenti", label: "Documenti da email" },
  ];
  // Dati reali per l'assistente della chat: gli stessi numeri mostrati qui sopra.
  const datiCommerciali: DatiCommerciali = {
    nome: cliente.nome,
    citta: cliente.citta,
    provincia: cliente.provincia,
    indirizzo: cliente.indirizzo,
    telefono: cliente.telefono,
    email: cliente.email,
    partita_iva: cliente.partita_iva,
    anno: annoCorrente,
    fatturatoAnno: ordiniLoading && !clienteYoY ? null : fatturatoTotale,
    fatturatoAnnoPrecPeriodo: clienteYoY ? clienteYoY.prev.fatturato : null,
    fatturatoAnnoPrecIntero: fatturatoAnnoPrec && fatturatoAnnoPrec > 0 ? fatturatoAnnoPrec : null,
    ultimoOrdine: ultimoOrdineRec
      ? { data: ultimoOrdine, totale: Number(ultimoOrdineRec.totale), azienda: ultimoOrdineRec.aziende?.nome ?? null }
      : null,
    ordiniAnno: ordiniLoading ? null : ordiniAnno.length,
    riordino: reorderData.map((r) => ({ azienda: r.azienda_nome ?? "Azienda", giorni_ritardo: r.giorni_ritardo })),
  };
  const apriSalvataggio = (tipo: TipoAzione) => {
    if (tipo === "promemoria") navigate("/promemoria");
    else if (tipo === "visita" || tipo === "concorrenza") setTab("visite");
    else {
      setTab("panoramica");
      setTimeout(() => document.getElementById("agenda-cliente")?.scrollIntoView({ block: "start" }), 50);
    }
  };
  const dataBreve = (d?: string | null) =>
    d ? format(new Date(d.length === 10 ? `${d}T12:00:00` : d), "d MMM yyyy", { locale: it }) : "—";

  const OrdiniElenco = ({ items }: { items: typeof ordiniOrdinati }) => (
    <>
      <OrderCompactList
        className="md:hidden"
        orders={items}
        statusConfig={statusConfig}
        formatCurrency={formatCurrency}
        dateField="data_ordine"
      />
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data ordine</TableHead>
              <TableHead>Codice</TableHead>
              <TableHead>Azienda</TableHead>
              <TableHead>Prodotti</TableHead>
              <TableHead className="text-right">Totale</TableHead>
              <TableHead>Stato</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((ordine) => (
              <TableRow key={ordine.id} className="cursor-pointer hover:bg-muted/40" onClick={() => navigate(`/ordini?ordine=${ordine.id}&storico=1`)}>
                <TableCell className="whitespace-nowrap tabular-nums">{dataBreve(orderDate(ordine) ?? ordine.created_at)}</TableCell>
                <TableCell>
                  <Link to={`/ordini?ordine=${ordine.id}&storico=1`} className="font-medium tabular-nums text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                    {ordine.codice}
                  </Link>
                </TableCell>
                <TableCell className="max-w-48 truncate">{ordine.aziende?.nome || "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {ordine.ordini_righe?.length ?? 0} {(ordine.ordini_righe?.length ?? 0) === 1 ? "prodotto" : "prodotti"}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(Number(ordine.totale))}</TableCell>
                <TableCell><OrderStatusBadge status={ordine.status} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );

  return (
    <MainLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Identità: chi è, dove si trova, come contattarlo */}
        <header className="space-y-3">
          <BackLink to="/clienti" label="Clienti" />
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h1 className="break-words font-display text-2xl font-bold tracking-tight text-foreground">{cliente.nome}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{[cliente.citta, cliente.provincia && `(${cliente.provincia})`].filter(Boolean).join(" ") || "Città N/D"}</span>
                {cliente.consorzio && <Badge variant="outline" className="font-medium">{cliente.consorzio}</Badge>}
                <StatusBadge
                  tone={cliente.status === "premium" ? "info" : cliente.status === "nuovo" ? "success" : "neutral"}
                  label={cliente.status.charAt(0).toUpperCase() + cliente.status.slice(1)}
                />
                <ScadutoCliente scaduto={scadutePerCliente.data?.get(cliente.id)} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button asChild className="h-11 flex-1 gap-2 lg:flex-none">
                <Link className="amg-order" to={`/ordini?nuovo=1&cliente=${cliente.id}`}>
                  <ShoppingCart className="h-4 w-4" />
                  Nuovo ordine
                </Link>
              </Button>
            </div>
          </div>
          <ClienteQuickActions cliente={cliente} onVisita={() => setTab("visite")} onNota={() => setTab("chat")} />
        </header>

        {/* Situazione commerciale in una riga: fatturato, confronto, ultimo ordine, riordino */}
        <section aria-label="Situazione commerciale" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-card lg:grid-cols-4">
          <div className="col-span-2 bg-card p-4 sm:p-6 lg:col-span-1">
            <p className="text-xs text-muted-foreground">Fatturato {annoCorrente}</p>
            <p className="mt-1 font-display text-3xl font-bold tracking-tight tabular-nums">{formatCurrency(fatturatoTotale)}</p>
            {fatturatoDelta !== null ? (
              <p className="mt-1 text-xs text-muted-foreground">
                <span className={fatturatoDelta >= 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                  {fatturatoDelta >= 0 ? "+" : "−"}{formatNumber(Math.abs(fatturatoDelta), 1)}%
                </span>{" "}
                vs stesso periodo {annoCorrente - 1}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Confronto {annoCorrente - 1}: N/D</p>
            )}
          </div>
          <div className="bg-card p-4 sm:p-6">
            <p className="text-xs text-muted-foreground">{annoCorrente - 1} intero</p>
            {fatturatoAnnoPrec && fatturatoAnnoPrec > 0 ? (
              <>
                <p className="mt-1 font-display text-xl font-bold tabular-nums">{formatCurrency(fatturatoAnnoPrec)}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className={`h-full rounded-full ${fatturatoTotale >= fatturatoAnnoPrec ? "bg-success" : "bg-primary"}`} style={{ width: `${Math.min((fatturatoTotale / fatturatoAnnoPrec) * 100, 100)}%` }} />
                </div>
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                  {formatNumber((fatturatoTotale / fatturatoAnnoPrec) * 100, 0)}% raggiunto
                  {fatturatoTotale < fatturatoAnnoPrec && ` · mancano ${formatCurrency(fatturatoAnnoPrec - fatturatoTotale)}`}
                </p>
              </>
            ) : (
              <p className="mt-1 font-display text-xl font-bold text-muted-foreground">N/D</p>
            )}
          </div>
          <Link
            to={ultimoOrdineRec ? `/ordini?ordine=${ultimoOrdineRec.id}&storico=1` : "#"}
            className="bg-card p-4 transition-colors hover:bg-muted/40 sm:p-6"
            aria-disabled={!ultimoOrdineRec}
          >
            <p className="text-xs text-muted-foreground">Ultimo ordine</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{dataBreve(ultimoOrdine)}</p>
            {ultimoOrdineRec && (
              <p className="mt-1 truncate text-xs tabular-nums text-muted-foreground">
                {formatCurrency(Number(ultimoOrdineRec.totale))} · {ultimoOrdineRec.aziende?.nome}
              </p>
            )}
          </Link>
          <div className="col-span-2 bg-card p-4 sm:p-6 lg:col-span-1">
            <p className="text-xs text-muted-foreground">Riordino</p>
            {reorderData.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">Storico insufficiente</p>
            ) : inRitardo.length > 0 ? (
              <>
                <p className="mt-1 font-display text-xl font-bold text-destructive">In ritardo</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {inRitardo.map((r) => `${r.azienda_nome} +${r.giorni_ritardo} gg`).join(" · ")}
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 font-display text-xl font-bold text-success">Regolare</p>
                <p className="mt-1 text-xs text-muted-foreground">Nessun fornitore oltre la frequenza abituale</p>
              </>
            )}
          </div>
        </section>
        {(daStatisticheAnno !== 0 || ordiniEsclusi > 0) && (
          <p className="-mt-4 text-xs text-muted-foreground">
            {daStatisticheAnno !== 0 && `Di cui ${formatCurrency(daStatisticheAnno)} dalle statistiche delle aziende (non sono ordini). `}
            {ordiniEsclusi > 0 && `${ordiniEsclusi} ${ordiniEsclusi === 1 ? "ordine annullato o in stand-by escluso" : "ordini annullati o in stand-by esclusi"} dal fatturato.`}
          </p>
        )}

        {/* Schede: il resto si apre al tocco, la scheda resta nell'indirizzo (tornando indietro si ritrova) */}
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <div className="sticky top-0 z-20 -mx-4 bg-background/95 px-4 py-2 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-none">
            <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-lg bg-muted p-1 scrollbar-none">
              {tabs.map((t) => (
                <TabsTrigger key={t.id} value={t.id} className="min-h-10 shrink-0 rounded-md px-3 text-sm">
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="panoramica" className="mt-0 space-y-6">
            <StatoCommerciale cliente={cliente} fatturato={clienteYoY?.curr.fatturato} variazione={fatturatoDelta}
              scadute={scadutePerCliente.isError || !scadutePerCliente.data ? undefined : scadutePerCliente.data.get(cliente.id)?.numero ?? 0}
              ritmi={erroreRitmo || caricoRitmo ? undefined : reorderData} />
            <div className="grid gap-6 xl:grid-cols-3">
              <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6 xl:col-span-2">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold">Fatturato mensile</h2>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-2"><i className="inline-block h-[3px] w-4 rounded-full bg-primary" />{annoCorrente}</span>
                    <span className="flex items-center gap-2"><i className="inline-block h-[3px] w-4 rounded-full bg-muted-foreground/60" />{annoCorrente - 1}</span>
                    <span>€ · data ordine</span>
                  </div>
                </div>
                {clienteYoY ? (
                  <DashRevenueChart
                    data={clienteYoY.monthlyComparison}
                    currentMonthIndex={new Date().getMonth()}
                    yearCurr={annoCorrente}
                    yearPrev={annoCorrente - 1}
                  />
                ) : (
                  <Skeleton className="h-56 w-full rounded-lg" />
                )}
                <Link to={`/analytics?cliente=${cliente.id}`} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
                  Analisi completa del cliente <ChevronRight className="h-4 w-4" />
                </Link>
              </div>

              {/* Anagrafica e contatti, compatti */}
              <div className="space-y-4 rounded-xl border bg-card p-4 text-sm shadow-card sm:p-6">
                <h2 className="text-base font-semibold">Anagrafica</h2>
                <dl className="space-y-3">
                  {(cliente.indirizzo || cliente.citta) && (
                    <div className="flex gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <dd>
                        {cliente.indirizzo && <span className="block">{cliente.indirizzo}</span>}
                        <span>{[cliente.cap, cliente.citta, cliente.provincia && `(${cliente.provincia})`].filter(Boolean).join(" ")}</span>
                      </dd>
                    </div>
                  )}
                  {cliente.telefono && (
                    <div className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0 text-muted-foreground" /><a href={`tel:${cliente.telefono}`} className="tabular-nums hover:underline">{cliente.telefono}</a></div>
                  )}
                  {cliente.email && (
                    <div className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" /><a href={`mailto:${cliente.email}`} className="truncate text-primary hover:underline">{cliente.email}</a></div>
                  )}
                  {cliente.pec && (
                    <div className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" /><a href={`mailto:${cliente.pec}`} className="truncate text-primary hover:underline">{cliente.pec}</a><span className="text-xs text-muted-foreground">PEC</span></div>
                  )}
                  {cliente.email_aggiuntive?.map((email) => (
                    <div key={email} className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" /><a href={`mailto:${email}`} className="truncate text-primary hover:underline">{email}</a></div>
                  ))}
                  {(cliente.partita_iva || cliente.codice_sdi) && (
                    <div className="flex gap-2 border-t pt-3">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <dd className="space-y-0.5 tabular-nums">
                        {cliente.partita_iva && <span className="block">P.IVA {cliente.partita_iva}</span>}
                        {cliente.codice_sdi && <span className="block">SDI {cliente.codice_sdi}</span>}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>

            {clienteYoY && (
              <FatturatoPerAzienda
                voci={Array.from(clienteYoY.aziendeYoY.values())}
                nomi={new Map((aziendeTutte ?? []).map((a) => [a.id, a.nome] as [string, string]))}
                anno={annoCorrente}
                totale={clienteYoY.curr.fatturato}
              />
            )}

            <ClienteAgendaNote clienteId={cliente.id} onApriChat={() => setTab("chat")} />

            {reorderData.length > 0 && (
              <div className="rounded-xl border bg-card shadow-card">
                <h2 className="flex items-center gap-2 px-4 pt-4 text-base font-semibold sm:px-6 sm:pt-6">
                  <RefreshCw className="h-4 w-4 text-muted-foreground" />
                  Riordino per fornitore
                </h2>
                <ul className="mt-2 divide-y">
                  {reorderData.map((rt) => {
                    const previsto = rt.prossimo_riordino_previsto ? new Date(rt.prossimo_riordino_previsto) : null;
                    const ritardo = rt.da_ricontattare;
                    return (
                      <li key={rt.id ?? rt.azienda_id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{rt.azienda_nome}</p>
                          <p className="text-xs text-muted-foreground">
                            Ogni {rt.media_giorni_riordino == null ? "N/D" : `${Math.round(rt.media_giorni_riordino)} gg`} · ultimo {dataBreve(rt.ultimo_ordine_data)}
                            {previsto ? ` · previsto ${format(previsto, "d MMM", { locale: it })}` : ""}
                          </p>
                        </div>
                        {ritardo ? (
                          <StatusBadge tone="danger" label={`+${rt.giorni_ritardo} gg`} />
                        ) : (
                          <StatusBadge tone="success" label="In regola" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="rounded-xl border bg-card shadow-card">
              <div className="flex items-center justify-between px-4 pt-4 sm:px-6 sm:pt-6">
                <h2 className="text-base font-semibold">Ultimi ordini</h2>
                {(ordini?.length ?? 0) > 5 && (
                  <button type="button" onClick={() => setTab("ordini")} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
                    Tutti ({ordini?.length}) <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="p-4 pt-2 sm:p-6 sm:pt-2">
                {ordiniLoading ? (
                  <div className="space-y-2" aria-busy="true" aria-label="Caricamento ordini">
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
                  </div>
                ) : !ordini?.length ? (
                  <div className="flex flex-col items-center gap-3 py-6 text-center">
                    <ShoppingCart className="h-6 w-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">Nessun ordine per questo cliente</p>
                    <Button asChild className="h-11"><Link className="amg-order" to={`/ordini?nuovo=1&cliente=${cliente.id}`}>Crea il primo ordine</Link></Button>
                  </div>
                ) : (
                  <ul className="grid gap-2 md:grid-cols-2">
                    {ordiniOrdinati.slice(0, 4).map((o) => (
                      <li key={o.id}>
                        <OrdineCardCompatta ordine={o} titolo={o.codice ?? "Ordine"} to={`/ordini?ordine=${o.id}&storico=1`} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="chat" className="mt-0">
            <ChatCliente cliente={cliente} datiCommerciali={datiCommerciali} onApri={apriSalvataggio} />
          </TabsContent>

          <TabsContent value="ordini" className="mt-0">
            <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold">Storico ordini</h2>
                <span className="text-xs text-muted-foreground">dal più recente · data ordine</span>
              </div>
              {ordiniLoading ? (
                <div className="space-y-2" aria-busy="true" aria-label="Caricamento ordini">
                  {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
                </div>
              ) : !ordini?.length ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Nessun ordine per questo cliente</p>
              ) : (
                <OrdiniElenco items={ordiniOrdinati} />
              )}
            </div>
          </TabsContent>

          <TabsContent value="condizioni" className="mt-0 space-y-6">
            {id && <ListinoPersonalizzatoSection clienteId={id} />}
            <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
              <AcceptedConditions customerId={id} />
            </div>
            {/* Promozioni Attive */}
            <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <Gift className="h-4 w-4 text-muted-foreground" />
              Promozioni Attive
            </h3>
            <Badge variant="outline" className="bg-success/10 text-success">
              {promozioniCliente.length} attive
            </Badge>
          </div>

          {promozioniCliente.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Nessuna promozione attiva per questo cliente
            </p>
          ) : (
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {promozioniCliente.map((promo) => (
                <div
                  key={promo.id}
                  className="rounded-lg border border-border p-4 space-y-3 hover:border-primary/50 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-medium text-foreground">{promo.nome}</h4>
                      <p className="text-sm text-muted-foreground">
                        {promo.azienda?.nome}
                      </p>
                    </div>
                    <Badge className="bg-primary/10 text-primary">
                      {promo.tipo === "sconto_percentuale" && (
                        <><Percent className="h-3 w-3 mr-1" /> {promo.valore}%</>
                      )}
                      {promo.tipo === "prezzo_fisso" && (
                        <>{promo.valore}€</>
                      )}
                      {promo.tipo === "premio_fine_anno" && (
                        <>Premio {promo.valore}%</>
                      )}
                    </Badge>
                  </div>
                  
                  {promo.descrizione && (
                    <p className="text-xs text-muted-foreground">{promo.descrizione}</p>
                  )}
                  
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Calendar className="h-3 w-3" />
                    <span>
                      {format(new Date(promo.data_inizio), "dd MMM", { locale: it })} - {format(new Date(promo.data_fine), "dd MMM yyyy", { locale: it })}
                    </span>
                  </div>

                  {promo.cartoni_acquisto && promo.cartoni_omaggio ? (
                    <div className="flex items-center gap-2 text-xs">
                      <Gift className="h-3 w-3 text-success" />
                      <span className="text-success font-medium">
                        {promo.cartoni_acquisto}+{promo.cartoni_omaggio} cartoni omaggio
                      </span>
                    </div>
                  ) : null}

                  {promo.canvass_prodotti && promo.canvass_prodotti.length > 0 && (
                    <div className="pt-2 border-t border-border">
                      <p className="text-xs text-muted-foreground mb-1">Prodotti inclusi:</p>
                      <div className="flex flex-wrap gap-1">
                        {promo.canvass_prodotti.slice(0, 3).map((cp: any) => (
                          <Badge key={cp.prodotto_id ?? cp.id} variant="outline" className="text-xs">
                            {cp.prodotti?.nome}
                          </Badge>
                        ))}
                        {promo.canvass_prodotti.length > 3 && (
                          <Badge variant="outline" className="text-xs">
                            +{promo.canvass_prodotti.length - 3} altri
                          </Badge>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

            {/* Storico Promozioni Scadute */}
            <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              Storico Promozioni Scadute
            </h3>
            <Badge variant="outline" className="bg-muted text-muted-foreground">
              {promozioniScaduteCliente.length} promozioni
            </Badge>
          </div>

          {promozioniScaduteCliente.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Nessuna promozione scaduta per questo cliente
            </p>
          ) : (
            <div className="space-y-4">
              {promozioniScaduteCliente.map((promo) => {
                const ordiniPromo = getOrdiniDurantePromo(promo);
                const fatturatoPromo = ordiniPromo.reduce((sum, o) => sum + Number(o.totale), 0);
                const isExpanded = expandedPromo === promo.id;
                
                return (
                  <div
                    key={promo.id}
                    className="rounded-lg border border-border overflow-hidden"
                  >
                    <button
                      onClick={() => setExpandedPromo(isExpanded ? null : promo.id)}
                      className="w-full p-4 flex items-center justify-between hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-left">
                          <h4 className="font-medium text-foreground">{promo.nome}</h4>
                          <p className="text-sm text-muted-foreground">
                            {promo.azienda?.nome}
                          </p>
                        </div>
                        <Badge variant="outline" className="bg-muted/50">
                          {promo.tipo === "sconto_percentuale" && `${promo.valore}%`}
                          {promo.tipo === "prezzo_fisso" && `${promo.valore}€`}
                          {promo.tipo === "premio_fine_anno" && `Premio ${promo.valore}%`}
                        </Badge>
                      </div>
                      
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-sm font-medium">{ordiniPromo.length} ordini</p>
                          <p className="text-xs text-muted-foreground">{formatCurrency(fatturatoPromo)}</p>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {format(new Date(promo.data_inizio), "dd/MM/yy", { locale: it })} - {format(new Date(promo.data_fine), "dd/MM/yy", { locale: it })}
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border bg-muted/20 p-4">
                        {promo.descrizione && (
                          <p className="text-sm text-muted-foreground mb-4">{promo.descrizione}</p>
                        )}
                        
                        {promo.cartoni_acquisto && promo.cartoni_omaggio ? (
                          <div className="flex items-center gap-2 text-sm mb-4">
                            <Gift className="h-4 w-4 text-success" />
                            <span className="text-success">
                              {promo.cartoni_acquisto}+{promo.cartoni_omaggio} cartoni omaggio
                            </span>
                          </div>
                        ) : null}

                        {promo.canvass_prodotti && promo.canvass_prodotti.length > 0 && (
                          <div className="mb-4">
                            <p className="text-xs text-muted-foreground mb-2">Prodotti inclusi:</p>
                            <div className="flex flex-wrap gap-1">
                              {promo.canvass_prodotti.map((cp: any) => (
                                <Badge key={cp.prodotto_id} variant="outline" className="text-xs">
                                  {cp.prodotti?.nome}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                        {ordiniPromo.length > 0 ? (
                          <div>
                            <p className="text-xs text-muted-foreground mb-2">Ordini effettuati durante la promozione:</p>
                            <OrderCompactList
                              className="md:hidden bg-card"
                              orders={ordiniPromo}
                              statusConfig={statusConfig}
                              formatCurrency={formatCurrency}
                              showAzienda={false}
                            />
                            <div className="hidden md:block">
                              <Table>
                                <TableHeader>
                                  <TableRow className="bg-muted/50">
                                    <TableHead className="text-xs">Codice</TableHead>
                                    <TableHead className="text-xs">Data</TableHead>
                                    <TableHead className="text-xs">Prodotti</TableHead>
                                    <TableHead className="text-xs text-right">Totale</TableHead>
                                    <TableHead className="text-xs">Stato</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {ordiniPromo.map((ordine: any) => (
                                    <TableRow key={ordine.id} className="hover:bg-muted/30">
                                      <TableCell className="font-mono text-xs font-medium text-primary">
                                        {ordine.codice}
                                      </TableCell>
                                      <TableCell className="text-xs text-muted-foreground">
                                        {format(new Date(ordine.data_ordine || ordine.created_at), "dd/MM/yy", { locale: it })}
                                      </TableCell>
                                      <TableCell className="text-xs">
                                        {ordine.ordini_righe?.length || 0} prodotti
                                      </TableCell>
                                      <TableCell className="text-xs text-right font-semibold tabular-nums">
                                        {formatCurrency(Number(ordine.totale))}
                                      </TableCell>
                                      <TableCell>
                                        <Badge className={`text-xs ${statusConfig[ordine.status as keyof typeof statusConfig]?.className}`}>
                                          {ordine.status === "in_attesa" && ordine.verificato_conferma ? "Verificato" : statusConfig[ordine.status as keyof typeof statusConfig]?.label || ordine.status}
                                        </Badge>
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground text-center py-4">
                            Nessun ordine effettuato durante questa promozione
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

          </TabsContent>

          <TabsContent value="visite" className="mt-0 space-y-6">
            <VisitsSection clienteId={cliente.id} />
            <CompetitorSection clienteId={cliente.id} />
            {clientReports.length > 0 && (
              <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
                <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
                  <BookOpen className="h-4 w-4 text-muted-foreground" />
                  Report giornalieri
                </h2>
                <ul className="space-y-3">
                  {clientReports.map((report) => (
                    <li key={report.id} className="rounded-lg border p-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{report.titolo}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{format(new Date(report.data_report), "d MMM yyyy", { locale: it })}</span>
                      </div>
                      {report.testo_report && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{report.testo_report}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </TabsContent>

          <TabsContent value="documenti" className="mt-0">
            <DocumentiEmail clienteId={id} />
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
};

export default ClienteDettaglio;
