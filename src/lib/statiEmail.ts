export const etichetteEmail = {
  daInviare: "Da inviare",
  inviata: "Inviata",
  respinta: "Non consegnata",
  incerta: "Da verificare",
  confermata: "Confermata dall’azienda",
} as const;
export type StatoEmail = keyof typeof etichetteEmail;
export type FiltroEmail = StatoEmail | "tutte";
export type RiepilogoEmail = { id?: string | null; status: string | null; confermata: boolean; respinta: boolean };
export type Tentativo = {
  id: string; status: string; sent_at?: string | null; error_message?: string | null;
  failed_recipients?: string[]; to_addresses?: string[]; cc_addresses?: string[];
};

// La conferma è un documento abbinato, indipendente dal flag di verifica manuale.
// Un rifiuto (anche solo in CC) resta segnalato anche per un ordine confermato.
export function statoEmail(r?: RiepilogoEmail): StatoEmail | undefined {
  if (!r) return undefined;
  if (r.confermata) return "confermata";
  if (r.respinta || r.status === "error") return "respinta";
  if (r.status === "sent") return "inviata";
  return r.status === null ? "daInviare" : "incerta";
}

export function mancataConsegna(r?: RiepilogoEmail) {
  return !!r?.respinta || r?.status === "error";
}

export function statoTentativo(r: Tentativo): StatoEmail {
  return statoEmail({ status: r.status, confermata: false, respinta: !!r.failed_recipients?.length }) ?? "incerta";
}

export function oraInvio(iso?: string | null) {
  return iso && Number.isFinite(Date.parse(iso)) ? new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short",
  }).format(new Date(iso)) : "N/D";
}
