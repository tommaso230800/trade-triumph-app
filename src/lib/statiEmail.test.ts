import { describe, expect, it } from "vitest";
import { statoEmail, mancataConsegna, oraInvio } from "./statiEmail";
import { esitoInvio, leggiAvanzamento } from "./invioOrdine";
import { conAvanzamento } from "../../supabase/functions/send-order-email/progress";
import { rifiutiOrdine } from "../../services/agente-email/src/analisi/rifiuto";

describe("Stati di invio", () => {
  it.each([
    [null, "daInviare"], ["sent", "inviata"], ["error", "respinta"],
    ["sending", "incerta"], ["altro", "incerta"],
  ])("interpreta %s", (status, esito) => {
    expect(statoEmail({ status, confermata: false, respinta: false })).toBe(esito);
  });
  it("non scambia dati indisponibili per assenza di invii", () => {
    expect(statoEmail()).toBeUndefined();
    expect(oraInvio(null)).toBe("N/D");
  });
  it("distingue il rifiuto dalla conferma e segnala anche i rifiuti parziali", () => {
    const row = { status: "sent", confermata: false, respinta: true };
    expect(statoEmail(row)).toBe("respinta");
    row.confermata = true;
    expect(statoEmail(row)).toBe("confermata");
    expect(mancataConsegna(row)).toBe(true);
    row.confermata = false;
    row.respinta = false;
    expect(statoEmail(row)).toBe("inviata");
  });
  it("richiede l'esito dello stesso tentativo e non autorizza nuovi invii se manca la risposta", () => {
    const send = { id: "x", status: "sent" };
    expect(esitoInvio("y", { send }).tipo).toBe("incerta");
    expect(esitoInvio("x", { send }).tipo).toBe("inviata");
    expect(esitoInvio("x").tipo).toBe("incerta");
    expect(esitoInvio("x", { error: "timeout" }).tipo).toBe("incerta");
    expect(esitoInvio("x", { nonInviata: true }).tipo).toBe("respinta");
    expect(esitoInvio("x", { send: { ...send, status: "sending" } }).tipo).toBe("incerta");
    expect(esitoInvio("x", { send: { ...send, status: "error" } }).tipo).toBe("respinta");
  });
});

describe("Avanzamento della funzione di invio", () => {
  it("mostra gli eventi emessi dal server in ordine, una sola volta", async () => {
    const eventi: string[] = [];
    const risposta = conAvanzamento(async avanza => {
      avanza("gmail");
      avanza("registrazione");
      return Response.json({ send: { id: "x", status: "sent" } });
    }, {});
    expect((await leggiAvanzamento(risposta, f => eventi.push(f))).send?.status).toBe("sent");
    expect(eventi).toEqual(["gmail", "registrazione"]);
  });
  it("non inventa la registrazione se Gmail non ha accettato", async () => {
    const eventi: string[] = [];
    const risposta = conAvanzamento(async avanza => {
      avanza("gmail");
      throw new Error("offline");
    }, {});
    const esito = await leggiAvanzamento(risposta, f => eventi.push(f));
    expect(esitoInvio("x", esito).tipo).toBe("incerta");
    expect(eventi).toEqual(["gmail"]);
  });
  it("tratta uno stream troncato come un esito sconosciuto", async () => {
    await expect(leggiAvanzamento(new Response('data: {"fase":"gmail"}\n\n'), () => {})).rejects.toThrow();
  });
});

const mittente = "mailer-daemon@example.invalid";
const messageId = "<00000000-0000-4000-8000-000000000001@example.invalid>";
const rapporto = [
  'Content-Type: multipart/report; report-type=delivery-status;', ' boundary="report"',
  '', '--report', 'Content-Type: text/plain', '', 'Testo senza valore diagnostico',
  '--report', 'Content-Type: message/delivery-status', '', 'Reporting-MTA: dns; example.invalid', '',
  'Final-Recipient: rfc822; test@example.invalid', 'Action: failed', 'Status: 5.1.1', '',
  'Final-Recipient: rfc822; cc@example.invalid', 'Action: delayed', 'Status: 4.2.0', '',
  '--report', 'Content-Type: message/rfc822', '', 'Message-ID: ' + messageId, '', 'Corpo', '--report--',
].join("\r\n");

describe("Rifiuti della casella", () => {
  it("estrae solo il destinatario con errore permanente e il Message-ID originale", () => {
    expect(rifiutiOrdine(mittente, Buffer.from(rapporto))).toEqual([{ messageId, destinatario: "test@example.invalid" }]);
  });
  it.each([
    ["utente@example.invalid", rapporto],
    [mittente, rapporto.replace("Action: failed", "Action: delayed")],
    [mittente, rapporto.replace("5.1.1", "4.1.1")],
    [mittente, rapporto.replace(messageId, "<altro@example.invalid>")],
    [mittente, rapporto.replace("Reporting-MTA", "Original-Message-ID: <altro@example.invalid>\r\nReporting-MTA")],
    [mittente, "Message-ID: " + messageId],
  ])("ignora messaggi non affidabili o non definitivi", (da, raw) => {
    expect(rifiutiOrdine(da, Buffer.from(raw))).toEqual([]);
  });
});

describe("Interruzione prima della registrazione", () => {
  it("isola i profili e impedisce che una risposta tardiva cancelli un nuovo tentativo", async () => {
    const { memorizzaTentativo, tentativiSospesi } = await import("./tentativiEmail");
    memorizzaTentativo("u", "ordine", "prima");
    expect(tentativiSospesi("altro").ordine).toBeUndefined();
    memorizzaTentativo("u", "ordine", "seconda");
    memorizzaTentativo("u", "ordine", "prima", true);
    expect(tentativiSospesi("u").ordine).toBe("seconda");
    memorizzaTentativo("u", "ordine", "seconda", true);
    expect(tentativiSospesi("u").ordine).toBeUndefined();
  });
});
