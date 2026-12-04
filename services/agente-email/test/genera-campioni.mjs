// Genera le mail campione (RFC 822, con PDF ed Excel veri) dei casi di
// accettazione. Dati DIMOSTRATIVI: mandante "Polara", grossista "Michelozzi",
// domini .example, prezzi inventati per la prova (mai usati nel CRM reale).
import { writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const XLSX = require("../../../node_modules/xlsx");

const OUT = new URL("../campioni/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
async function pdf(html) {
  await page.setContent(`<html><body style="font-family:Arial;font-size:11px;margin:24px">${html}</body></html>`);
  return await page.pdf({ format: "A4", printBackground: true });
}
const css = `<style>table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}</style>`;
function tabella(intest, righe) {
  return `${css}<table><tr>${intest.map((h) => `<th>${h}</th>`).join("")}</tr>${righe.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
}
const POLARA = `<h2>POLARA S.p.A. (dimostrativo)</h2><div>Via degli Agrumi 1 – Catania · P.IVA 09876543210</div>`;
const MICHELOZZI = `<div><b>Cliente:</b> Michelozzi Distribuzione Bevande S.r.l. – Via del Commercio 5, Prato – P.IVA 01234567890</div>`;

let seq = 0;
function eml({ file, from, to, cc = "", subject, date, body, html = null, attachments = [], messageId = null, headers = {} }) {
  const b = `=_amg_${++seq}_${Date.now()}`;
  const mid = messageId ?? `<campione-${file}@amg-demo.example>`;
  const lines = [
    `From: ${from}`,
    `To: ${to}`,
    ...(cc ? [`Cc: ${cc}`] : []),
    `Subject: ${subject}`,
    `Date: ${date}`,
    `Message-ID: ${mid}`,
    `MIME-Version: 1.0`,
    ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
    `Content-Type: multipart/mixed; boundary="${b}"`,
    ``,
    `--${b}`,
    `Content-Type: text/plain; charset=utf-8`,
    `Content-Transfer-Encoding: 8bit`,
    ``,
    body,
  ];
  if (html) lines.push(`--${b}`, `Content-Type: text/html; charset=utf-8`, ``, html);
  for (const a of attachments) {
    lines.push(`--${b}`, `Content-Type: ${a.mime}; name="${a.name}"`, `Content-Disposition: attachment; filename="${a.name}"`, `Content-Transfer-Encoding: base64`, ``, Buffer.from(a.data).toString("base64").replace(/.{76}/g, "$&\n"));
  }
  lines.push(`--${b}--`, ``);
  writeFileSync(OUT + file + ".eml", lines.join("\r\n"));
}

const intOrd = ["Codice", "Descrizione", "Cartoni", "Prezzo cartone €", "Sconto %", "Importo €"];
// 1. Ordine Polara completo per Michelozzi (12 + 6 + 4 cartoni + 1 omaggio).
const ordine4512 = await pdf(`${POLARA}<h3>ORDINE N. 4512</h3><div>Data ordine: 02/12/2026 · Consegna prevista: 10/12/2026</div>${MICHELOZZI}<br>${tabella(intOrd, [
  ["POL-ARA275", "Aranciata Rossa 27,5cl vetro", "12", "20,40", "10", "220,32"],
  ["POL-LIM275", "Limonata 27,5cl vetro", "6", "20,40", "10", "110,16"],
  ["POL-CHI275", "Chinotto 27,5cl vetro", "4", "20,40", "", "81,60"],
  ["POL-ARA275", "Aranciata Rossa 27,5cl vetro OMAGGIO", "1", "0,00", "", "0,00"],
])}<p><b>Totale imponibile: 412,08 €</b></p>`);
eml({
  file: "01-ordine-polara", from: "Ufficio Ordini Polara <ordini@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Ordine n. 4512 - Michelozzi", date: "Thu, 03 Dec 2026 09:12:00 +0100",
  body: "Ciao Tommaso,\nin allegato l'ordine n. 4512 di Michelozzi per la consegna del 10 dicembre.\n\nUfficio Ordini Polara",
  attachments: [{ name: "Ordine_4512.pdf", mime: "application/pdf", data: ordine4512 }],
});

// 2 + 4. Conferma dello stesso ordine: Aranciata 10 cartoni invece di 12. Arriva su ENTRAMBE le caselle (stesso Message-ID).
const conferma4512 = await pdf(`${POLARA}<h3>CONFERMA D'ORDINE N. C-8841</h3><div>Data: 03/12/2026 · Rif. vostro ordine n. 4512 · Consegna prevista: 10/12/2026</div>${MICHELOZZI}<br>${tabella(intOrd, [
  ["POL-ARA275", "Aranciata Rossa 27,5cl vetro", "10", "20,40", "10", "183,60"],
  ["POL-LIM275", "Limonata 27,5cl vetro", "6", "20,40", "10", "110,16"],
  ["POL-CHI275", "Chinotto 27,5cl vetro", "4", "20,40", "", "81,60"],
  ["POL-ARA275", "Aranciata Rossa 27,5cl vetro OMAGGIO", "1", "0,00", "", "0,00"],
])}<p><b>Totale imponibile: 375,36 €</b></p>`);
for (const [file, to] of [["02a-conferma-casella-tommaso", "tommasosalti@gmail.com"], ["02b-conferma-casella-agenzia", "agenziamazzigroup@gmail.com"]]) {
  eml({
    file, from: "Conferme Polara <conferme@polara.example>", to: "tommasosalti@gmail.com, agenziamazzigroup@gmail.com",
    subject: "Conferma d'ordine C-8841 (vs. ordine 4512 Michelozzi)", date: "Thu, 03 Dec 2026 16:40:00 +0100",
    messageId: "<conferma-C-8841@polara.example>",
    body: "Buongiorno,\nin allegato la conferma d'ordine C-8841 relativa al vostro ordine 4512.\nL'Aranciata Rossa è confermata per 10 cartoni per disponibilità di magazzino.\n\nCordiali saluti\nPolara",
    attachments: [{ name: "Conferma_C-8841.pdf", mime: "application/pdf", data: conferma4512 }],
  });
}
// 2-bis. La stessa conferma inoltrata da un collega con il PDF rinominato.
eml({
  file: "02c-conferma-inoltrata-collega", from: "Agenzia Mazzi Group <agenziamazzigroup@gmail.com>", to: "tommasosalti@gmail.com",
  subject: "I: Conferma d'ordine C-8841 (vs. ordine 4512 Michelozzi)", date: "Thu, 03 Dec 2026 17:05:00 +0100",
  body: "Tommaso, ti giro la conferma di Polara.\n\n---------- Forwarded message ---------\nDa: Conferme Polara <conferme@polara.example>\nDate: gio 3 dic 2026 alle ore 16:40\nSubject: Conferma d'ordine C-8841 (vs. ordine 4512 Michelozzi)\nTo: <agenziamazzigroup@gmail.com>\n\nBuongiorno,\nin allegato la conferma d'ordine C-8841 relativa al vostro ordine 4512.\n",
  attachments: [{ name: "conferma polara michelozzi.pdf", mime: "application/pdf", data: conferma4512 }],
});

// 3. Conferma completa senza ordine precedente in AMG.
const conferma4600 = await pdf(`${POLARA}<h3>CONFERMA D'ORDINE N. C-8902</h3><div>Data: 03/12/2026 · Consegna prevista: 11/12/2026</div>${MICHELOZZI}<br>${tabella(intOrd, [
  ["POL-GAS1L", "Gassosa 1l PET", "8", "13,20", "", "105,60"],
  ["POL-CHI275", "Chinotto 27,5cl vetro", "5", "20,40", "5", "96,90"],
])}<p><b>Totale imponibile: 202,50 €</b></p>`);
eml({
  file: "03-conferma-senza-ordine", from: "Conferme Polara <conferme@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Conferma d'ordine C-8902 Michelozzi", date: "Thu, 03 Dec 2026 11:30:00 +0100",
  body: "Buongiorno,\nvi confermiamo l'ordine telefonico di Michelozzi come da documento allegato.\n\nPolara",
  attachments: [{ name: "Conferma_C-8902.pdf", mime: "application/pdf", data: conferma4600 }],
});

// 5. Richiesta di campionatura nel solo corpo.
eml({
  file: "05-campionatura", from: "Giulia Rossi - Polara <g.rossi@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Campionatura Michelozzi", date: "Thu, 03 Dec 2026 10:05:00 +0100",
  body: "Ciao Tommaso,\nla settimana prossima senti Michelozzi e fammi sapere come è andata la campionatura.\n\nGrazie, Giulia\nPolara S.p.A.",
});
// 5-bis. Risposta che CITA la stessa frase: nessun secondo promemoria.
eml({
  file: "05b-risposta-con-citazione", from: "Giulia Rossi - Polara <g.rossi@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Re: Campionatura Michelozzi", date: "Thu, 03 Dec 2026 15:22:00 +0100",
  headers: { "In-Reply-To": "<campione-05-campionatura@amg-demo.example>" },
  body: "Perfetto, grazie.\n\nIl giorno gio 3 dic 2026 alle ore 10:05 Giulia Rossi <g.rossi@polara.example> ha scritto:\n> Ciao Tommaso,\n> la settimana prossima senti Michelozzi e fammi sapere come è andata la campionatura.\n",
});

// 6. Catalogo 2027 senza richieste.
const catalogo = await pdf(`${POLARA}<h1>Catalogo 2027</h1><p>Aranciata Rossa, Limonata, Chinotto, Gassosa: formati vetro 27,5cl e PET 1l.</p><p>Schede prodotto e caratteristiche.</p>`);
eml({
  file: "06-catalogo-2027", from: "Marketing Polara <marketing@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Catalogo 2027", date: "Thu, 03 Dec 2026 12:00:00 +0100", body: "",
  attachments: [{ name: "Catalogo_Polara_2027.pdf", mime: "application/pdf", data: catalogo }],
});

// 7. Listino + richiesta di risposta entro venerdì.
const listino = await pdf(`${POLARA}<h2>LISTINO PREZZI 2027</h2><div>In vigore dal 01/01/2027</div><br>${tabella(["Codice", "Descrizione", "Prezzo pz €"], [["POL-ARA275", "Aranciata Rossa 27,5cl vetro", "0,88"], ["POL-LIM275", "Limonata 27,5cl vetro", "0,88"], ["POL-CHI275", "Chinotto 27,5cl vetro", "0,88"], ["POL-GAS1L", "Gassosa 1l PET", "1,15"]])}`);
eml({
  file: "07-listino-e-richiesta", from: "Commerciale Polara <commerciale@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Nuovo listino 2027", date: "Thu, 03 Dec 2026 14:10:00 +0100",
  body: "Ciao Tommaso,\nti invio il nuovo listino 2027, in vigore dal 1 gennaio 2027.\nFammi sapere entro venerdì se ci sono osservazioni da parte dei grossisti.\n\nUn saluto\nPolara",
  attachments: [{ name: "Listino_Polara_2027.pdf", mime: "application/pdf", data: listino }],
});

// 8. Mail personale.
eml({
  file: "08-personale", from: "Marco <marco.bianchi.amico@gmail.com>", to: "tommasosalti@gmail.com",
  subject: "Sabato?", date: "Thu, 03 Dec 2026 19:30:00 +0100",
  body: "Ciao Tommi! Sabato sera cena da noi con Laura e i bambini? Fammi sapere entro domani così faccio la spesa.\nMarco",
});

// Extra: newsletter (pubblicità), ordine da verificare (prezzo ambiguo, prodotto ambiguo), PDF scansionato, Excel.
eml({
  file: "20-newsletter", from: "Offerte Viaggi <news@viaggi-offerte.example>", to: "tommasosalti@gmail.com",
  subject: "Solo oggi: -40% sui weekend", date: "Thu, 03 Dec 2026 08:00:00 +0100",
  headers: { "List-Unsubscribe": "<mailto:unsubscribe@viaggi-offerte.example>", Precedence: "bulk" },
  body: "Scopri le offerte del weekend. Per non ricevere più queste email clicca qui per disiscriverti.",
});
const ordineAmbiguo = await pdf(`${POLARA}<h3>ORDINE N. 4513</h3><div>Data ordine: 03/12/2026</div>${MICHELOZZI}<br>${tabella(["Descrizione", "Q.tà", "U.M.", "Prezzo", "Importo"], [["Aranciata Rossa Polara", "24", "PZ", "0,85", ""], ["Limonata 27,5cl vetro", "2", "CT", "20,40", "40,80"]])}`);
eml({
  file: "21-ordine-da-verificare", from: "Ufficio Ordini Polara <ordini@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Ordine n. 4513 - Michelozzi", date: "Thu, 03 Dec 2026 15:00:00 +0100",
  body: "In allegato ordine 4513.", attachments: [{ name: "Ordine_4513.pdf", mime: "application/pdf", data: ordineAmbiguo }],
});
// PDF "scansionato": solo immagine, nessun testo.
await page.setContent(`<html><body style="margin:0"><canvas id="c" width="800" height="400"></canvas><script>const x=document.getElementById('c').getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,800,400);x.fillStyle='#000';x.font='28px Arial';x.fillText('ORDINE N. 4514 - Michelozzi',40,80);x.fillText('Aranciata Rossa 27,5cl  10 ct',40,160);</script></body></html>`);
const img = await page.screenshot({ type: "png" });
await page.setContent(`<html><body style="margin:0"><img src="data:image/png;base64,${img.toString("base64")}" style="width:100%"></body></html>`);
const scansione = await page.pdf({ format: "A4" });
eml({
  file: "22-ordine-scansionato", from: "Ufficio Ordini Polara <ordini@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Ordine n. 4514 - Michelozzi", date: "Thu, 03 Dec 2026 15:30:00 +0100",
  body: "Ordine in allegato (scansione).", attachments: [{ name: "Scansione_ordine_4514.pdf", mime: "application/pdf", data: scansione }],
});
// Ordine Excel.
const ws = XLSX.utils.aoa_to_sheet([["ORDINE N. 4515"], ["Cliente: Michelozzi Distribuzione Bevande S.r.l. P.IVA 01234567890"], ["Data ordine: 03/12/2026"], [], ["Codice", "Descrizione", "Cartoni", "Prezzo cartone €"], ["POL-LIM275", "Limonata 27,5cl vetro", 3, 20.4], ["POL-GAS1L", "Gassosa 1l PET", 2, 13.2]]);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Ordine");
const xlsx = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
eml({
  file: "23-ordine-excel", from: "Ufficio Ordini Polara <ordini@polara.example>", to: "tommasosalti@gmail.com",
  subject: "Ordine n. 4515 - Michelozzi", date: "Thu, 03 Dec 2026 16:00:00 +0100",
  body: "Ordine in allegato in Excel.", attachments: [{ name: "Ordine_4515.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data: xlsx }],
});
await browser.close();
console.log("campioni scritti in", OUT);
