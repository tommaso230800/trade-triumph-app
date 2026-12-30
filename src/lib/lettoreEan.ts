const cifre = ["3211","2221","2122","1411","1132","1231","1114","1312","1213","3112"];
const parita = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];

// EAN-13, larghezze dei tratti, parità a sinistra e cifra di controllo.
export function decodificaEan(tratti: number[]) {
  if (tratti.length !== 59 || tratti.some(n => !Number.isFinite(n) || n <= 0)) return null;
  let codice = "", schema = "";
  const modulo = tratti.reduce((a,b) => a+b,0)/95;
  if ([0,1,2,27,28,29,30,31,56,57,58].some(i => Math.abs(tratti[i]/modulo - 1) > 0.65)) return null;
  for (let i=0; i<12; i++) {
    const start = i<6 ? 3+i*4 : 32+(i-6)*4;
    const gruppo = tratti.slice(start,start+4);
    const base = gruppo.reduce((a,b) => a+b,0)/7;
    const sequenza = gruppo.map(n => Math.round(n/base)).join("");
    let n = cifre.indexOf(sequenza);
    if (i<6) {
      schema += n<0 ? "G" : "L";
      if (n<0) n = cifre.indexOf(sequenza.split("").reverse().join(""));
    }
    if (n<0) return null;
    codice += n;
  }
  const iniziale = parita.indexOf(schema);
  if (iniziale<0) return null;
  codice = iniziale+codice;
  const somma = Array.from(codice).reduce((s,c,i) => s+Number(c)*(i%2 ? 3 : 1),0);
  return somma%10 === 0 ? codice : null;
}

function riga(pixel: Uint8ClampedArray) {
  const livelli = [];
  for (let i=0; i<pixel.length; i+=4) livelli.push((pixel[i]+2*pixel[i+1]+pixel[i+2])/4);
  const min = Math.min(...livelli), max = Math.max(...livelli);
  if (max-min < 65) return null;
  const soglia = (min+max)/2;
  const tratti = [0];
  let nero = false;
  for (const l of livelli) {
    if ((l<soglia) !== nero) { tratti.push(0); nero = !nero; }
    tratti[tratti.length-1]++;
  }
  for (let i=1; i+59<tratti.length; i+=2) {
    if (tratti[i-1]<3*tratti[i] || tratti[i+59]<3*tratti[i+58]) continue;
    const barre = tratti.slice(i,i+59);
    const codice = decodificaEan(barre) ?? decodificaEan(barre.reverse());
    if (codice) return codice;
  }
  return null;
}

// L'immagine resta sul dispositivo e non diventa un allegato.
export async function leggiCodice(file: File) {
  const foto = new Image();
  foto.src = URL.createObjectURL(file);
  try {
    await foto.decode();
    type Detector = new () => { detect: (el: HTMLImageElement) => Promise<{ rawValue: string }[]> };
    const Native = (window as unknown as {BarcodeDetector?: Detector}).BarcodeDetector;
    if (Native) {
      try {
        const codici = await new Native().detect(foto);
        if (codici.length === 1 && /^\d{8,14}$/.test(codici[0].rawValue)) return codici[0].rawValue;
      } catch {
        // Usa il lettore EAN locale.
      }
    }
    const canvas = document.createElement("canvas");
    const scala = Math.min(1,1800/Math.max(foto.width,foto.height));
    canvas.width = Math.round(foto.width*scala);
    canvas.height = Math.round(foto.height*scala);
    const ctx = canvas.getContext("2d", { willReadFrequently:true });
    if (!ctx) return null;
    ctx.drawImage(foto,0,0,canvas.width,canvas.height);
    const letti = new Set<string>();
    for (let i=10; i<=90; i+=2) {
      const letto = riga(ctx.getImageData(0, Math.floor(canvas.height*i/100), canvas.width, 1).data);
      if (letto && letti.has(letto)) return letto;
      if (letto) letti.add(letto);
    }
    return null;
  } finally { URL.revokeObjectURL(foto.src); }
}
