import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Pencil, Plus, RefreshCw, Sparkles, Trash2, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { AUTOMAZIONI, CONTENUTI_RIEPILOGO, useAutomazioniDot, useImpostazioniDot, useMemorieDot, useUsoDot, type Automazione, type ImpostazioniDot, type Memoria } from "@/hooks/useDot";
import { type Livello, type Modalita, PERMESSI, type Permesso } from "../../../supabase/functions/_shared/assistenteTipi";

const MODALITA: { id: Modalita; nome: string; aiuto: string }[] = [
  { id: "consultazione", nome: "Consultazione", aiuto: "Risponde e basta" },
  { id: "operativa", nome: "Operativa", aiuto: "Prepara, tu confermi" },
  { id: "automatica", nome: "Automatica", aiuto: "Note e promemoria da sola, solo se autorizzati" },
];
const GIORNI = ["L", "M", "M", "G", "V", "S", "D"];
const NOMI_GIORNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
const errore = (e: unknown) => toast.error(e instanceof Error ? e.message : "Non salvato. Riprova.");
const data = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });

/** Impostazioni di DOT: nome, autonomia, permessi, automazioni, notifiche, memoria e consumo misurato. */
export function DotCard() {
  const { impostazioni: i, salva, isLoading, isError, error, refetch } = useImpostazioniDot();
  const luogo = useLocation();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (luogo.hash === "#assistente" && !isLoading) card.current?.scrollIntoView({ block: "start" });
  }, [luogo.hash, isLoading]);
  const cambia = (campi: Partial<ImpostazioniDot>) => salva.mutate(campi, { onError: errore });

  return (
    <Card ref={card} id="assistente" className="scroll-mt-20 shadow-card">
      <CardHeader className="p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-info/10"><Sparkles className="h-5 w-5 text-info" /></div>
          <div className="min-w-0"><CardTitle>Assistente · DOT AMG</CardTitle><CardDescription>Cosa può fare, quando ti avvisa e cosa ricorda</CardDescription></div>
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        {isLoading ? (
          <div className="space-y-3" aria-busy><Skeleton className="h-11 w-full" /><Skeleton className="h-20 w-full" /><Skeleton className="h-11 w-full" /></div>
        ) : isError ? (
          <div className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-2"><p>{(error as Error).message}</p><Button variant="outline" className="min-h-11" onClick={() => refetch()}><RefreshCw className="mr-2 h-4 w-4" />Riprova</Button></div>
          </div>
        ) : (
          <div className="space-y-6">
            <Nome valore={i.nome} onSalva={(nome) => salva.mutateAsync({ nome })} />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Autonomia</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {MODALITA.map((m) => (
                  <button key={m.id} type="button" aria-pressed={i.modalita === m.id} onClick={() => cambia({ modalita: m.id })} className={cn("min-h-11 rounded-lg border p-3 text-left transition-colors duration-150", i.modalita === m.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:bg-muted/30")}>
                    <span className="block text-sm font-medium">{m.nome}</span><span className="block text-xs text-muted-foreground">{m.aiuto}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <Accordion type="multiple" className="border-t border-border">
              <Voce id="permessi" titolo="Permessi"><PermessiDot i={i} cambia={cambia} /></Voce>
              <Voce id="automazioni" titolo="Automazioni e riepilogo"><AutomazioniDot /></Voce>
              <Voce id="notifiche" titolo="Notifiche"><NotificheDot i={i} cambia={cambia} /></Voce>
              <Voce id="memoria" titolo="Memoria"><MemoriaDot i={i} cambia={cambia} /></Voce>
              <Voce id="consumo" titolo="Consumo AI e budget"><ConsumoDot i={i} cambia={cambia} /></Voce>
            </Accordion>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const Voce = ({ id, titolo, children }: { id: string; titolo: string; children: React.ReactNode }) => (
  <AccordionItem value={id}><AccordionTrigger className="min-h-11 text-sm font-medium hover:no-underline">{titolo}</AccordionTrigger><AccordionContent>{children}</AccordionContent></AccordionItem>
);

function Nome({ valore, onSalva }: { valore: string; onSalva: (n: string) => Promise<unknown> }) {
  const [nome, setNome] = useState(valore);
  useEffect(() => setNome(valore), [valore]);
  const pulito = nome.trim();
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void onSalva(pulito).then(() => toast.success("Nome aggiornato"), errore); }}>
      <div className="min-w-0 flex-1 space-y-2"><Label htmlFor="dot-nome">Nome</Label><Input id="dot-nome" className="h-11" value={nome} maxLength={30} onChange={(e) => setNome(e.target.value)} /></div>
      <Button type="submit" variant="outline" className="h-11" disabled={pulito.length < 2 || pulito === valore}>Salva</Button>
    </form>
  );
}

type Props = { i: ImpostazioniDot; cambia: (c: Partial<ImpostazioniDot>) => void };

function PermessiDot({ i, cambia }: Props) {
  return (
    <div className="space-y-1">
      {PERMESSI.map((p) => {
        const lettura = "solo_lettura" in p, automatico = "automatico" in p;
        const v: Livello = i.permessi[p.chiave as Permesso] ?? "conferma";
        const imposta = (l: Livello) => cambia({ permessi: { ...i.permessi, [p.chiave]: l } });
        return (
          <div key={p.chiave} className="flex min-h-11 items-center gap-3">
            <span className="min-w-0 flex-1 text-sm">{p.nome}</span>
            {lettura ? (
              <label className="flex h-11 items-center"><Switch checked={v !== "no"} aria-label={p.nome} onCheckedChange={(x) => imposta(x ? "conferma" : "no")} /></label>
            ) : (
              <Select value={v === "automatico" && !automatico ? "conferma" : v} onValueChange={(x) => imposta(x as Livello)}>
                <SelectTrigger className="h-11 w-40 shrink-0" aria-label={p.nome}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">Mai</SelectItem>
                  <SelectItem value="conferma">Con conferma</SelectItem>
                  {automatico && <SelectItem value="automatico">Automatico</SelectItem>}
                </SelectContent>
              </Select>
            )}
          </div>
        );
      })}
      <p className="pt-2 text-xs text-muted-foreground">Email, ordini, clienti e abbinamenti chiedono sempre la tua conferma. «Automatico» vale solo in modalità Automatica e mai se la risposta ha usato testi di mail o allegati.</p>
    </div>
  );
}

function AutomazioniDot() {
  const { data: lista, isLoading, error, salva } = useAutomazioniDot();
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (error) return <p className="text-sm text-muted-foreground">{(error as Error).message}</p>;
  const imposta = (a: Automazione) => salva.mutate(a, { onError: errore });
  return (
    <div className="space-y-4">
      {(lista ?? []).map((a) => {
        const def = AUTOMAZIONI.find((x) => x.tipo === a.tipo)!;
        const escludi = a.opzioni.escludi ?? [];
        return (
          <div key={a.tipo} className="space-y-3 rounded-lg border border-border p-3">
            <label className="flex min-h-11 items-center gap-3">
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{def.nome}</span><span className="block text-xs text-muted-foreground">{def.aiuto}</span></span>
              <label className="flex h-11 items-center"><Switch checked={a.attiva} aria-label={def.nome} onCheckedChange={(attiva) => imposta({ ...a, attiva })} /></label>
            </label>
            {a.attiva && (
              <div className="flex flex-wrap items-center gap-2">
                <Input type="time" aria-label={`Ora di ${def.nome}`} className="h-11 w-32 tabular-nums" defaultValue={a.ora} key={a.ora} onBlur={(e) => { const v = e.target.value; if (/^\d{2}:\d{2}$/.test(v) && v !== a.ora) imposta({ ...a, ora: v }); }} />
                <div className="flex flex-wrap gap-1">
                  {GIORNI.map((g, k) => {
                    const n = k + 1, si = a.giorni.includes(n);
                    return <button key={n} type="button" aria-pressed={si} aria-label={NOMI_GIORNI[k]} disabled={si && a.giorni.length === 1} onClick={() => imposta({ ...a, giorni: si ? a.giorni.filter((x) => x !== n) : [...a.giorni, n].sort() })} className={cn("h-11 w-11 rounded-lg text-xs font-medium transition-colors duration-150", si ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{g}</button>;
                  })}
                </div>
              </div>
            )}
            {a.attiva && a.tipo === "riepilogo" && (
              <div className="grid gap-x-4 sm:grid-cols-2">
                {CONTENUTI_RIEPILOGO.map((c) => (
                  <label key={c.id} className="flex min-h-11 items-center gap-3 text-sm">
                    <Switch checked={!escludi.includes(c.id)} aria-label={c.nome} onCheckedChange={(x) => imposta({ ...a, opzioni: { ...a.opzioni, escludi: x ? escludi.filter((y) => y !== c.id) : [...escludi, c.id] } })} />
                    <span className="min-w-0">{c.nome}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">Orari italiani. Girano sul server anche ad app chiusa, una volta al giorno.</p>
    </div>
  );
}

function NotificheDot({ i, cambia }: Props) {
  const silenzio = !!(i.silenzio_dal && i.silenzio_al);
  return (
    <div className="space-y-3">
      <label className="flex min-h-11 items-center gap-3 text-sm"><span className="flex-1">Ore silenziose<span className="block text-xs text-muted-foreground">L'avviso resta nell'app, senza suono</span></span><Switch checked={silenzio} aria-label="Ore silenziose" onCheckedChange={(x) => cambia(x ? { silenzio_dal: "21:00", silenzio_al: "07:30" } : { silenzio_dal: null, silenzio_al: null })} /></label>
      {silenzio && (
        <div className="flex items-center gap-2 text-sm">
          <span>Dalle</span><Input type="time" aria-label="Inizio silenzio" className="h-11 w-32 tabular-nums" key={`d${i.silenzio_dal}`} defaultValue={i.silenzio_dal!.slice(0, 5)} onBlur={(e) => e.target.value && cambia({ silenzio_dal: e.target.value })} />
          <span>alle</span><Input type="time" aria-label="Fine silenzio" className="h-11 w-32 tabular-nums" key={`a${i.silenzio_al}`} defaultValue={i.silenzio_al!.slice(0, 5)} onBlur={(e) => e.target.value && cambia({ silenzio_al: e.target.value })} />
        </div>
      )}
      <Numero etichetta="Avvisi push al giorno, al massimo" valore={i.max_notifiche_giorno} min={0} max={50} onSalva={(v) => cambia({ max_notifiche_giorno: v ?? 6 })} />
    </div>
  );
}

function Numero({ etichetta, valore, min, max, vuoto, onSalva }: { etichetta: string; valore: number | null; min: number; max?: number; vuoto?: string; onSalva: (v: number | null) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">{etichetta}</span>
      <Input type="number" inputMode="numeric" min={min} max={max} placeholder={vuoto} key={String(valore)} defaultValue={valore ?? ""} className="h-11 w-28 text-right tabular-nums"
        onBlur={(e) => {
          const t = e.target.value.trim();
          if (!t) { if (valore != null && vuoto) onSalva(null); else e.target.value = String(valore ?? ""); return; }
          const n = Math.round(Number(t));
          if (!Number.isFinite(n) || n < min || (max != null && n > max)) { toast.error(`Valore ammesso: da ${formatNumber(min)}${max != null ? ` a ${formatNumber(max)}` : ""}`); e.target.value = String(valore ?? ""); return; }
          if (n !== valore) onSalva(n);
        }} />
    </label>
  );
}

const AMBITO: Record<Memoria["ambito"], string> = { personale: "Personale", commerciale: "Commerciale", conversazione: "Conversazione" };

function MemoriaDot({ i, cambia }: Props) {
  const { data: lista = [], isLoading, error, salva, cancella, mioId } = useMemorieDot();
  const [modifica, setModifica] = useState<Partial<Memoria> | null>(null);
  const [via, setVia] = useState<Memoria | null>(null);
  const conferma = () => {
    if (!modifica?.testo?.trim()) return;
    const ambito = modifica.ambito ?? "personale";
    salva.mutate({ id: modifica.id, testo: modifica.testo.trim(), ambito, condivisa: ambito === "commerciale" && !!modifica.condivisa }, { onSuccess: () => setModifica(null), onError: errore });
  };
  return (
    <div className="space-y-3">
      <label className="flex min-h-11 items-center gap-3 text-sm"><span className="flex-1">Usa la memoria<span className="block text-xs text-muted-foreground">Spenta: non legge e non salva nulla. Le note restano qui</span></span><Switch checked={i.memoria_attiva} aria-label="Usa la memoria" onCheckedChange={(x) => cambia({ memoria_attiva: x })} /></label>
      {isLoading && <Skeleton className="h-16 w-full" />}
      {error && <p className="text-sm text-muted-foreground">{(error as Error).message}</p>}
      {!isLoading && !error && lista.length === 0 && <p className="text-sm text-muted-foreground">Nessuna memoria. In chat scrivi «Ricordati che…» oppure aggiungila qui.</p>}
      <ul className="space-y-2">
        {lista.map((m) => {
          const mia = m.user_id === mioId;
          return (
            <li key={m.id} className={cn("rounded-lg border border-border p-3", !m.attiva && "opacity-60")}>
              <p className="break-words text-sm">{m.testo}</p>
              <p className="mt-1 text-xs text-muted-foreground">{[AMBITO[m.ambito] ?? "Personale", m.origine === "manuale" ? "scritta da te" : "dalla chat", `aggiornata ${data(m.updated_at)}`, m.attiva ? null : "sospesa"].filter(Boolean).join(" · ")}</p>
              {m.condivisa && <p className="mt-1 inline-flex items-center gap-1 text-xs"><Users className="h-3.5 w-3.5" />{mia ? "Condivisa con i colleghi" : "Condivisa da un collega"}</p>}
              {mia && (
                <div className="-mb-1 mt-1 flex items-center">
                  <label className="flex h-11 items-center gap-2 pr-2 text-xs"><Switch checked={m.attiva} aria-label="Memoria in uso" onCheckedChange={(attiva) => salva.mutate({ id: m.id, attiva }, { onError: errore })} />In uso</label>
                  <Button variant="ghost" size="icon" className="ml-auto h-11 w-11" aria-label="Modifica memoria" onClick={() => setModifica(m)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Cancella memoria" onClick={() => setVia(m)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {modifica ? (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <Textarea autoFocus aria-label="Testo della memoria" rows={3} maxLength={500} value={modifica.testo ?? ""} onChange={(e) => setModifica({ ...modifica, testo: e.target.value })} />
          <Select value={modifica.ambito ?? "personale"} onValueChange={(ambito) => setModifica({ ...modifica, ambito: ambito as Memoria["ambito"] })}>
            <SelectTrigger className="h-11" aria-label="Tipo di memoria"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="personale">Personale (solo mia)</SelectItem><SelectItem value="commerciale">Commerciale (clienti, aziende, accordi)</SelectItem></SelectContent>
          </Select>
          {modifica.ambito === "commerciale" && <label className="flex min-h-11 items-center gap-3 text-sm"><span className="flex-1">Condividi con i colleghi dell'agenzia</span><Switch checked={!!modifica.condivisa} aria-label="Condividi con i colleghi" onCheckedChange={(condivisa) => setModifica({ ...modifica, condivisa })} /></label>}
          <div className="flex gap-2"><Button className="min-h-11 flex-1" disabled={salva.isPending || !modifica.testo?.trim()} onClick={conferma}>{salva.isPending && <Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />}Salva</Button><Button variant="outline" className="min-h-11" onClick={() => setModifica(null)}>Annulla</Button></div>
        </div>
      ) : !error && <Button variant="outline" className="min-h-11" onClick={() => setModifica({ testo: "", ambito: "personale" })}><Plus className="mr-2 h-4 w-4" />Aggiungi</Button>}
      <p className="text-xs text-muted-foreground">I dati del CRM prevalgono sempre sulla memoria. Non scrivere password o codici.</p>
      <AlertDialog open={!!via} onOpenChange={(x) => !x && setVia(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Cancellare questa memoria?</AlertDialogTitle><AlertDialogDescription>«{via?.testo}» non sarà più recuperabile.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Annulla</AlertDialogCancel><AlertDialogAction onClick={() => via && cancella.mutate(via.id, { onError: errore })}>Cancella</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ConsumoDot({ i, cambia }: Props) {
  const { data: u, isLoading, error } = useUsoDot();
  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (error || !u) return <p className="text-sm text-muted-foreground">{(error as Error)?.message ?? "Consumo non disponibile."}</p>;
  const token = u.token_ingresso == null && u.token_uscita == null ? null : (u.token_ingresso ?? 0) + (u.token_uscita ?? 0);
  const righe: [string, string][] = [
    ["Risposte oggi", formatNumber(u.oggi)],
    ["Richieste questo mese", formatNumber(u.richieste_mese)],
    ["Token misurati questo mese", formatNumber(token)],
    ["Costo questo mese", u.costo == null ? "N/D" : `${formatNumber(u.costo, 4)} $`],
    ["Tempo medio di risposta", u.tempo_medio_ms == null ? "N/D" : `${formatNumber(u.tempo_medio_ms / 1000, 1)} s`],
  ];
  return (
    <div className="space-y-3">
      <dl className="space-y-2 text-sm">{righe.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}</dl>
      <p className="text-xs text-muted-foreground">{u.richieste_mese > 0 && u.richieste_misurate < u.richieste_mese ? `Il fornitore ha comunicato il consumo per ${u.richieste_misurate} richieste su ${u.richieste_mese}. ` : ""}Il costo compare solo se il fornitore lo comunica o se i prezzi sono impostati sul server.</p>
      <Numero etichetta="Risposte al giorno, al massimo" valore={i.tetto_giorno} min={1} max={1000} vuoto="Limite del server" onSalva={(v) => cambia({ tetto_giorno: v })} />
      <Numero etichetta="Token al mese, al massimo" valore={i.tetto_token_mese} min={1000} vuoto="Nessuno" onSalva={(v) => cambia({ tetto_token_mese: v })} />
    </div>
  );
}
