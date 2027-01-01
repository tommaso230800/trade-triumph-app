/** Tipi del registro di campioni, materiali, resi e reclami: sono l'inizio del titolo della nota ("Campione · …"). */
export const TIPI_MATERIALE = ["Campione", "Espositore", "Materiale"];
export const TIPI_RESO = ["Reso", "Reclamo"];
const inizia = (titolo: string, tipi: string[]) => tipi.some((t) => titolo.startsWith(t + " · "));
export const eMateriale = (titolo: string) => inizia(titolo, TIPI_MATERIALE);
export const eResoOReclamo = (titolo: string) => inizia(titolo, TIPI_RESO);
/** Note con una data di ricontatto da rispettare. */
export const eRicontatto = (titolo: string) => eMateriale(titolo) || eResoOReclamo(titolo);
