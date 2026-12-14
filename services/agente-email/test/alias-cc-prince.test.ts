// Caso obbligatorio "Documenti da email": una conferma di CC per il cliente Prince.
// Nelle email i nomi arrivano come "C&C Wine" e "PRINZ": vanno riconosciuti solo
// tramite gli alias verificati, senza confonderli con altre anagrafiche.
import { describe, expect, it } from "vitest";
import { trovaGrossisti, trovaMandanti, unico } from "../src/analisi/ruoli.ts";
import type { Contesto } from "../src/tipi.ts";
import { contesto } from "./fixture.ts";

const CC = "99999999-0000-4000-8000-0000000c0c01";
const PRINCE = "99999999-0000-4000-8000-0000000f0f01";

const conAlias: Contesto = {
  ...contesto,
  aziende: [...contesto.aziende, { id: CC, nome: "CC", email: null, partita_iva: null, alias: ["C&C Wine"], contatti: [] }],
  clienti: [
    ...contesto.clienti,
    { id: PRINCE, nome: "Prince", ragione_sociale: null, partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "Viareggio", alias: [{ nome: "PRINZ", azienda_id: null, codice: null, partita_iva: null }] },
  ],
} as Contesto;

const indizi = (testo: string) => ({ mittenteEmail: "noreply@spedizioni.example", testi: [testo], documento: testo });

describe("alias verificati CC / Prince", () => {
  it("“C&C Wine” nel documento → mandante CC", () => {
    const m = unico(trovaMandanti(conAlias, indizi("CONFERMA D'ORDINE n. 771 - C&C Wine S.r.l.\nDestinatario: PRINZ")));
    expect(m?.voce.id).toBe(CC);
  });

  it("“PRINZ” nel documento → cliente Prince", () => {
    const g = unico(trovaGrossisti(conAlias, indizi("CONFERMA D'ORDINE n. 771 - C&C Wine S.r.l.\nDestinatario: PRINZ, Viareggio"), CC));
    expect(g?.voce.id).toBe(PRINCE);
  });

  it("senza alias i nomi non bastano: nessuna attribuzione inventata", () => {
    const senza = { ...conAlias, aziende: conAlias.aziende.map((a) => (a.id === CC ? { ...a, alias: [] } : a)), clienti: conAlias.clienti.map((c) => (c.id === PRINCE ? { ...c, alias: [] } : c)) } as Contesto;
    expect(unico(trovaMandanti(senza, indizi("C&C Wine S.r.l.")))?.voce.id).not.toBe(CC);
    expect(unico(trovaGrossisti(senza, indizi("Destinatario: PRINZ"), CC))?.voce.id).not.toBe(PRINCE);
  });
});
