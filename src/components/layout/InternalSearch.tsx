import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search, Building2, Users, ShoppingCart, Package, ArrowUpRight, FileText, History } from "lucide-react";
import { leggiRecenti, modelloRicerca, salvaRecente, sembraNumero, type Recente } from "@/lib/ricercaInterna";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandInput, CommandList, CommandGroup, CommandItem } from "@/components/ui/command";

const pages = [
  ["Home", "/"], ["Ordini", "/ordini"], ["KPI · Analytics", "/analytics"], ["Statistiche prodotti", "/statistiche"], ["Pannello dati", "/pannello-dati"],
  ["Provvigioni", "/provvigioni"], ["Clienti", "/clienti"], ["Aziende", "/aziende"], ["Canvass/PFA", "/canvass"],
  ["Promemoria", "/promemoria"], ["Conversazioni", "/conversazioni"], ["Riordino", "/riordino"], ["Intelligenza", "/intelligenza-commerciale"], ["Prepara Visita", "/prepara-visita"],
  ["AI Commerciale", "/ai-commerciale"], ["Impostazioni", "/impostazioni"], ["Problematiche", "/impostazioni/problematiche"], ["Diagnostica", "/diagnostica"], ["Centro notifiche", "/notifiche"],
];
// Archivio file generico e OneDrive rimossi: si cercano solo i documenti arrivati
// per email, che si aprono nella sezione "Documenti da email" della scheda del
// cliente (scheda Documenti) o dell'azienda a cui appartengono.
type DocLinkable = { id: string; customer_id?: string | null; company_id?: string | null; documenti_aziende?: Array<{ azienda_id: string }> | null };
function docLink(d: DocLinkable): string {
  if (d.customer_id) return `/clienti/${d.customer_id}?tab=documenti`;
  const azienda = d.company_id ?? d.documenti_aziende?.[0]?.azienda_id;
  if (azienda) return `/aziende/${azienda}`;
  return "/aziende";
}

const scorciatoia = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

