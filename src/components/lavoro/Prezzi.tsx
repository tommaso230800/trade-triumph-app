import { useState } from "react";
import { Link } from "react-router-dom";
import { PickOne, Lista, Tiles, Wait } from "./base";
import { useArticoli, useScelta, date, money, urlOrdine } from "./dati";
import { articoli, median, type Row, type Sale } from "@/lib/lavoro";
export function Prezzi() {
  const { items, ps, cs, cm, queries } = useArticoli(),
    [p, P] = useScelta("prodotto"),
    [c, C] = useScelta("cliente"),
    [q, Q] = useState("");
  const xs = items.filter((x) => x.p === p && (!c || x.c === c) && x.price != null),
    prices = xs.map((x) => x.price);
  return (
    <Wait qs={queries}>
      <section className="box">
        <div className="controls">
          <PickOne label="Cliente" empty="Tutti" v={c} set={C} list={cs} />
          <label>
            Filtra prodotti
            <input type="search" value={q} onChange={(e) => Q(e.target.value)} />
          </label>
          <PickOne
            label="Referenza"
            v={p}
            set={P}
            list={ps
              .filter((x) => x.id === p || [x.nome, x.codice].join(" ").toLowerCase().includes(q.toLowerCase()))
              .map((x) => ({ ...x, nome: [x.nome, x.formato, x.codice].filter(Boolean).join(" · ") }))}
          />
        </div>
        <small>
          Netto per pezzo sul totale commerciale ripartito, con sconti e omaggi della stessa referenza. Escluse
          confezioni non documentate. Verifica eventuali cambi di formato e accise a parte.
        </small>
        {xs.length > 0 && (
          <Tiles
            data={{
              Ultimo: money(prices[0], 3),
              Mediana: money(median(prices), 3),
              Minimo: money(Math.min(...prices), 3),
              Massimo: money(Math.max(...prices), 3),
            }}
          />
        )}
        <Lista
          rows={xs}
          empty={p ? "Nessun prezzo confrontabile" : "Scegli una referenza"}
          render={(x) => (
            <Link className="line" key={x.id} to={urlOrdine(x.id)}>
              <b>{money(x.price, 3)}</b> · {cm.get(x.c)?.nome}
              <small>
                {date(x.d)} · {x.qty} pezzi · {x.gratis} cartoni omaggio
              </small>
            </Link>
          )}
        />
      </section>
    </Wait>
  );
}
type Input = { c: string; rows: Row[]; eur: number };
function Storico({ c, rows, eur }: Input) {
  const { items, pm, queries } = useArticoli();
  const now = articoli([{ id: "draft", eur } as Sale], rows);
  return (
    <Wait qs={queries}>
      {now.map((x) => {
        const last = items.find((y) => y.c === c && y.p === x.p && y.price != null);
        const low = last && x.price != null && x.price < last.price - 0.0005;
        return (
          <p key={x.p} className={low ? "py-2 font-semibold text-destructive" : "py-2"}>
            {pm.get(x.p)?.nome} · {x.price == null ? "N/D" : money(x.price, 3)}{" "}
            {last
              ? ` · ${low ? "Sotto l’ultimo prezzo" : "Ultimo"} ${money(last.price, 3)} del ${date(last.d)}`
              : " · nessun precedente"}
          </p>
        );
      })}
    </Wait>
  );
}
export function Confronto(input: Input) {
  const [open, set] = useState(false);
  return (
    <details className="rounded-xl border px-3 py-2 text-sm" onToggle={(e) => set(e.currentTarget.open)}>
      <summary className="cursor-pointer py-2">Confronta il netto per pezzo con l’ultimo ordine</summary>
      {open && <Storico {...input} />}
    </details>
  );
}
