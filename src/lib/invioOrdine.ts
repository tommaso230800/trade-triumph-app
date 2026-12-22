import { statoTentativo, type Tentativo } from "./statiEmail";

export type FaseInvio = "pdf" | "gmail" | "registrazione";
export type RispostaInvio = { send?: Tentativo; nonInviata?: boolean; error?: string };
export type EsitoInvio = { tipo: "inviata"; invio: Tentativo } | { tipo: "respinta" | "incerta"; messaggio: string };
export const verificaGmail = "Controlla la Posta inviata di Gmail prima di fare un altro tentativo.";

export function esitoInvio(id: string, risposta?: RispostaInvio): EsitoInvio {
  const r = risposta?.send;
  if (r?.id === id) {
    if (statoTentativo(r) === "inviata") return { tipo: "inviata", invio: r };
    if (r.status === "error") return { tipo: "respinta", messaggio: r.error_message || risposta?.error || "Gmail ha rifiutato l’invio." };
    if (r.failed_recipients?.length) return { tipo: "incerta", messaggio: "Rifiuto per " + r.failed_recipients.join(", ") + ". Controlla gli altri destinatari prima di riprovare." };
    return { tipo: "incerta", messaggio: risposta?.error || r.error_message || verificaGmail };
  }
  if (!r && risposta?.nonInviata === true) return { tipo: "respinta", messaggio: risposta.error || "Invio bloccato prima della consegna a Gmail." };
  return { tipo: "incerta", messaggio: verificaGmail };
}

// Il confine di un pacchetto di rete può cadere anche in mezzo a una lettera UTF-8.
export async function leggiAvanzamento(response: Response, avanza: (fase: FaseInvio) => void): Promise<RispostaInvio> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error(verificaGmail);
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new Error(verificaGmail);
      buffer += decoder.decode(value, { stream: true });
      const righe = buffer.split("\n");
      buffer = righe.pop() ?? "";
      for (const riga of righe) {
        if (!riga.startsWith("data: ")) continue;
        const evento = JSON.parse(riga.slice(6));
        if (evento.fase === "gmail" || evento.fase === "registrazione") avanza(evento.fase);
        if (evento.esito) return evento.esito;
      }
    }
  } finally { reader.releaseLock(); }
}
