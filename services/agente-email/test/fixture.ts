// Anagrafiche DIMOSTRATIVE per i test (stesse del CRM di prova su Railway).
import type { Contesto, OrdineCrm } from "../src/tipi.ts";
import type { CrmLettura } from "../src/analisi/piano.ts";

export const TOMMASO = "11111111-1111-4111-8111-111111111111";
export const COLLEGA = "22222222-2222-4222-8222-222222222222";
export const POLARA = "a0000000-0000-4000-8000-0000000000a1";
export const ALTRA = "a0000000-0000-4000-8000-000000000001";
export const MICHELOZZI = "d0000000-0000-4000-8000-0000000000b1";
export const BAR = "d0000000-0000-4000-8000-000000000001";

const p = (id: string, codice: string, nome: string, ppc: number, prezzo: number, formato: string | null = null) => ({
  id, azienda_id: POLARA, nome, codice, formato, pezzi_per_cartone: ppc, prezzo_listino: prezzo, prezzo_vendita: null,
});

export const contesto: Contesto = {
  titolare: TOMMASO,
  owner: TOMMASO,
  aziende: [
    { id: POLARA, nome: "Polara", email: "info@polara.example", partita_iva: "09876543210", alias: ["Polara S.p.A."], contatti: ["ordini@polara.example", "conferme@polara.example"] },
    { id: ALTRA, nome: "Demo Succhi Frutta Srl", email: "info@succhi-demo.example", partita_iva: null, alias: [], contatti: [] },
  ],
  clienti: [
    { id: MICHELOZZI, nome: "Michelozzi", ragione_sociale: "Michelozzi Distribuzione Bevande S.r.l.", partita_iva: "01234567890", email: "ordini@michelozzi.example", pec: null, email_aggiuntive: [], citta: "Prato", alias: [] },
    { id: BAR, nome: "Bar Centrale", ragione_sociale: "Bar Centrale Srl", partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "Firenze", alias: [] },
  ],
  prodotti: [
    p("b0000000-0000-4000-8000-0000000000c1", "POL-ARA275", "Aranciata Rossa 27,5cl vetro", 24, 0.85, "27,5cl"),
    p("b0000000-0000-4000-8000-0000000000c2", "POL-LIM275", "Limonata 27,5cl vetro", 24, 0.85, "27,5cl"),
    p("b0000000-0000-4000-8000-0000000000c3", "POL-CHI275", "Chinotto 27,5cl vetro", 24, 0.85, "27,5cl"),
    p("b0000000-0000-4000-8000-0000000000c4", "POL-GAS1L", "Gassosa 1l PET", 12, 1.1, "1l"),
    p("b0000000-0000-4000-8000-0000000000c5", "POL-ARA1L", "Aranciata Rossa 1l PET", 12, 1.2, "1l"),
  ],
  membri: [
    { user_id: TOMMASO, nome: "Tommaso Salti", email: "tommasosalti@gmail.com" },
    { user_id: COLLEGA, nome: "Collega", email: "collega@amg.example" },
  ],
};

export function crmFinto(ordini: OrdineCrm[] = []): CrmLettura & { ordiniList: OrdineCrm[] } {
  return {
    ordiniList: ordini,
    async ordini(f) {
      return ordini.filter((o) =>
        f.id ? o.id === f.id
        : f.codice ? o.codice === f.codice
        : (!f.azienda || o.azienda_id === f.azienda) && (!f.cliente || o.cliente_id === f.cliente) && (!f.dal || o.data_ordine >= f.dal) && (!f.al || o.data_ordine <= f.al),
      );
    },
    async scadenze() {
      return [];
    },
  };
}

export const CASELLE = ["tommasosalti@gmail.com", "agenziamazzigroup@gmail.com"];
export const PREF = { ora: "09:00", anticipoGiorni: 0 };
