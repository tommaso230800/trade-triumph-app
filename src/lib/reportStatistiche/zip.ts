/**
 * Archivio ZIP minimo (metodo "store", senza compressione): i PDF sono già
 * compressi, quindi non serve una libreria in più. Nomi file in UTF-8.
 */

let TABELLA: Uint32Array | null = null;

export function crc32(dati: Uint8Array): number {
  if (!TABELLA) {
    TABELLA = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABELLA[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < dati.length; i++) crc = TABELLA[(crc ^ dati[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface FileZip { nome: string; dati: Uint8Array }

function dataDos(d: Date) {
  const ora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const giorno = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { ora, giorno };
}

export function creaZip(file: FileZip[], quando = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const { ora, giorno } = dataDos(quando);
  const locali: Uint8Array[] = [];
  const centrali: Uint8Array[] = [];
  let offset = 0;
  for (const f of file) {
    const nome = enc.encode(f.nome);
    const crc = crc32(f.dati);
    const loc = new Uint8Array(30 + nome.length);
    const v = new DataView(loc.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // nomi in UTF-8
    v.setUint16(8, 0, true); // store
    v.setUint16(10, ora, true);
    v.setUint16(12, giorno, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, f.dati.length, true);
    v.setUint32(22, f.dati.length, true);
    v.setUint16(26, nome.length, true);
    v.setUint16(28, 0, true);
    loc.set(nome, 30);
    const cen = new Uint8Array(46 + nome.length);
    const c = new DataView(cen.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, ora, true);
    c.setUint16(14, giorno, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.dati.length, true);
    c.setUint32(24, f.dati.length, true);
    c.setUint16(28, nome.length, true);
    c.setUint32(42, offset, true);
    cen.set(nome, 46);
    locali.push(loc, f.dati);
    centrali.push(cen);
    offset += loc.length + f.dati.length;
  }
  const dimCentrale = centrali.reduce((s, x) => s + x.length, 0);
  const fine = new Uint8Array(22);
  const e = new DataView(fine.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, file.length, true);
  e.setUint16(10, file.length, true);
  e.setUint32(12, dimCentrale, true);
  e.setUint32(16, offset, true);
  const parti = [...locali, ...centrali, fine];
  const out = new Uint8Array(parti.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of parti) { out.set(x, p); p += x.length; }
  return out;
}
