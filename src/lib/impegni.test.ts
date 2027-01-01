import { describe, expect, it } from "vitest";
import { descrizioneImpegno, idRicontatto, nomeBreve, nomiMembri, notaImpegno, oraRicontatto, personeImpegno, riguarda } from "./impegni";

describe("di chi è un impegno", () => {
  it("scrive e rilegge le persone senza perdere la nota", () => {
    const d = descrizioneImpegno(["Tommaso", "Andrea"], "Portare il listino\nseconda riga");
    expect(personeImpegno(d)).toEqual(["Tommaso", "Andrea"]);
    expect(notaImpegno(d)).toBe("Portare il listino\nseconda riga");
    expect(descrizioneImpegno([], " ")).toBeNull();
    expect(notaImpegno(descrizioneImpegno(["Andrea"]))).toBe("");
  });
  it("senza nomi vale per tutti, con i nomi solo per loro", () => {
    expect(riguarda(null, "Tommaso")).toBe(true);
    expect(riguarda("Da confermare: passare il pomeriggio", "Tommaso")).toBe(true);
    expect(riguarda("Impegno di: Andrea", "Tommaso")).toBe(false);
    expect(riguarda("Impegno di: Andrea, TOMMASO\nnota", "Tommaso")).toBe(true);
    expect(riguarda("Impegno di: Andrea", null)).toBe(true);
  });
  it("nome breve da nome completo o username", () => {
    expect(nomeBreve({ full_name: "Mario Rossi", username: "mrossi" })).toBe("Mario");
    expect(nomeBreve({ full_name: " ", username: "mario" })).toBe("mario");
  });
  it("due colleghi con lo stesso nome si distinguono col cognome", () => {
    const m = (user_id: string, full_name: string) => ({ user_id, full_name, username: user_id });
    expect([...nomiMembri([m("1", "Mario Rossi"), m("2", "Luca Bianchi")]).values()]).toEqual(["Mario", "Luca"]);
    expect([...nomiMembri([m("1", "Mario Rossi"), m("2", "Mario Bianchi")]).values()]).toEqual(["Mario Rossi", "Mario Bianchi"]);
  });
  it("un ricontatto per oggi non nasce già scaduto", () => {
    expect(oraRicontatto("2027-01-08", "2027-01-02", "15:30")).toBe("09:00");
    expect(oraRicontatto("2027-01-02", "2027-01-02", "08:10")).toBe("09:00");
    expect(oraRicontatto("2027-01-02", "2027-01-02", "15:30")).toBe("18:00");
    expect(oraRicontatto("2027-01-02", "2027-01-02", "19:00")).toBe("09:00");
  });
  it("un solo promemoria per scheda e persona", () => {
    const nota = "0f0f0f0f-0000-4000-8000-000000000001", io = "11111111-1111-4111-8111-111111111111", lui = "22222222-2222-4222-8222-222222222222";
    expect(idRicontatto(nota, io)).toBe(idRicontatto(nota, io));
    expect(idRicontatto(nota, io)).not.toBe(idRicontatto(nota, lui));
    expect(idRicontatto(nota, io)).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  });
});
