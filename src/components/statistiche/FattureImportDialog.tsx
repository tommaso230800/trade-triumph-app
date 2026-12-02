import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { useClienti } from "@/hooks/useClienti";
import { useImportaFatture, type EsitoImportFatture, type FatturaDaSalvare } from "@/hooks/useStatisticheEsterne";
import {
  abbinaAnagrafica,
  dataCalendario,
  dataIt,
  formatCentesimi,
  leggiTabellaFatture,
  numeriDuplicati,
  ordiniSovrapposti,
  riconcilia,
  type EsitoCliente,
  type FatturaEsterna,
  type RigaLetta,
} from "@/lib/fattureEsterne";
import type { StatisticaEsterna } from "@/lib/statisticheEsterne";

type Gruppo = { nomeDoc: string; righe: RigaLetta[]; totaleCent: number; esito: EsitoCliente; clienteId: string; escluso: boolean };

const importoTesto = (c: number) => `${c < 0 ? "-" : ""}${Math.trunc(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, "0")}`;
const ETICHETTA_ESITO: Record<string, string> = { esatto: "Abbinato", probabile: "Da verificare", ambiguo: "Da scegliere", nessuno: "Non trovato", scelto: "Scelto da te" };

/**
 * Import di fatture storiche (es. elenco Zuegg FH pagate): incolla la tabella
 * o scegli un CSV/Excel, controlla abbinamenti, date, differenze con i
 * progressivi e ordini sovrapposti, poi salva. Non crea ordini.
 */
