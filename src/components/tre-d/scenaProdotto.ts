import {
  BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, Vector2, type BufferGeometry, type Object3D,
} from "three";
import { disposizioneCartone, type TipoConfezione } from "@/lib/confezione";
import type { Modello3D } from "./visualizzatore";

// Modelli illustrativi: geometrie originali senza marchi, etichette o contenuto.
// Le misure non sono registrate nel CRM, quindi nessun modello è in scala.
const COLORE: Record<TipoConfezione, number> = {
  latta: 0xb9bec6, vetro: 0xdcebe4, pet: 0xdce9f2, busta: 0xd8d2c4, secchiello: 0xe9e6df, vaschetta: 0xcfd3d8, vino: 0x2f4a3a, espositore: 0xc9a26b, generico: 0xb8bcc4,
};
const SCURO = 0x3b3f46;
const CARTONE = 0xc9a26b;

/** Ingombro nominale (larghezza, altezza, profondità) usato per cartone e inquadratura. */
const INGOMBRO: Record<TipoConfezione, [number, number, number]> = {
  latta: [0.67, 0.9, 0.67], vetro: [0.66, 0.86, 0.66], pet: [0.5, 1.06, 0.5], busta: [0.68, 0.95, 0.24],
  secchiello: [0.75, 0.82, 0.75], vaschetta: [0.8, 0.25, 0.62], vino: [0.38, 1.3, 0.38],
  espositore: [0.9, 1.05, 0.6], generico: [0.5, 0.8, 0.35],
};

const tornio = (punti: [number, number][]) => new LatheGeometry(punti.map(([x, y]) => new Vector2(x, y)), 48);
const opaco = (colore: number, metallo = 0, ruvido = 0.6) => new MeshStandardMaterial({ color: colore, metalness: metallo, roughness: ruvido });
const trasparente = (colore: number) => new MeshStandardMaterial({ color: colore, roughness: 0.15, transparent: true, opacity: 0.5, side: DoubleSide, depthWrite: false });

