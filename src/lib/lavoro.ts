import type { Canvass } from "@/hooks/useCanvass";
import type { Ordine } from "@/hooks/useOrdini";
import { isCounted, orderRevenue, allocateRevenueByRiga, type RigaLike } from "./metricsEngine";
import { rowPieces, type TotalsRow } from "./orderTotals";
export const add = (d: string, n: number) =>
  new Date(Date.parse(d.slice(0, 10)) + n * 86400000).toISOString().slice(0, 10);
export const days = (a: string, b: string) =>
  Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000);
export function sum<T>(xs: T[], f: (x: T) => number) {
  return xs.reduce((a, x) => a + (Number(f(x)) || 0), 0);
}
export function group<T>(xs: T[], f: (x: T) => string) {
  const map = new Map<string, T[]>();
  for (const x of xs) {
    const k = f(x);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(x);
  }
  return map;
}
export function median(xs: number[]) {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? (s[Math.floor(s.length / 2)] + s[Math.floor((s.length - 1) / 2)]) / 2 : null;
}
export const reale = (o: Pick<Ordine, "note" | "status">) =>
  isCounted(o) && o.note?.trim() !== "Storico 2025 ricostruito";
export function cronologia(os: Ordine[], today: string) {
  return os
    .filter(
      (o) => reale(o) && o.data_ordine && o.data_ordine.slice(0, 10) <= today && o.cliente_id && o.azienda_id,
    )
    .map((o) => ({
      id: o.id,
      c: o.cliente_id!,
      a: o.azienda_id!,
      d: o.data_ordine!.slice(0, 10),
      eur: orderRevenue({ id: o.id, totale: o.totale }),
      o,
    }))
    .sort((a, b) => b.d.localeCompare(a.d));
}
export type Sale = ReturnType<typeof cronologia>[number];
export type Row = RigaLike & TotalsRow & { ordine_id: string; prodotto_id: string };
export function articoli(os: Sale[], rows: Row[]) {
  const map = group(rows, (r) => r.ordine_id);
  return os.flatMap((o) => {
    const righe = map.get(o.id) || [];
    const alloc = allocateRevenueByRiga({
      id: o.id,
      totale: o.eur,
      ordini_righe: righe.map((r) => ({ ...r, prodotti: { pezzi_per_cartone: r.pezzi_per_cartone } })),
    });
    const complete = righe.every((r) => rowPieces(r) != null);
    return [
      ...group(
        righe.map((r, i) => ({ ...r, val: alloc[i] })),
        (r) => r.prodotto_id,
      ),
    ].map(([p, rs]) => {
      const qty = sum(rs, (r) => rowPieces(r) ?? 0),
        eur = sum(rs, (r) => r.val);
      return {
        ...o,
        p,
        eur,
        qty: complete ? qty : null,
        price: complete && qty > 0 && eur > 0 ? eur / qty : null,
        ct: sum(rs, (r) => (r.is_omaggio ? 0 : r.quantita_cartoni)),
        gratis: sum(rs, (r) => (r.is_omaggio ? r.quantita_cartoni : 0)),
        paid: rs.some((r) => !r.is_omaggio && (Number(r.quantita_cartoni) > 0 || Number(r.quantita_pezzi) > 0)),
      };
    });
  });
}
export type Item = ReturnType<typeof articoli>[number];
type Contact = { id: string; c: string; d: string; a?: string | null; p?: string | null };
export function attribuisci<T extends Pick<Sale, "id" | "c" | "d" | "a"> & { p?: string }>(
  visits: Contact[],
  orders: T[],
) {
  const byClient = group(
    visits.slice().sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)),
    (v) => v.c,
  );
  const out = new Map<string, T[]>();
  for (const o of orders) {
    const v = byClient.get(o.c)?.find((v) => v.d <= o.d && (!v.a || o.a === v.a) && (!v.p || v.p === o.p));
    if (!v || days(o.d, v.d) > 30) continue;
    if (!out.has(v.id)) out.set(v.id, []);
    out.get(v.id)!.push(o);
  }
  return out;
}
/** Ordini letti dal portale dell'azienda: lei li ha già, quindi niente email da inviare né conferma da aspettare. */
export const daPortale = (o: Pick<Ordine, "note">) => !!o.note?.startsWith("[Import storico]");
export function consegnaAperta(o: Ordine, today: string) {
  return (
    o.stato_consegna === "problema" ||
    o.stato_consegna === "parziale" ||
    !!(
      o.data_consegna_prevista &&
      o.data_consegna_prevista < today &&
      !o.data_consegna_effettiva &&
      o.stato_consegna !== "consegnata"
    )
  );
}
/**
 * Consegne passate che si possono chiudere insieme. Problemi, parziali e ordini
 * segnati "Parzialmente spedito" restano fuori: vanno guardati uno alla volta.
 */
