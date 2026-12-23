import { useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Search, Loader2, Wand2 } from "lucide-react";
import { useAziende, useCreateAzienda, useDeleteAzienda, useUpdateAzienda, Azienda } from "@/hooks/useAziende";
import { AziendaCard } from "@/components/aziende/AziendaCard";
import { PriceIncreaseManager } from "@/components/aziende/PriceIncreaseManager";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MandateAssignment } from "@/components/fiscal/MandateAssignment";
import { useFiscal } from "@/hooks/useFiscal";
import { resolveMandate } from "@/lib/fiscal/engine";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useMemo } from "react";
import { LayoutGrid, Rows3 } from "lucide-react";
import { usePersistentState, oneOf } from "@/hooks/usePersistentState";
import { useCruscottoAziende } from "@/hooks/useCruscottoAziende";
import { ordinaAziende, type OrdinamentoAziende } from "@/lib/cruscottoAziende";
import { IndicatoriAzienda, TabellaAziende } from "@/components/aziende/CruscottoAzienda";
import { formatCurrency } from "@/components/ordini/ordiniShared";
import { VariazioneAnnua } from "@/components/clienti/SituazioneCliente";
import { variazionePct } from "@/lib/cruscottoAziende";
import type { DashboardPeriod } from "@/lib/periodRange";

const PERIODI: Record<DashboardPeriod, string> = { mese: "Mese", trimestre: "90 giorni", anno: "Anno a oggi" };
const ORDINI: Record<OrdinamentoAziende, string> = { fatturato: "Fatturato", crescita: "Crescita", clienti: "Clienti attivi", ordini: "Ordini", provvigioni: "Provvigioni", nome: "Nome" };
const MOSTRA = { tutte: "Tutte", crescita: "In crescita", calo: "In calo", ferme: "Senza fatturato" } as const;

type FormData = {
  nome: string;
  settore: string;
  citta: string;
  indirizzo: string;
  telefono: string;
  email: string;
  status: "attivo" | "in_pausa";
  prodotti: number;
  colore: string;
  partita_iva: string;
  provvigione_percentuale: string;
  default_sc1: string;
  default_sc2: string;
  default_sc3: string;
};

const defaultFormData: FormData = {
  nome: "",
  settore: "",
  citta: "",
  indirizzo: "",
  telefono: "",
  email: "",
  status: "attivo",
  prodotti: 0,
  colore: "#2563eb",
  partita_iva: "",
  provvigione_percentuale: "0",
  default_sc1: "0",
  default_sc2: "0",
  default_sc3: "0",
};

