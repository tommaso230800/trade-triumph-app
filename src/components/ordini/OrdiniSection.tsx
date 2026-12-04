import type { ReactNode } from "react";

/**
 * Sezione della pagina Ordini: titolo e nota sopra, contenuto senza un
 * ulteriore riquadro attorno (le card e la tabella hanno già il loro bordo).
 */
export function OrdiniSection({
  title,
  icon,
  note,
  children,
}: {
  title: string;
  icon?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold tracking-tight text-scatto-ink">
          {icon && <span className="text-scatto-muted">{icon}</span>}
          {title}
        </h2>
        {note && <p className="text-xs text-scatto-muted">{note}</p>}
      </header>
      {children}
    </section>
  );
}