export function FattureImportDialog({
  open,
  onOpenChange,
  azienda,
  statistiche,
  fattureEsistenti,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  azienda: { id: string; nome: string };
  statistiche: StatisticaEsterna[];
  fattureEsistenti: FatturaEsterna[];
}) {
  const { data: clienti } = useClienti();
  const importa = useImportaFatture();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<"input" | "revisione" | "fatto">("input");
  const [testo, setTesto] = useState("");
  const [nomeFile, setNomeFile] = useState<string | null>(null);
  const [fonte, setFonte] = useState("tabella");
  const [tipoDoc, setTipoDoc] = useState("fattura");
  const [codice, setCodice] = useState("FH");
  const [statoDoc, setStatoDoc] = useState("Pagata");
  const [righe, setRighe] = useState<RigaLetta[]>([]);
  const [scelte, setScelte] = useState<Map<string, { clienteId: string; escluso: boolean; scelto?: boolean }>>(new Map());
  const [dal, setDal] = useState("");
  const [al, setAl] = useState("");
  const [sostituisciOrdini, setSostituisciOrdini] = useState(true);
  const [conferme, setConferme] = useState<Map<string, boolean>>(new Map());
  const [esito, setEsito] = useState<EsitoImportFatture | null>(null);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setFase("input");
    setRighe([]);
    setScelte(new Map());
    setConferme(new Map());
    setEsito(null);
    setErrore(null);
  }, [open]);

  const anagrafiche = useMemo(() => (clienti ?? []).map((c) => ({ id: c.id, nome: c.nome, citta: c.citta })), [clienti]);
  const nomeCliente = useMemo(() => new Map(anagrafiche.map((c) => [c.id, c.nome])), [anagrafiche]);
  const preferiti = useMemo(() => new Set(statistiche.filter((s) => s.azienda_id === azienda.id).map((s) => s.cliente_id)), [statistiche, azienda.id]);
  const opzioni = useMemo(() => anagrafiche.map((c) => ({ value: c.id, label: c.citta ? `${c.nome} · ${c.citta}` : c.nome })), [anagrafiche]);

  const leggi = (input: string | string[][], file: string | null, tipo: string) => {
    setErrore(null);
    const lette = leggiTabellaFatture(input);
    if (lette.length === 0) return setErrore("Non ho trovato fatture: servono le colonne Data, Numero, Cliente e Importo.");
    setRighe(lette);
    setNomeFile(file);
    setFonte(tipo);
    const date = lette.map((r) => r.data).filter((d): d is string => !!d).sort();
    setDal(date.length ? `${date[0].slice(0, 4)}-01-01` : "");
    setAl(date.length ? date[date.length - 1] : "");
    const m = new Map<string, { clienteId: string; escluso: boolean }>();
    for (const nome of new Set(lette.map((r) => r.cliente))) {
      const e = abbinaAnagrafica(nome, anagrafiche, preferiti);
      m.set(nome, { clienteId: e.esito === "esatto" || e.esito === "probabile" ? e.cliente!.id : "", escluso: false });
    }
    setScelte(m);
    setFase("revisione");
  };

  const leggiFile = async (file: File) => {
    try {
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const foglio = wb.Sheets[wb.SheetNames[0]];
        const celle = XLSX.utils.sheet_to_json<string[]>(foglio, { header: 1, raw: false, dateNF: "dd/mm/yyyy", defval: "" });
        leggi(celle.map((r) => r.map((c) => String(c ?? ""))), file.name, "excel");
      } else {
        leggi(await file.text(), file.name, "csv");
      }
    } catch {
      setErrore("File non leggibile. Prova a incollare la tabella.");
    }
  };

  // Gruppi per nome cliente del documento.
  const gruppi: Gruppo[] = useMemo(() => {
    const per = new Map<string, RigaLetta[]>();
    righe.forEach((r) => per.set(r.cliente, [...(per.get(r.cliente) ?? []), r]));
    return [...per.entries()]
      .map(([nomeDoc, rr]) => {
        const s = scelte.get(nomeDoc) ?? { clienteId: "", escluso: false };
        return {
          nomeDoc,
          righe: rr,
          totaleCent: rr.reduce((t, r) => t + (r.importoCent ?? 0), 0),
          esito: abbinaAnagrafica(nomeDoc, anagrafiche, preferiti),
          clienteId: s.clienteId,
          escluso: s.escluso,
          scelto: (s as { scelto?: boolean }).scelto,
        } as Gruppo & { scelto?: boolean };
      })
      // Prima quelli da guardare (ambigui, non trovati, probabili), poi in ordine alfabetico.
      .sort((a, b) => {
        const peso = (g: Gruppo) => (g.clienteId && g.esito.esito === "esatto" ? 2 : g.clienteId ? 1 : 0);
        return peso(a) - peso(b) || a.nomeDoc.localeCompare(b.nomeDoc, "it");
      });
  }, [righe, scelte, anagrafiche, preferiti]);

  const incluse = useMemo(() => gruppi.filter((g) => !g.escluso && g.clienteId).flatMap((g) => g.righe.map((r) => ({ ...r, clienteId: g.clienteId }))), [gruppi]);
  const doppi = useMemo(() => numeriDuplicati(righe.filter((r) => !scelte.get(r.cliente)?.escluso)), [righe, scelte]);
  const conErrori = incluse.filter((r) => r.errori.length > 0);
  const senzaCliente = gruppi.filter((g) => !g.escluso && !g.clienteId);
  const totaleCent = incluse.reduce((t, r) => t + (r.importoCent ?? 0), 0);
  const giaPresenti = useMemo(() => {
    const k = new Set(fattureEsistenti.filter((f) => f.azienda_id === azienda.id && f.tipo_documento === tipoDoc).map((f) => f.numero));
    return incluse.filter((r) => k.has(r.numero)).length;
  }, [fattureEsistenti, incluse, azienda.id, tipoDoc]);
  const dateIncluse = incluse.map((r) => r.data).filter((d): d is string => !!d).sort();
  const fuoriPerimetro = dateIncluse.length > 0 && (dateIncluse[0] < dal || dateIncluse[dateIncluse.length - 1] > al);

  // Confronto con i progressivi già caricati.
  const riconciliazione = useMemo(() => {
    if (!dal || !al) return [];
    const per = new Map<string, { data: string; importoCent: number }[]>();
    incluse.forEach((r) => r.data && r.importoCent != null && per.set(r.clienteId, [...(per.get(r.clienteId) ?? []), { data: r.data, importoCent: r.importoCent }]));
    return riconcilia(azienda.id, { dal, al }, per, statistiche);
  }, [incluse, statistiche, azienda.id, dal, al]);
  const daConfermare = riconciliazione.filter((r) => r.esito === "differenza" || r.esito === "perimetro");
  const sostituisce = (r: (typeof riconciliazione)[number]) => conferme.get(r.cliente_id) ?? r.esito === "uguale";

  // Ordini dell'app per gli stessi clienti nel perimetro.
  const clientiInclusi = useMemo(() => new Set(incluse.map((r) => r.clienteId)), [incluse]);
  const { data: ordiniAzienda } = useQuery({
    queryKey: ["ordini-perimetro-fatture", azienda.id, dal, al],
    enabled: open && fase === "revisione" && !!dal && !!al,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ordini")
        .select("id, codice, cliente_id, azienda_id, data_ordine, totale, status")
        .eq("azienda_id", azienda.id)
        .gte("data_ordine", dal)
        .lte("data_ordine", al)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });
  const sovrapposti = useMemo(() => ordiniSovrapposti(ordiniAzienda ?? [], azienda.id, clientiInclusi, { dal, al }), [ordiniAzienda, azienda.id, clientiInclusi, dal, al]);

  const setScelta = (nome: string, campi: Partial<{ clienteId: string; escluso: boolean; scelto: boolean }>) =>
    setScelte((prev) => new Map(prev).set(nome, { ...(prev.get(nome) ?? { clienteId: "", escluso: false }), ...campi }));
  const correggiData = (riga: number, valore: string) =>
    setRighe((prev) =>
      prev.map((r) => {
        if (r.riga !== riga) return r;
        const data = dataCalendario(valore);
        return { ...r, data, errori: [...r.errori.filter((e) => !e.startsWith("Data")), ...(data ? [] : ["Data mancante"])] };
      }),
    );

  const salva = async () => {
    if (incluse.length === 0) return toast.error("Nessuna fattura da importare.");
    if (conErrori.length > 0) return toast.error(`Correggi le ${conErrori.length} righe segnalate (date o importi mancanti) prima di salvare.`);
    if (senzaCliente.length > 0) return toast.error(`Scegli il cliente per «${senzaCliente[0].nomeDoc}» o escludilo.`);
    if (doppi.size > 0) return toast.error(`Numero ripetuto nell'elenco: ${[...doppi][0]}. Togli il doppione.`);
    if (!dal || !al || al < dal) return toast.error("Controlla il periodo dell'import.");
    if (fuoriPerimetro) return toast.error("Alcune fatture sono fuori dal periodo indicato: allargalo.");
    const fatture: FatturaDaSalvare[] = incluse.map((r) => ({
      cliente_id: r.clienteId,
      tipo_documento: tipoDoc.trim().toLowerCase() || "fattura",
      codice_documento: codice.trim() || null,
      numero: r.numero,
      data_documento: r.data!,
      importo: importoTesto(r.importoCent!),
      scadenza: r.scadenza,
      pagamento: r.pagamento,
      stato: statoDoc.trim() || null,
      nome_cliente_documento: r.cliente,
    }));
    const sostituiti = riconciliazione.filter((r) => r.progressivi.length > 0 && sostituisce(r)).flatMap((r) => r.progressivi.map((p) => p.id));
    try {
      const res = await importa.mutateAsync({
        import: {
          azienda_id: azienda.id,
          periodo_dal: dal,
          periodo_al: al,
          sostituisce_ordini: sostituisciOrdini,
          fonte,
          nome_file: nomeFile,
          riepilogo: {
            fatture: incluse.length,
            clienti: clientiInclusi.size,
            totale_cent: totaleCent,
            gia_presenti: giaPresenti,
            ordini_sovrapposti: sovrapposti.map((o) => ({ id: o.id, codice: (o as { codice?: string }).codice, data: o.data_ordine, totale: o.totale })),
            riconciliazione: riconciliazione.map((r) => ({
              cliente_id: r.cliente_id,
              esito: r.esito,
              progressivo_cent: r.progressivoCent,
              fatture_cent: r.fattureCent,
              differenza_cent: r.differenzaCent,
              sostituito: r.progressivi.length > 0 && sostituisce(r),
              progressivi: r.progressivi.map((p) => p.id),
            })),
          },
        },
        fatture,
        progressiviSostituiti: sostituiti,
        nota: `Sostituito dalle fatture ${codice} ${dataIt(dal)} → ${dataIt(al)}${nomeFile ? ` (${nomeFile})` : ""}`,
      });
      setEsito(res);
      setFase("fatto");
      toast.success(`Importate ${res.fatture_inviate} fatture`);
    } catch {
      /* messaggio già mostrato; nulla è stato salvato (transazione unica) */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-full max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-4 py-4 text-left sm:px-6">
          <DialogTitle>Fatture storiche · {azienda.nome}</DialogTitle>
          <DialogDescription>Ogni fattura conta nel mese della sua data. Non crea ordini.</DialogDescription>
        </DialogHeader>

        {fase === "input" && (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Tipo documento</Label>
                <Input className="h-11" value={tipoDoc} onChange={(e) => setTipoDoc(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Codice</Label>
                <Input className="h-11" value={codice} onChange={(e) => setCodice(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Stato</Label>
                <Input className="h-11" value={statoDoc} onChange={(e) => setStatoDoc(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Incolla la tabella (Data fattura, Numero, Cliente, Importo, Scadenza, Pagamento)</Label>
              <Textarea rows={8} className="font-mono text-xs" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder={"Data fattura;Numero fattura;Cliente;Importo EUR;Scadenza;Pagamento\n14/01/2026;…"} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="h-11" disabled={!testo.trim()} onClick={() => leggi(testo, null, "tabella")}>Leggi la tabella</Button>
              <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void leggiFile(f); }} />
              <Button variant="outline" className="h-11 gap-2" onClick={() => fileRef.current?.click()}>
                <FileUp className="h-4 w-4" /> CSV o Excel
              </Button>
            </div>
            {errore && (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {errore}
              </p>
            )}
          </div>
        )}

        {fase === "revisione" && (
          <>
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
              <section className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {righe.length} righe lette{nomeFile ? ` da ${nomeFile}` : ""} · {incluse.length} da importare · {clientiInclusi.size} clienti
                  {giaPresenti > 0 && ` · ${giaPresenti} già presenti: verranno aggiornate, non duplicate`}
                </p>
                <p className="text-3xl font-bold tracking-tight tabular-nums">{formatCentesimi(totaleCent)}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Periodo dal</Label>
                    <Input type="date" className="h-11" value={dal} onChange={(e) => e.target.value && setDal(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">al</Label>
                    <Input type="date" className="h-11" value={al} onChange={(e) => e.target.value && setAl(e.target.value)} />
                  </div>
                </div>
                {fuoriPerimetro && <p className="text-xs text-destructive">Alcune fatture cadono fuori da questo periodo: allargalo.</p>}
              </section>

              {(conErrori.length > 0 || doppi.size > 0) && (
                <section className="space-y-2 rounded-xl border border-destructive/40 p-3">
                  <h3 className="text-sm font-semibold text-destructive">Da sistemare prima di salvare</h3>
                  {[...doppi].map((n) => <p key={n} className="text-xs text-destructive">Numero {n} ripetuto nell'elenco.</p>)}
                  {conErrori.map((r) => (
                    <div key={r.riga} className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="min-w-0 flex-1">Riga {r.riga} · {r.numero || "senza numero"} · {r.cliente}: {r.errori.join(", ")}</span>
                      {r.errori.some((e) => e.startsWith("Data")) && (
                        <Input type="date" className="h-11 w-40" aria-label={`Data della fattura ${r.numero}`} onChange={(e) => correggiData(r.riga, e.target.value)} />
                      )}
                    </div>
                  ))}
                </section>
              )}

              <section className="space-y-2">
                <h3 className="text-base font-semibold">Clienti</h3>
                <ul className="space-y-2">
                  {gruppi.map((g) => {
                    const stato = (g as Gruppo & { scelto?: boolean }).scelto ? "scelto" : g.esito.esito;
                    const daGuardare = !g.escluso && (!g.clienteId || stato === "probabile" || stato === "ambiguo");
                    return (
                      <li key={g.nomeDoc} className={cn("rounded-xl border p-3", g.escluso && "opacity-60", daGuardare && "border-warning")}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="min-w-0 break-words text-sm font-medium">{g.nomeDoc}</p>
                          <p className="shrink-0 text-sm font-semibold tabular-nums">{formatCentesimi(g.totaleCent)}</p>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {g.righe.length} {g.righe.length === 1 ? "fattura" : "fatture"} · {ETICHETTA_ESITO[stato]}
                        </p>
                        {!g.escluso && (
                          <div className="mt-2">
                            <SearchableSelect
                              options={opzioni}
                              value={g.clienteId}
                              onValueChange={(v) => setScelta(g.nomeDoc, { clienteId: v, scelto: true })}
                              placeholder="Scegli l'anagrafica"
                              searchPlaceholder="Cerca cliente…"
                              emptyMessage="Nessun cliente"
                            />
                          </div>
                        )}
                        {!g.escluso && stato === "ambiguo" && g.esito.candidati.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {g.esito.candidati.slice(0, 3).map((c) => (
                              <Button key={c.cliente.id} variant="outline" size="sm" className="h-11" onClick={() => setScelta(g.nomeDoc, { clienteId: c.cliente.id, scelto: true })}>
                                {c.cliente.nome}{c.cliente.citta ? ` · ${c.cliente.citta}` : ""}
                              </Button>
                            ))}
                          </div>
                        )}
                        <button type="button" className="mt-1 min-h-11 text-xs font-medium text-primary" onClick={() => setScelta(g.nomeDoc, { escluso: !g.escluso })}>
                          {g.escluso ? "Includi di nuovo" : "Escludi dall'import"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {riconciliazione.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-base font-semibold">Progressivi già caricati</h3>
                  <p className="text-xs text-muted-foreground">
                    Se le fatture tornano col progressivo, il progressivo viene sostituito (resta salvato per traccia). Con una differenza decidi tu:
                    se non lo sostituisci, quel cliente continua a valere il progressivo e le fatture ne coprono solo la parte datata.
                  </p>
                  <ul className="divide-y">
                    {riconciliazione.map((r) => (
                      <li key={r.cliente_id} className="space-y-1 py-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="min-w-0 truncate text-sm font-medium">{nomeCliente.get(r.cliente_id) ?? "Cliente"}</p>
                          <span className={cn("shrink-0 text-xs font-medium", r.esito === "uguale" ? "text-success" : r.esito === "nuovo" ? "text-muted-foreground" : "text-warning")}>
                            {r.esito === "uguale" ? "Torna al centesimo" : r.esito === "nuovo" ? "Nessun progressivo" : r.esito === "perimetro" ? "Periodo diverso" : "Differenza"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Fatture {formatCentesimi(r.fattureCent)}
                          {r.progressivoCent != null && ` · progressivo ${formatCentesimi(r.progressivoCent)} (al ${dataIt(r.progressivi[r.progressivi.length - 1]?.periodo_al)})`}
                          {r.differenzaCent ? ` · differenza ${formatCentesimi(r.differenzaCent)}` : ""}
                        </p>
                        {r.nota && r.esito !== "uguale" && <p className="text-xs text-warning">{r.nota}</p>}
                        {r.progressivi.length > 0 && (
                          <label className="flex min-h-11 items-center gap-3 text-sm">
                            <Checkbox className="h-5 w-5" checked={sostituisce(r)} onCheckedChange={(v) => setConferme((prev) => new Map(prev).set(r.cliente_id, !!v))} />
                            {r.esito === "uguale" ? "Sostituisci il progressivo con le fatture" : "Sostituisci comunque con le fatture (confermo la differenza)"}
                          </label>
                        )}
                      </li>
                    ))}
                  </ul>
                  {daConfermare.length > 0 && <p className="text-xs text-warning">{daConfermare.length} clienti con differenze: controlla prima di sostituire.</p>}
                </section>
              )}

              <section className="space-y-2">
                <h3 className="text-base font-semibold">Ordini già nell'app</h3>
                {sovrapposti.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nessun ordine di {azienda.nome} per questi clienti nel periodo: niente da compensare.</p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {sovrapposti.length} ordini per {formatCentesimi(Math.round(sovrapposti.reduce((t, o) => t + Number(o.totale || 0), 0) * 100))} degli stessi clienti nel periodo.
                    </p>
                    <ul className="space-y-1">
                      {sovrapposti.slice(0, 20).map((o) => (
                        <li key={o.id} className="flex justify-between gap-2 text-xs tabular-nums">
                          <span className="min-w-0 truncate">{dataIt(o.data_ordine)} · {nomeCliente.get(o.cliente_id!) ?? ""}</span>
                          <span>{formatCentesimi(Math.round(Number(o.totale || 0) * 100))}</span>
                        </li>
                      ))}
                    </ul>
                    <label className="flex min-h-11 items-center gap-3 text-sm">
                      <Checkbox className="h-5 w-5" checked={sostituisciOrdini} onCheckedChange={(v) => setSostituisciOrdini(!!v)} />
                      Le fatture sostituiscono questi ordini nei totali (gli ordini restano salvati)
                    </label>
                  </>
                )}
              </section>
            </div>
            <div className="flex items-center gap-3 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{incluse.length} fatture</p>
                <p className="text-base font-semibold tabular-nums">{formatCentesimi(totaleCent)}</p>
              </div>
              <Button variant="outline" className="h-11" onClick={() => setFase("input")}>Indietro</Button>
              <Button className="h-11" onClick={salva} disabled={importa.isPending || incluse.length === 0}>Salva</Button>
            </div>
          </>
        )}

        {fase === "fatto" && esito && (
          <div className="space-y-3 p-4 sm:p-6">
            <p className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="h-5 w-5 text-success" /> Import salvato</p>
            <ul className="space-y-1 text-sm tabular-nums">
              <li>Fatture nell'elenco: {esito.fatture_inviate}</li>
              <li>Fatture di {azienda.nome} prima: {esito.fatture_prima} · dopo: {esito.fatture_dopo} ({esito.fatture_nuove} nuove)</li>
              <li>Progressivi sostituiti: {esito.progressivi_sostituiti}</li>
              {sovrapposti.length > 0 && <li>Ordini compensati: {sostituisciOrdini ? sovrapposti.length : 0}</li>}
            </ul>
            <Button className="h-11" onClick={() => onOpenChange(false)}>Chiudi</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
