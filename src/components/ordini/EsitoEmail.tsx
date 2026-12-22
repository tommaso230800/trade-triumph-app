import { Check, LoaderCircle, MailWarning, ShieldQuestion, Send } from "lucide-react";
import { ConfermaCreazione } from "@/components/ui/ConfermaCreazione";
import type { EsitoInvio, FaseInvio } from "@/lib/invioOrdine";
import { oraInvio } from "@/lib/statiEmail";

function Tappe({ fase }: { fase: FaseInvio }) {
  // Il PDF è già stato prodotto per aprire il compositore. Il server segnala
  // la registrazione soltanto dopo aver ottenuto l'identificativo da Gmail.
  const passo = fase === "pdf" ? 0 : fase === "gmail" ? 1 : 2;
  return <ol aria-live="polite" className="mx-auto mt-8 grid max-w-sm gap-2 text-left">
    {["PDF pronto", "Consegna a Gmail", "Registrazione"].map((nome, i) => {
      const fatto = i === 0 || passo > i;
      const attivo = i === passo && !fatto;
      return <li key={nome} className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3.5 font-semibold">
        {fatto ? <Check aria-label="Completata" className="size-6 text-emerald-300" /> :
          attivo ? <LoaderCircle aria-label="In corso" className="size-6 motion-safe:animate-spin" /> :
          <span aria-label="In attesa" className="size-6 rounded-full border-2 border-white/40" />}
        {nome}
      </li>;
    })}
  </ol>;
}

type Props = {
  esito: EsitoInvio | null; fase: FaseInvio; chiudi: () => void;
  riprova: () => void; modifica: () => void; verifica: () => void; controllo: boolean;
};

export function EsitoEmail({ esito, fase, chiudi, riprova, modifica, verifica, controllo }: Props) {
  if (!esito) return <ConfermaCreazione titolo="Invio in corso"
    icona={<Send className="size-16" />} tono="invio" bloccaChiusura
    descrizione={fase === "pdf" ? "Controllo dell’ordine e dell’allegato" : fase === "gmail" ? "In attesa di Gmail" : "Accettata da Gmail. Salvataggio dello storico in corso."}
    chiudi={chiudi} azioni={null} extra={<Tappe fase={fase} />} />;
  if (esito.tipo === "inviata") {
    const { invio } = esito;
    return <ConfermaCreazione titolo="Email inviata" descrizione={<>Accettata da Gmail · {oraInvio(invio.sent_at)}
      <span className="mt-4 block font-semibold text-white">A · {invio.to_addresses?.join(", ") || "N/D"}</span>
      {!!invio.cc_addresses?.length && <span className="block">CC · {invio.cc_addresses.join(", ")}</span>}</>}
      azioni={null} chiudi={chiudi} />;
  }
  if (esito.tipo === "respinta") return <ConfermaCreazione titolo="Email non inviata" tono="errore"
    icona={<MailWarning className="size-20" />} descrizione={esito.messaggio} chiudi={chiudi}
    azioni={<><button type="button" onClick={riprova}>Riprova</button>
      <button type="button" onClick={modifica}>Modifica email</button></>} />;
  return <ConfermaCreazione titolo="Da verificare" tono="incerto"
    icona={<ShieldQuestion className="size-20" />} chiudi={chiudi}
    descrizione={<>{esito.messaggio}<span className="mt-3 block font-semibold">Nessun reinvio automatico.</span></>}
    azioni={<button type="button" disabled={controllo} onClick={verifica}>{controllo ? "Controllo…" : "Controlla lo storico"}</button>} />;
}