function pezzo(tipo: TipoConfezione): Group {
  const g = new Group();
  const metti = (geo: BufferGeometry, mat: MeshStandardMaterial, y = 0) => {
    const m = new Mesh(geo, mat);
    m.position.y = y;
    g.add(m);
    return m;
  };
  if (tipo === "latta") {
    metti(new CylinderGeometry(0.32, 0.32, 0.86, 48), opaco(COLORE.latta, 0.2, 0.4), 0.45);
    metti(new CylinderGeometry(0.335, 0.335, 0.03, 48), opaco(COLORE.latta, 0.25, 0.35), 0.015);
    metti(new CylinderGeometry(0.335, 0.335, 0.03, 48), opaco(COLORE.latta, 0.25, 0.35), 0.885);
  } else if (tipo === "vetro") {
    metti(tornio([[0, 0], [0.3, 0], [0.33, 0.05], [0.33, 0.62], [0.27, 0.72], [0.25, 0.76]]), trasparente(COLORE.vetro));
    metti(new CylinderGeometry(0.27, 0.27, 0.1, 48), opaco(SCURO, 0.15, 0.5), 0.81);
  } else if (tipo === "pet") {
    metti(tornio([[0, 0], [0.22, 0], [0.25, 0.04], [0.25, 0.6], [0.2, 0.75], [0.08, 0.92], [0.08, 1]]), trasparente(COLORE.pet));
    metti(new CylinderGeometry(0.09, 0.09, 0.06, 32), opaco(0x8a8f98), 1.03);
  } else if (tipo === "busta") {
    metti(tornio([[0, 0], [0.3, 0], [0.34, 0.1], [0.33, 0.7], [0.3, 0.9], [0.3, 0.95], [0, 0.95]]), opaco(COLORE.busta)).scale.z = 0.35;
  } else if (tipo === "secchiello") {
    metti(new CylinderGeometry(0.36, 0.29, 0.6, 48), opaco(COLORE.secchiello), 0.3);
    metti(new CylinderGeometry(0.375, 0.375, 0.04, 48), opaco(COLORE.secchiello, 0, 0.5), 0.62);
    metti(new TorusGeometry(0.37, 0.012, 8, 32, Math.PI), opaco(0x8a8f98, 0.15, 0.5), 0.45);
  } else if (tipo === "vaschetta") {
    const corpo = metti(new CylinderGeometry(0.42, 0.34, 0.22, 4), opaco(COLORE.vaschetta, 0.3, 0.45), 0.11);
    corpo.rotation.y = Math.PI / 4;
    corpo.scale.x = 1.3;
    metti(new BoxGeometry(0.8, 0.015, 0.62), opaco(0xe6e8eb, 0.2, 0.4), 0.23);
  } else if (tipo === "vino") {
    // Bottiglia a spalla alta con capsula: forma generica, senza etichetta.
    metti(tornio([[0, 0.03], [0.14, 0], [0.185, 0.02], [0.19, 0.06], [0.19, 0.74], [0.17, 0.84], [0.09, 0.96], [0.07, 1.02], [0.07, 1.14]]),
      new MeshStandardMaterial({ color: COLORE.vino, roughness: 0.18, transparent: true, opacity: 0.88, side: DoubleSide }));
    metti(new CylinderGeometry(0.076, 0.074, 0.16, 32), opaco(SCURO, 0.2, 0.45), 1.22);
  } else if (tipo === "espositore") {
    // Espositore da banco in cartone: base, fianchi, schienale con cartello e ripiani vuoti.
    const c = () => opaco(COLORE.espositore, 0, 0.85);
    const blocco = (lx: number, ly: number, lz: number, x: number, y: number, z: number) => {
      const m = metti(new BoxGeometry(lx, ly, lz), c(), y);
      m.position.x = x;
      m.position.z = z;
    };
    blocco(0.9, 0.03, 0.6, 0, 0.015, 0);
    blocco(0.02, 0.5, 0.6, -0.44, 0.28, 0);
    blocco(0.02, 0.5, 0.6, 0.44, 0.28, 0);
    blocco(0.9, 1.02, 0.02, 0, 0.54, -0.29);
    blocco(0.86, 0.14, 0.02, 0, 0.1, 0.29);
    blocco(0.86, 0.02, 0.56, 0, 0.3, 0);
    blocco(0.86, 0.1, 0.02, 0, 0.36, 0.1);
  } else {
    metti(new BoxGeometry(0.5, 0.8, 0.35), opaco(COLORE.generico), 0.4);
  }
  return g;
}

