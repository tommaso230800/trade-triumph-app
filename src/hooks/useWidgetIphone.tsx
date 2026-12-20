import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { usePromemoria } from "@/hooks/usePromemoria";
import { ascoltaLinkWidget, componiDatiWidget, pubblicaWidget, svuotaWidget, widgetDisponibile } from "@/lib/widgetIphone";

/**
 * Dashboard → widget iPhone. Riceve gli stessi numeri già mostrati in
 * Dashboard (periodo "Mese") e li passa al widget solo quando sono definitivi
 * (non quelli attenuati del periodo precedente). Sul web non fa nulla.
 */
export function useWidgetIphone(input: {
  pronto: boolean;
  fatturatoMese: number;
  fatturatoAnnoScorso: number | null;
  variazionePct: number | null;
  ordini: Array<{ status?: string | null }> | undefined;
}) {
  const { data: promemoria, isSuccess: promemoriaPronti } = usePromemoria();
  const { pronto, fatturatoMese, fatturatoAnnoScorso, variazionePct, ordini } = input;
  useEffect(() => {
    if (!widgetDisponibile() || !pronto || !ordini || !promemoriaPronti) return;
    void pubblicaWidget(
      componiDatiWidget({ fatturatoMese, fatturatoAnnoScorso, variazionePct, ordini, promemoria: promemoria ?? [], oggi: new Date() }),
    );
  }, [pronto, fatturatoMese, fatturatoAnnoScorso, variazionePct, ordini, promemoria, promemoriaPronti]);
}

/**
 * Montato una volta sotto il router: apre le pagine richieste dai pulsanti del
 * widget e svuota il widget quando si esce dall'account.
 */
export function WidgetIphoneCollegamento() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  useEffect(() => {
    let stacca = () => {};
    let attivo = true;
    void ascoltaLinkWidget((p) => navigate(p)).then((f) => (attivo ? (stacca = f) : f()));
    return () => {
      attivo = false;
      stacca();
    };
  }, [navigate]);
  useEffect(() => {
    if (!loading && !user) void svuotaWidget();
  }, [user, loading]);
  return null;
}