const Aziende = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [editingAzienda, setEditingAzienda] = useState<Azienda | null>(null);
  const [formData, setFormData] = useState<FormData>(defaultFormData);
  const fiscal = useFiscal();
  const [newSubject,setNewSubject]=useState('');
  const [newDate,setNewDate]=useState('');
  const [subjectFilter,setSubjectFilter]=useState("all");
  const [selectedCompanies,setSelectedCompanies]=useState<string[]>([]);

  const { data: aziende, isLoading } = useAziende(searchTerm);
  // Cruscotto commerciale: periodo, ordinamento, filtro e vista restano memorizzati.
  const [periodo, setPeriodo] = usePersistentState<DashboardPeriod>("aziende:periodo", "anno", oneOf<DashboardPeriod>("mese", "trimestre", "anno"));
  const [ordina, setOrdina] = usePersistentState<OrdinamentoAziende>("aziende:ordina", "fatturato", oneOf<OrdinamentoAziende>("fatturato", "crescita", "clienti", "ordini", "provvigioni", "nome"));
  const [mostra, setMostra] = usePersistentState<keyof typeof MOSTRA>("aziende:mostra", "tutte", oneOf<keyof typeof MOSTRA>("tutte", "crescita", "calo", "ferme"));
  const [vista, setVista] = usePersistentState<"card" | "tabella">("aziende:vista", "card", oneOf<"card" | "tabella">("card", "tabella"));
  const cruscotto = useCruscottoAziende(periodo, aziende);
  const righePerId = useMemo(() => new Map(cruscotto.righe.map((r) => [r.id, r])), [cruscotto.righe]);
  const annoPrec = cruscotto.start.getFullYear() - 1;
  const createAzienda = useCreateAzienda();
  const updateAzienda = useUpdateAzienda();
  const deleteAzienda = useDeleteAzienda();

  const openEditDialog = (azienda: Azienda) => {
    setEditingAzienda(azienda);
    setFormData({
      nome: azienda.nome,
      settore: azienda.settore || "",
      citta: azienda.citta || "",
      indirizzo: azienda.indirizzo || "",
      telefono: azienda.telefono || "",
      email: azienda.email || "",
      status: azienda.status,
      prodotti: azienda.prodotti,
      colore: azienda.colore || "#2563eb",
      partita_iva: azienda.partita_iva || "",
      provvigione_percentuale: String(azienda.provvigione_percentuale || 0),
      default_sc1: String(azienda.default_sc1 || 0).replace(".", ","),
      default_sc2: String(azienda.default_sc2 || 0).replace(".", ","),
      default_sc3: String(azienda.default_sc3 || 0).replace(".", ","),
    });
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingAzienda(null);
    setFormData(defaultFormData);
  };

  const handleLookupPiva = async () => {
    const piva = formData.partita_iva.trim();
    if (piva.length < 11) {
      toast.error("Inserisci una P.IVA valida (11 cifre)");
      return;
    }
    
    setIsLookingUp(true);
    try {
      const { data, error } = await supabase.functions.invoke('lookup-piva', {
        body: { partita_iva: piva }
      });
      
      if (error) throw error;
      
      if (data?.success && data?.data) {
        setFormData(prev => ({
          ...prev,
          nome: data.data.nome || prev.nome,
          indirizzo: data.data.indirizzo || prev.indirizzo,
          citta: data.data.citta || prev.citta,
        }));
        toast.success("Dati azienda recuperati!");
      } else {
        toast.info(data?.message || "Nessun dato trovato per questa P.IVA");
      }
    } catch (err: unknown) {
      const error = err as Error;
      toast.error("Errore nella ricerca: " + error.message);
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSubmit = async () => {
    if (!formData.nome) return;
    
    const parseDecimal = (v: string) => parseFloat(v.replace(",", ".")) || 0;
    
    const submitData = {
      ...formData,
      settore: formData.settore || null,
      citta: formData.citta || null,
      indirizzo: formData.indirizzo || null,
      telefono: formData.telefono || null,
      email: formData.email || null,
      partita_iva: formData.partita_iva || null,
      provvigione_percentuale: parseDecimal(formData.provvigione_percentuale),
      default_sc1: parseDecimal(formData.default_sc1),
      default_sc2: parseDecimal(formData.default_sc2),
      default_sc3: parseDecimal(formData.default_sc3),
    };

    if (editingAzienda) {
      await updateAzienda.mutateAsync({ id: editingAzienda.id, ...submitData });
    } else {
      const created=await createAzienda.mutateAsync(submitData);
      await fiscal.assign.mutateAsync({companies:[created.id],subject:newSubject,date:newDate,type:'da_verificare'});
    }
    
    handleCloseDialog();
  };

  return (
    <MainLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Aziende
            </h1>
            <p className="text-sm text-muted-foreground">
              Gestisci le aziende e i loro prodotti
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            if (!open) handleCloseDialog();
            else setIsDialogOpen(open);
          }}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Nuova Azienda</span>
                <span className="sm:hidden">Aggiungi</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editingAzienda ? "Modifica Azienda" : "Nuova Azienda"}</DialogTitle>
                <DialogDescription>
                  {editingAzienda ? "Modifica i dati dell'azienda" : "Inserisci la P.IVA per compilare automaticamente i dati"}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                {editingAzienda ? <MandateAssignment companies={[editingAzienda]} /> : <div className="space-y-3"><Label>Intestatario del mandato e delle provvigioni *</Label><Select value={newSubject} onValueChange={setNewSubject}><SelectTrigger><SelectValue placeholder="Seleziona intestatario"/></SelectTrigger><SelectContent>{fiscal.subjects.data?.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select><Label>Decorrenza mandato *</Label><Input type="date" className="min-w-0 max-w-full" value={newDate} onChange={e=>setNewDate(e.target.value)}/></div>}
                <div className="space-y-2">
                  <Label>Partita IVA</Label>
                  <div className="flex gap-2">
                    <Input
                      value={formData.partita_iva}
                      onChange={(e) => setFormData({ ...formData, partita_iva: e.target.value })}
                      placeholder="12345678901"
                      maxLength={11}
                      className="flex-1"
                    />
                    <Button 
                      type="button" 
                      variant="outline"
                      onClick={handleLookupPiva}
                      disabled={isLookingUp || formData.partita_iva.length < 11}
                    >
                      {isLookingUp ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Wand2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Nome *</Label>
                  <Input
                    value={formData.nome}
                    onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                    placeholder="Nome azienda"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Colore identità</Label>
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={formData.colore}
                      onChange={(e) => setFormData({ ...formData, colore: e.target.value })}
                      className="h-10 w-14 flex-shrink-0 cursor-pointer rounded-lg border border-input p-1"
                      aria-label="Colore identità azienda"
                    />
                    <span className="text-sm tabular-nums text-muted-foreground">{formData.colore}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Settore</Label>
                    <Input
                      value={formData.settore}
                      onChange={(e) => setFormData({ ...formData, settore: e.target.value })}
                      placeholder="Es: Tecnologia"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Città</Label>
                    <Input
                      value={formData.citta}
                      onChange={(e) => setFormData({ ...formData, citta: e.target.value })}
                      placeholder="Es: Milano"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Indirizzo</Label>
                  <Input
                    value={formData.indirizzo}
                    onChange={(e) => setFormData({ ...formData, indirizzo: e.target.value })}
                    placeholder="Via Roma 1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Telefono</Label>
                    <Input
                      value={formData.telefono}
                      onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                      placeholder="+39 ..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="info@azienda.it"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Stato</Label>
                    <Select
                      value={formData.status}
                      onValueChange={(v) => setFormData({ ...formData, status: v as "attivo" | "in_pausa" })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="attivo">Attivo</SelectItem>
                        <SelectItem value="in_pausa">In Pausa</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Provvigione %</Label>
                    <Input
                      value={formData.provvigione_percentuale}
                      onChange={(e) => setFormData({ ...formData, provvigione_percentuale: e.target.value })}
                      placeholder="Es: 5"
                      type="text"
                    />
                  </div>
                </div>
                {/* Sconti Default Azienda */}
                <div className="border-t pt-4">
                  <Label className="text-sm font-semibold text-muted-foreground">Sconti Default Azienda %</Label>
                  <p className="text-xs text-muted-foreground mb-3">Applicati automaticamente ai prodotti senza override</p>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Sc.1</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={formData.default_sc1}
                        onChange={(e) => setFormData({ ...formData, default_sc1: e.target.value })}
                        placeholder="0"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Sc.2</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={formData.default_sc2}
                        onChange={(e) => setFormData({ ...formData, default_sc2: e.target.value })}
                        placeholder="0"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Sc.3</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={formData.default_sc3}
                        onChange={(e) => setFormData({ ...formData, default_sc3: e.target.value })}
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={handleCloseDialog}>
                  Annulla
                </Button>
                <Button onClick={handleSubmit} disabled={(createAzienda.isPending || updateAzienda.isPending) || !formData.nome || (!editingAzienda&&(!newSubject||!newDate))}>
                  {(createAzienda.isPending || updateAzienda.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingAzienda ? "Salva" : "Crea"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {/* Tabs for Aziende and Aumenti */}
        <Tabs defaultValue="aziende" className="space-y-6">
          <TabsList>
            <TabsTrigger value="aziende">Aziende</TabsTrigger>
            <TabsTrigger value="aumenti">Aumenti Prezzo</TabsTrigger>
          </TabsList>

          <TabsContent value="aziende" className="space-y-6">
            <Select value={subjectFilter} onValueChange={setSubjectFilter}><SelectTrigger className="max-w-md" aria-label="Filtra intestatario"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Tutti gli intestatari</SelectItem><SelectItem value="unassigned">Da assegnare</SelectItem>{fiscal.subjects.data?.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select>
            {/* Riepilogo del periodo: somma delle stesse righe mostrate sotto */}
            {(() => {
              const tot = cruscotto.righe.reduce((t, r) => t + (r.fatturato ?? 0), 0);
              const prec = cruscotto.righe.reduce((t, r) => t + (r.precedente ?? 0), 0);
              const pronto = cruscotto.righe.some((r) => r.fatturato != null);
              return (
                <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-card sm:p-6 md:flex-row md:items-end md:justify-between" aria-label="Riepilogo aziende">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Fatturato di tutte le aziende · {PERIODI[periodo].toLowerCase()}</p>
                    {pronto ? (
                      <p className="mt-1 font-display text-3xl font-bold tracking-tight tabular-nums">{formatCurrency(tot)}</p>
                    ) : cruscotto.errore ? (
                      <p className="mt-1 text-sm text-destructive">Dati non disponibili. <button type="button" className="min-h-11 font-semibold underline" onClick={cruscotto.riprova}>Riprova</button></p>
                    ) : (
                      <Skeleton className="mt-2 h-9 w-48" />
                    )}
                    {pronto && <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><VariazioneAnnua valore={variazionePct(tot, prec)} /> vs stessi giorni del {annoPrec}: {formatCurrency(prec)}</p>}
                  </div>
                  <div role="group" aria-label="Periodo" className="flex gap-1 rounded-lg bg-muted p-1">
                    {(Object.keys(PERIODI) as DashboardPeriod[]).map((p) => (
                      <button key={p} type="button" aria-pressed={periodo === p} onClick={() => setPeriodo(p)} className={`min-h-11 flex-1 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${periodo === p ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>{PERIODI[p]}</button>
                    ))}
                  </div>
                </section>
              );
            })()}
            <div className="flex flex-wrap items-center gap-2">
              <Select value={ordina} onValueChange={(v) => setOrdina(v as OrdinamentoAziende)}>
                <SelectTrigger className="h-11 w-auto min-w-[10rem] gap-2" aria-label="Ordina aziende per"><span className="flex items-center gap-1"><span className="mr-1 text-muted-foreground">Ordina per</span><SelectValue /></span></SelectTrigger>
                <SelectContent>{(Object.keys(ORDINI) as OrdinamentoAziende[]).map((k) => <SelectItem key={k} value={k}>{ORDINI[k]}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={mostra} onValueChange={(v) => setMostra(v as keyof typeof MOSTRA)}>
                <SelectTrigger className="h-11 w-auto min-w-[9rem]" aria-label="Mostra aziende"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(MOSTRA) as (keyof typeof MOSTRA)[]).map((k) => <SelectItem key={k} value={k}>{MOSTRA[k]}</SelectItem>)}</SelectContent>
              </Select>
              <div role="group" aria-label="Vista" className="ml-auto hidden gap-1 rounded-lg bg-muted p-1 lg:flex">
                <button type="button" aria-pressed={vista === "card"} aria-label="Vista a card" onClick={() => setVista("card")} className={`flex h-11 w-11 items-center justify-center rounded-md ${vista === "card" ? "bg-card shadow-sm" : "text-muted-foreground"}`}><LayoutGrid className="h-4 w-4" /></button>
                <button type="button" aria-pressed={vista === "tabella"} aria-label="Vista a tabella" onClick={() => setVista("tabella")} className={`flex h-11 w-11 items-center justify-center rounded-md ${vista === "tabella" ? "bg-card shadow-sm" : "text-muted-foreground"}`}><Rows3 className="h-4 w-4" /></button>
              </div>
            </div>
            {selectedCompanies.length>0&&<MandateAssignment companies={(aziende??[]).filter(a=>selectedCompanies.includes(a.id))}/>}
            {/* Search - Modern */}
            <div className="relative max-w-md">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Cerca azienda..."
                className="pl-11"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            {/* Grid */}
            {isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Caricamento aziende">
                {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
              </div>
            ) : !aziende?.length ? (
              <div className="space-y-3 rounded-xl border bg-card p-6 text-center shadow-card">
                <Search className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Nessuna azienda trovata</p>
                <Button className="gap-2" onClick={() => setIsDialogOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Aggiungi la prima azienda
                </Button>
              </div>
            ) : (
              (() => {
              const filtrate = aziende.filter(a=>{const m=resolveMandate(fiscal.mandates.data??[],a.id,new Date().toLocaleDateString('sv-SE'));return subjectFilter==='all'||(subjectFilter==='unassigned'?!m:m?.subject_id===subjectFilter);}).filter((a) => {
                const r = righePerId.get(a.id);
                if (mostra === "tutte") return true;
                if (!r || r.fatturato == null) return false;
                if (mostra === "ferme") return r.fatturato === 0;
                if (mostra === "crescita") return (r.variazione ?? 0) > 0;
                return (r.variazione ?? 0) < 0;
              });
              const ordine = new Map(ordinaAziende(filtrate.map((a) => righePerId.get(a.id) ?? { id: a.id, nome: a.nome, fatturato: null, precedente: null, variazione: null, clientiAttivi: null, ordini: null, provvigioni: null, ultimoOrdine: null }), ordina).map((r, i) => [r.id, i]));
              const ordinate = [...filtrate].sort((a, b) => (ordine.get(a.id) ?? 0) - (ordine.get(b.id) ?? 0));
              if (ordinate.length === 0) return <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground shadow-card">Nessuna azienda corrisponde al filtro «{MOSTRA[mostra]}».</p>;
              return (<>
              {vista === "tabella" && (
                <div className="hidden lg:block">
                  <TabellaAziende righe={ordinate.map((a) => righePerId.get(a.id)!).filter(Boolean)} loghi={new Map(ordinate.map((a) => [a.id, a.logo_url ?? null]))} annoPrec={annoPrec} />
                </div>
              )}
              <div className={`grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${vista === "tabella" ? "lg:hidden" : ""}`}>
                {ordinate.map((azienda) => (
                  <div key={azienda.id} className="min-w-0">
                    <label className="flex min-h-11 items-center gap-3 text-xs text-muted-foreground"><Checkbox aria-label={`Seleziona azienda ${azienda.nome}`} checked={selectedCompanies.includes(azienda.id)} onCheckedChange={checked=>setSelectedCompanies(prev=>checked===true?[...prev,azienda.id]:prev.filter(id=>id!==azienda.id))}/>Intestatario: {fiscal.subjects.data?.find(s=>s.id===resolveMandate(fiscal.mandates.data??[],azienda.id,new Date().toLocaleDateString('sv-SE'))?.subject_id)?.name??'Da assegnare'}</label>
                    <AziendaCard
                      azienda={azienda}
                      onEdit={openEditDialog}
                      onDelete={(id) => deleteAzienda.mutate(id)}
                      indicatori={<IndicatoriAzienda riga={righePerId.get(azienda.id)} annoPrec={annoPrec} caricamento={cruscotto.caricamento} />}
                    />
                  </div>
                ))}
              </div>
              </>);
              })()
            )}
          </TabsContent>

          <TabsContent value="aumenti">
            <PriceIncreaseManager />
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
};

export default Aziende;