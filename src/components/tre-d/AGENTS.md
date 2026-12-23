# src/components/tre-d

- 3D models go through the shared lazy viewer `src/components/tre-d/Visualizzatore3D.tsx` (one active viewer, render on demand, 2D fallback with the same counts, device preference in `src/lib/preferenze3d.ts`); pallet counts come only from `src/lib/pallet.ts`, per product, never mixing configurations.
