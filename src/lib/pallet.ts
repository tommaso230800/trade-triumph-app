/**
 * Conteggi del pallet per una configurazione (cartoni per strato × strati).
 * Solo cartoni interi: i pezzi sfusi non entrano nel calcolo.
 * Nessuna somma tra prodotti con configurazioni diverse: ogni prodotto ha i suoi pallet.
 */
export type ConfigPallet = { cartoniPerStrato?: number | null; strati?: number | null };

export type StratoPallet = { venduti: number; omaggio: number; vuoti: number };

export type DettaglioPallet = {
  cartoni: number;
  venduti: number;
  omaggio: number;
  stratiPieni: number;
  /** Cartoni nello strato iniziato ma non completo (0 = nessuno strato parziale). */
  cartoniStratoParziale: number;
  /** Solo gli strati che contengono almeno un cartone, dal basso. */
  strati: StratoPallet[];
};

export type RisultatoPallet =
  | { stato: "configurazione_mancante" }
  | { stato: "quantita_mancante"; perPallet: number }
  | {
      stato: "ok";
      perPallet: number;
      cartoni: number;
      palletCompleti: number;
      palletTotali: number;
      /** Cartoni mancanti a chiudere lo strato iniziato (0 se nessuno è iniziato). */
      mancantiStrato: number;
      /** Cartoni mancanti a chiudere il pallet iniziato (0 se tutti i pallet sono completi). */
      mancantiPallet: number;
    };

const intero = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
};

/** 1 × 1 è il valore predefinito della scheda prodotto: non descrive un pallet reale. */
export function configurazioneAttendibile(c: ConfigPallet): boolean {
  const cps = Number(c.cartoniPerStrato);
  const s = Number(c.strati);
  return Number.isInteger(cps) && Number.isInteger(s) && cps >= 1 && s >= 1 && cps * s > 1;
}

export function calcolaPallet(cartoniVenduti: number, cartoniOmaggio: number, c: ConfigPallet): RisultatoPallet {
  if (!configurazioneAttendibile(c)) return { stato: "configurazione_mancante" };
  const cps = Number(c.cartoniPerStrato);
  const perPallet = cps * Number(c.strati);
  const cartoni = intero(cartoniVenduti) + intero(cartoniOmaggio);
  if (cartoni === 0) return { stato: "quantita_mancante", perPallet };
  const palletCompleti = Math.floor(cartoni / perPallet);
  const residuo = cartoni % perPallet;
  const nelloStrato = residuo % cps;
  return {
    stato: "ok",
    perPallet,
    cartoni,
    palletCompleti,
    palletTotali: palletCompleti + (residuo > 0 ? 1 : 0),
    mancantiStrato: nelloStrato > 0 ? cps - nelloStrato : 0,
    mancantiPallet: residuo > 0 ? perPallet - residuo : 0,
  };
}

/** Contenuto di un pallet (indice da 0). I cartoni venduti si caricano prima degli omaggi. */
export function dettaglioPallet(indice: number, cartoniVenduti: number, cartoniOmaggio: number, c: ConfigPallet): DettaglioPallet | null {
  if (!configurazioneAttendibile(c)) return null;
  const cps = Number(c.cartoniPerStrato);
  const perPallet = cps * Number(c.strati);
  const v = intero(cartoniVenduti);
  const tot = v + intero(cartoniOmaggio);
  const inizio = Math.max(0, Math.floor(indice)) * perPallet;
  const cartoni = Math.max(0, Math.min(perPallet, tot - inizio));
  if (cartoni === 0) return null;
  const venduti = Math.max(0, Math.min(cartoni, v - inizio));
  const strati: StratoPallet[] = [];
  for (let fatti = 0; fatti < cartoni; fatti += cps) {
    const qui = Math.min(cps, cartoni - fatti);
    const vendutiQui = Math.max(0, Math.min(qui, venduti - fatti));
    strati.push({ venduti: vendutiQui, omaggio: qui - vendutiQui, vuoti: cps - qui });
  }
  return {
    cartoni,
    venduti,
    omaggio: cartoni - venduti,
    stratiPieni: Math.floor(cartoni / cps),
    cartoniStratoParziale: cartoni % cps,
    strati,
  };
}

/** Cartoni venduti e in omaggio dello stesso prodotto dentro l'ordine. */
export function cartoniProdotto(
  righe: { prodotto_id: string; quantita_cartoni: number; is_omaggio?: boolean | null }[],
  prodottoId: string,
): { venduti: number; omaggio: number } {
  let venduti = 0;
  let omaggio = 0;
  for (const r of righe) {
    if (r.prodotto_id !== prodottoId) continue;
    if (r.is_omaggio) omaggio += intero(r.quantita_cartoni);
    else venduti += intero(r.quantita_cartoni);
  }
  return { venduti, omaggio };
}
