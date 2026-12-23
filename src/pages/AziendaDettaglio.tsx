import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAnalisiAzienda } from "@/hooks/useAnalisiAzienda";
import { usePersistentState, oneOf } from "@/hooks/usePersistentState";
import { PanoramicaAzienda } from "@/components/aziende/PanoramicaAzienda";
import { ClientiAzienda } from "@/components/aziende/ClientiAzienda";
import { LogoAzienda } from "@/components/aziende/LogoAzienda";
import { DuplicatiProdotti } from "@/components/aziende/DuplicatiProdotti";
import type { DashboardPeriod } from "@/lib/periodRange";
import { OrderEmailSettings } from "@/components/aziende/OrderEmailSettings";
import { MandateAssignment } from "@/components/fiscal/MandateAssignment";
import { DocumentiEmail } from '@/components/documenti/DocumentiEmail';
import { AcceptedConditions } from '@/components/proposte/AcceptedConditions';

import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  MapPin, 
  Phone, 
  Mail, 
  Building2, 
  Loader2, 
  Package, 
  Plus, 
  Pencil, 
  Trash2, 
  Check, 
  X, 
  Upload,
  ImageIcon,
  FileUp,
  Wand2,
  Tag,
  Merge,
  History,
  AlertTriangle,
  MoreHorizontal,
  Box,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAziende, useUpdateAzienda, Azienda } from "@/hooks/useAziende";
import { useProdotti, useCreateProdotto, useUpdateProdotto, Prodotto } from "@/hooks/useProdotti";
import { useEliminaProdotto } from "@/components/aziende/useEliminaProdotto";
import { useBrands, useCreateBrand } from "@/hooks/useBrands";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ImportProductsPDFDialog } from "@/components/aziende/ImportProductsPDFDialog";
import { MergeProdottiDialog } from "@/components/aziende/MergeProdottiDialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { findDuplicateGroups } from "@/lib/productDuplicates";
import { useProdottiMergeLog } from "@/hooks/useProdottiMerge";
import { StatisticheAziendaSection } from "@/components/statistiche/StatisticheAziendaSection";
import { ImportProdottiZuegg } from "@/components/aziende/ImportProdottiZuegg";
import { ImportOrdiniZuegg } from "@/components/aziende/ImportOrdiniZuegg";
import { ImportOrdiniRicola } from "@/components/aziende/ImportOrdiniRicola";
import { format } from "date-fns";
import { formatEuro } from "@/lib/format";
import { PageSkeleton, ListSkeleton } from "@/components/ui/page-skeleton";
import { Switch } from "@/components/ui/switch";
import { accisaValida } from "@/lib/accisa";
import { EsploraProdotto } from "@/components/prodotti/EsploraProdotto";

const formatCurrency = (value: number) =>
  formatEuro(value);

const parseDecimalInput = (value: string): number => {
  const normalized = value.replace(",", ".");
  const parsed = parseFloat(normalized);
  return isNaN(parsed) ? 0 : parsed;
};

type ProductForm = {
  nome: string;
  codice: string;
  prezzo_listino: string;
  costo_acquisto: string;
  quantita_pezzi: number;
  pezzi_per_cartone: number;
  strati: number;
  cartoni_per_strato: number;
  immagine_url?: string | null;
  formato: string;
  sc1_default: string;
  sc2_default: string;
  sc3_default: string;
  brand_id: string | null;
  ha_accisa: boolean;
  accisa_pezzo: string;
};

const defaultProductForm: ProductForm = {
  ha_accisa: false,
  accisa_pezzo: "",
  nome: "",
  codice: "",
  prezzo_listino: "0",
  costo_acquisto: "0",
  quantita_pezzi: 0,
  pezzi_per_cartone: 1,
  strati: 1,
  cartoni_per_strato: 1,
  immagine_url: null,
  formato: "",
  sc1_default: "0",
  sc2_default: "0",
  sc3_default: "0",
  brand_id: null,
};

type AziendaFormData = {
  nome: string;
  settore: string;
  citta: string;
  indirizzo: string;
  telefono: string;
  email: string;
  status: "attivo" | "in_pausa";
  colore: string;
  partita_iva: string;
  provvigione_percentuale: string;
  default_sc1: string;
  default_sc2: string;
  default_sc3: string;
};

const TABS_AZIENDA = [
  { id: "panoramica", label: "Panoramica" },
  { id: "clienti", label: "Clienti" },
  { id: "prodotti", label: "Prodotti" },
  { id: "statistiche", label: "Statistiche" },
  { id: "provvigioni", label: "Provvigioni" },
  { id: "condizioni", label: "Listini e condizioni" },
  { id: "documenti", label: "Documenti" },
  { id: "contatti", label: "Contatti" },
] as const;

