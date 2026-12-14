/**
 * Sintesi commerciale automatica: frasi costruite SOLO con i numeri del
 * modello (nessuna stima, nessun potenziale inventato). Se un dato manca, la
 * frase non viene scritta.
 */

import { formatEuro, formatNumber } from "@/lib/format";
import { plurale, variazione, type Misure, type Modello, type RigaCliente, type RigaProdotto } from "./calcolo";

const eur = (v: number) => formatEuro(v);
const pct = (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v, 1)}%`;
const segno = (v: number) => `${v >= 0 ? "+" : "-"}${formatEuro(Math.abs(v))}`;

export function valoreMedioOrdine(m: Misure): number | null {
  return m.ordini > 0 ? m.valore / m.ordini : null;
}

function elenco<T>(voci: T[], f: (v: T) => string): string {
  const s = voci.map(f);
  return s.length <= 1 ? s.join("") : `${s.slice(0, -1).join(", ")} e ${s[s.length - 1]}`;
}

export function frasiSintesi(m: Modello, etichettaPrev: string): string[] {
  const out: string[] = [];
  const { curr, prev } = m.totale;
  const v = variazione(curr.valore, prev.valore, m.confronto);
  if (v.tipo === "pct") out.push(`Valore ordini ${eur(curr.valore)}: ${pct(v.pct)} rispetto allo stesso periodo ${etichettaPrev} (${segno(v.diff)}).`);
  else if (v.tipo === "nuovo") out.push(`Valore ordini ${eur(curr.valore)}: nel periodo di confronto non risultano vendite di questa selezione.`);
  else if (v.tipo === "perso") out.push(`Nessun valore ordini nel periodo, contro ${eur(prev.valore)} nello stesso periodo ${etichettaPrev}.`);
  else out.push(`Valore ordini ${eur(curr.valore)} in ${plurale(curr.ordini, "ordine", "ordini")}.`);

  if (m.confronto && (curr.cartoni > 0 || prev.cartoni > 0)) {
    const vc = variazione(curr.cartoni, prev.cartoni, true);
    out.push(`Cartoni venduti ${formatNumber(curr.cartoni)}${vc.tipo === "pct" ? ` (${pct(vc.pct)})` : ""}, pezzi ${formatNumber(curr.pezzi)}.`);
  }

  if (m.confronto) {
    const diff = (c: RigaCliente | RigaProdotto) => c.curr.valore - c.prev.valore;
    const su = m.clienti.filter((c) => diff(c) > 0.005).sort((a, b) => diff(b) - diff(a)).slice(0, 3);
    const giu = m.clienti.filter((c) => diff(c) < -0.005).sort((a, b) => diff(a) - diff(b)).slice(0, 3);
    if (su.length) out.push(`La crescita viene soprattutto da ${elenco(su, (c) => `${c.nome} (${segno(diff(c))})`)}.`);
    if (giu.length) out.push(`I cali maggiori sono di ${elenco(giu, (c) => `${c.nome} (${segno(diff(c))})`)}.`);
    const psu = m.prodotti.filter((p) => diff(p) > 0.005).sort((a, b) => diff(b) - diff(a)).slice(0, 3);
    const pgiu = m.prodotti.filter((p) => diff(p) < -0.005).sort((a, b) => diff(a) - diff(b)).slice(0, 3);
    if (psu.length) out.push(`Prodotti in maggiore crescita: ${elenco(psu, (p) => `${p.nome} (${segno(diff(p))})`)}.`);
    if (pgiu.length) out.push(`Prodotti in maggiore calo: ${elenco(pgiu, (p) => `${p.nome} (${segno(diff(p))})`)}.`);
  }

  const k = m.conteggiClienti;
  if (k.attivi > 0) {
    const parti = [`${plurale(k.attivi, "cliente attivo", "clienti attivi")}${m.confronto ? ` (${formatNumber(k.attiviPrev)} nel periodo ${etichettaPrev})` : ""}`];
    if (k.nuovo) parti.push(plurale(k.nuovo, "nuovo", "nuovi"));
    if (m.confronto && k.riattivato) parti.push(plurale(k.riattivato, "riattivato", "riattivati"));
    out.push(`${parti.join(", ")}.`);
  }
  if (m.confronto && k.perso > 0) {
    const persi = m.clienti.filter((c) => c.stato === "perso");
    const valore = persi.reduce((s, c) => s + c.prev.valore, 0);
    out.push(k.perso === 1 ? `1 cliente non ha riordinato: nel periodo ${etichettaPrev} valeva ${eur(valore)}.` : `${formatNumber(k.perso)} clienti non hanno riordinato: nel periodo ${etichettaPrev} valevano ${eur(valore)}.`);
  }
  if (curr.valore > 0 && m.clienti.length >= 5) {
    out.push(`I primi 5 clienti valgono il ${formatNumber(m.quote.top5, 1)}% del valore ordini; l'80% del valore viene da ${formatNumber(m.quote.clientiPer80)} clienti.`);
  }
  const refCurr = m.prodotti.filter((p) => p.curr.valore > 0 || p.curr.cartoni > 0 || p.curr.sfusi > 0).length;
  const refPrev = m.prodotti.filter((p) => p.prev.valore > 0 || p.prev.cartoni > 0 || p.prev.sfusi > 0).length;
  if (refCurr > 0) {
    const attivi = m.clienti.filter((c) => c.curr.ordini > 0);
    const medie = attivi.length ? attivi.reduce((s, c) => s + c.referenzeCurr, 0) / attivi.length : 0;
    out.push(`Referenze vendute ${formatNumber(refCurr)}${m.confronto ? ` (${formatNumber(refPrev)} nel periodo ${etichettaPrev})` : ""}; in media ${formatNumber(medie, 1)} referenze per cliente attivo.`);
  }
  return out;
}
