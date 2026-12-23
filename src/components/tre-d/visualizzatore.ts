import {
  DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
  type Material, type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/** Modello pronto per il visualizzatore comune. */
/** `ruotabili`: oggetti che i pulsanti Ruota girano insieme sul proprio asse (confronto affiancato). */
export type Modello3D = { oggetto: Object3D; raggio: number; centroY: number; ruotabili?: Object3D[] };

export function libera(oggetto: Object3D) {
  oggetto.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      const m = o.material as Material | Material[];
      (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    }
  });
}

/**
 * Visualizzatore comune: rotazione, zoom, vista dall'alto e ripristino.
 * Disegna solo quando cambia qualcosa (nessun ciclo continuo) e libera tutto alla chiusura.
 * Questo modulo, compresa Three, viene richiesto solo quando serve.
 */
export function creaVisualizzatore(
  canvas: HTMLCanvasElement,
  onSeleziona: (strato: number | null) => void,
  onErrore: () => void,
) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.05, 100);
  scene.add(new HemisphereLight(0xffffff, 0xcfc8bd, 1.7));
  const luce = new DirectionalLight(0xffffff, 1.6);
  luce.position.set(3, 6, 4);
  scene.add(luce);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;

  let richiesto = 0;
  let chiuso = false;
  const disegna = () => {
    if (richiesto || chiuso) return;
    richiesto = requestAnimationFrame(() => {
      richiesto = 0;
      renderer.render(scene, camera);
    });
  };
  controls.addEventListener("change", disegna);

  let corrente: Modello3D | null = null;
  let distanza = 4;

  const inquadra = (alto: boolean) => {
    if (!corrente) return;
    const y = corrente.centroY;
    controls.target.set(0, y, 0);
    if (alto) camera.position.set(0, y + distanza, 0.001);
    else camera.position.copy(new Vector3(0.62, 0.42, 0.66).normalize().multiplyScalar(distanza)).setY(y + distanza * 0.42);
    controls.update();
    disegna();
  };

  const ridimensiona = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    disegna();
  };

  // Tocco senza trascinamento = selezione dello strato.
  const raggio = new Raycaster();
  let giu: { x: number; y: number } | null = null;
  const suGiu = (e: PointerEvent) => { giu = { x: e.clientX, y: e.clientY }; };
  const suSu = (e: PointerEvent) => {
    if (!giu || !corrente) return;
    const mosso = Math.hypot(e.clientX - giu.x, e.clientY - giu.y);
    giu = null;
    if (mosso > 6) return;
    const r = canvas.getBoundingClientRect();
    raggio.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const colpo = raggio.intersectObject(corrente.oggetto, true).find((c) => Array.isArray(c.object.userData.strati) && c.instanceId !== undefined);
    onSeleziona(colpo ? (colpo.object.userData.strati as number[])[colpo.instanceId!] : null);
  };
  const perso = (e: Event) => { e.preventDefault(); onErrore(); };
  canvas.addEventListener("pointerdown", suGiu);
  canvas.addEventListener("pointerup", suSu);
  canvas.addEventListener("webglcontextlost", perso);

  return {
    /** Sostituisce il modello mantenendo l'inquadratura scelta dall'utente. */
    imposta(m: Modello3D) {
      const primo = !corrente;
      if (corrente) {
        scene.remove(corrente.oggetto);
        libera(corrente.oggetto);
      }
      corrente = m;
      scene.add(m.oggetto);
      const precedente = distanza;
      distanza = (m.raggio / Math.sin((camera.fov * Math.PI) / 360)) * 0.95;
      controls.minDistance = distanza * 0.45;
      controls.maxDistance = distanza * 2.2;
      if (primo) {
        ridimensiona();
        inquadra(false);
      } else {
        // Stesso punto di vista, adattato alla grandezza del nuovo modello.
        const v = camera.position.clone().sub(controls.target).multiplyScalar(distanza / precedente);
        controls.target.setY(m.centroY);
        camera.position.copy(controls.target).add(v);
        controls.update();
        disegna();
      }
    },
    ripristina: () => inquadra(false),
    dallAlto: () => inquadra(true),
    zoom(fattore: number) {
      const v = camera.position.clone().sub(controls.target);
      v.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, v.length() * fattore)));
      camera.position.copy(controls.target).add(v);
      controls.update();
      disegna();
    },
    ruota(gradi: number) {
      if (corrente?.ruotabili?.length) {
        corrente.ruotabili.forEach((o) => { o.rotation.y += (gradi * Math.PI) / 180; });
        disegna();
        return;
      }
      const v = camera.position.clone().sub(controls.target).applyAxisAngle(new Vector3(0, 1, 0), (gradi * Math.PI) / 180);
      camera.position.copy(controls.target).add(v);
      controls.update();
      disegna();
    },
    ridimensiona,
    dispose() {
      chiuso = true;
      cancelAnimationFrame(richiesto);
      canvas.removeEventListener("pointerdown", suGiu);
      canvas.removeEventListener("pointerup", suSu);
      canvas.removeEventListener("webglcontextlost", perso);
      controls.dispose();
      if (corrente) libera(corrente.oggetto);
      renderer.dispose();
    },
  };
}

export type Visualizzatore = ReturnType<typeof creaVisualizzatore>;
