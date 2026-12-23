import type { DatiAnalyticsPdf } from "@/lib/reportAnalytics/genera";
import type { ProvvigioneRow } from "@/hooks/useProvvigioniAnalytics";
import type { ControlloProvvigioni } from "@/lib/controlliProvvigioni";
import { TESTI_CONTROLLI } from "@/lib/controlliProvvigioni";
import { variazionePct } from "@/lib/cruscottoAziende";
import type { ColonnaExcel, FoglioExcel, Valore } from "@/lib/excel";

const dataIt = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** Fogli Excel di Analytics: stessi dati del PDF e della pagina, tutte le righe. */
export function fogliAnalytics(d: Omit<DatiAnalyticsPdf, "azienda">): FoglioExcel[] {
  const conf = !!d.confronto;
  const annoPrev = d.confronto?.from.slice(0, 4) ?? "";
  const titolo = [
    `Agenzia Mazzi Group · ${d.perimetro}`,
    `Periodo: ${dataIt(d.periodo.from)} – ${dataIt(d.periodo.to)}${d.confronto ? ` · confronto: ${dataIt(d.confronto.from)} – ${dataIt(d.confronto.to)}` : " · confronto N/D"}`,
    ...d.filtriTesto,
    "Cartoni e pezzi come in Analytics: omaggi inclusi (Statistiche prodotti li mostra a parte).",
  ];
  const t = d.totali;
  const voce = (nome: string, curr: Valore, prev: Valore): Valore[] => [nome, curr, prev, typeof curr === "number" && typeof prev === "number" ? variazionePct(curr, prev) : null];
  const confronto: ColonnaExcel[] = conf ? [{ titolo: `Fatturato ${annoPrev}`, tipo: "euro", totale: true, larghezza: 18 }, { titolo: "Variazione %", tipo: "percento" }] : [];
  const celleConfronto = (curr: number, prev: number | undefined): Valore[] => (conf ? [prev ?? 0, variazionePct(curr, prev ?? 0)] : []);

  /** Righe del periodo più quelle presenti solo nell'anno di confronto. */
  const nonAssegnato = (r: { fatturato: number; ordini: number }, prev: Map<string, number> | undefined) => {
    const resto = d.totaliPrev && prev ? Math.round((d.totaliPrev.fatturato - [...prev.values()].reduce((s, v) => s + v, 0)) * 100) / 100 : 0;
    return Math.abs(r.fatturato) > 0.005 || r.ordini > 0 || Math.abs(resto) > 0.01 ? { ...r, prev: resto } : null;
  };
  const presenti = new Set(d.clienti.map((c) => c.id));
  const soloPrima = [...(d.prev?.clienti ?? new Map<string, number>())].filter(([id, v]) => !presenti.has(id) && v > 0.005);
  const senzaCliente = nonAssegnato(d.senzaCliente, d.prev?.clienti);
  const senzaAzienda = nonAssegnato(d.senzaAzienda, d.prev?.aziende);
  const aziendePresenti = new Set(d.aziende.map((a) => a.id));
  const aziendePrima = [...(d.prev?.aziende ?? new Map<string, number>())].filter(([id, v]) => !aziendePresenti.has(id) && v > 0.005);

  return [
    {
      nome: "Riepilogo", intestazione: titolo,
      colonne: [{ titolo: "Voce", larghezza: 34 }, { titolo: "Fatturato", tipo: "euro", larghezza: 18 }, { titolo: "Confronto", tipo: "euro", larghezza: 18 }, { titolo: "Variazione %", tipo: "percento" }],
      righe: [
        voce("Fatturato", t.fatturato, d.totaliPrev?.fatturato ?? null),
        voce("Ordine medio", t.ordini > 0 ? t.ordineMedio : null, null),
        voce("Utile lordo", t.costiMancanti ? null : t.utileLordo, null),
      ],
    },
    {
      nome: "Quantità", intestazione: titolo,
      colonne: [{ titolo: "Voce", larghezza: 34 }, { titolo: "Quantità", tipo: "intero" }, { titolo: "Confronto", tipo: "intero" }, { titolo: "Variazione %", tipo: "percento" }],
      righe: [voce("Ordini", t.ordini, d.totaliPrev?.ordini ?? null), voce("Cartoni", t.cartoni, null), voce("Pezzi", t.pezzi, null)],
    },
    {
      nome: "Aziende", intestazione: titolo,
      colonne: [{ titolo: "Azienda", larghezza: 38 }, { titolo: "Ordini", tipo: "intero", totale: true }, { titolo: "Cartoni", tipo: "intero", totale: true }, { titolo: "Fatturato", tipo: "euro", totale: true, larghezza: 18 }, ...confronto],
      righe: [
        ...d.aziende.map((a) => [a.nome, a.ordini, a.cartoni, a.fatturato, ...celleConfronto(a.fatturato, d.prev?.aziende.get(a.id))]),
        ...aziendePrima.map(([, prev]) => ["Azienda senza ordini nel periodo", 0, 0, 0, ...celleConfronto(0, prev)]),
        ...(senzaAzienda ? [["Senza azienda", senzaAzienda.ordini, d.senzaAzienda.cartoni, senzaAzienda.fatturato, ...celleConfronto(senzaAzienda.fatturato, senzaAzienda.prev)]] : []),
      ],
    },
    {
      nome: "Clienti", intestazione: titolo,
      colonne: [{ titolo: "Cliente", larghezza: 38 }, { titolo: "Città", larghezza: 22 }, { titolo: "Ordini", tipo: "intero", totale: true }, { titolo: "Cartoni", tipo: "intero", totale: true }, { titolo: "Pezzi", tipo: "intero", totale: true }, { titolo: "Fatturato", tipo: "euro", totale: true, larghezza: 18 }, ...confronto],
      righe: [
        ...d.clienti.map((c) => [c.nome, c.citta, c.ordini, c.cartoni, c.pezzi, c.fatturato, ...celleConfronto(c.fatturato, d.prev?.clienti.get(c.id))]),
        ...soloPrima.map(([id, prev]) => [d.nomiClienti.get(id)?.nome ?? "Cliente non più in anagrafica", d.nomiClienti.get(id)?.citta ?? null, 0, 0, 0, 0, ...celleConfronto(0, prev)]),
        ...(senzaCliente ? [["Senza cliente", null, senzaCliente.ordini, d.senzaCliente.cartoni, null, senzaCliente.fatturato, ...celleConfronto(senzaCliente.fatturato, senzaCliente.prev)]] : []),
      ],
    },
    {
      nome: "Prodotti", intestazione: titolo,
      colonne: [{ titolo: "Prodotto", larghezza: 40 }, { titolo: "Azienda", larghezza: 32 }, { titolo: "Marchio", larghezza: 20 }, { titolo: "Cartoni", tipo: "intero", totale: true }, { titolo: "Pezzi", tipo: "intero", totale: true }, { titolo: "Fatturato", tipo: "euro", totale: true, larghezza: 18 }, ...confronto],
      righe: d.prodotti.map((p) => [p.nome, p.azienda, p.marchio, p.cartoni, p.pezzi, p.fatturato, ...celleConfronto(p.fatturato, d.prev?.prodotti.get(p.id))]),
    },
    {
      nome: "Marchi", intestazione: titolo,
      colonne: [{ titolo: "Marchio", larghezza: 30 }, { titolo: "Azienda", larghezza: 32 }, { titolo: "Pezzi", tipo: "intero", totale: true }, { titolo: "Fatturato", tipo: "euro", totale: true, larghezza: 18 }, ...confronto],
      righe: d.marchi.map((m) => [m.nome, m.azienda, m.pezzi, m.fatturato, ...celleConfronto(m.fatturato, d.prev?.marchi.get(m.id))]),
    },
    ...(d.annoSuAnno ? [{
      nome: "Mesi", intestazione: [...titolo.slice(0, 1), `Anni solari interi: ${d.annoSuAnno.annoCurr} contro ${d.annoSuAnno.annoPrev}`],
      colonne: [{ titolo: "Mese", larghezza: 14 }, { titolo: `Fatturato ${d.annoSuAnno.annoCurr}`, tipo: "euro", totale: true, larghezza: 18 }, { titolo: `Fatturato ${d.annoSuAnno.annoPrev}`, tipo: "euro", totale: true, larghezza: 18 }, { titolo: "Variazione %", tipo: "percento" }, { titolo: `Ordini ${d.annoSuAnno.annoCurr}`, tipo: "intero", totale: true }, { titolo: `Ordini ${d.annoSuAnno.annoPrev}`, tipo: "intero", totale: true }] as ColonnaExcel[],
      righe: d.annoSuAnno.mesi.map((m) => [m.mese, m.curr, m.prev, variazionePct(m.curr, m.prev), m.ordiniCurr, m.ordiniPrev]),
    }] : []),
  ];
}

