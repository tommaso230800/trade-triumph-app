import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useCanvass, useContrattiClienti } from "@/hooks/useCanvass";
import { useNotes, useUpsertNote } from "@/hooks/useNotes";
import { fatturatiContratti } from "@/lib/premiContratti";
import { confronto, days, fascia, sum } from "@/lib/lavoro";
import { periodi, destinatario } from "@/lib/lavoro";
import { PickOne, Lista, Tiles, Wait, Azioni } from "./base";
import { useBase, useArticoli, useScelta, date, euro, money, pct } from "./dati";
export function Campagne() {
  const q = useCanvass(),
    { items, queries, oggi } = useArticoli(),
    [id, set] = useScelta("promo");
  const x = q.data?.find((x) => x.id === id);
  const pids = new Set(x?.canvass_prodotti?.map((p) => p.prodotto_id));
  const rows = x
    ? items.filter((i) => i.a === x.azienda_id && destinatario(x, i.c) && (!pids.size || pids.has(i.p)))
    : [];
  return (
    <Wait qs={[q, ...queries]}>
      <section className="box">
        <PickOne
          label="Promozione"
          v={id}
          set={set}
          list={(q.data || []).map((x) => ({ ...x, nome: x.nome + " · " + date(x.data_inizio) })).reverse()}
        />
        <small>
          Ordini con righe disponibili dei destinatari, per{" "}
          {pids.size ? "prodotti in promozione" : "tutta la mandante"}. Il confronto include anche acquisti senza
          agevolazione e altre promo concomitanti. Non misura un effetto causale.
        </small>
      </section>
      {x &&
        periodi(x).map((p) => {
          const r = confronto(rows, p.data_inizio, p.data_fine, oggi);
          return (
            <section className="box" key={p.id}>
              <h2>
                {date(p.data_inizio)} – {date(p.data_fine)}
              </h2>
              {r ? (
                <>
                  <Tiles
                    data={{
                      "Nuovi nello storico": r.nuovi,
                      "Riacquistano dopo": r.repeat,
                      "Variazione su prima": r.prima.eur ? pct(r.durante.eur - r.prima.eur, r.prima.eur) : null,
                    }}
                  />
                  {[r.prima, r.durante, r.dopo, r.anno].map(
                    (w, i) =>
                      w && (
                        <div className="line" key={i}>
                          <b>
                            {["Prima", "Durante", "Dopo", "Un anno prima"][i]} · {date(w.da)} – {date(w.a)}
                          </b>
                          {rows.some((x) => x.d >= w.da && x.d <= w.a) ? (
                            <Tiles
                              data={{
                                Ricavi: euro(w.eur),
                                Acquirenti: w.buyers.size,
                                Cartoni: w.ct,
                                Omaggio: w.gratis,
                              }}
                            />
                          ) : (
                            <small>Nessuna riga osservata nel periodo.</small>
                          )}
                        </div>
                      ),
                  )}
                  <small>
                    Il periodo successivo appare dalla fine della promo e cresce fino alla stessa durata. I nuovi
                    clienti dipendono dallo storico disponibile.
                  </small>
                </>
              ) : (
                <small>Promozione non ancora iniziata.</small>
              )}
            </section>
          );
        })}
    </Wait>
  );
}
export function Pfa() {
  const q = useContrattiClienti(),
    notes = useNotes(),
    save = useUpsertNote(),
    { queries, os, cs, oggi } = useBase();
  const [anno, Y] = useState(oggi.slice(0, 4)),
    [order, O] = useState("");
  const calc = fatturatiContratti(
      os.map(({ ordini_righe, ...o }) => o),
      cs,
    ),
    fine = anno + "-12-31",
    avviso = fascia(fine, oggi);
  const list = (q.data || []).filter((x) => String(x.anno) === anno);
  const years = [...new Set([oggi.slice(0, 4), ...(q.data || []).map((x) => String(x.anno))])].sort().reverse();
  return (
    <Wait qs={[q, notes, ...queries]}>
      <section className="box">
        <div className="controls">
          <label>
            Anno
            <select value={anno} onChange={(e) => Y(e.target.value)}>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
          <label>
            Simula prossimo ordine €
            <input type="number" min={0} value={order} onChange={(e) => O(e.target.value)} />
          </label>
        </div>
        <small>
          Simulazione separata per contratto con scaglioni cumulabili, sugli ordini conteggiati. Proiezione lineare
          indicativa dopo 30 giorni, senza correzione stagionale. Avvisi a 90, 60, 30 e 15 giorni da fine anno.
        </small>
        {avviso && (
          <strong>
            Entro {avviso} giorni scadono i contratti dell’anno · {days(fine, oggi)} giorni rimasti
          </strong>
        )}
        <Link className="action" to="/canvass?tab=contratti">
          Apri contratti
        </Link>
      </section>
      <section className="box">
        <h2>Premi per contratto</h2>
        <Lista
          rows={list}
          empty="Nessun contratto per l’anno scelto."
          render={(x) => {
            const val = calc(x),
              sim = val + Math.max(0, +order),
              elapsed = days(oggi, anno + "-01-01") + 1;
            const levels: { soglia_fatturato: number | null; percentuale_premio: number }[] = (
              x.contratti_obbiettivi?.length ? x.contratti_obbiettivi : [x]
            )
              .slice()
              .sort((a, b) => a.soglia_fatturato - b.soglia_fatturato);
            const premio = (v: number) =>
              sum(levels, (l) => (v >= (l.soglia_fatturato || 0) ? (v * l.percentuale_premio) / 100 : 0));
            const next = levels.find((l) => l.soglia_fatturato > val);
            // Un contratto di consorzio ha comunque un cliente di riferimento nel database: qui conta il consorzio.
            const nome = x.is_consorzio ? x.consorzio : x.clienti?.nome;
            const title = `PFA ${anno} · ${nome} · ${x.aziende?.nome} · ${x.id}`;
            const n = notes.data?.find((n) => n.titolo === title),
              actual = n?.contenuto?.match(/^Riconosciuto € ([\d.]+)/)?.[1];
            return (
              <details key={x.id} className="line">
                <summary>
                  {nome} · {x.aziende?.nome}
                  <small>
                    {euro(val)} · {next ? "mancano " + money(next.soglia_fatturato - val) : "Soglie raggiunte"}
                    {next && sim >= next.soglia_fatturato && " · raggiungibile col prossimo ordine"}
                  </small>
                </summary>
                <Tiles
                  data={{
                    Stimato: money(premio(val)),
                    "Con ordine": money(premio(sim)),
                    "Ricavi proiettati":
                      elapsed >= 30 && fine >= oggi
                        ? euro((val * (days(fine, anno + "-01-01") + 1)) / elapsed)
                        : null,
                    Riconosciuto: actual ? money(+actual) : null,
                    Scostamento: actual ? money(+actual - premio(val)) : null,
                  }}
                />
                {levels.map((l, i) => (
                  <div key={i}>
                    {l.percentuale_premio}% da {money(l.soglia_fatturato || 0)} ·{" "}
                    {val >= (l.soglia_fatturato || 0) ? "Raggiunto" : "mancano " + money(l.soglia_fatturato - val)}
                  </div>
                ))}
                {x.cliente_id && !x.is_consorzio && <Azioni c={x.cliente_id} a={x.azienda_id} />}
                <form
                  className="controls"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    save.mutate(
                      {
                        id: n?.id,
                        titolo: title,
                        cliente_id: x.is_consorzio ? null : x.cliente_id,
                        azienda_id: x.azienda_id,
                        categoria: "azienda",
                        contenuto: `Riconosciuto € ${f.get("val")}\n${f.get("nota")}`,
                      },
                      { onSuccess: () => toast.success("Premio riconosciuto registrato") },
                    );
                  }}
                >
                  <label>
                    Riconosciuto €
                    <input type="number" name="val" required step=".01" min="0" defaultValue={actual} />
                  </label>
                  <label>
                    Riferimento
                    <input name="nota" defaultValue={n?.contenuto?.split("\n").slice(1).join(" ")} />
                  </label>
                  <button className="action" disabled={save.isPending}>
                    Registra nelle note
                  </button>
                </form>
              </details>
            );
          }}
        />
      </section>
    </Wait>
  );
}
