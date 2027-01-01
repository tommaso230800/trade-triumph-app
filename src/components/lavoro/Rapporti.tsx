import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { leggiTutto } from "@/lib/ordiniContabili";
import { sum, group, add, reale, logistica } from "@/lib/lavoro";
import { PickOne, Lista, Tiles, Wait } from "./base";
import { useArticoli, useBase, date, euro, pct, urlOrdine } from "./dati";
export function Territorio() {
  const { sales, as, cs, cm, queries, oggi } = useBase();
  const [a, A] = useState(""),
    [da, D] = useState(add(oggi, -364)),
    [al, F] = useState(oggi),
    [c, C] = useState(""),
    [b, B] = useState(""),
    [level, L] = useState("provincia");
  const rows = sales.filter((x) => (!a || x.a === a) && x.d >= da && x.d <= al);
  const zone = [...group(rows, (x) => cm.get(x.c)?.[level] || "N/D")]
    .map(([n, xs]) => ({ n, xs, v: sum(xs, (x) => x.eur) }))
    .sort((a, b) => b.v - a.v);
  const total = sum(rows, (x) => x.eur);
  return (
    <Wait qs={queries}>
      <section className="box">
        <div className="controls">
          <PickOne label="Mandante" list={as} v={a} set={A} empty="Tutte" />
          <label>
            Dal
            <input type="date" value={da} max={al} onChange={(e) => D(e.target.value)} />
          </label>
          <label>
            Al
            <input type="date" value={al} min={da} max={oggi} onChange={(e) => F(e.target.value)} />
          </label>
        </div>
        <div className="actions">
          {["provincia", "citta", "tipologia_cliente", "consorzio"].map((x, i) => (
            <button key={x} className={level === x ? "go" : "action"} onClick={() => L(x)}>
              {["Provincia", "Città", "Tipologia", "Consorzio"][i]}
            </button>
          ))}
          <Link className="action" to="/mappa">
            Mappa
          </Link>
        </div>
        <small>Ordini con data, cliente e mandante documentati. Totale {euro(total)}.</small>
        <Lista
          rows={zone}
          step={8}
          render={(z) => (
            <details key={z.n}>
              <summary>
                {z.n} · {euro(z.v)} · {pct(z.v, total)}
                <progress className="block h-2 w-full" value={Math.max(0, z.v)} max={Math.max(1, zone[0].v)} />
              </summary>
              {[...group(z.xs, (x) => x.c)].map(([id, xs]) => (
                <button
                  key={id}
                  className="action"
                  onClick={() => {
                    if (!c) C(id);
                    else B(id);
                  }}
                >
                  {cm.get(id)?.nome || "Cliente storico"} · {euro(sum(xs, (x) => x.eur))} +
                </button>
              ))}
            </details>
          )}
        />
      </section>
      <section className="box">
        <h2>Confronta clienti</h2>
        <div className="controls">
          {[c, b].map((id, i) => {
            const xs = rows.filter((x) => x.c === id),
              v = sum(xs, (x) => x.eur);
            return (
              <div key={i}>
                <PickOne label={"Cliente " + (i + 1)} list={cs} v={id} set={i ? B : C} />
                {id && (
                  <Tiles
                    data={{
                      Totale: euro(v),
                      Ordini: xs.length,
                      Medio: xs.length ? euro(v / xs.length) : null,
                      Ultimo: date(xs[0]?.d),
                      Mandanti: new Set(xs.map((x) => x.a)).size,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </section>
    </Wait>
  );
}
export function Report() {
  const { as, am, items, pm, sales, queries, oggi } = useArticoli();
  const [a, A] = useState(""),
    [m, M] = useState(oggi.slice(0, 7)),
    [busy, B] = useState(false);
  const all = sales.filter((x) => x.a === a),
    xs = all.filter((x) => x.d.startsWith(m)),
    prev = all.filter((x) => x.d.startsWith(String(+m.slice(0, 4) - 1) + m.slice(4)));
  const sumEur = (rs: typeof xs) => sum(rs, (x) => x.eur),
    rev = sumEur(xs),
    before = sumEur(prev);
  const skus = items.filter((x) => x.a === a && x.d.startsWith(m));
  const top = [...group(skus, (x) => x.p)]
    .map(([p, rs]) => ({
      nome: pm.get(p)?.nome || "Referenza storica",
      val: sumEur(rs),
      ct: sum(rs, (x) => x.ct),
      gratis: sum(rs, (x) => x.gratis),
    }))
    .sort((a, b) => b.val - a.val);
  const stats = logistica(xs.map((x) => x.o));
  const months = Array.from({ length: 12 }, (_, i) => m.slice(0, 4) + "-" + String(i + 1).padStart(2, "0")).map(
    (k) => ({ k, v: sumEur(all.filter((x) => x.d.startsWith(k))) }),
  );
  const tiles = {
    "Ordini del mese": xs.length,
    Totale: euro(rev),
    "Clienti attivi": new Set(xs.map((x) => x.c)).size,
    "Anno prima": before ? euro(before) : "N/D",
    "Consegne puntuali": pct(stats.onTime, stats.n),
  };
  async function pdf() {
    B(true);
    try {
      const { jsPDF } = await import("jspdf"),
        doc = new jsPDF();
      let y = 0;
      const header = () => {
        doc.setFillColor(22, 39, 62);
        doc.rect(0, 0, 210, 29, "F");
        doc.setTextColor(255);
        doc.setFontSize(15);
        doc.text("AMG    /    " + m + "    /    Report mensile", 16, 18);
        doc.setTextColor(25, 44, 68);
        y = 42;
      };
      const line = (t: string, bold = false) => {
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(bold ? 13 : 10);
        for (const s of doc.splitTextToSize(t.replace(/\s/g, " "), 176)) {
          if (y > 278) {
            doc.addPage();
            header();
          }
          doc.text(s, 16, y);
          y += bold ? 9 : 7;
        }
      };
      header();
      line(am.get(a)?.nome || "", true);
      line("Ordini documentati al " + date(oggi) + ". Esclusi annullati, sospesi e ricostruzioni.");
      for (const [k, v] of Object.entries(tiles)) line(k + "    " + v);
      line("Referenze per fatturato", true);
      for (const x of top)
        line(x.nome + "    /    " + euro(x.val) + "    /    " + x.ct + " ct + " + x.gratis + " omaggio");
      line("Stagionalità per mese", true);
      for (const x of months.filter((x) => x.k <= oggi.slice(0, 7))) line(x.k + "    " + euro(x.v));
      doc.save("AMG-" + m + "-" + a.slice(0, 8) + ".pdf");
    } catch {
      toast.error("Esportazione non riuscita");
    } finally {
      B(false);
    }
  }
  return (
    <Wait qs={queries}>
      <section className="box">
        <div className="controls">
          <PickOne label="Mandante" list={as} v={a} set={A} />
          <label>
            Mese
            <input
              type="month"
              max={oggi.slice(0, 7)}
              value={m}
              onChange={(e) => {
                if (e.target.value) M(e.target.value);
              }}
            />
          </label>
        </div>
        {am.has(a) && (
          <>
            <Tiles data={tiles} />
            <small>
              Solo ordini documentati. Il PDF è limitato alla mandante selezionata e non include nomi dei clienti o
              provvigioni. L’anno precedente è confrontato per mese intero.
            </small>
            <button className="go" disabled={!xs.length || busy} onClick={pdf}>
              Scarica PDF
            </button>
            <h2>Prodotti del mese</h2>
            <Lista
              rows={top}
              render={(x) => (
                <div className="line" key={x.nome + x.val}>
                  {x.nome} · {euro(x.val)}
                  <small>
                    {x.ct} cartoni + {x.gratis} omaggio
                  </small>
                </div>
              )}
            />
            <h2>Calendario stagionale</h2>
            <div className="tiles">
              {months.map((x) => (
                <button
                  className="action flex-col"
                  key={x.k}
                  disabled={x.k > oggi.slice(0, 7)}
                  onClick={() => M(x.k)}
                >
                  {new Date(x.k + "-01T12:00").toLocaleString("it-IT", { month: "long" })}
                  <b>{x.k > oggi.slice(0, 7) ? "—" : euro(x.v)}</b>
                  <progress
                    className="h-1 w-full"
                    value={Math.max(0, x.v)}
                    max={Math.max(1, ...months.map((x) => x.v))}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </Wait>
  );
}
export function Registro() {
  const { queries, os, cs, cm, am } = useBase(),
    { user } = useAuth(),
    [q, Q] = useState("");
  const audit = useQuery({
    queryKey: ["ordini", "registro", user?.id],
    enabled: !!user,
    queryFn: () =>
      leggiTutto((da, a) =>
        supabase
          .from("ordini_modifiche")
          .select("*")
          .order("created_at", { ascending: false })
          .order("op_id")
          .range(da, a),
      ),
  });
  const map = new Map(os.map((x) => [x.id, x])),
    bad = os.filter((o) => reale(o) && (!o.cliente_id || !o.azienda_id || !o.data_ordine)),
    dups = [
      ...group(
        cs.filter((x) => x.partita_iva?.trim()),
        (x) => x.partita_iva.replace(/\s/g, "").toUpperCase(),
      ),
    ].filter(([, xs]) => xs.length > 1);
  return (
    <Wait qs={queries}>
      <section className="box">
        <h2>Qualità dei dati</h2>
        <Link className="action" to="/pannello-dati">
          Controlla dati
        </Link>
        <details>
          <summary>Ordini con riferimenti incompleti · {bad.length}</summary>
          <Lista
            rows={bad}
            render={(x) => (
              <Link className="line block" key={x.id} to={urlOrdine(x.id)}>
                {x.codice} · manca{" "}
                {[!x.cliente_id && "cliente", !x.azienda_id && "azienda", !x.data_ordine && "data"]
                  .filter(Boolean)
                  .join(", ")}
              </Link>
            )}
          />
        </details>
        <details>
          <summary>Partite IVA ripetute · {dups.length}</summary>
          {dups.map(([k, xs]) => (
            <div className="line" key={k}>
              {k}{" "}
              {xs.map((x) => (
                <Link className="action" key={x.id} to={"/clienti/" + x.id}>
                  {x.nome}
                </Link>
              ))}
            </div>
          ))}
        </details>
      </section>
      <section className="box">
        <h2>Modifiche agli ordini</h2>
        <input
          placeholder="Codice ordine"
          aria-label="Codice ordine"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <Wait qs={[audit]}>
          <Lista
            rows={(audit.data || []).filter(
              (x) => map.has(x.ordine_id) && map.get(x.ordine_id).codice.toLowerCase().includes(q.toLowerCase()),
            )}
            render={(x) => (
              <details className="line" key={x.op_id}>
                <summary>
                  {map.get(x.ordine_id)?.codice} · {new Date(x.created_at).toLocaleString("it-IT")}
                  <small>
                    Versione {x.versione_prima} → {x.versione_dopo}
                  </small>
                </summary>
                <p>
                  {x.righe_nuove} nuove · {x.righe_aggiornate} aggiornate · {x.righe_rimosse} rimosse
                </p>
                {x.cliente_prima !== x.cliente_dopo && (
                  <p>
                    {cm.get(x.cliente_prima)?.nome || "—"} → {cm.get(x.cliente_dopo)?.nome || "—"}
                  </p>
                )}
                {x.azienda_prima !== x.azienda_dopo && (
                  <p>
                    {am.get(x.azienda_prima)?.nome || "—"} → {am.get(x.azienda_dopo)?.nome || "—"}
                  </p>
                )}
                <Link className="action" to={urlOrdine(x.ordine_id)}>
                  Apri ordine
                </Link>
              </details>
            )}
          />
        </Wait>
      </section>
    </Wait>
  );
}