/** Ombra di contatto: un disco scuro appoggiato al piano. */
function ombra(raggio: number): Mesh {
  const m = new Mesh(new CircleGeometry(raggio, 40), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.13, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.002;
  return m;
}

// Quick Look usa metri. Dimensioni convenzionali solo per la presentazione.
export function modelloPerAR(tipo: TipoConfezione): Group {
  const g = pezzo(tipo);
  g.scale.setScalar(0.23);
  g.updateMatrixWorld(true);
  return g;
}

export function creaPezzo(tipo: TipoConfezione): Modello3D {
  const [w, h, d] = INGOMBRO[tipo];
  const g = pezzo(tipo);
  g.add(ombra(Math.max(w, d) * 0.62));
  return { oggetto: g, raggio: 0.55 * Math.hypot(w, h, d), centroY: h / 2 };
}

/** Due referenze affiancate, alla stessa altezza nominale: non è una scala comune. */
export function creaConfronto(a: TipoConfezione, b: TipoConfezione): Modello3D {
  const g = new Group();
  const ruotabili: Object3D[] = [];
  [a, b].forEach((tipo, i) => {
    const p = pezzo(tipo);
    const x = i === 0 ? -0.55 : 0.55;
    p.position.x = x;
    const o = ombra(Math.max(INGOMBRO[tipo][0], INGOMBRO[tipo][2]) * 0.62);
    o.position.x = x;
    g.add(p, o);
    ruotabili.push(p);
  });
  const h = Math.max(INGOMBRO[a][1], INGOMBRO[b][1]);
  return { oggetto: g, raggio: 0.46 * Math.hypot(1.9, h, 0.8), centroY: h / 2, ruotabili };
}

/** Cartone aperto con il numero esatto di pezzi; la disposizione è indicativa. */
export function creaCartoneAperto(tipo: TipoConfezione, pezzi: number): Modello3D | null {
  const disp = disposizioneCartone(pezzi);
  if (!disp) return null;
  const [uw, uh, ud] = INGOMBRO[tipo];
  const cw = uw * 1.05;
  const cd = ud * 1.05;
  const W = disp.colonne * cw;
  const D = disp.file * cd;
  const H = disp.livelli * uh;
  const t = Math.max(W, D) * 0.012;
  const g = new Group();
  const cartone = () => new MeshStandardMaterial({ color: CARTONE, roughness: 0.85, side: DoubleSide });
  const parete = (lx: number, ly: number, lz: number, x: number, y: number, z: number) => {
    const m = new Mesh(new BoxGeometry(lx, ly, lz), cartone());
    m.position.set(x, y, z);
    g.add(m);
  };
  parete(W + 2 * t, t, D + 2 * t, 0, t / 2, 0);
  parete(t, H, D + 2 * t, -W / 2 - t / 2, H / 2 + t, 0);
  parete(t, H, D + 2 * t, W / 2 + t / 2, H / 2 + t, 0);
  parete(W, H, t, 0, H / 2 + t, -D / 2 - t / 2);
  parete(W, H, t, 0, H / 2 + t, D / 2 + t / 2);

  // Alette aperte verso l'esterno.
  const aletta = Math.min(W, D) * 0.45;
  const lato = (lungo: number, x: number, z: number, asse: "x" | "z", verso: number) => {
    const perno = new Group();
    perno.position.set(x, H + t, z);
    const m = new Mesh(asse === "x" ? new BoxGeometry(aletta, t, lungo) : new BoxGeometry(lungo, t, aletta), cartone());
    if (asse === "x") { m.position.x = (verso * aletta) / 2; perno.rotation.z = -verso * 0.5; }
    else { m.position.z = (verso * aletta) / 2; perno.rotation.x = verso * 0.5; }
    perno.add(m);
    g.add(perno);
  };
  lato(D, W / 2 + t, 0, "x", 1);
  lato(D, -W / 2 - t, 0, "x", -1);
  lato(W, 0, D / 2 + t, "z", 1);
  lato(W, 0, -D / 2 - t, "z", -1);

  const tondo = tipo === "latta" || tipo === "vetro" || tipo === "pet" || tipo === "secchiello" || tipo === "vino";
  const geo = tondo ? new CylinderGeometry(uw * 0.47, uw * 0.47, uh * 0.97, 20) : new BoxGeometry(uw * 0.94, uh * 0.96, ud * 0.94);
  const unita = new InstancedMesh(geo, opaco(COLORE[tipo], tipo === "latta" ? 0.2 : 0.05, 0.45), pezzi);
  const m = new Matrix4();
  const perLivello = disp.colonne * disp.file;
  for (let i = 0; i < pezzi; i++) {
    const j = i % perLivello;
    unita.setMatrixAt(i, m.makeTranslation(
      -W / 2 + cw * ((j % disp.colonne) + 0.5),
      t + uh * (Math.floor(i / perLivello) + 0.5),
      -D / 2 + cd * (Math.floor(j / disp.colonne) + 0.5),
    ));
  }
  unita.instanceMatrix.needsUpdate = true;
  g.add(unita);
  return { oggetto: g, raggio: 0.66 * Math.hypot(W + aletta * 2, H, D + aletta * 2), centroY: H / 2 };
}