export function consegneDaChiudere(os: Ordine[], entro: string) {
  const passate = os.filter(
    (o) =>
      reale(o) &&
      o.data_consegna_prevista &&
      o.data_consegna_prevista <= entro &&
      !o.data_consegna_effettiva &&
      ["da_consegnare", "in_consegna"].includes(o.stato_consegna || "da_consegnare"),
  );
  const parziale = (o: Ordine) => /parzialmente spedito/i.test(o.note || "");
  return { pronte: passate.filter((o) => !parziale(o)), daGuardare: passate.filter(parziale) };
}
export function logistica(os: Ordine[]) {
  const tempi = (key: "data_conferma" | "data_consegna_effettiva") => {
    const xs = os.filter(
      (o) =>
        o.data_ordine &&
        o[key] &&
        days(o[key]!, o.data_ordine) >= 0 &&
        (key !== "data_consegna_effettiva" || o.stato_consegna === "consegnata"),
    );
    return xs.length ? sum(xs, (o) => days(o[key]!, o.data_ordine!)) / xs.length : null;
  };
  const delivered = os.filter(
    (o) => o.stato_consegna === "consegnata" && o.data_consegna_prevista && o.data_consegna_effettiva,
  );
  return {
    lead: tempi("data_consegna_effettiva"),
    confirm: tempi("data_conferma"),
    onTime: delivered.filter((o) => o.data_consegna_effettiva! <= o.data_consegna_prevista!).length,
    n: delivered.length,
    partial: os.filter((o) => o.stato_consegna === "parziale").length,
  };
}
export function propostaMail(text: string) {
  const tracking = text.match(
    /\b(?:tracking|lettera di vettura|ldv|spedizione)\s*(?:n[°.º]?|numero|code)?\s*[#:-]?\s*([a-z0-9-]{5,40})\b/i,
  )?.[1];
  const carrier = text.match(
    /\b(BRT|Bartolini|DHL|SDA|GLS|TNT|Fedex|UPS|Fercam|Gls Italy|Poste Italiane)\b/i,
  )?.[1];
  const date = text.match(
    /consegna(?: prevista| stimata)?(?: per)?(?: il)?[\s:]+(\d{1,2})[./-](\d{1,2})[./-](\d{4})/i,
  );
  const iso = date && `${date[3]}-${date[2].padStart(2, "0")}-${date[1].padStart(2, "0")}`;
  return {
    date: iso && Number.isFinite(Date.parse(iso)) && add(iso, 0) === iso ? iso : "",
    info: [
      carrier,
      tracking && /\d/.test(tracking) ? `Tracking ${tracking}` : null,
      /\bgiacenza\b/i.test(text) ? "Verificare giacenza" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
export function confronto(xs: Item[], start: string, end: string, oggi: string) {
  if (start > oggi || end < start) return null;
  const fine = end < oggi ? end : oggi,
    n = days(fine, start) + 1;
  const periodo = (da: string, a: string) => {
    const rows = xs.filter((x) => x.d >= da && x.d <= a);
    return {
      da,
      a,
      eur: sum(rows, (r) => r.eur),
      ct: sum(rows, (r) => r.ct),
      gratis: sum(rows, (r) => r.gratis),
      buyers: new Set(rows.filter((r) => r.paid).map((r) => r.c)),
    };
  };
  const durante = periodo(start, fine),
    prima = periodo(add(start, -n), add(start, -1));
  const dopo = oggi > end ? periodo(add(end, 1), add(end, n) < oggi ? add(end, n) : oggi) : null;
  const old = new Set(xs.filter((x) => x.paid && x.d < start).map((x) => x.c));
  const y = new Date(start);
  y.setUTCFullYear(y.getUTCFullYear() - 1);
  const prev = y.toISOString().slice(0, 10);
  return {
    durante,
    prima,
    dopo,
    anno: periodo(prev, add(prev, n - 1)),
    nuovi: [...durante.buyers].filter((c) => !old.has(c)).length,
    repeat: dopo ? [...durante.buyers].filter((c) => dopo.buyers.has(c)).length : null,
  };
}
export function fascia(fine: string, oggi: string) {
  const n = days(fine, oggi);
  return n >= 0 ? [15, 30, 60, 90].find((x) => n <= x) : undefined;
}
export const periodi = (x: Canvass) => (x.canvass_periodi?.length ? x.canvass_periodi : [x]);
export const destinatario = (x: Canvass, c: string) =>
  x.tutti_clienti || x.canvass_clienti?.some((t) => t.cliente_id === c);
