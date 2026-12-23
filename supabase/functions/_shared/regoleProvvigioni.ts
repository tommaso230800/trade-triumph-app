// Provvigione lorda di un ordine: UNA regola per la pagina Provvigioni
// (useFiscalCommissions) e per l'assistente. null = dato mancante (N/D).
type OrdineProvv = {
  totale?: unknown;
  fiscal_data?: { gross?: number | null } | null;
  provvigione_riconosciuta?: number | string | null;
  provvigione_prevista?: number | string | null;
  condizione_applicata_id?: string | null;
};
type AziendaProvv = { provvigione_percentuale?: number | string | null } | null | undefined;

export function lordoOrdine(r: OrdineProvv, azienda: AziendaProvv): number | string | null {
  return (
    r.fiscal_data?.gross ??
    r.provvigione_riconosciuta ??
    (r.condizione_applicata_id && r.provvigione_prevista != null
      ? r.provvigione_prevista
      : azienda?.provvigione_percentuale != null
        ? (Number(r.totale) * Number(azienda.provvigione_percentuale)) / 100
        : null)
  );
}

/** Provvigione prevista su una voce da statistica azienda. */
export function lordoVoce(totale: number, azienda: AziendaProvv): number | null {
  const pct = azienda?.provvigione_percentuale != null ? Number(azienda.provvigione_percentuale) : null;
  return pct != null ? Math.round(totale * pct) / 100 : null;
}
