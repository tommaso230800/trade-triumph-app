import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, ImageOff, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import type { FiltriReport, OpzioniModello, OrdinaClienti, OrdinaProdotti } from "@/lib/reportStatistiche/calcolo";
import { TIPI_REPORT, periodoItaliano, type TipoReport } from "@/lib/reportStatistiche/nomi";
import type { RisultatoEsportazione } from "@/lib/reportStatistiche/esporta";
import { dispositivoTouch, puoCondividere, scaricaFile } from "@/lib/reportStatistiche/consegna";
import { messaggioErrore, registraErrore } from "@/lib/registroErrori";
import { PulsanteConsegna } from "@/components/report/PulsanteConsegna";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Filtri attivi nella pagina Statistiche: il report li rispetta. */
  filtri: FiltriReport;
  nomi: { azienda: string | null; cliente: string | null; prodotto: string | null };
  /** Ordinamento scelto nella pagina, usato come predefinito. */
  ordinaPagina: OrdinaProdotti;
  includiMaiVendutiPagina: boolean;
  /** Aziende con il loro logo, per il controllo prima dell'esportazione. */
  aziende: { id: string; nome: string; logo_url: string | null }[];
}

type Stato =
  | { fase: "scelta" }
  | { fase: "lavoro"; testo: string; pct: number }
  | { fase: "fatto"; esito: RisultatoEsportazione }
  | { fase: "errore"; messaggio: string };

const PREF = "statistiche-report-pdf-v1";

function leggiPreferenze(): { tipo: TipoReport; catalogoPerCliente: boolean; anagraficaCompleta: boolean; ordinaClienti: OrdinaClienti } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? "{}");
    return { tipo: p.tipo ?? "completo", catalogoPerCliente: !!p.catalogoPerCliente, anagraficaCompleta: !!p.anagraficaCompleta, ordinaClienti: p.ordinaClienti ?? "valore" };
  } catch {
    return { tipo: "completo", catalogoPerCliente: false, anagraficaCompleta: false, ordinaClienti: "valore" };
  }
}

