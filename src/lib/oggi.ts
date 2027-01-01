import { daPortale, reale } from "./lavoro";
import type { Ordine } from "@/hooks/useOrdini";
import type { Evento } from "@/hooks/useEventi";
import type { ScadenzaAperta } from "@/hooks/useAssistente";
import type { ReorderAlert } from "@/hooks/useReorderTracking";
import type { MailRiepilogo } from "./mail";
import { formatEuro } from "./format";
import { isAwaitingVerification } from "./orderVerification";
import { mancataConsegna, statoEmail, type RiepilogoEmail } from "./statiEmail";

export type Azione = {
  id: string;
  gruppo: "Agenda" | "Ordini" | "Incassi" | "Vendite";
  titolo: string;
  motivo: string;
  dettaglio: string;
  link: string;
  livello: number;
  giorni: number;
  /** Al posto dei giorni, per le voci che ne raccolgono molte. */
  quando?: string;
  fattura?: ScadenzaAperta;
};

export function dataRoma(ora: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(ora);
}

export function prossimi(eventi: Evento[], ora: Date) {
  const oggi = dataRoma(ora);
  const hhmm = ora.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
  return eventi.filter(e => e.data > oggi || (e.data === oggi &&
    (!e.orario_inizio || (e.orario_fine || e.orario_inizio).slice(0,5) >= hhmm)))
    .sort((a,b) => a.data.localeCompare(b.data) || (a.orario_inizio || "24").localeCompare(b.orario_inizio || "24"));
}

export function azioniOggi(oggi: string, attivi: Ordine[], stati: Record<string, RiepilogoEmail>,
  mail: MailRiepilogo[], scadute: ScadenzaAperta[], ritardi: ReorderAlert[]) {
  const azioni: Azione[] = [];
  const giorni = (data: string) => Math.max(0, (Date.parse(oggi) - Date.parse(data.slice(0,10))) / 86400000) || 0;
  const abbinati = new Set<string>();
  const viste = new Set<string>();
  for (const m of mail) {
    if (viste.has(m.id) || m.prova || !["da_verificare","da_abbinare","errore"].includes(m.stato)) continue;
    viste.add(m.id);
    for (const c of m.collegamenti) if (c.tipo === "ordine") abbinati.add(c.id);
    azioni.push({ id: "m"+m.id, gruppo: "Ordini", livello: m.stato === "errore" ? 0 : 1, giorni: Number.isFinite(Date.parse(m.ricevuta)) ? giorni(dataRoma(new Date(m.ricevuta))) : 0,
      titolo: m.cliente?.nome || m.mandante?.nome || m.oggetto, motivo: m.azione?.etichetta || "Controlla la conferma",
      dettaglio: m.azione?.motivo || m.oggetto, link: "/mail?id="+encodeURIComponent(m.id) });
  }
  // Consegne con la data passata: oltre tre diventano una voce sola, così non coprono gli impegni del giorno.
  const passate: Azione[] = [];
  const perAzienda = new Map<string, number>();
  for (const o of attivi) {
    if (!reale(o)) continue;
    const problema = o.stato_consegna === "problema" || o.stato_consegna === "parziale";
    const scaduta = o.data_consegna_prevista && o.data_consegna_prevista < oggi && !o.data_consegna_effettiva && o.stato_consegna !== "consegnata";
    if (scaduta && !problema) perAzienda.set(o.aziende?.nome || "Senza azienda", (perAzienda.get(o.aziende?.nome || "Senza azienda") ?? 0) + 1);
    if (problema || scaduta) (problema ? azioni : passate).push({ id:"c"+o.id, titolo:o.clienti?.nome || o.codice, gruppo:"Ordini", livello:1,
      motivo:problema ? "Consegna "+(o.stato_consegna==="parziale"?"parziale":"con problema") : "Verifica consegna",
      giorni:giorni(o.data_consegna_prevista||oggi), dettaglio:[o.aziende?.nome,o.codice].filter(Boolean).join(" · "), link:"/lavoro/consegne?ordine="+o.id });
    if (daPortale(o)) continue;
    const stato = statoEmail(stati[o.id]);
    const errore = mancataConsegna(stati[o.id]);
    const incerto = stato === "incerta";
    if (!errore && !incerto && (abbinati.has(o.id) || o.verificato_conferma)) continue;
    const attesa = isAwaitingVerification(o);
    const motivo = errore ? "Email non consegnata" : incerto ? "Verifica la posta inviata" :
      stato === "confermata" || o.status === "completato" ? "Controlla la conferma" :
      attesa && stato === "daInviare" ? "Email da inviare" :
      attesa && stato === "inviata" ? "In attesa di conferma" : attesa ? "Verifica lo stato" : "";
    if (!motivo) continue;
    azioni.push({ id: "o"+o.id, titolo: o.clienti?.nome || o.codice, gruppo: "Ordini", motivo,
      livello: errore || incerto ? 0 : stato === "daInviare" ? 2 : 4,
      giorni: giorni(o.data_ordine || o.created_at),
      dettaglio: [o.aziende?.nome, o.codice, formatEuro(o.totale)].filter(Boolean).join(" · "),
      link: "/ordini?storico=1&ordine="+encodeURIComponent(o.id) });
  }
  if (passate.length > 3) azioni.push({ id:"consegne", gruppo:"Ordini", livello:1, giorni:Math.min(...passate.map(a => a.giorni)), quando:"",
    titolo:`${passate.length} consegne da verificare`, motivo:"Data prevista passata", link:"/lavoro/consegne?stato=urgenti",
    dettaglio:[...perAzienda].sort((a,b) => b[1]-a[1]).slice(0,3).map(([nome,n]) => `${nome} ${n}`).join(" · ") });
  else azioni.push(...passate);
  for (const f of scadute) {
    azioni.push({ id: "f"+f.id, gruppo: "Incassi", livello: 2, giorni: giorni(f.data_scadenza),
      titolo: f.cliente_nome, motivo: "Fattura scaduta · "+formatEuro(f.importo),
      dettaglio: `${f.azienda_nome} · n. ${f.numero_fattura}`, fattura: f, link: "/provvigioni?tab=scadenziario" });
  }
  for (const p of ritardi) {
    azioni.push({ id: "r"+p.id, gruppo: "Vendite", livello: 3, giorni: p.giorni_ritardo,
      titolo: p.cliente_nome, motivo: "Riordino in ritardo", dettaglio: `${p.azienda_nome} · ${p.numero_ordini} ordini`,
      link: "/prepara-visita?cliente="+encodeURIComponent(p.cliente_id) });
  }
  return azioni.sort((a,b) => a.livello-b.livello || b.giorni-a.giorni || a.id.localeCompare(b.id));
}

export function percorso(tappe: string[]) {
  const luoghi = tappe.map(t => t.trim()).filter(Boolean);
  if (!luoghi.length || luoghi.length > 4) return null;
  const query = new URLSearchParams({ api:"1", travelmode:"driving", destination:luoghi.pop()! });
  if (luoghi.length) query.set("waypoints", luoghi.join("|"));
  return "https://www.google.com/maps/dir/?"+query;
}
