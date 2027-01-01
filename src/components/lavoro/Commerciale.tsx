import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useReorderPairs } from "@/hooks/useReorderPairs";
import { useCanvass } from "@/hooks/useCanvass";
import { useBrands } from "@/hooks/useBrands";
import { useDeals, useCreateDeal, useUpdateDeal, type Deal } from "@/hooks/useDeals";
import { useRicontatto } from "@/hooks/useRicontatto";
import { useCompetitorProducts } from "@/hooks/useCompetitorProducts";
import { CompetitorSection } from "@/components/visite/CompetitorSection";
import { chiediAssistente } from "@/lib/assistente";
import { add, group, sum, days, median, periodi, destinatario } from "@/lib/lavoro";
import { PickOne, Lista, Tiles, Azioni, Wait } from "./base";
import { useArticoli, useScelta, date, euro, money, urlOrdine, today } from "./dati";
type Occ = { a: string; p?: string; title: string; why: string; value: number | null };
/** Il ricontatto di una trattativa diventa un promemoria personale; se non riesce lo dice. */
function useRicontattoTrattativa() {
  const { fissa, chiudi } = useRicontatto();
  const ricorda = async (x: Pick<Deal, "id" | "title" | "client_id" | "company_id">, giorno: string, nota: string | null) => {
    const ok = await fissa({
      scheda: x.id,
      titolo: "Trattativa · " + x.title,
      descrizione: nota?.trim() || null,
      giorno,
      cliente_id: x.client_id,
      azienda_id: x.company_id,
    });
    if (!ok) toast.warning("Trattativa salvata, ma senza promemoria. Aggiungilo da Promemoria.");
  };
  return { ricorda, chiudi };
}
function Proposta({ x, c, nome }: { x: Occ; c: string; nome: string }) {
  const save = useCreateDeal(),
    { ricorda } = useRicontattoTrattativa(),
    deals = useDeals("open");
  const existing = deals.data?.find((d) => d.client_id === c && d.company_id === x.a && d.title === x.title);
  const [val, set] = useState(String(Math.round(x.value || 0))),
    [when, setWhen] = useState(add(today(), 1));
  return (
    <>
      <Azioni c={c} a={x.a} p={x.p} />
      {existing ? (
        <Link className="action" to="/lavoro/trattative">
          Trattativa aperta →
        </Link>
      ) : (
        <details>
          <summary>Apri trattativa</summary>
          <div className="controls">
            <label>
              Valore stimato €<input type="number" min={0} value={val} onChange={(e) => set(e.target.value)} />
            </label>
            <label>
              Ricontatta il
              <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
            </label>
          </div>
          <button
            className="go"
            disabled={!deals.isSuccess || save.isPending || save.isSuccess || !val || +val < 0 || !when}
            onClick={() =>
              save.mutate(
                {
                  client_id: c,
                  company_id: x.a,
                  title: x.title,
                  status: "open",
                  goal: null,
                  estimated_value: +val,
                  probability: 50,
                  next_action_date: when,
                  next_action_note: x.why,
                  notes: null,
                },
                { onSuccess: (d) => void ricorda(d, when, x.why) },
              )
            }
          >
            Salva con probabilità iniziale 50%
          </button>
        </details>
      )}
      <button
        className="action"
        onClick={() =>
          chiediAssistente(
            "Prepara una bozza commerciale senza inviare nulla per il cliente " +
              nome +
              ". " +
              x.title +
              ". " +
              x.why +
              ". Non citare altri clienti.",
          )
        }
      >
        Bozza con DOT
      </button>
    </>
  );
}
export function Occasioni() {
  const { cs, cm, am, items, pm, sales, queries, oggi } = useArticoli(),
    [c, setC] = useScelta("cliente"),
    pairs = useReorderPairs(),
    promo = useCanvass(),
    brands = useBrands(),
    rivals = useCompetitorProducts(c);
  const cliente = cm.get(c),
    proposte: Occ[] = [];
  const paid = items.filter((x) => x.paid),
    own = paid.filter((x) => x.c === c),
    local = cs.filter(
      (x) =>
        x.id !== c &&
        !!cliente?.provincia &&
        !!cliente.tipologia_cliente &&
        x.provincia === cliente.provincia &&
        x.tipologia_cliente === cliente.tipologia_cliente,
    );
  const ids = new Set(local.map((x) => x.id));
  const brand = (p: string) => pm.get(p)?.brand_id || "";
  const seen = new Set(own.map((x) => brand(x.p)));
  const delay = (pairs.data || [])
    .filter((r) => r.da_ricontattare && (!c || r.cliente_id === c))
    .sort((a, b) => b.giorni_ritardo - a.giorni_ritardo);
  if (cliente) {
    for (const [id, xs] of group(
      paid.filter((x) => ids.has(x.c) && days(oggi, x.d) <= 365 && brand(x.p) && !seen.has(brand(x.p))),
      (x) => brand(x.p),
    )) {
      const n = new Set(xs.map((x) => x.c)).size;
      if (n < 2) continue;
      const best = [...group(xs, (x) => x.p)].sort((a, b) => b[1].length - a[1].length)[0][0];
      proposte.push({
        title: "Presenta " + (brands.data?.find((b) => b.id === id)?.name || pm.get(best)?.nome),
        p: best,
        a: pm.get(best)!.azienda_id,
        why: `Nessun acquisto registrato del marchio. Lo comprano ${n} clienti su ${local.length} della stessa tipologia in provincia di ${cliente.provincia} negli ultimi 365 giorni. Parti da ${pm.get(best)?.nome}.`,
        value: median(xs.map((x) => x.eur)),
      });
    }
    for (const [p, xs] of group(own, (x) => x.p)) {
      const x = xs[0],
        n = days(oggi, x.d);
      if (!pm.has(p)) continue;
      if (n >= 90 && sales.some((s) => s.c === c && s.a === x.a && s.d > x.d))
        proposte.push({
          title: "Recupera " + pm.get(p)!.nome,
          p,
          a: x.a,
          value: x.eur,
          why: `Assente da ${n} giorni nonostante altri ordini alla mandante. Verifica le giacenze.`,
        });
      else if (xs.some((y) => days(oggi, y.d) >= 322 && days(oggi, y.d) <= 366) && n >= 45)
        proposte.push({
          title: "Stagione · " + pm.get(p)!.nome,
          p,
          a: x.a,
          value: x.eur,
          why: "Acquistato nello stesso periodo o nelle sei settimane successive un anno fa. Verifica il fabbisogno.",
        });
    }
    for (const x of promo.data || [])
      if (
        x.attivo &&
        destinatario(x, c) &&
        periodi(x).some((d) => d.data_fine >= oggi && d.data_inizio <= add(oggi, 30))
      )
        proposte.push({
          title: "Canvass · " + x.nome,
          a: x.azienda_id,
          why: "Promozione attiva o in partenza entro 30 giorni. Verifica condizioni e disponibilità.",
          value: null,
        });
    for (const r of rivals.data || []) {
      const p = pm.get(r.nostro_prodotto_id || "");
      if (p && r.stato === "da_attaccare")
        proposte.push({
          title: "Alternativa · " + p.nome,
          a: p.azienda_id,
          p: p.id,
          why: `Confronta formato e condizioni con ${r.marca || ""} ${r.nome}.`,
          value: null,
        });
    }
  }
  return (
    <Wait qs={[...queries, pairs, promo, brands, rivals]}>
      <section className="box">
        <PickOne label="Cliente" empty="Tutti i riordini in ritardo" v={c} set={setC} list={cs} />
        {!c && (
          <small>
            Seleziona un cliente per verificare marchi mancanti, stagionalità, promozioni e concorrenti.
          </small>
        )}
        {cliente && (
          <>
            <small>
              Importi indicativi dalla mediana per referenza dei clienti simili o dall’ultimo acquisto. Dipendono
              dalla completezza dello storico.
            </small>
            <Lista
              rows={proposte.sort((a, b) => (b.value || 0) - (a.value || 0))}
              empty="Nessuna proposta supportata dallo storico disponibile."
              render={(x) => (
                <details className="line" key={c + x.title + x.a + x.p}>
                  <summary>
                    {x.title} {x.value != null && " · " + euro(x.value)}
                    <small>
                      {am.get(x.a)?.nome} · {x.why}
                    </small>
                  </summary>
                  <Proposta x={x} c={c} nome={cliente.nome} />
                </details>
              )}
            />
          </>
        )}
      </section>
      <section className="box">
        <h2>Da ricontattare · {delay.length}</h2>
        <Lista
          rows={delay}
          render={(r) => (
            <details key={r.id} className="line">
              <summary>
                {r.cliente_nome} · {r.azienda_nome}
                <small>
                  {r.giorni_ritardo} giorni di ritardo · ultimo ordine {euro(r.ultimo_importo)}
                </small>
              </summary>
              <Proposta
                c={r.cliente_id}
                nome={r.cliente_nome}
                x={{
                  a: r.azienda_id,
                  title: "Riordino " + r.azienda_nome,
                  value: r.ultimo_importo,
                  why: "Verifica le scorte dopo l’ordine del " + date(r.ultimo_ordine_data),
                }}
              />
              {!c && (
                <button
                  className="action"
                  onClick={() => {
                    setC(r.cliente_id);
                    window.scrollTo(0, 0);
                  }}
                >
                  Altre opportunità
                </button>
              )}
            </details>
          )}
        />
      </section>
    </Wait>
  );
}
export function Matrice() {
  const { cs, as, ps, sales, items, queries, oggi } = useArticoli(),
    pairs = useReorderPairs(),
    [c, setC] = useScelta("cliente"),
    [a, setA] = useScelta("azienda"),
    [key, select] = useState(""),
    [q, search] = useState("");
  const list = a ? ps.filter((x) => x.azienda_id === a) : as;
  const map = a
    ? group(
        items.filter((x) => x.c === c && x.a === a && x.paid),
        (x) => x.p,
      )
    : group(
        sales.filter((x) => x.c === c),
        (x) => x.a,
      );
  const states = new Map(pairs.data?.filter((p) => p.cliente_id === c).map((p) => [p.azienda_id, p.stato]));
  const rows = list.filter((x) => x.nome.toLowerCase().includes(q.toLowerCase()));
  const sel = list.find((x) => x.id === key),
    xs = map.get(key) || [];
  return (
    <Wait qs={[...queries, pairs]}>
      <section className="box">
        <div className="controls">
          <PickOne
            label="Cliente"
            v={c}
            set={(x) => {
              setC(x);
              select("");
            }}
            list={cs}
          />
          <PickOne
            label="Mandante"
            v={a}
            set={(x) => {
              setA(x);
              select("");
              search("");
            }}
            list={as}
            empty="Confronta le mandanti"
          />
        </div>
        {c && (
          <>
            <input
              aria-label="Cerca nella matrice"
              placeholder="Filtra per nome"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <small>
              {a
                ? "Per prodotto conta l’ultimo acquisto pagato. Evidenziati i fermi da 90 giorni."
                : "Frequenza dal motore Riordino. Scegli una mandante per vedere i prodotti."}{" "}
              «Mai» si riferisce ai soli ordini documentati.
            </small>
            {sel && (
              <section className="box">
                <h2>{sel.nome}</h2>
                <Tiles
                  data={{ Acquisti: xs.length, Ultimo: date(xs[0]?.d), Valore: euro(sum(xs, (x) => x.eur)) }}
                />
                <Azioni c={c} a={a || key} p={a ? key : undefined} />
                {!a && (
                  <button
                    className="action"
                    onClick={() => {
                      setA(key);
                      select("");
                      search("");
                    }}
                  >
                    Esplora i prodotti
                  </button>
                )}
                {xs.slice(0, 3).map((x) => (
                  <Link className="line" key={x.id} to={urlOrdine(x.id)}>
                    {date(x.d)} · {money(x.eur)} · {x.o.tipo_pagamento} →
                  </Link>
                ))}
              </section>
            )}
            <div className="matrix">
              <Lista
                rows={rows}
                step={40}
                render={(x) => {
                  const last = map.get(x.id)?.[0],
                    s = states.get(x.id);
                  const stato = !last
                    ? "Mai"
                    : a
                      ? days(oggi, last.d) >= 90
                        ? "Fermo ≥90 gg"
                        : "Recente"
                      : s === "ritardo"
                        ? "In ritardo"
                        : s === "regolare"
                          ? "Regolare"
                          : s === "tolleranza"
                            ? "In tolleranza"
                            : "Pochi dati";
                  return (
                    <button
                      aria-pressed={x.id === key}
                      style={
                        {
                          "--dot": !last
                            ? "#9298a0"
                            : ["Fermo ≥90 gg", "In ritardo"].includes(stato)
                              ? "#cf5a24"
                              : ["Recente", "Regolare"].includes(stato)
                                ? "#168269"
                                : "#ca991b",
                        } as CSSProperties
                      }
                      key={x.id}
                      onClick={() => {
                        select(x.id);
                        window.scrollTo(0, 0);
                      }}
                    >
                      {x.nome}
                      <small>{stato}</small>
                      {last && euro(last.eur)}
                    </button>
                  );
                }}
              />
            </div>
          </>
        )}
      </section>
    </Wait>
  );
}
export function Trattative() {
  const q = useDeals(),
    update = useUpdateDeal(),
    { ricorda, chiudi } = useRicontattoTrattativa(),
    [filter, set] = useState("open");
  const rows = (q.data || []).filter((x) => x.status === filter);
  return (
    <Wait qs={[q]}>
      <section className="box">
        <div className="actions">
          {["open", "won", "lost"].map((s, i) => (
            <button className={s === filter ? "go" : "action"} onClick={() => set(s)} key={s}>
              {["Aperte", "Vinte", "Perse"][i]}
            </button>
          ))}
          <Link to="/lavoro/occasioni" className="action">
            Da opportunità
          </Link>
        </div>
        <Tiles
          data={{
            Trattative: rows.length,
            Valore: euro(sum(rows, (x) => x.estimated_value)),
            ...(filter === "open"
              ? { Ponderato: euro(sum(rows, (x) => (x.estimated_value * x.probability) / 100)) }
              : {}),
          }}
        />
        <Lista
          rows={rows}
          render={(x) => (
            <details className="line" key={x.id}>
              <summary>
                {x.cliente?.nome} · {x.title}
                <small>
                  {date(x.next_action_date)} · {euro(x.estimated_value)} · {x.probability}%
                </small>
              </summary>
              <p>{x.next_action_note}</p>
              <Azioni c={x.client_id} a={x.company_id} />
              <form
                className="controls"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const giorno = String(f.get("data")) || null,
                    azione = String(f.get("azione"));
                  update.mutate(
                    {
                      id: x.id,
                      probability: Number(f.get("peso")),
                      next_action_date: giorno,
                      next_action_note: azione,
                    },
                    {
                      onSuccess: () => {
                        if (filter !== "open") return;
                        // Cambiare solo la probabilità non riapre un ricontatto già fatto.
                        const spostato = giorno !== x.next_action_date;
                        if (!giorno) void chiudi(x.id);
                        else if (spostato || (azione !== (x.next_action_note || "") && giorno >= today()))
                          void ricorda(x, giorno, azione);
                      },
                    },
                  );
                }}
              >
                <label>
                  Probabilità %
                  <input type="number" name="peso" min="0" max="100" required defaultValue={x.probability} />
                </label>
                <label>
                  Data
                  <input name="data" type="date" defaultValue={x.next_action_date || ""} />
                </label>
                <label>
                  Azione
                  <input name="azione" defaultValue={x.next_action_note || ""} />
                </label>
                <button className="go" disabled={update.isPending}>
                  Aggiorna
                </button>
              </form>
              <div className="actions">
                {(["open", "won", "lost"] as const).map(
                  (s, i) =>
                    s !== filter && (
                      <button
                        key={s}
                        className="action"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate(
                            { id: x.id, status: s },
                            {
                              onSuccess: () => {
                                if (s !== "open") void chiudi(x.id);
                                else if (x.next_action_date && x.next_action_date >= today())
                                  void ricorda(x, x.next_action_date, x.next_action_note);
                              },
                            },
                          )
                        }
                      >
                        {["Riapri", "Segna vinta", "Segna persa"][i]}
                      </button>
                    ),
                )}
              </div>
            </details>
          )}
        />
      </section>
    </Wait>
  );
}
export function Concorrenza() {
  const [c, set] = useScelta("cliente"),
    { cs, pm, queries } = useArticoli(),
    q = useCompetitorProducts(c);
  return (
    <Wait qs={[...queries, q]}>
      <section className="box">
        <PickOne label="Cliente" v={c} set={set} list={cs} />
        {c && (
          <>
            <h2>Rilevazioni per data</h2>
            <small>Per conservare lo storico aggiungi una nuova rilevazione a ogni variazione.</small>
            <Lista
              rows={[...(q.data || [])].sort((a, b) => b.created_at.localeCompare(a.created_at))}
              render={(x) => (
                <div className="line" key={x.id}>
                  {date(x.created_at)} · {x.marca} {x.nome} {x.formato} · {money(x.prezzo_acquisto)}
                  <small>
                    {pm.get(x.nostro_prodotto_id)?.nome}{" "}
                    {x.nostro_prezzo != null && " · differenza " + money(x.nostro_prezzo - x.prezzo_acquisto)}
                  </small>
                </div>
              )}
            />
            <CompetitorSection key={c} clienteId={c} />
          </>
        )}
      </section>
    </Wait>
  );
}
