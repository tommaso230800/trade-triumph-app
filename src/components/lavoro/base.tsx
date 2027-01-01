import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
export function Wait({ qs, children }: { qs: { isLoading: boolean; isError: boolean }[]; children: ReactNode }) {
  if (qs.some((q) => q.isError))
    return (
      <section className="box" role="alert">
        Dati incompleti. Controlla la connessione e riprova.
        <button className="action" onClick={() => location.reload()}>
          Ricarica
        </button>
      </section>
    );
  if (qs.some((q) => q.isLoading)) return <p role="status">Aggiorno i dati…</p>;
  return <>{children}</>;
}
export function PickOne({
  label,
  list,
  v,
  set,
  empty = "Seleziona",
}: {
  label: string;
  list: { id: string; nome: string }[];
  v: string;
  set: (v: string) => void;
  empty?: string;
}) {
  return (
    <label>
      {label}
      <select value={v} onChange={(e) => set(e.target.value)}>
        <option value="">{empty}</option>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.nome}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Tiles({ data }: { data: Record<string, ReactNode> }) {
  return (
    <div className="tiles">
      {Object.entries(data).map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v ?? "N/D"}</strong>
        </div>
      ))}
    </div>
  );
}
export function Lista<T>({
  rows,
  render,
  empty = "Nessun risultato",
  step = 16,
}: {
  rows: T[];
  render: (x: T) => ReactNode;
  empty?: string;
  step?: number;
}) {
  const [max, set] = useState(step);
  return rows.length ? (
    <>
      {rows.slice(0, max).map(render)}
      {rows.length > max && (
        <button className="action" onClick={() => set(max + step)}>
          Mostra altri · {rows.length - max}
        </button>
      )}
    </>
  ) : (
    <small>{empty}</small>
  );
}
export function Azioni({ c, a, p }: { c: string; a?: string; p?: string }) {
  return (
    <div className="actions">
      <Link className="go" to={"/prepara-visita?cliente=" + c}>
        Prepara visita
      </Link>
      <Link
        className="action"
        to={"/ordini?nuovo=1&cliente=" + c}
        state={
          a
            ? {
                prefill: {
                  cliente_id: c,
                  azienda_id: a,
                  righe: p ? [{ prodotto_id: p, quantita_cartoni: 1 }] : [],
                  origine: "riordino",
                },
              }
            : undefined
        }
      >
        {p ? "Proponi 1 cartone" : "Nuovo ordine"}
      </Link>
      <Link className="action" to={"/clienti/" + c + "?tab=condizioni"}>
        Condizioni
      </Link>
    </div>
  );
}
