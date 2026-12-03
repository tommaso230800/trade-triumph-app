import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { Buffer } from "node:buffer";
import { xlsxBytesToSheetText } from "../_shared/xlsxToCsv.ts";
import { confrontaOrdine } from "../_shared/orderMatchEngine.ts";
import { cercaOrdineCandidato } from "../_shared/matchOrdineCandidati.ts";
import {
  isParseOrderMultiSuccess,
  type ParseOrderMultiResponseBody,
} from "../_shared/parseOrderMultiTypes.ts";
import type { Attachment } from "./extract.ts";

export async function orderDetails(
  db: SupabaseClient,
  owner: string,
  company: string | null,
  customer: string | null,
  reference: string | null,
  text: string,
  file: Attachment | undefined,
  received: string,
) {
  let orderId: string | null = null;
  if (reference) {
    let q = db
      .from("ordini")
      .select("id")
      .eq("user_id", owner)
      .eq("codice", reference)
      .neq("status", "annullato");
    if (company) q = q.eq("azienda_id", company);
    if (customer) q = q.eq("cliente_id", customer);
    const { data } = await q.limit(2).throwOnError();
    if (data?.length === 1) orderId = data[0].id;
  }
  if (
    (!file && !text.trim()) ||
    (file &&
      (file.content.length > 8 * 1024 * 1024 ||
        (!/\.(pdf|xlsx?|png|jpe?g|webp)$/i.test(file.filename ?? "") &&
          !/^(application\/pdf|image\/(jpeg|png|webp))$/.test(
            file.contentType,
          ))))
  )
    return {
      orderId,
      note: "Documento da confrontare manualmente.",
      review: true,
    };
  let body: Record<string, string>;
  if (file && /\.xlsx?$/i.test(file.filename ?? ""))
    body = { sheetText: xlsxBytesToSheetText(file.content) };
  else if (file)
    body = {
      fileBase64: Buffer.from(file.content).toString("base64"),
      mimeType: file.contentType,
      fileName: file.filename ?? "documento",
    };
  else body = { sheetText: text.slice(0, 40000) };
  const result = await db.functions.invoke<ParseOrderMultiResponseBody>(
    "parse-order-multi",
    { body },
  );
  if (result.error)
    throw Error("Lettura righe ordine temporaneamente indisponibile");
  const orders = isParseOrderMultiSuccess(result.data)
    ? result.data.data.orders
    : [];
  if (!Array.isArray(orders) || orders.length !== 1)
    return { orderId, note: "Dettaglio righe da verificare.", review: true };
  const order = orders[0];
  if (
    !orderId &&
    company &&
    customer &&
    Number.isFinite(order.imponibile_totale)
  ) {
    const match = await cercaOrdineCandidato(db, {
      userId: owner,
      aziendaId: company,
      clienteId: customer,
      dataDocumento: order.data_ordine ?? received.slice(0, 10),
      imponibileTotale: order.imponibile_totale,
      giorniFinestra: 10,
      tolleranzaEuro: 0.05,
    });
    if (match.esito === "trovato") orderId = match.candidato.ordine_id;
  }
  if (!orderId || !Array.isArray(order.righe) || !order.righe.length)
    return { orderId, review: true, note: "Confronto da verificare." };
  const { data: rows } = await db
    .from("ordini_righe")
    .select("*, prodotti(nome,codice)")
    .eq("ordine_id", orderId)
    .throwOnError();
  if (!rows?.length)
    return { orderId, review: true, note: "Righe ordine AMG assenti." };
  // The matcher expects carton prices. AMG stores prices per piece and the
  // historical pack size on the order itself. Loose pieces need manual review.
  if (
    rows.some(
      (r) =>
        !(Number(r.pezzi_per_cartone) > 0) ||
        Number(r.quantita_pezzi) > 0 ||
        Number(r.pezzi_sfusi) > 0,
    ) ||
    order.righe.some(
      (r) =>
        r.confidence === "low" ||
        r.warning ||
        r.unita_originale === "sconosciuta",
    )
  ) {
    return {
      orderId,
      review: true,
      note: "Unità di vendita o righe incerte: verificare quantità e prezzo sul documento.",
    };
  }
  const comparison = confrontaOrdine(
    rows.map((r) => ({
      ...r,
      prezzo_unitario: Number(r.prezzo_unitario) * Number(r.pezzi_per_cartone),
      prodotto_nome: r.prodotti?.nome,
      prodotto_codice: r.prodotti?.codice,
    })),
    order.righe,
  );
  const changes = comparison.righe
    .filter((r) => r.stato !== "ok")
    .map(
      (r) =>
        (r.crm?.prodotto_nome ?? r.pdf?.nome_prodotto ?? "Riga") +
        " · " +
        (r.differenze.join(", ") || r.stato),
    );
  return {
    orderId,
    review: changes.length > 0,
    note: changes.length
      ? changes.join("\n")
      : "Righe confrontate senza differenze rilevate.",
  };
}
