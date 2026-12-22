import {
  BoxGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Shape, WebGLRenderer,
} from "three";

// Questo modulo, compresa la dipendenza Three, viene richiesto solo con WebGL attivo.
export function animaSigillo(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, onError: () => void) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, .1, 25);
  camera.position.z = 5.8;
  const badge = new Group();
  let frame = 0;
  const dispose = () => {
    cancelAnimationFrame(frame);
    scene.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    renderer.dispose();
  };

  try {
    const size = Math.min(900, Math.ceil(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
    renderer.setSize(size, size, false);
    scene.add(badge, new HemisphereLight(0xffffff, 0x92b7b0, 1.45));
    const key = new DirectionalLight(0xffffff, 2.25);
    key.position.set(-3, 5, 5);
    const rim = new DirectionalLight(0xcffff2, 3);
    rim.position.set(3, 4, -2);
    scene.add(key, rim);

    const seal = new Shape();
    for (let i = 0; i < 240; i++) {
      const a = i * Math.PI / 120;
      const r = 1.19 + .067 * Math.cos(12 * a);
      const x = r * Math.cos(a), y = r * Math.sin(a);
      if (i === 0) seal.moveTo(x, y);
      else seal.lineTo(x, y);
    }
    seal.closePath();
    const base = new Mesh(
      new ExtrudeGeometry(seal, { depth: .3, bevelSize: .095, bevelThickness: .09, bevelSegments: 6 }),
      new MeshStandardMaterial({ color: 0x10ba73, roughness: .27, metalness: .08 }),
    );
    base.position.z = -.15;
    badge.add(base);

    const tick = new Shape();
    tick.moveTo(-.67, -.02);
    tick.lineTo(-.5, .15);
    tick.lineTo(-.18, -.17);
    tick.lineTo(.49, .5);
    tick.lineTo(.66, .33);
    tick.lineTo(-.18, -.51);
    tick.closePath();
    const check = new Mesh(
      new ExtrudeGeometry(tick, { depth: .08, bevelSize: .028, bevelThickness: .035, bevelSegments: 4 }),
      new MeshStandardMaterial({ color: 0xffffff, roughness: .32 }),
    );
    check.position.z = .24;
    badge.add(check);

    const colors = [0xffce26, 0xff7528, 0x37bbfa, 0xe42a17, 0xffffff, 0x29da86];
    const particles = Array.from({ length: 30 }, (_, i) => {
      const piece = new Mesh(new BoxGeometry(.055, .105, .02), new MeshStandardMaterial({ color: colors[i % colors.length] }));
      scene.add(piece);
      return piece;
    });
    const start = performance.now();
    const draw = (now: number) => {
      const t = Math.max(0, (now - start) / 1000);
      const p = Math.min(t / .95, 1) - 1;
      const progress = 1 + 2.1 * p ** 3 + 1.1 * p ** 2;
      badge.scale.setScalar(.24 + .76 * progress);
      badge.rotation.set(.105 + .38 * (1 - progress), -.18 - 6.28 * (1 - progress), .08 * (1 - progress));
      const s = t - .35;
      particles.forEach((piece, i) => {
        piece.visible = s > 0 && s < 1.4;
        if (!piece.visible) return;
        const a = i * 2.4, r = .9 + s * (1.3 + i % 5 * .35);
        piece.position.set(r * Math.cos(a), r * Math.sin(a) + 1.2 * s - 2.1 * s * s, -.5);
        piece.rotation.set(a + 5 * s, 4 * s, a - 2 * s);
        piece.scale.setScalar(1 - s / 1.4);
      });
      renderer.render(scene, camera);
      if (s < 1.4) frame = requestAnimationFrame(now => {
        try { draw(now); } catch { onError(); }
      });
    };
    draw(start);
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