export function EsportaReportStatistiche({ open, onOpenChange, filtri, nomi, ordinaPagina, includiMaiVendutiPagina, aziende }: Props) {
  const pref = useMemo(leggiPreferenze, []);
  const [tipo, setTipo] = useState<TipoReport>(pref.tipo);
  const [maiVenduti, setMaiVenduti] = useState(true);
  const [catalogoPerCliente, setCatalogoPerCliente] = useState(pref.catalogoPerCliente);
  const [anagraficaCompleta, setAnagraficaCompleta] = useState(pref.anagraficaCompleta);
  const [ordinaProdotti, setOrdinaProdotti] = useState<OrdinaProdotti>(ordinaPagina);
  const [ordinaClienti, setOrdinaClienti] = useState<OrdinaClienti>(pref.ordinaClienti);
  const [stato, setStato] = useState<Stato>({ fase: "scelta" });
  const [loghiMancanti, setLoghiMancanti] = useState<{ nome: string; motivo: string }[] | null>(null);

  useEffect(() => { if (open) { setStato({ fase: "scelta" }); setOrdinaProdotti(ordinaPagina); if (includiMaiVendutiPagina) setMaiVenduti(true); } }, [open, ordinaPagina, includiMaiVendutiPagina]);

  // Controllo loghi prima dell'esportazione (solo le aziende del perimetro).
  const perimetro = useMemo(() => (filtri.aziendaId ? aziende.filter((a) => a.id === filtri.aziendaId) : aziende), [aziende, filtri.aziendaId]);
  useEffect(() => {
    if (!open) return;
    let vivo = true;
    setLoghiMancanti(null);
    import("@/lib/reportStatistiche/esporta").then(async ({ verificaLogo }) => {
      const esiti = await Promise.all(perimetro.map(async (a) => ({ a, e: await verificaLogo(a.id, a.logo_url) })));
      if (vivo) setLoghiMancanti(esiti.filter((x) => !x.e.immagine).map((x) => ({ nome: x.a.nome, motivo: x.e.motivo ?? "non disponibile" })));
    });
    return () => { vivo = false; };
  }, [open, perimetro]);

  const filtriTesto = [
    nomi.azienda ? `Azienda: ${nomi.azienda}` : null,
    nomi.cliente ? `Cliente: ${nomi.cliente}` : null,
    nomi.prodotto ? `Prodotto: ${nomi.prodotto}` : null,
    filtri.ricerca.trim() ? `Ricerca prodotti: "${filtri.ricerca.trim()}"` : null,
  ].filter(Boolean) as string[];

  const avvia = async () => {
    localStorage.setItem(PREF, JSON.stringify({ tipo, catalogoPerCliente, anagraficaCompleta, ordinaClienti }));
    setStato({ fase: "lavoro", testo: "Preparazione", pct: 1 });
    try {
      const { esportaReport } = await import("@/lib/reportStatistiche/esporta");
      const opzioni: OpzioniModello = { includiMaiVenduti: maiVenduti, catalogoPerCliente, anagraficaCompleta, ordinaProdotti, ordinaClienti };
      const esito = await esportaReport({ tipo, filtri, opzioni, filtriTesto: filtriTesto.filter((f) => !f.startsWith("Azienda:")) }, (testo, pct) => setStato({ fase: "lavoro", testo, pct }));
      if (tipo === "mandanti" && esito.esiti.length === 0) {
        setStato({ fase: "errore", messaggio: "Nessuna azienda ha ordini nel periodo scelto: non c'è nessun PDF da creare. Allarga il periodo o togli un filtro." });
        return;
      }
      setStato({ fase: "fatto", esito });
      // Su iPhone il file si consegna con un tocco (Salva o condividi): un download
      // che parte da solo dopo l'attesa può essere bloccato da Safari.
      const touch = dispositivoTouch();
      if (!touch) scaricaFile(esito.file, esito.nome);
      if (!esito.completo) toast.warning("Report creato con controlli non superati", { description: "Apri il dettaglio nella finestra." });
      else if (touch) toast.success("Report pronto", { description: esito.nome.endsWith(".zip") ? (puoCondividere(esito.file, esito.nome) ? "Tocca Salva o condividi." : "Tocca Scarica.") : "Tocca Apri PDF per vederlo." });
      else toast.success("Report scaricato", { description: esito.nome });
    } catch (e) {
      console.error(e);
      registraErrore("report-statistiche-pdf", messaggioErrore(e), { tipo });
      setStato({ fase: "errore", messaggio: "Non sono riuscito a leggere i dati o a creare il PDF. Controlla la connessione e riprova; se succede ancora, il dettaglio è nella pagina Diagnostica del menu." });
    }
  };

  const lavoro = stato.fase === "lavoro";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!lavoro) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Esporta report PDF</DialogTitle>
          <DialogDescription>
            {periodoItaliano(filtri.periodo)}
            {filtri.annoConfronto != null ? ` · confronto con lo stesso periodo del ${filtri.annoConfronto}` : " · senza confronto"}
            {filtriTesto.length ? ` · ${filtriTesto.join(" · ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        {stato.fase === "scelta" && (
          <div className="space-y-6">
            <RadioGroup value={tipo} onValueChange={(v) => setTipo(v as TipoReport)} className="gap-2">
              {TIPI_REPORT.map((t) => (
                <Label key={t.id} htmlFor={`tipo-${t.id}`} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 arioso:rounded-2xl ${tipo === t.id ? "border-primary bg-primary/5" : "border-border"}`}>
                  <RadioGroupItem id={`tipo-${t.id}`} value={t.id} className="mt-0.5" />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-semibold">{t.titolo}{t.id === "completo" && <span className="ml-2 text-xs font-normal text-muted-foreground">predefinito</span>}</span>
                    <span className="block text-xs font-normal text-muted-foreground">{t.descrizione}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Ordine dei prodotti</Label>
                <Select value={ordinaProdotti} onValueChange={(v) => setOrdinaProdotti(v as OrdinaProdotti)}>
                  <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="valore">Valore ordini</SelectItem>
                    <SelectItem value="cartoni">Cartoni venduti</SelectItem>
                    <SelectItem value="variazione">Variazione di valore</SelectItem>
                    <SelectItem value="nome">Nome A–Z</SelectItem>
                    <SelectItem value="codice">Codice</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Ordine dei clienti</Label>
                <Select value={ordinaClienti} onValueChange={(v) => setOrdinaClienti(v as OrdinaClienti)}>
                  <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="valore">Valore ordini</SelectItem>
                    <SelectItem value="variazione">Variazione di valore</SelectItem>
                    <SelectItem value="nome">Nome A–Z</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              {[
                { id: "mai", label: "Prodotti a catalogo mai venduti", nota: "In una sezione a parte per ogni azienda", v: maiVenduti, set: setMaiVenduti },
                { id: "cat", label: "Catalogo completo per ogni cliente", nota: "Aggiunge i prodotti mai acquistati dal cliente (PDF più lungo)", v: catalogoPerCliente, set: setCatalogoPerCliente },
                { id: "ana", label: "Tutti i clienti in anagrafica", nota: "Nella classifica anche i clienti senza ordini nei due periodi", v: anagraficaCompleta, set: setAnagraficaCompleta },
              ].map((o) => (
                <label key={o.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
                  <span className="min-w-0"><span className="block text-sm">{o.label}</span><span className="block text-xs text-muted-foreground">{o.nota}</span></span>
                  <Switch checked={o.v} onCheckedChange={o.set} />
                </label>
              ))}
            </div>

            {loghiMancanti === null ? (
              <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> Controllo dei loghi…</p>
            ) : loghiMancanti.length > 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
                <ImageOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  Logo mancante per {loghiMancanti.length === 1 ? loghiMancanti[0].nome : `${loghiMancanti.length} aziende`}: al suo posto comparirà il nome.
                  <span className="block text-xs text-muted-foreground">
                    {loghiMancanti.slice(0, 6).map((l) => `${l.nome} (${l.motivo})`).join(" · ")}{loghiMancanti.length > 6 ? ` · e altre ${loghiMancanti.length - 6}` : ""}. Si carica da Aziende → scheda azienda.
                  </span>
                </span>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success" /> Loghi presenti</p>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>Annulla</Button>
              <Button className="h-11 gap-2" onClick={avvia}><FileText className="h-4 w-4" /> {tipo === "mandanti" ? "Crea ZIP" : "Crea PDF"}</Button>
            </div>
          </div>
        )}

        {stato.fase === "lavoro" && (
          <div className="space-y-3 py-4" aria-live="polite">
            <p className="text-sm font-medium">{stato.testo}…</p>
            <Progress value={stato.pct} />
            <p className="text-xs text-muted-foreground">Leggo tutti gli ordini del periodo e ricontrollo i totali: con molti dati può servire qualche secondo.</p>
          </div>
        )}

        {stato.fase === "fatto" && (
          <div className="space-y-4">
            <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${stato.esito.completo ? "border-success/30 bg-success/10" : "border-destructive/30 bg-destructive/5"}`}>
              {stato.esito.completo ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
              <span>
                <span className="block font-semibold">{stato.esito.nome}</span>
                {stato.esito.esiti.length > 1
                  ? `${stato.esito.esiti.length} PDF · ${stato.esito.esiti.reduce((s, e) => s + e.pagine, 0)} pagine in tutto`
                  : `${stato.esito.esiti[0]?.pagine ?? 0} pagine`}
                {" · "}
                {stato.esito.completo ? "tutti i controlli superati" : "alcuni controlli non sono superati: il PDF non è dichiarato completo"}
              </span>
            </div>
            {!stato.esito.completo && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {stato.esito.esiti.flatMap((e) => e.controlli.filter((k) => !k.ok).map((k) => (
                  <li key={`${e.nomeFile}-${k.nome}`}><span className="font-medium text-destructive">{e.nomeFile}</span>: {k.nome} — atteso {k.atteso}, ottenuto {k.ottenuto}</li>
                )))}
              </ul>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-11" onClick={() => setStato({ fase: "scelta" })}>Altro report</Button>
              <PulsanteConsegna file={stato.esito.file} nome={stato.esito.nome} />
            </div>
          </div>
        )}

        {stato.fase === "errore" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <span>{stato.messaggio}</span>
            </div>
            <div className="flex justify-end">
              <Button className="h-11 gap-2" onClick={avvia}><RotateCcw className="h-4 w-4" /> Riprova</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