type RigaExcel = Pick<ProvvigioneRow, "data" | "numero" | "source" | "aziendaId" | "aziendaNome" | "clienteId" | "clienteNome" | "imponibile" | "provvigionePagata" | "trimestrePagamento" | "annoPagamento" | "dataEffettivaPagamento" | "note"> & { stato: string; /** null = percentuale mancante: N/D, non zero. */ provvigioneMaturata: number | null; percentualeProvv: number | null };
const ORIGINE: Record<ProvvigioneRow["source"], string> = { ordine: "Ordine", fattura: "Fattura", movimento: "Movimento", statistica: "Statistica azienda (stima)" };

/** Fogli Excel di Provvigioni: dettaglio, totali per azienda e per cliente, controlli. */
export function fogliProvvigioni(righe: RigaExcel[], controlli: ControlloProvvigioni[], opz: { periodo: string; filtri: string[] }): FoglioExcel[] {
  const titolo = ["Agenzia Mazzi Group · Provvigioni", [opz.periodo, ...opz.filtri].join(" · ")];
  // Si raggruppa per id: due clienti con lo stesso nome restano separati.
  const gruppo = (chiave: (r: RigaExcel) => string, nome: (r: RigaExcel) => string) => {
    const m = new Map<string, [number, number, number, number]>();
    const nomi = new Map<string, string>();
    for (const r of righe) {
      nomi.set(chiave(r), nome(r) || "N/D");
      const g = m.get(chiave(r)) ?? [0, 0, 0, 0];
      m.set(chiave(r), [g[0] + 1, g[1] + r.imponibile, g[2] + (r.provvigioneMaturata ?? 0), g[3] + r.provvigionePagata]);
    }
    return [...m].sort((a, b) => b[1][2] - a[1][2]).map(([k, g]) => [nomi.get(k), ...g, g[2] - g[3]]);
  };
  const colonneGruppo = (nome: string): ColonnaExcel[] => [{ titolo: nome, larghezza: 38 }, { titolo: "Voci", tipo: "intero", totale: true }, { titolo: "Imponibile", tipo: "euro", totale: true }, { titolo: "Maturata", tipo: "euro", totale: true }, { titolo: "Pagata", tipo: "euro", totale: true }, { titolo: "Da incassare", tipo: "euro", totale: true }];
  return [
    {
      nome: "Dettaglio", intestazione: titolo,
      colonne: [{ titolo: "Data", tipo: "data" }, { titolo: "Numero", larghezza: 18 }, { titolo: "Origine", larghezza: 24 }, { titolo: "Azienda", larghezza: 34 }, { titolo: "Cliente", larghezza: 34 }, { titolo: "Imponibile", tipo: "euro", totale: true }, { titolo: "% provvigione", tipo: "percento" }, { titolo: "Maturata", tipo: "euro", totale: true }, { titolo: "Pagata", tipo: "euro", totale: true }, { titolo: "Da incassare", tipo: "euro", totale: true }, { titolo: "Stato", larghezza: 16 }, { titolo: "Trimestre pagamento", larghezza: 18 }, { titolo: "Data effettiva", tipo: "data" }, { titolo: "Note", larghezza: 40 }],
      righe: righe.map((r) => [r.data, r.numero, ORIGINE[r.source], r.aziendaNome, r.clienteNome, r.imponibile, r.percentualeProvv, r.provvigioneMaturata, r.provvigionePagata, r.provvigioneMaturata == null ? null : r.provvigioneMaturata - r.provvigionePagata, r.stato, r.trimestrePagamento ? `Q${r.trimestrePagamento} ${r.annoPagamento ?? ""}`.trim() : "—", r.dataEffettivaPagamento, r.note || "—"]),
    },
    { nome: "Per azienda", intestazione: titolo, colonne: colonneGruppo("Azienda"), righe: gruppo((r) => r.aziendaId ?? r.aziendaNome, (r) => r.aziendaNome) },
    { nome: "Per cliente", intestazione: titolo, colonne: colonneGruppo("Cliente"), righe: gruppo((r) => r.clienteId ?? r.clienteNome, (r) => r.clienteNome) },
    {
      nome: "Controlli", intestazione: [...titolo, "Controlli su periodo e azienda scelti; gli altri filtri della pagina non si applicano."],
      colonne: [{ titolo: "Controllo", larghezza: 80 }, { titolo: "Righe", tipo: "intero" }, { titolo: "Importo", tipo: "euro" }],
      righe: controlli.length ? controlli.map((c) => [`Righe ${TESTI_CONTROLLI[c.id]}`, c.righe, c.importo]) : [["Nessuna anomalia", 0, 0]],
    },
  ];
}
