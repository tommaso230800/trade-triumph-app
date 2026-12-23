/**
 * Possibili prodotti duplicati della stessa azienda. Solo segnalazione:
 * niente viene unito o cancellato in automatico. Per ogni gruppo si elencano
 * i campi che differiscono, così l'agente decide se unire (Unifica prodotti).
 */
export type ProdottoConfronto = {
  id: string;
  azienda_id: string;
  nome: string;
  codice: string | null;
  prezzo_listino: number | null;
  pezzi_per_cartone: number | null;
  formato: string | null;
  brand_id: string | null;
  deleted_at?: string | null;
};

export type GruppoDuplicati = {
  chiave: string;
  motivo: "stesso_codice" | "stesso_nome";
  prodotti: ProdottoConfronto[];
  differenze: { campo: "codice" | "prezzo" | "pezzi per cartone" | "formato" | "marchio" | "nome"; valori: string[] }[];
};

/** Nome normalizzato: minuscolo, senza accenti, punteggiatura e spazi doppi. */
export function normalizzaNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d)[,.](\d)/g, "$1.$2")
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const testo = (v: unknown) => (v == null || v === "" ? "N/D" : String(v));

function differenze(ps: ProdottoConfronto[]): GruppoDuplicati["differenze"] {
  const campi: [GruppoDuplicati["differenze"][number]["campo"], (p: ProdottoConfronto) => string][] = [
    ["nome", (p) => p.nome.trim()],
    ["codice", (p) => testo(p.codice?.trim())],
    ["prezzo", (p) => (p.prezzo_listino == null ? "N/D" : p.prezzo_listino.toFixed(2).replace(".", ",") + " €")],
    ["pezzi per cartone", (p) => testo(p.pezzi_per_cartone)],
    ["formato", (p) => testo(p.formato?.trim())],
    ["marchio", (p) => testo(p.brand_id)],
  ];
  return campi
    .map(([campo, f]) => ({ campo, valori: [...new Set(ps.map(f))] }))
    .filter((d) => d.valori.length > 1);
}

export function trovaDuplicatiProdotti(prodotti: ProdottoConfronto[]): GruppoDuplicati[] {
  const attivi = prodotti.filter((p) => !p.deleted_at);
  const gruppi: GruppoDuplicati[] = [];
  const giaInGruppo = new Set<string>();
  const raggruppa = (motivo: GruppoDuplicati["motivo"], chiaveDi: (p: ProdottoConfronto) => string | null) => {
    const m = new Map<string, ProdottoConfronto[]>();
    for (const p of attivi) {
      const k = chiaveDi(p);
      if (!k) continue;
      const key = `${p.azienda_id}|${k}`;
      m.set(key, [...(m.get(key) ?? []), p]);
    }
    for (const [chiave, ps] of m) {
      if (ps.length < 2) continue;
      // Un gruppo già segnalato per codice non si ripete per nome.
      if (ps.every((p) => giaInGruppo.has(p.id))) continue;
      ps.forEach((p) => giaInGruppo.add(p.id));
      gruppi.push({ chiave, motivo, prodotti: ps, differenze: differenze(ps) });
    }
  };
  raggruppa("stesso_codice", (p) => p.codice?.trim().toUpperCase() || null);
  raggruppa("stesso_nome", (p) => normalizzaNome(p.nome) || null);
  return gruppi;
}
