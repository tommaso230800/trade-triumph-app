import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatEuro } from "@/lib/format";
import { ConfermaCreazione } from "@/components/ui/ConfermaCreazione";
import { ProformaDialog, type ProformaData } from "./ProformaDialog";

export type OrdineCreato = {
  proforma: ProformaData & { ordine_id: string };
  cliente?: string;
  azienda?: string;
  codice: string | null;
  totale: number | null;
};

// Lo stato appartiene alla pagina. La chat smonta il modulo appena salvato.
export function useConfermaOrdine() {
  const [ordine, mostraConferma] = useState<OrdineCreato | null>(null);
  const [email, setEmail] = useState(false);
  const navigate = useNavigate();
  const chiudi = () => {
    setEmail(false);
    mostraConferma(null);
  };
  const confermaOrdine = !ordine ? null : email ? (
    <ProformaDialog open preparaInvio data={ordine.proforma} onOpenChange={open => { if (!open) chiudi(); }} />
  ) : (
    <ConfermaCreazione
      titolo="Ordine creato"
      descrizione={`${ordine.cliente?.trim() || "N/D"} · ${ordine.azienda?.trim() || "N/D"}`}
      codice={ordine.codice?.trim() || "N/D"}
      totale={formatEuro(ordine.totale)}
      chiudi={chiudi}
      azioni={<>
        <button type="button" onClick={() => setEmail(true)}>Invia all’azienda</button>
        <button type="button" onClick={() => {
          chiudi();
          navigate(`/ordini?ordine=${encodeURIComponent(ordine.proforma.ordine_id)}`);
        }}>Vedi ordine</button>
      </>}
    />
  );
  return { mostraConferma, confermaOrdine };
}