export function InternalSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();
  useEffect(() => { const timer = setTimeout(() => setDebounced(term.trim()), 250); return () => clearTimeout(timer); }, [term]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen(v => !v); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Pulsante "Cerca" del widget iPhone: arriva come ?cerca=1, apre la ricerca e ripulisce l'URL.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("cerca") !== "1") return;
    setOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("cerca");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const results = useQuery({
    queryKey: ["internal_search", debounced], enabled: open && debounced.length >= 2,
    queryFn: async () => {
      const like = modelloRicerca(debounced);
      // Clienti anche per città, insegna e (se il testo ha cifre) partita IVA o telefono.
      const campiCliente = ["nome", "citta", "azienda", ...(sembraNumero(debounced) ? ["partita_iva", "telefono"] : [])];
      const responses = await Promise.all([
        supabase.from("clienti").select("id,nome,citta").is("deleted_at", null).or(campiCliente.map((c) => `${c}.ilike.${like}`).join(",")).order("nome").limit(15),
        supabase.from("aziende").select("id,nome").is("deleted_at", null).ilike("nome", like).limit(15),
        supabase.from("ordini").select("id,codice,data_ordine,clienti(nome)").is("deleted_at", null).ilike("codice", like).order("data_ordine", { ascending: false }).limit(15),
        supabase.from("prodotti").select("id,nome,codice,azienda_id").is("deleted_at", null).or(`nome.ilike.${like},codice.ilike.${like}`).limit(15),
        supabase.from("documenti").select("id,titolo,nome_file,category,customer_id,company_id,documenti_aziende(azienda_id)").is("deleted_at", null)
          .contains("tags", ["da-email"]).not("storage_path", "like", "onedrive://%")
          .or(`titolo.ilike.${like},nome_file.ilike.${like},riepilogo.ilike.${like}`).limit(10),
      ]);
      for (const r of responses) if (r.error) throw r.error;
      const clienti = responses[0].data ?? [];
      let ordini = responses[2].data ?? [];
      // Ordini trovati anche dal nome del cliente: gli ultimi dei clienti trovati.
      if (clienti.length) {
        const { data, error } = await supabase.from("ordini").select("id,codice,data_ordine,clienti(nome)").is("deleted_at", null)
          .in("cliente_id", clienti.slice(0, 5).map((c) => c.id)).order("data_ordine", { ascending: false }).limit(10);
        if (error) throw error;
        const visti = new Set(ordini.map((o) => o.id));
        ordini = [...ordini, ...(data ?? []).filter((o) => !visti.has(o.id))].slice(0, 15);
      }
      return { clienti, aziende: responses[1].data ?? [], ordini, prodotti: responses[3].data ?? [], documenti: responses[4].data ?? [] };
    },
  });
  const [recenti, setRecenti] = useState<Recente[]>([]);
  useEffect(() => { if (open) setRecenti(leggiRecenti()); }, [open]);
  const go = (path: string, recente?: Omit<Recente, "percorso">) => {
    if (recente) salvaRecente({ ...recente, percorso: path });
    setOpen(false); setTerm(""); navigate(path);
  };
  const iconaRecente = { cliente: Users, azienda: Building2, ordine: ShoppingCart, prodotto: Package, documento: FileText } as const;
  const matchedPages = pages.filter(([name]) => name.toLocaleLowerCase("it").includes(term.toLocaleLowerCase("it")));
  const total = Object.values(results.data ?? {}).reduce((n, list) => n + list.length, 0);
  return <>
    <Button variant="outline" onClick={() => setOpen(true)} className="h-11 w-full justify-start gap-2 text-muted-foreground lg:w-80" aria-label="Ricerca interna">
      <Search className="h-4 w-4 shrink-0" /> Cerca nel CRM
      <kbd aria-hidden className="ml-auto hidden rounded-full bg-muted px-2 py-0.5 font-sans text-xs text-muted-foreground arioso:lg:inline">{scorciatoia}</kbd>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Ricerca interna</DialogTitle>
        <Command shouldFilter={false}>
          <CommandInput value={term} onValueChange={setTerm} placeholder="Cliente, città, P.IVA, prodotto, codice…" aria-label="Cerca nel CRM" className="pr-10" />
          <CommandList className="max-h-[65dvh]">
            {term.trim() === "" && recenti.length > 0 && <CommandGroup heading="Aperti di recente">{recenti.map(r => { const Icona = iconaRecente[r.tipo] ?? History; return <CommandItem key={`${r.tipo}-${r.id}`} onSelect={() => go(r.percorso, r)} className="min-h-11 gap-2"><Icona className="h-4 w-4 shrink-0" /><span className="break-words">{r.nome}</span></CommandItem>; })}</CommandGroup>}
            {matchedPages.length > 0 && <CommandGroup heading="Pagine">{matchedPages.map(([name, path]) => <CommandItem key={path} onSelect={() => go(path)} className="min-h-11 gap-2"><ArrowUpRight className="h-4 w-4 shrink-0" />{name}</CommandItem>)}</CommandGroup>}
            {results.isFetching && <p className="p-4 text-sm text-muted-foreground">Ricerca in corso…</p>}
            {results.isError && <div className="p-4 text-sm">Ricerca non disponibile. <Button variant="outline" onClick={() => results.refetch()}>Riprova</Button></div>}
            {debounced.length >= 2 && !results.isFetching && !results.isError && total === 0 && <p className="p-4 text-sm text-muted-foreground">Nessun dato trovato</p>}
            {results.data?.clienti.length ? <CommandGroup heading="Clienti">{results.data.clienti.map(c => <CommandItem key={c.id} onSelect={() => go(`/clienti/${c.id}`, { tipo: "cliente", id: c.id, nome: c.nome })} className="min-h-11 gap-2"><Users className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words">{c.nome}{c.citta && <span className="text-muted-foreground"> · {c.citta}</span>}</span></CommandItem>)}</CommandGroup> : null}
            {results.data?.aziende.length ? <CommandGroup heading="Aziende">{results.data.aziende.map(c => <CommandItem key={c.id} onSelect={() => go(`/aziende/${c.id}`, { tipo: "azienda", id: c.id, nome: c.nome })} className="min-h-11 gap-2"><Building2 className="h-4 w-4 shrink-0" /><span className="break-words">{c.nome}</span></CommandItem>)}</CommandGroup> : null}
            {results.data?.ordini.length ? <CommandGroup heading="Ordini">{results.data.ordini.map(c => <CommandItem key={c.id} onSelect={() => go(`/ordini?ricerca=${encodeURIComponent(c.codice ?? "")}&anno=${c.data_ordine?.slice(0,4) ?? ""}`, { tipo: "ordine", id: c.id, nome: `${c.codice} · ${c.clienti?.nome ?? "N/D"}` })} className="min-h-11 gap-2"><ShoppingCart className="h-4 w-4 shrink-0" /><span className="break-words">{c.codice} · {c.clienti?.nome ?? "N/D"}</span></CommandItem>)}</CommandGroup> : null}
            {results.data?.prodotti.length ? <CommandGroup heading="Prodotti">{results.data.prodotti.map(c => <CommandItem key={c.id} onSelect={() => go(c.azienda_id ? `/aziende/${c.azienda_id}?prodotto=${c.id}` : "/aziende", { tipo: "prodotto", id: c.id, nome: c.nome })} className="min-h-11 gap-2"><Package className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words">{c.nome}{c.codice && <span className="text-muted-foreground"> · {c.codice}</span>}</span></CommandItem>)}</CommandGroup> : null}
            {results.data?.documenti.length ? <CommandGroup heading="Documenti">{results.data.documenti.map(d => <CommandItem key={d.id} onSelect={() => go(docLink(d), { tipo: "documento", id: d.id, nome: d.titolo || d.nome_file })} className="min-h-11 gap-2"><FileText className="h-4 w-4 shrink-0" /><span className="break-words">{d.titolo || d.nome_file}{d.category ? ` · ${d.category}` : ""}</span></CommandItem>)}</CommandGroup> : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  </>;
}