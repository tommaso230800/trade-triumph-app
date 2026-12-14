/**
 * Risorse del report caricate nel browser: font incorporato e loghi.
 * Il logo AMG è quello vettoriale dell'app; i loghi delle aziende arrivano
 * da `aziende.logo_url`. Un logo che non si riesce a leggere è "mancante":
 * al suo posto va il nome dell'azienda, mai un'immagine inventata.
 */

import regularUrl from "@/assets/fonts/report/AMGReportSans-Regular.ttf?url";
import semiboldUrl from "@/assets/fonts/report/AMGReportSans-SemiBold.ttf?url";
import boldUrl from "@/assets/fonts/report/AMGReportSans-Bold.ttf?url";
import displayUrl from "@/assets/fonts/report/AMGReportDisplay-Bold.ttf?url";
import { agencyLogoSvg } from "@/components/brand/agencyLogoTracciati";
import type { FontReport, Immagine } from "./pdf/motore";

function base64(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function caricaFont(): Promise<FontReport | null> {
  try {
    const [r, s, b, d] = await Promise.all([regularUrl, semiboldUrl, boldUrl, displayUrl].map(async (u) => {
      const res = await fetch(u);
      if (!res.ok) throw new Error(String(res.status));
      return base64(await res.arrayBuffer());
    }));
    return { regular: r, semibold: s, bold: b, display: d };
  } catch {
    return null;
  }
}

function caricaImmagine(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => ko(new Error("immagine non leggibile"));
    img.src = src;
  });
}

/** Rasterizza in PNG (larghezza massima `lato` px) mantenendo la trasparenza. */
async function inPng(src: string, lato = 1200): Promise<Immagine> {
  const img = await caricaImmagine(src);
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) throw new Error("immagine vuota");
  const r = Math.min(1, lato / Math.max(w0, h0)) * (Math.max(w0, h0) < 400 ? Math.min(4, 400 / Math.max(w0, h0)) : 1);
  const w = Math.max(1, Math.round(w0 * r)), h = Math.max(1, Math.round(h0 * r));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("canvas non disponibile");
  ctx.drawImage(img, 0, 0, w, h);
  return { dati: cv.toDataURL("image/png"), formato: "PNG", larghezza: w, altezza: h };
}

export async function logoAmg(): Promise<Immagine | null> {
  try {
    const svg = agencyLogoSvg("compatto", "#10233F");
    return await inPng(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, 1600);
  } catch {
    return null;
  }
}

export interface EsitoLogo { immagine: Immagine | null; motivo: string | null }

const conTempo = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, ko) => setTimeout(() => ko(new Error("tempo scaduto")), ms))]);

export async function logoAzienda(url: string | null): Promise<EsitoLogo> {
  if (!url?.trim()) return { immagine: null, motivo: "nessun logo caricato nella scheda azienda" };
  try {
    let src = url;
    if (!url.startsWith("data:")) {
      const res = await conTempo(fetch(url, { mode: "cors" }), 10000);
      if (!res.ok) return { immagine: null, motivo: `il file del logo non risponde (${res.status})` };
      src = URL.createObjectURL(await res.blob());
    }
    try {
      return { immagine: await conTempo(inPng(src), 10000), motivo: null };
    } finally {
      if (src !== url) URL.revokeObjectURL(src);
    }
  } catch {
    return { immagine: null, motivo: "il file del logo non è leggibile" };
  }
}
