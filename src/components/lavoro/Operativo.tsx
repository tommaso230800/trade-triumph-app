import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDettaglioMail } from "@/hooks/useMail";
import { useChiudiConsegne, type Ordine } from "@/hooks/useOrdini";
import { useNotes, useUpsertNote } from "@/hooks/useNotes";
import { useRicontatto } from "@/hooks/useRicontatto";
import { useVisitReports } from "@/hooks/useVisitReports";
import { chiediAssistente } from "@/lib/assistente";
import {
  add,
  group,
  sum,
  reale,
  attribuisci,
  logistica,
  propostaMail,
  consegnaAperta,
  consegneDaChiudere,
} from "@/lib/lavoro";
import { PickOne, Lista, Tiles, Wait } from "./base";
import { useBase, useScelta, date, euro, pct, urlOrdine, today } from "./dati";
import { eMateriale, eResoOReclamo, TIPI_MATERIALE, TIPI_RESO } from "./registro";
const stati = {
  da_consegnare: "Da consegnare",
  in_consegna: "In transito",
  consegnata: "Consegnata",
  parziale: "Parziale",
  problema: "Con problema",
};
const problemi = ["ritardo", "rottura_stock", "danneggiato", "indirizzo_errato", "rifiutato", "altro"];
function Scheda({ o, close, mail }: { o: Ordine; close: () => void; mail: string | null }) {
  const qc = useQueryClient(),
    [stato, S] = useState(o.stato_consegna || "da_consegnare"),
    [prob, P] = useState(o.problema_consegna || ""),
    [prev, D] = useState(o.data_consegna_prevista || ""),
    [eff, E] = useState(o.data_consegna_effettiva || ""),
    [note, N] = useState(o.note_consegna || "");
  const [versione] = useState(o.version);
  const enabled = useAgenteEmailAbilitato().abilitato;
  const q = useDettaglioMail(enabled && mail && /^[a-z0-9_-]+$/i.test(mail) ? mail : null),
    m = q.data,
    legata = m && !m.prova && m.collegamenti.some((c) => c.tipo === "ordine" && c.id === o.id);
  const draft = propostaMail(legata ? [m.oggetto, m.testo?.nuovo, m.testo?.inoltro?.testo].join(" ") : "");
  const save = useMutation({
    mutationFn: async () => {
      if (versione == null || versione !== o.version) throw Error();
      const { error } = await supabase
        .from("ordini")
        .update({
          stato_consegna: stato,
          problema_consegna: stato === "problema" || stato === "parziale" ? prob || null : null,
          data_consegna_prevista: prev || null,
          data_consegna_effettiva: eff || null,
          note_consegna: note.trim() || null,
        })
        .eq("id", o.id)
        .eq("version", versione)
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      for (const key of ["ordini", "consegne"]) qc.invalidateQueries({ queryKey: [key] });
      toast.success("Consegna aggiornata");
      close();
    },
    onError: () => toast.error("Salvataggio non riuscito. Ricarica l’ordine per controllare eventuali modifiche."),
  });
  return (
    <section className="box">
      <h2>
        {o.clienti?.nome} · {o.codice}
      </h2>
      <small>
        {o.aziende?.nome} · {o.destinazione_consegna}
      </small>
      {mail && (
        <div className="line">
          {q.isLoading ? (
            "Leggo la mail…"
          ) : legata ? (
            <>
              <p>{m.oggetto}</p>
              <small>
                {draft.info} {draft.date && date(draft.date)}
              </small>
              {draft.info || draft.date ? (
                <button
                  className="action"
                  onClick={() => {
                    if (draft.date) D(draft.date);
                    if (draft.info && !note.includes(draft.info)) N([note, draft.info].filter(Boolean).join("\n"));
                  }}
                >
                  Riporta i dati da verificare
                </button>
              ) : (
                "Nessun riferimento riconosciuto."
              )}
            </>
          ) : (
            "Mail non disponibile o non collegata all’ordine."
          )}
        </div>
      )}
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="controls">
          <label>
            Stato
            <select value={stato} onChange={(e) => S(e.target.value)}>
              {Object.entries(stati).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {(stato === "problema" || stato === "parziale") && (
            <label>
              Motivo
              <select value={prob} required={stato === "problema"} onChange={(e) => P(e.target.value)}>
                <option value="">Seleziona</option>
                {problemi.map((x) => (
                  <option value={x} key={x}>
                    {x.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Prevista
            <input type="date" value={prev} onChange={(e) => D(e.target.value)} />
          </label>
          <label>
            Effettiva
            <input
              type="date"
              value={eff}
              max={today()}
              required={stato === "consegnata"}
              onChange={(e) => E(e.target.value)}
            />
          </label>
        </div>
        <label>
          Corriere, tracking, merce mancante e note
          <textarea value={note} onChange={(e) => N(e.target.value)} rows={3} />
        </label>
        <div className="actions">
          {versione !== o.version && (
            <p role="alert">Ordine aggiornato da un altro utente. Riapri la consegna prima di procedere.</p>
          )}
          <button className="go" disabled={save.isPending || versione !== o.version}>
            Salva consegna
          </button>
          <button type="button" className="action" onClick={close}>
            Annulla
          </button>
          <Link className="action" to={urlOrdine(o.id)}>
            Ordine
          </Link>
          <button
            type="button"
            className="action"
            onClick={() =>
              chiediAssistente(
                "Prepara una bozza di sollecito consegna per l’ordine " +
                  o.codice +
                  " di " +
                  o.clienti?.nome +
                  " presso " +
                  o.aziende?.nome +
                  ". Non inviare.",
              )
            }
          >
            Prepara sollecito
          </button>
        </div>
      </form>
    </section>
  );
}
/** Consegne già avvenute da segnare tutte insieme, invece di aprirle una per una. */
function ChiudiInsieme({ os, oggi }: { os: Ordine[]; oggi: string }) {
  const chiudi = useChiudiConsegne(),
    ieri = add(oggi, -1),
    [entro, E] = useState(add(oggi, -30)),
    [conferma, C] = useState(false);
  const { pronte, daGuardare } = consegneDaChiudere(os, entro && entro < oggi ? entro : ieri),
    tutte = consegneDaChiudere(os, ieri);
  if (!tutte.pronte.length && !tutte.daGuardare.length && !chiudi.isPending) return null;
  return (
    <details>
      <summary>Chiudi insieme le consegne vecchie · {tutte.pronte.length}</summary>
      <label>
        Con data prevista fino al
        <input
          type="date"
          max={ieri}
          value={entro}
          disabled={chiudi.isPending}
          onChange={(e) => {
            E(e.target.value);
            C(false);
          }}
        />
      </label>
      <p className="mt-3">
        {pronte.length
          ? [...group(pronte, (o) => o.aziende?.nome || "Senza azienda")]
              .sort((a, b) => b[1].length - a[1].length)
              .map(([nome, xs]) => nome + " " + xs.length)
              .join(" · ")
          : "Nessuna consegna da chiudere fino a questa data."}
      </p>
      {!!daGuardare.length && (
        <small>
          {daGuardare.length} {daGuardare.length === 1 ? "è segnata" : "sono segnate"} «Parzialmente spedito» e{" "}
          {daGuardare.length === 1 ? "resta aperta: va guardata" : "restano aperte: vanno guardate"} una per una.
        </small>
      )}
      <small>Diventano “Consegnata”. La data effettiva resta vuota, perché non è stata registrata.</small>
      <div className="actions mt-3">
        {conferma && pronte.length ? (
          <>
            <button
              className="go"
              disabled={chiudi.isPending}
              onClick={() => chiudi.mutate(pronte, { onSettled: () => C(false) })}
            >
              {chiudi.isPending ? "Aggiorno…" : `Sì, segna ${pronte.length} come consegnate`}
            </button>
            <button className="action" disabled={chiudi.isPending} onClick={() => C(false)}>
              No
            </button>
          </>
        ) : (
          <button className="go" disabled={!pronte.length} onClick={() => C(true)}>
            Segna {pronte.length} come consegnate
          </button>
        )}
      </div>
    </details>
  );
}
export function Consegne() {
  const { os, as, queries, oggi } = useBase(),
    [params, set] = useSearchParams(),
    [a, A] = useState(""),
    [s, S] = useState(() => {
      const voluto = params.get("stato") || "";
      return voluto === "urgenti" || voluto in stati ? voluto : "";
    }),
    [q, Q] = useState("");
  const rows = os.filter(
    (o) =>
      reale(o) &&
      (!a || o.azienda_id === a) &&
      [o.codice, o.clienti?.nome, o.note_consegna, o.aziende?.nome]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const urgent = (o: Ordine) => consegnaAperta(o, oggi);
  const list = rows
    .filter((o) => !s || (s === "urgenti" ? urgent(o) : (o.stato_consegna || "da_consegnare") === s))
    .sort(
      (a, b) => Number(urgent(b)) - Number(urgent(a)) || (b.data_ordine || "").localeCompare(a.data_ordine || ""),
    );
  const sel = os.find((o) => o.id === params.get("ordine") && reale(o));
  return (
    <Wait qs={queries}>
      {sel ? (
        <Scheda key={sel.id} o={sel} close={() => set({}, { replace: true })} mail={params.get("mail")} />
      ) : (
        params.has("ordine") && <p>Ordine non disponibile.</p>
      )}
      <section className="box">
        <div className="controls">
          <PickOne label="Mandante" list={as} v={a} set={A} empty="Tutte" />
          <label>
            Stato
            <select value={s} onChange={(e) => S(e.target.value)}>
              <option value="">Tutti</option>
              <option value="urgenti">Da verificare · {rows.filter(urgent).length}</option>
              {Object.entries(stati).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <input
          aria-label="Cerca consegne"
          placeholder="Cliente, ordine o tracking"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <ChiudiInsieme key={a} os={a ? os.filter((o) => o.azienda_id === a) : os} oggi={oggi} />
        <details>
          <summary>Tempi per azienda</summary>
          <small>
            Medie in giorni dall’ordine. Puntualità sulle consegne con entrambe le date. Parziali sul totale degli
            ordini filtrati per mandante e ricerca.
          </small>
          {[...group(rows, (o) => o.aziende?.nome || "N/D")].map(([n, xs]) => {
            const r = logistica(xs);
            return (
              <div className="line" key={n}>
                {n} · {xs.length} ordini
                <small>
                  Conferma {r.confirm?.toFixed(1) ?? "—"} gg · consegna {r.lead?.toFixed(1) ?? "—"} gg · puntuali{" "}
                  {pct(r.onTime, r.n)} ({r.n} verificabili) · parziali {pct(r.partial, xs.length)}
                </small>
              </div>
            );
          })}
        </details>
        <Lista
          rows={list}
          render={(o) => (
            <button
              className="line text-left"
              key={o.id}
              onClick={() => {
                set({ ordine: o.id }, { replace: true });
                window.scrollTo(0, 0);
              }}
            >
              <b>
                {urgent(o) && "⚠ "}
                {o.clienti?.nome} · {stati[o.stato_consegna || "da_consegnare"]}
              </b>
              <small>
                {o.aziende?.nome} · {o.codice} del {date(o.data_ordine)}{" "}
                {o.data_consegna_prevista && " · prevista " + date(o.data_consegna_prevista)}
              </small>
              {o.note_consegna}
            </button>
          )}
        />
      </section>
    </Wait>
  );
}
export function RegistroNote({ resi = false }: { resi?: boolean }) {
  const { cs, as, cm, am, oggi, sales, queries } = useBase(),
    q = useNotes(),
    save = useUpsertNote(),
    ricontatto = useRicontatto(),
    visits = useVisitReports(),
    [c, C] = useScelta("cliente"),
    [a, A] = useState("");
  const tipi = resi ? TIPI_RESO : TIPI_MATERIALE;
  const all = (q.data || []).filter((n) => (resi ? eResoOReclamo : eMateriale)(n.titolo));
  const rows = all.filter((n) => (!c || c === n.cliente_id) && (!a || a === n.azienda_id));
  const links = attribuisci(
    all.map((n) => ({
      id: n.id,
      c: n.cliente_id,
      a: n.azienda_id,
      d: n.contenuto?.match(/^Data (\d{4}-\d\d-\d\d)/)?.[1] || n.created_at.slice(0, 10),
    })),
    sales,
  );
  const storico = (visits.data || []).filter(
    (x) =>
      (!c || c === x.cliente_id) && (x.campioni_lasciati || x.espositori_richiesti || x.materiale_promozionale),
  );
  return (
    <Wait qs={[...queries, q, ...(resi ? [] : [visits])]}>
      <section className="box">
        <div className="controls">
          <PickOne label="Cliente" list={cs} v={c} set={C} empty="Tutti" />
          <PickOne label="Mandante" list={as} v={a} set={A} empty="Tutte" />
        </div>
        <details>
          <summary>Registra {resi ? "reso o reclamo" : "campione o materiale"}</summary>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form),
                giorno = String(f.get("ritorno")),
                titolo = f.get("tipo") + " · " + f.get("nome");
              save.mutate(
                {
                  titolo,
                  cliente_id: c,
                  azienda_id: a,
                  categoria: "todo",
                  priorita: resi ? "alta" : "media",
                  completata: false,
                  contenuto: `Data ${f.get("data")} · Costo € ${f.get("costo") || 0}\n${f.get("note")}`,
                  data_promemoria: giorno + "T09:00:00",
                },
                {
                  onSuccess: async (nota) => {
                    form.reset();
                    const fissato = await ricontatto.fissa({
                      scheda: nota.id,
                      titolo,
                      descrizione: String(f.get("note") || "").trim() || null,
                      giorno,
                      priorita: resi ? "alta" : "media",
                      cliente_id: c,
                      azienda_id: a,
                    });
                    if (fissato) toast.success("Registrato. Ti ricordo di ricontattarlo il " + date(giorno));
                    else toast.warning("Registrato, ma senza promemoria. Aggiungilo da Promemoria.");
                  },
                },
              );
            }}
          >
            <div className="controls">
              <label>
                Tipo
                <select name="tipo">
                  {tipi.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Data
                <input name="data" type="date" required max={oggi} defaultValue={oggi} />
              </label>
              <label>
                Costo €<input name="costo" type="number" step=".01" min="0" />
              </label>
            </div>
            <label>
              Prodotto e quantità o riferimento ordine
              <input required name="nome" />
            </label>
            <label>
              Note
              <textarea name="note" />
            </label>
            <label>
              Ricontatta il
              <input name="ritorno" required type="date" min={oggi} defaultValue={add(oggi, resi ? 1 : 7)} />
            </label>
            {(!c || !a) && <small>Seleziona cliente e mandante in alto.</small>}
            <button disabled={!c || !a || save.isPending} className="go">
              Salva nelle note e nel registro
            </button>
          </form>
        </details>
        <Tiles
          data={{
            Aperti: rows.filter((n) => !n.completata).length,
            Costi: euro(sum(rows, (n) => Number(n.contenuto?.match(/Costo € ([\d.]+)/)?.[1]))),
            ...(!resi
              ? { "Con ordine a 30 gg": pct(rows.filter((n) => links.has(n.id)).length, rows.length) }
              : {}),
          }}
        />
        {!resi && (
          <small>
            Associazione all’ultima consegna registrata per cliente e mandante entro 30 giorni. Include periodi
            ancora in corso e prodotti diversi.
          </small>
        )}
        <Lista
          rows={rows}
          render={(n) => (
            <details key={n.id} className="line">
              <summary>
                {n.completata ? "✓ " : date(n.data_promemoria) + " · "}
                {n.titolo}
                <small>
                  {cm.get(n.cliente_id)?.nome} · {am.get(n.azienda_id)?.nome}
                </small>
              </summary>
              <p className="whitespace-pre-line">{n.contenuto}</p>
              {!resi &&
                links.get(n.id)?.map((x) => (
                  <Link className="action" key={x.id} to={urlOrdine(x.id)}>
                    {x.o.codice} · {euro(x.eur)}
                  </Link>
                ))}
              {!n.completata && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save.mutate(
                      {
                        id: n.id,
                        completata: true,
                        contenuto:
                          (n.contenuto || "") +
                          "\nEsito " +
                          oggi +
                          " · " +
                          new FormData(e.currentTarget).get("esito"),
                      },
                      {
                        onSuccess: () => {
                          void ricontatto.chiudi(n.id);
                          toast.success("Esito registrato, scheda chiusa");
                        },
                      },
                    );
                  }}
                >
                  <label>
                    Esito
                    <input required name="esito" />
                  </label>
                  <button className="action" disabled={save.isPending}>
                    Registra e chiudi
                  </button>
                </form>
              )}
            </details>
          )}
        />
      </section>
      {!resi && (
        <section className="box">
          <h2>Dai resoconti visita</h2>
          <small>Senza filtro mandante, esclusi dal calcolo dei costi.</small>
          <Lista
            rows={storico}
            render={(x) => (
              <div className="line" key={x.id}>
                {date(x.data_visita)} · {cm.get(x.cliente_id)?.nome}
                <small>
                  {[x.campioni_lasciati, x.espositori_richiesti, x.materiale_promozionale]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </div>
            )}
          />
        </section>
      )}
    </Wait>
  );
}
