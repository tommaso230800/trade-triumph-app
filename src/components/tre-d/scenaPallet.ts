import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import type { StratoPallet } from "@/lib/pallet";
import type { Modello3D } from "./visualizzatore";

export type SpecPallet = {
  cartoniPerStrato: number;
  /** Strati previsti dalla configurazione: fissa l'altezza del disegno. */
  strati: number;
  /** Strati caricati, dal basso. */
  riempimento: StratoPallet[];
  /** Strato isolato (indice da 0) oppure nessuno. */
  selezionato: number | null;
};

// Colori dei materiali 3D: cartone, omaggio (verde = stesso significato usato nel modulo), legno.
const CARTONE = 0xc9a26b;
const OMAGGIO = 0x2e9e6b;
const LEGNO = 0xb58a5a;
const VUOTO = 0x8a8f98;

/**
 * Pedana, cartoni e strati come geometria vera. Le misure dei cartoni non sono
 * registrate nel CRM: la pianta è uno schema, non in scala.
 */
export function creaPallet(spec: SpecPallet): Modello3D {
  const L = 1.2;
  const P = 0.8;
  const colonne = Math.max(1, Math.ceil(Math.sqrt(spec.cartoniPerStrato * 1.5)));
  const file = Math.max(1, Math.ceil(spec.cartoniPerStrato / colonne));
  const cl = L / colonne;
  const cp = P / file;
  const ch = Math.max(0.05, Math.min(0.26, 1.5 / spec.strati, Math.max(cl, cp)));
  const base = 0.13;
  const gruppo = new Group();

  const legno = new MeshStandardMaterial({ color: LEGNO, roughness: 0.85 });
  const piano = new Mesh(new BoxGeometry(L, 0.03, P), legno);
  piano.position.y = 0.115;
  gruppo.add(piano);
  for (const z of [-P / 2 + 0.05, 0, P / 2 - 0.05]) {
    const travetto = new Mesh(new BoxGeometry(L, 0.1, 0.1), legno.clone());
    travetto.position.set(0, 0.05, z);
    gruppo.add(travetto);
  }

  type Posto = { x: number; y: number; z: number; strato: number };
  const gruppi: Record<string, Posto[]> = { venduti: [], omaggio: [], vuoti: [], vendutiTenui: [], omaggioTenui: [], vuotiTenui: [] };
  spec.riempimento.forEach((s, strato) => {
    const tenue = spec.selezionato !== null && spec.selezionato !== strato;
    for (let i = 0; i < spec.cartoniPerStrato; i++) {
      const tipo = i < s.venduti ? "venduti" : i < s.venduti + s.omaggio ? "omaggio" : "vuoti";
      gruppi[tenue ? `${tipo}Tenui` : tipo].push({
        x: -L / 2 + cl * ((i % colonne) + 0.5),
        y: base + ch * (strato + 0.5),
        z: -P / 2 + cp * (Math.floor(i / colonne) + 0.5),
        strato,
      });
    }
  });

  const m = new Matrix4();
  const aggiungi = (posti: Posto[], colore: number, opacita: number) => {
    if (!posti.length) return;
    const materiale = new MeshStandardMaterial({ color: colore, roughness: 0.7, transparent: opacita < 1, opacity: opacita, depthWrite: opacita >= 1 });
    const mesh = new InstancedMesh(new BoxGeometry(cl * 0.93, ch * 0.93, cp * 0.93), materiale, posti.length);
    posti.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.strati = posti.map((p) => p.strato);
    gruppo.add(mesh);
  };
  aggiungi(gruppi.venduti, CARTONE, 1);
  aggiungi(gruppi.omaggio, OMAGGIO, 1);
  aggiungi(gruppi.vuoti, VUOTO, 0.2);
  aggiungi(gruppi.vendutiTenui, CARTONE, 0.14);
  aggiungi(gruppi.omaggioTenui, OMAGGIO, 0.14);
  aggiungi(gruppi.vuotiTenui, VUOTO, 0.06);

  const altezza = base + ch * spec.strati;
  return { oggetto: gruppo, raggio: 0.5 * Math.hypot(L, P, altezza), centroY: altezza / 2 };
}