const AziendaDettaglio = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS_AZIENDA.some((t) => t.id === searchParams.get("tab")) ? (searchParams.get("tab") as string) : "panoramica";
  const setTab = (t: string) => {
    const next = new URLSearchParams(searchParams);
    if (t === "panoramica") next.delete("tab"); else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };
  const [periodoAz, setPeriodoAz] = usePersistentState<DashboardPeriod>("azienda:periodo", "anno", oneOf<DashboardPeriod>("mese", "trimestre", "anno"));
  const analisi = useAnalisiAzienda(id, periodoAz);
  
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isProductDialogOpen, setIsProductDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Prodotto | null>(null);
  const [esplora, setEsplora] = useState<Prodotto | null>(null);
  const [productForm, setProductForm] = useState<ProductForm>(defaultProductForm);
  const [aziendaForm, setAziendaForm] = useState<AziendaFormData | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const { data: aziende, isLoading: isLoadingAzienda } = useAziende();
  const azienda = aziende?.find((a) => a.id === id);
  
  const { data: prodotti, isLoading: isLoadingProdotti, refetch: refetchProdotti } = useProdotti(id);

  // ── Bozza della modifica prodotto ──────────────────────────────────
  // Se la pagina si ricarica mentre la scheda prodotto è aperta (es. iPhone
  // dopo la scelta di una foto, rinnovo dell'accesso), si riapre com'era.
  const bozzaKey = `bozza-prodotto:${id}`;
  const bozzaRipresa = useRef(false);
  useEffect(() => {
    if (!isProductDialogOpen) return;
    try {
      sessionStorage.setItem(bozzaKey, JSON.stringify({ editingId: editingProduct?.id ?? null, form: productForm }));
    } catch { /* storage non disponibile: nessuna bozza */ }
  }, [isProductDialogOpen, editingProduct, productForm, bozzaKey]);
  useEffect(() => {
    if (bozzaRipresa.current || isProductDialogOpen || !prodotti) return;
    bozzaRipresa.current = true;
    try {
      const raw = sessionStorage.getItem(bozzaKey);
      if (!raw) return;
      const bozza = JSON.parse(raw) as { editingId: string | null; form: ProductForm };
      const prodotto = bozza.editingId ? prodotti.find((p) => p.id === bozza.editingId) ?? null : null;
      if (bozza.editingId && !prodotto) { sessionStorage.removeItem(bozzaKey); return; }
      setEditingProduct(prodotto);
      setProductForm({ ...defaultProductForm, ...bozza.form });
      setIsProductDialogOpen(true);
      toast.message("Ho riaperto la modifica che avevi in corso", { description: "Controlla i dati e salva." });
    } catch {
      sessionStorage.removeItem(bozzaKey);
    }
  }, [prodotti, isProductDialogOpen, bozzaKey]);
  const chiudiSchedaProdotto = () => {
    try { sessionStorage.removeItem(bozzaKey); } catch { /* niente */ }
    setIsProductDialogOpen(false);
  };
  const createProdotto = useCreateProdotto();
  const updateProdotto = useUpdateProdotto();
  const eliminaProdotto = useEliminaProdotto();
  const updateAzienda = useUpdateAzienda();
  const { data: brands } = useBrands(id);
  const createBrand = useCreateBrand();

  const [isMergeDialogOpen, setIsMergeDialogOpen] = useState(false);
  const [mergePreselectedIds, setMergePreselectedIds] = useState<string[] | undefined>(undefined);
  const [isMergeHistoryOpen, setIsMergeHistoryOpen] = useState(false);
  const { data: mergeLog } = useProdottiMergeLog(id);

  const duplicateGroups = useMemo(() => findDuplicateGroups(prodotti ?? []), [prodotti]);
  const duplicateCount = duplicateGroups.reduce((sum, g) => sum + g.prodotti.length, 0);

  const openMergeDialog = (preselectedIds?: string[]) => {
    setMergePreselectedIds(preselectedIds);
    setIsMergeDialogOpen(true);
  };

  // State for new brand creation
  const [isNewBrandDialogOpen, setIsNewBrandDialogOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");

  // Brand options for searchable select
  const brandOptions = (brands || []).map(b => ({
    value: b.id,
    label: b.name,
    searchTerms: []
  }));

  const handleCreateNewBrand = async () => {
    if (!newBrandName.trim() || !id) return;
    const newBrand = await createBrand.mutateAsync({
      name: newBrandName.trim(),
      azienda_id: id
    });
    setProductForm({ ...productForm, brand_id: newBrand.id });
    setNewBrandName("");
    setIsNewBrandDialogOpen(false);
  };

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !azienda) return;

    setUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Devi essere autenticato");
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${azienda.id}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('aziende-logos')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('aziende-logos')
        .getPublicUrl(fileName);

      await updateAzienda.mutateAsync({ id: azienda.id, logo_url: publicUrl });
      toast.success("Logo caricato!");
    } catch (error: any) {
      toast.error("Errore upload: " + error.message);
    } finally {
      setUploading(false);
    }
  };

  const handleProductImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Devi essere autenticato");
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('prodotti-images')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('prodotti-images')
        .getPublicUrl(fileName);

      setProductForm({ ...productForm, immagine_url: publicUrl });
      toast.success("Immagine caricata!");
    } catch (error: any) {
      toast.error("Errore upload: " + error.message);
    }
  };


  const openEditAziendaDialog = () => {
    if (!azienda) return;
    setAziendaForm({
      nome: azienda.nome,
      settore: azienda.settore || "",
      citta: azienda.citta || "",
      indirizzo: azienda.indirizzo || "",
      telefono: azienda.telefono || "",
      email: azienda.email || "",
      status: azienda.status,
      colore: azienda.colore || "#2563eb",
      partita_iva: azienda.partita_iva || "",
      provvigione_percentuale: String(azienda.provvigione_percentuale || 0),
      default_sc1: String(azienda.default_sc1 || 0).replace(".", ","),
      default_sc2: String(azienda.default_sc2 || 0).replace(".", ","),
      default_sc3: String(azienda.default_sc3 || 0).replace(".", ","),
    });
    setIsEditDialogOpen(true);
  };

  const handleLookupPiva = async () => {
    if (!aziendaForm) return;
    const piva = aziendaForm.partita_iva.trim();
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
        setAziendaForm(prev => prev ? {
          ...prev,
          nome: data.data.nome || prev.nome,
          indirizzo: data.data.indirizzo || prev.indirizzo,
          citta: data.data.citta || prev.citta,
        } : null);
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

  const handleSaveAzienda = async () => {
    if (!azienda || !aziendaForm || !aziendaForm.nome) return;
    
    await updateAzienda.mutateAsync({
      id: azienda.id,
      nome: aziendaForm.nome,
      settore: aziendaForm.settore || null,
      citta: aziendaForm.citta || null,
      indirizzo: aziendaForm.indirizzo || null,
      telefono: aziendaForm.telefono || null,
      email: aziendaForm.email || null,
      partita_iva: aziendaForm.partita_iva || null,
      status: aziendaForm.status,
      colore: aziendaForm.colore || null,
      provvigione_percentuale: parseDecimalInput(aziendaForm.provvigione_percentuale),
      default_sc1: parseDecimalInput(aziendaForm.default_sc1),
      default_sc2: parseDecimalInput(aziendaForm.default_sc2),
      default_sc3: parseDecimalInput(aziendaForm.default_sc3),
    });
    setIsEditDialogOpen(false);
  };

  const openProductDialog = (prodotto?: Prodotto) => {
    if (prodotto) {
      setEditingProduct(prodotto);
      setProductForm({
        nome: prodotto.nome,
        codice: prodotto.codice || "",
        prezzo_listino: String(prodotto.prezzo_listino).replace(".", ","),
        costo_acquisto: String((prodotto as any).costo_acquisto ?? 0).replace(".", ","),
        quantita_pezzi: prodotto.quantita_pezzi,
        pezzi_per_cartone: prodotto.pezzi_per_cartone,
        strati: prodotto.strati,
        cartoni_per_strato: prodotto.cartoni_per_strato,
        immagine_url: prodotto.immagine_url,
        formato: prodotto.formato || "",
        sc1_default: String(prodotto.sc1_default || 0).replace(".", ","),
        sc2_default: String(prodotto.sc2_default || 0).replace(".", ","),
        sc3_default: String(prodotto.sc3_default || 0).replace(".", ","),
        brand_id: prodotto.brand_id,
        ha_accisa: !!prodotto.ha_accisa,
        accisa_pezzo: prodotto.accisa_pezzo != null ? String(prodotto.accisa_pezzo).replace(".", ",") : "",
      });
    } else {
      setEditingProduct(null);
      setProductForm(defaultProductForm);
    }
    setIsProductDialogOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!productForm.nome || !id) return;
    const accisaPezzo = accisaValida(productForm.accisa_pezzo);
    if (productForm.ha_accisa && !accisaPezzo) {
      toast.error("Inserisci l'accisa a bottiglia (es. 1,25) oppure togli la spunta \"Prodotto con accisa\".");
      return;
    }
    // I campi accisa si inviano solo quando servono: così, se il database non è
    // ancora aggiornato, il salvataggio dei prodotti senza accisa resta invariato.
    const accisaPatch =
      productForm.ha_accisa || editingProduct?.ha_accisa
        ? { ha_accisa: productForm.ha_accisa, accisa_pezzo: productForm.ha_accisa ? accisaPezzo : null }
        : {};
    try {
    
    if (editingProduct) {
      await updateProdotto.mutateAsync({
        id: editingProduct.id,
        nome: productForm.nome,
        codice: productForm.codice || null,
        prezzo_listino: parseDecimalInput(productForm.prezzo_listino),
        costo_acquisto: parseDecimalInput(productForm.costo_acquisto),
        quantita_pezzi: productForm.quantita_pezzi,
        pezzi_per_cartone: productForm.pezzi_per_cartone,
        strati: productForm.strati,
        cartoni_per_strato: productForm.cartoni_per_strato,
        immagine_url: productForm.immagine_url,
        formato: productForm.formato || null,
        sc1_default: parseDecimalInput(productForm.sc1_default),
        sc2_default: parseDecimalInput(productForm.sc2_default),
        sc3_default: parseDecimalInput(productForm.sc3_default),
        brand_id: productForm.brand_id,
        ...accisaPatch,
      });
    } else {
      await createProdotto.mutateAsync({
        azienda_id: id,
        nome: productForm.nome,
        codice: productForm.codice || null,
        prezzo_listino: parseDecimalInput(productForm.prezzo_listino),
        quantita_pezzi: productForm.quantita_pezzi,
        pezzi_per_cartone: productForm.pezzi_per_cartone,
        strati: productForm.strati,
        cartoni_per_strato: productForm.cartoni_per_strato,
        immagine_url: productForm.immagine_url,
        formato: productForm.formato || null,
        sc1_default: parseDecimalInput(productForm.sc1_default),
        sc2_default: parseDecimalInput(productForm.sc2_default),
        sc3_default: parseDecimalInput(productForm.sc3_default),
        brand_id: productForm.brand_id,
        ...accisaPatch,
      });
    }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/accisa/i.test(msg)) {
        toast.error("Accisa non salvata: il database non è ancora aggiornato per l'accisa. Vedi istruzioni nel roadmap.");
      }
      return;
    }
    chiudiSchedaProdotto();
    setEditingProduct(null);
    setProductForm(defaultProductForm);
  };

  const handleDeleteProduct = (productId: string) => {
    const p = prodotti?.find((x) => x.id === productId);
    if (p) eliminaProdotto.richiedi({ id: p.id, nome: p.nome });
  };

  const calcTotaleCartoni = (strati: number, cartoniPerStrato: number) => strati * cartoniPerStrato;

  if (isLoadingAzienda) {
    return (
      <MainLayout>
        <PageSkeleton />
      </MainLayout>
    );
  }

  if (!azienda) {
    return (
      <MainLayout>
        <div className="text-center py-12">
          <p className="text-muted-foreground">Azienda non trovata</p>
          <Button className="mt-4" onClick={() => navigate("/aziende")}>
            Torna alle aziende
          </Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/aziende")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <LogoAzienda nome={azienda.nome} logo={azienda.logo_url} aziendaId={azienda.id} misura="md" className="hidden sm:flex" />
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground [overflow-wrap:normal] line-clamp-2">{azienda.nome}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{azienda.settore || "Nessun settore"}</p>
            </div>
          </div>
          <Button variant="outline" onClick={openEditAziendaDialog} className="h-11 w-11 shrink-0 px-0 sm:w-auto sm:px-4" aria-label="Modifica azienda">
            <Pencil className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Modifica</span>
          </Button>
        </div>

        {/* Schede: la scelta resta nell'indirizzo (tornando indietro si ritrova) */}
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <div className="sticky top-0 z-20 -mx-4 bg-background/95 px-4 py-2 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-none">
            <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-lg bg-muted p-1 scrollbar-none">
              {TABS_AZIENDA.map((t) => (
                <TabsTrigger key={t.id} value={t.id} className="min-h-10 shrink-0 rounded-md px-3 text-sm">{t.label}{t.id === "prodotti" && prodotti?.length ? ` (${prodotti.length})` : ""}</TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="panoramica" className="mt-0">
            <PanoramicaAzienda aziendaId={azienda.id} analisi={analisi} periodo={periodoAz} setPeriodo={setPeriodoAz} apriClienti={() => setTab("clienti")} />
          </TabsContent>

          <TabsContent value="clienti" className="mt-0">
            <ClientiAzienda aziendaId={azienda.id} analisi={analisi} />
          </TabsContent>

          <TabsContent value="provvigioni" className="mt-0">
            <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
              <h2 className="text-base font-semibold">Provvigioni</h2>
              <p className="text-sm text-muted-foreground">Percentuale registrata nel CRM: <span className="font-semibold tabular-nums text-foreground">{azienda.provvigione_percentuale != null ? `${azienda.provvigione_percentuale}%` : "N/D"}</span>. Le condizioni specifiche (mandato, intestatario, accordi per cliente) restano quelle salvate qui sotto e nella pagina Provvigioni.</p>
              <p className="text-sm">Maturate nel periodo della panoramica: <span className="font-semibold tabular-nums">{analisi.provvigioni == null ? "N/D" : analisi.provvigioni.toLocaleString("it-IT", { style: "currency", currency: "EUR" })}</span> <span className="text-xs text-muted-foreground">(incluse quelle previste non ancora documentate)</span></p>
              <Button asChild variant="outline" className="h-11"><Link to={`/provvigioni?azienda=${azienda.id}`}>Apri il dettaglio in Provvigioni</Link></Button>
            </section>
          </TabsContent>

          <TabsContent value="contatti" className="mt-0">
        <div className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
          <div className="flex flex-col sm:flex-row gap-6">
            {/* Logo */}
            <div 
              className={`relative flex h-24 w-24 items-center justify-center rounded-xl ${azienda.logo_url ? "bg-white ring-1 ring-black/5" : "bg-muted"} overflow-hidden cursor-pointer group shrink-0`}
              onClick={() => logoInputRef.current?.click()}
            >
              {azienda.logo_url ? (
                <img src={azienda.logo_url} alt={azienda.nome} className="max-h-full max-w-full bg-white object-contain p-1.5" />
              ) : (
                <Building2 className="h-10 w-10 text-muted-foreground" />
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-white" />
                ) : (
                  <Upload className="h-5 w-5 text-white" />
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleLogoUpload}
              />
            </div>

            {/* Details */}
            <div className="flex-1 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {azienda.partita_iva && (
                <div>
                  <p className="text-xs text-muted-foreground">Partita IVA</p>
                  <p className="font-medium">{azienda.partita_iva}</p>
                </div>
              )}
              {azienda.indirizzo && (
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Indirizzo</p>
                    <p className="font-medium">{azienda.indirizzo}, {azienda.citta}</p>
                  </div>
                </div>
              )}
              {azienda.telefono && (
                <div className="flex items-start gap-2">
                  <Phone className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Telefono</p>
                    <p className="font-medium">{azienda.telefono}</p>
                  </div>
                </div>
              )}
              {azienda.email && (
                <div className="flex items-start gap-2">
                  <Mail className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Email</p>
                    <p className="font-medium">{azienda.email}</p>
                  </div>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground">Provvigione</p>
                <p className="font-medium">{azienda.provvigione_percentuale || 0}%</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Stato</p>
                <Badge className={azienda.status === "attivo" ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}>
                  {azienda.status === "attivo" ? "Attivo" : "In Pausa"}
                </Badge>
              </div>
            </div>
          </div>
        </div>

          </TabsContent>

          <TabsContent value="condizioni" className="mt-0 space-y-6">
        <OrderEmailSettings companyId={azienda.id} />
        <MandateAssignment companies={[{id:azienda.id,nome:azienda.nome}]} />
        <AcceptedConditions companyId={azienda.id}/>
          </TabsContent>

          <TabsContent value="prodotti" className="mt-0 space-y-4">
        <DuplicatiProdotti prodotti={prodotti} marchi={new Map((brands ?? []).map((b) => [b.id, b.name]))} onUnifica={openMergeDialog} />
        {/* Products Section */}
        <div className="rounded-xl border bg-card shadow-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b">
            <div className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              <h2 className="text-base font-semibold">Prodotti ({prodotti?.length || 0})</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsMergeHistoryOpen(true)}>
                <History className="h-4 w-4 mr-2" />
                Storico unificazioni
              </Button>
              <Button variant="outline" size="sm" onClick={() => openMergeDialog()}>
                <Merge className="h-4 w-4 mr-2" />
                Unifica prodotti
              </Button>
              <Button variant="outline" size="sm" onClick={() => setIsImportDialogOpen(true)}>
                <FileUp className="h-4 w-4 mr-2" />
                Importa PDF
              </Button>
              <Button size="sm" onClick={() => openProductDialog()}>
                <Plus className="h-4 w-4 mr-2" />
                Aggiungi
              </Button>
            </div>
          </div>

          {duplicateGroups.length > 0 && (
            <div className="p-4 pb-0">
              <Alert className="border-warning/40 bg-warning/10">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <AlertTitle className="text-warning">
                  Rilevati {duplicateCount} possibili prodotti duplicati
                </AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">
                    {duplicateGroups.length === 1
                      ? "1 gruppo di prodotti con lo stesso nome o codice."
                      : `${duplicateGroups.length} gruppi di prodotti con lo stesso nome o codice.`}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-warning/50 text-warning hover:bg-warning/10"
                    onClick={() => openMergeDialog(duplicateGroups[0].prodotti.map((p) => p.id))}
                  >
                    Rivedi duplicati
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {isLoadingProdotti ? (
            <ListSkeleton rows={4} className="rounded-none border-0" />
          ) : !prodotti?.length ? (
            <div className="text-center py-12">
              <Package className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
              <p className="text-muted-foreground">Nessun prodotto</p>
              <Button className="mt-4" onClick={() => openProductDialog()}>
                Aggiungi il primo prodotto
              </Button>
            </div>
          ) : (
            <>
            <ul className="md:hidden divide-y">
              {prodotti.map((prodotto) => {
                const brandName = brands?.find(b => b.id === prodotto.brand_id)?.name;
                return (
                  <li key={prodotto.id} className="flex items-center gap-3 py-2 pl-4 pr-1">
                    {prodotto.immagine_url ? (
                      <img src={prodotto.immagine_url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <ImageIcon className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 break-words text-sm font-medium">{prodotto.nome}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[prodotto.codice, brandName, `${prodotto.pezzi_per_cartone} pz/cart`, prodotto.ha_accisa && prodotto.accisa_pezzo ? `accisa ${formatCurrency(prodotto.accisa_pezzo)}/bt` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(prodotto.prezzo_listino)}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Azioni per ${prodotto.nome}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEsplora(prodotto)}>
                          <Box className="mr-2 h-4 w-4" />
                          Esplora
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openProductDialog(prodotto)}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Modifica
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive" disabled={eliminaProdotto.inCorso.has(prodotto.id)} onClick={() => handleDeleteProduct(prodotto.id)}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          Elimina
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                );
              })}
            </ul>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Immagine</TableHead>
                    <TableHead>Codice</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead>Marchio</TableHead>
                    <TableHead className="text-right">Prezzo</TableHead>
                    <TableHead className="text-right">Accisa/bt</TableHead>
                    <TableHead className="text-right">Pz/Cart</TableHead>
                    <TableHead className="text-right">Strati</TableHead>
                    <TableHead className="text-right">Cart/Strato</TableHead>
                    <TableHead className="text-right">Tot Cartoni</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {prodotti.map((prodotto) => {
                    const brandName = brands?.find(b => b.id === prodotto.brand_id)?.name;
                    return (
                    <TableRow key={prodotto.id}>
                      <TableCell>
                        {prodotto.immagine_url ? (
                          <img src={prodotto.immagine_url} alt={prodotto.nome} className="w-10 h-10 object-cover rounded" />
                        ) : (
                          <div className="w-10 h-10 bg-muted rounded flex items-center justify-center">
                            <ImageIcon className="h-4 w-4 text-muted-foreground" />
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{prodotto.codice || "—"}</TableCell>
                      <TableCell className="font-medium">{prodotto.nome}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{brandName || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(prodotto.prezzo_listino)}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{prodotto.ha_accisa && prodotto.accisa_pezzo ? formatCurrency(prodotto.accisa_pezzo) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{prodotto.pezzi_per_cartone}</TableCell>
                      <TableCell className="text-right tabular-nums">{prodotto.strati}</TableCell>
                      <TableCell className="text-right tabular-nums">{prodotto.cartoni_per_strato}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{calcTotaleCartoni(prodotto.strati, prodotto.cartoni_per_strato)}</TableCell>
                      <TableCell>
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" aria-label={`Esplora ${prodotto.nome}`} title="Esplora" onClick={() => setEsplora(prodotto)}>
                            <Box className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label={`Modifica ${prodotto.nome}`} onClick={() => openProductDialog(prodotto)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="text-destructive" aria-label={`Elimina ${prodotto.nome}`} disabled={eliminaProdotto.inCorso.has(prodotto.id)} onClick={() => handleDeleteProduct(prodotto.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )})}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </div>

          </TabsContent>

          <TabsContent value="statistiche" className="mt-0 space-y-6">
        {/* Statistiche da inserire a mano o da PDF */}
        <StatisticheAziendaSection azienda={azienda} />

        {/* Import una tantum Zuegg (prodotti e ordini 2026): in fondo alla pagina */}
        {/^zuegg/i.test(azienda.nome.trim()) && <ImportProdottiZuegg azienda={azienda} onUnifica={openMergeDialog} />}
        {/^zuegg/i.test(azienda.nome.trim()) && <ImportOrdiniZuegg azienda={azienda} />}
        {/* Import una tantum Ricola: ordini 2026 dal portale agenti */}
        {/^ricola/i.test(azienda.nome.trim()) && <ImportOrdiniRicola azienda={azienda} />}
          </TabsContent>

          <TabsContent value="documenti" className="mt-0">
            <section className="space-y-4"><h2 className="text-base font-semibold">Documenti da email</h2><DocumentiEmail aziendaId={id}/></section>
          </TabsContent>
        </Tabs>
      </div>

      {/* Edit Azienda Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Modifica Azienda</DialogTitle>
            <DialogDescription>Modifica i dati dell'azienda</DialogDescription>
          </DialogHeader>
          {aziendaForm && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Partita IVA</Label>
                <div className="flex gap-2">
                  <Input
                    value={aziendaForm.partita_iva}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, partita_iva: e.target.value })}
                    placeholder="12345678901"
                    maxLength={11}
                    className="flex-1"
                  />
                  <Button 
                    type="button" 
                    variant="outline"
                    onClick={handleLookupPiva}
                    disabled={isLookingUp || aziendaForm.partita_iva.length < 11}
                  >
                    {isLookingUp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Nome *</Label>
                <Input
                  value={aziendaForm.nome}
                  onChange={(e) => setAziendaForm({ ...aziendaForm, nome: e.target.value })}
                  placeholder="Nome azienda"
                />
              </div>
              <div className="space-y-2">
                <Label>Colore identità</Label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={aziendaForm.colore}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, colore: e.target.value })}
                    className="h-10 w-14 flex-shrink-0 cursor-pointer rounded-lg border border-input p-1"
                    aria-label="Colore identità azienda"
                  />
                  <span className="text-sm tabular-nums text-muted-foreground">{aziendaForm.colore}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Settore</Label>
                  <Input
                    value={aziendaForm.settore}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, settore: e.target.value })}
                    placeholder="Es: Tecnologia"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Città</Label>
                  <Input
                    value={aziendaForm.citta}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, citta: e.target.value })}
                    placeholder="Es: Milano"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Indirizzo</Label>
                <Input
                  value={aziendaForm.indirizzo}
                  onChange={(e) => setAziendaForm({ ...aziendaForm, indirizzo: e.target.value })}
                  placeholder="Via Roma 1"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Telefono</Label>
                  <Input
                    value={aziendaForm.telefono}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, telefono: e.target.value })}
                    placeholder="+39 ..."
                  />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    value={aziendaForm.email}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, email: e.target.value })}
                    placeholder="info@azienda.it"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Stato</Label>
                  <Select
                    value={aziendaForm.status}
                    onValueChange={(v) => setAziendaForm({ ...aziendaForm, status: v as "attivo" | "in_pausa" })}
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
                    value={aziendaForm.provvigione_percentuale}
                    onChange={(e) => setAziendaForm({ ...aziendaForm, provvigione_percentuale: e.target.value })}
                    placeholder="Es: 5"
                    type="text"
                  />
                </div>
              </div>
              {/* Sconti Default Azienda */}
              <div className="border-t pt-4">
                <Label className="text-sm font-semibold text-muted-foreground">Sconti Default Azienda %</Label>
                <div className="grid grid-cols-3 gap-4 mt-3">
                  <div className="space-y-2">
                    <Label>Sc.1</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={aziendaForm.default_sc1}
                      onChange={(e) => setAziendaForm({ ...aziendaForm, default_sc1: e.target.value })}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Sc.2</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={aziendaForm.default_sc2}
                      onChange={(e) => setAziendaForm({ ...aziendaForm, default_sc2: e.target.value })}
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Sc.3</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={aziendaForm.default_sc3}
                      onChange={(e) => setAziendaForm({ ...aziendaForm, default_sc3: e.target.value })}
                      placeholder="0"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>Annulla</Button>
            <Button onClick={handleSaveAzienda} disabled={updateAzienda.isPending || !aziendaForm?.nome}>
              {updateAzienda.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salva
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Product Dialog */}
      <Dialog open={isProductDialogOpen} onOpenChange={(o) => (o ? setIsProductDialogOpen(true) : chiudiSchedaProdotto())}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingProduct ? "Modifica Prodotto" : "Nuovo Prodotto"}</DialogTitle>
            <DialogDescription>
              {editingProduct ? "Modifica i dati del prodotto" : "Inserisci i dati del nuovo prodotto"}
            </DialogDescription>
            {editingProduct && (
              <Button type="button" variant="outline" className="mt-2 h-11 w-full gap-2 sm:w-auto" onClick={() => setEsplora(editingProduct)}>
                <Box className="h-4 w-4" />Esplora
              </Button>
            )}
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* Product Image */}
            <div className="space-y-2">
              <Label>Immagine Prodotto</Label>
              <div className="flex items-center gap-3">
                {productForm.immagine_url ? (
                  <img src={productForm.immagine_url} alt="Prodotto" className="w-16 h-16 object-cover rounded" />
                ) : (
                  <div className="w-16 h-16 bg-muted rounded flex items-center justify-center">
                    <ImageIcon className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <label className="cursor-pointer">
                  <Input type="file" accept="image/*" className="hidden" onChange={handleProductImageUpload} />
                  <Button type="button" variant="outline" size="sm" asChild>
                    <span><Upload className="h-4 w-4 mr-2" /> Carica</span>
                  </Button>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Codice</Label>
                <Input
                  value={productForm.codice}
                  onChange={(e) => setProductForm({ ...productForm, codice: e.target.value })}
                  placeholder="ABC123"
                />
              </div>
              <div className="space-y-2">
                <Label>Nome *</Label>
                <Input
                  value={productForm.nome}
                  onChange={(e) => setProductForm({ ...productForm, nome: e.target.value })}
                  placeholder="Nome prodotto"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Prezzo Listino (€)</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={productForm.prezzo_listino}
                  onChange={(e) => setProductForm({ ...productForm, prezzo_listino: e.target.value })}
                  placeholder="es. 1,85"
                />
              </div>
              <div className="space-y-2">
                <Label>Formato</Label>
                <Input
                  value={productForm.formato}
                  onChange={(e) => setProductForm({ ...productForm, formato: e.target.value })}
                  placeholder="es. 1L, 700ml, 500ml"
                />
              </div>
            </div>
            <div className="space-y-3 rounded-lg border p-3">
              <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
                Prodotto con accisa
                <Switch
                  checked={productForm.ha_accisa}
                  onCheckedChange={(v) => setProductForm({ ...productForm, ha_accisa: v })}
                />
              </label>
              {productForm.ha_accisa && (
                <div className="space-y-2">
                  <Label htmlFor="accisa-pezzo">Accisa € a bottiglia</Label>
                  <Input
                    id="accisa-pezzo"
                    type="text"
                    inputMode="decimal"
                    value={productForm.accisa_pezzo}
                    onChange={(e) => setProductForm({ ...productForm, accisa_pezzo: e.target.value })}
                    placeholder="es. 1,25"
                  />
                  <p className="text-xs text-muted-foreground">
                    Il prezzo di listino resta l'imponibile: l'accisa si somma a parte negli ordini e non cambia fatturato né provvigioni.
                  </p>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-2">
                <Label>Costo di Acquisto (€) <span className="text-xs text-muted-foreground">— per calcolo margine</span></Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={productForm.costo_acquisto}
                  onChange={(e) => setProductForm({ ...productForm, costo_acquisto: e.target.value })}
                  placeholder="es. 0,95"
                />
              </div>
            </div>
            {/* Brand Select */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Tag className="h-4 w-4" />
                Marchio / Brand
              </Label>
              <SearchableSelect
                options={brandOptions}
                value={productForm.brand_id || ""}
                onValueChange={(v) => setProductForm({ ...productForm, brand_id: v || null })}
                placeholder="Seleziona marchio..."
                searchPlaceholder="Cerca marchio..."
                emptyMessage="Nessun marchio trovato"
                onCreateNew={() => setIsNewBrandDialogOpen(true)}
                createNewLabel="+ Nuovo Marchio"
              />
            </div>
            <div className="border-t pt-4">
              <Label className="text-sm font-semibold text-muted-foreground">Sconti Default %</Label>
              <div className="grid grid-cols-3 gap-4 mt-3">
                <div className="space-y-2">
                  <Label>Sc1</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={productForm.sc1_default}
                    onChange={(e) => setProductForm({ ...productForm, sc1_default: e.target.value })}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Sc2</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={productForm.sc2_default}
                    onChange={(e) => setProductForm({ ...productForm, sc2_default: e.target.value })}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Sc3</Label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={productForm.sc3_default}
                    onChange={(e) => setProductForm({ ...productForm, sc3_default: e.target.value })}
                    placeholder="0"
                  />
                </div>
              </div>
            </div>
            <div className="border-t pt-4">
              <Label className="text-sm font-semibold text-muted-foreground">Pallettizzazione</Label>
              <div className="grid grid-cols-2 gap-4 mt-3">
                <div className="space-y-2">
                  <Label>Pz/Cartone</Label>
                  <Input
                    type="number"
                    min="1"
                    value={productForm.pezzi_per_cartone}
                    onChange={(e) => setProductForm({ ...productForm, pezzi_per_cartone: parseInt(e.target.value) || 1 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Strati</Label>
                  <Input
                    type="number"
                    min="1"
                    value={productForm.strati}
                    onChange={(e) => setProductForm({ ...productForm, strati: parseInt(e.target.value) || 1 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Cart/Strato</Label>
                  <Input
                    type="number"
                    min="1"
                    value={productForm.cartoni_per_strato}
                    onChange={(e) => setProductForm({ ...productForm, cartoni_per_strato: parseInt(e.target.value) || 1 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Tot Cartoni</Label>
                  <Input
                    type="number"
                    value={calcTotaleCartoni(productForm.strati, productForm.cartoni_per_strato)}
                    disabled
                    className="bg-muted"
                  />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={chiudiSchedaProdotto}>Annulla</Button>
            <Button onClick={handleSaveProduct} disabled={(createProdotto.isPending || updateProdotto.isPending) || !productForm.nome}>
              {(createProdotto.isPending || updateProdotto.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editingProduct ? "Salva" : "Crea"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import PDF Dialog */}
      <ImportProductsPDFDialog
        open={isImportDialogOpen}
        onOpenChange={setIsImportDialogOpen}
        aziendaId={id || ""}
        aziendaNome={azienda.nome}
        onImportComplete={refetchProdotti}
      />

      {/* New Brand Dialog */}
      <Dialog open={isNewBrandDialogOpen} onOpenChange={setIsNewBrandDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Nuovo Marchio</DialogTitle>
            <DialogDescription>
              Crea un nuovo marchio per questa azienda
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Nome Marchio *</Label>
              <Input
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                placeholder="es. Polara, Zuegg..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNewBrandDialogOpen(false)}>
              Annulla
            </Button>
            <Button onClick={handleCreateNewBrand} disabled={!newBrandName.trim() || createBrand.isPending}>
              {createBrand.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Crea Marchio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merge Prodotti Dialog */}
      <EsploraProdotto prodotto={esplora} altri={prodotti ?? []} onClose={() => setEsplora(null)} />
      <MergeProdottiDialog
        open={isMergeDialogOpen}
        onOpenChange={setIsMergeDialogOpen}
        prodotti={prodotti ?? []}
        initialSelectedIds={mergePreselectedIds}
      />

      {/* Storico unificazioni */}
      <Sheet open={isMergeHistoryOpen} onOpenChange={setIsMergeHistoryOpen}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Storico unificazioni</SheetTitle>
            <SheetDescription>Prodotti unificati per questa azienda</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-3 overflow-y-auto">
            {!mergeLog?.length && (
              <p className="text-sm text-muted-foreground">Nessuna unificazione registrata.</p>
            )}
            {mergeLog?.map((entry) => (
              <div key={entry.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{entry.primary_prodotto_nome}</span>
                  <span className="flex-shrink-0 text-xs text-muted-foreground">
                    {format(new Date(entry.created_at), "dd/MM/yyyy HH:mm")}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Uniti: {entry.merged_prodotti.map((p) => p.nome).join(", ")}
                </p>
                {entry.note && <p className="mt-1 text-xs italic text-muted-foreground">"{entry.note}"</p>}
                <p className="mt-1 text-xs text-muted-foreground">di {entry.utente}</p>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      {eliminaProdotto.dialog}
    </MainLayout>

  );
};

export default AziendaDettaglio;
