import { gruppoDi } from "@/lib/promemoria";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useContrattiClienti } from "@/hooks/useCanvass";
import { fascia } from "@/lib/lavoro";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUpcomingEventi, useCreateEvento, type Evento } from "@/hooks/useEventi";
import { useDettaglioMail } from "@/hooks/useMail";
import type { Ordine } from "@/hooks/useOrdini";
import { useNotes, useUpsertNote } from "@/hooks/useNotes";
import { useVisitReports } from "@/hooks/useVisitReports";
import { useDeals } from "@/hooks/useDeals";
import { usePromemoria } from "@/hooks/usePromemoria";
import { useReorderPairs } from "@/hooks/useReorderPairs";
import { chiediAssistente } from "@/lib/assistente";
import { add, group, sum, reale, attribuisci, logistica, propostaMail, consegnaAperta } from "@/lib/lavoro";
import { PickOne, Lista, Tiles, Wait } from "./base";
import { useBase, useScelta, date, euro, pct, urlOrdine, today } from "./dati";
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
export function Consegne() {
  const { os, as, queries, oggi } = useBase(),
    [params, set] = useSearchParams(),
    [a, A] = useState(""),
    [s, S] = useState(""),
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
export function Agenda() {
  const { cs, queries, oggi } = useBase(),
    q = useUpcomingEventi(),
    create = useCreateEvento(),
    qc = useQueryClient();
  const [c, C] = useScelta("cliente"),
    [start, set] = useState(oggi),
    [edit, E] = useState<Evento | null>(null),
    [d, D] = useState(oggi);
  const update = useMutation({
    mutationFn: async (x: Evento) => {
      const { error } = await supabase
        .from("eventi")
        .update({ data: d })
        .eq("id", x.id)
        .eq("data", x.data)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eventi"] });
      E(null);
      set(d);
      toast.success("Appuntamento spostato");
    },
    onError: () => toast.error("Impossibile spostare. Verifica che la data sia aggiornata."),
  });
  return (
    <Wait qs={[...queries, q]}>
      <section className="box">
        <div className="actions">
          <button className="action" onClick={() => set(oggi)}>
            Oggi
          </button>
          <button
            className="action"
            disabled={start === oggi}
            onClick={() => set(add(start, -7) < oggi ? oggi : add(start, -7))}
          >
            −7 giorni
          </button>
          <button className="action" onClick={() => set(add(start, 7))}>
            +7 giorni
          </button>
          <Link to="/mappa" className="go">
            Giro visite · km e tempi
          </Link>
        </div>
        <details open={!!c || undefined}>
          <summary>Nuovo appuntamento</summary>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form),
                data = String(f.get("data"));
              create.mutate(
                {
                  data,
                  titolo: String(f.get("titolo")),
                  descrizione: null,
                  tipo: c ? "visita" : "meeting",
                  cliente_id: c || null,
                  orario_inizio: String(f.get("ora")) || null,
                  orario_fine: null,
                  luogo: String(f.get("luogo")) || null,
                },
                {
                  onSuccess: () => {
                    set(data);
                    form.reset();
                    C("");
                  },
                },
              );
            }}
          >
            <PickOne label="Cliente" v={c} set={C} list={cs} empty="Facoltativo" />
            <label>
              Titolo
              <input name="titolo" required />
            </label>
            <div className="controls">
              <label>
                Quando
                <input name="data" type="date" required min={oggi} defaultValue={start} />
              </label>
              <label>
                Ora
                <input name="ora" type="time" />
              </label>
              <label>
                Luogo
                <input name="luogo" />
              </label>
            </div>
            <button className="go" disabled={create.isPending}>
              Aggiungi in agenda
            </button>
          </form>
        </details>
        <small>Tocca un impegno per cambiare data oppure trascinalo sul nuovo giorno e conferma.</small>
        {edit && (
          <div className="box">
            <b>
              {edit.titolo} · {date(edit.data)}
            </b>
            <label>
              Nuova data
              <input type="date" value={d} min={oggi} onChange={(e) => D(e.target.value)} />
            </label>
            <div className="actions">
              <button
                className="go"
                disabled={d < oggi || edit.data === d || update.isPending}
                onClick={() => update.mutate(edit)}
              >
                Conferma spostamento
              </button>
              <button className="action" onClick={() => E(null)}>
                Annulla
              </button>
            </div>
          </div>
        )}
        {Array.from({ length: 7 }, (_, i) => add(start, i)).map((day) => {
          const xs = q.data?.filter((e) => e.data === day) || [];
          return (
            <div
              className="line min-h-16"
              key={day}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const item = q.data?.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (item) {
                  E(item);
                  D(day);
                  window.scrollTo(0, 0);
                }
              }}
            >
              <b>
                {new Date(day + "T12:00").toLocaleDateString("it-IT", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </b>
              {xs.map((x) => (
                <div key={x.id} className="actions">
                  <button
                    className="action"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", x.id)}
                    onClick={() => {
                      E(x);
                      D(day);
                      window.scrollTo(0, 0);
                    }}
                  >
                    {x.orario_inizio?.slice(0, 5)} {x.titolo} · {x.clienti?.nome || x.luogo}
                  </button>
                  {x.cliente_id && (
                    <Link className="action" to={"/prepara-visita?cliente=" + x.cliente_id}>
                      Prepara visita
                    </Link>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </section>
    </Wait>
  );
}
const tags = ["Campione", "Espositore", "Materiale", "Reso", "Reclamo"];
export function RegistroNote({ resi = false }: { resi?: boolean }) {
  const { cs, as, cm, am, oggi, sales, queries } = useBase(),
    q = useNotes(),
    save = useUpsertNote(),
    visits = useVisitReports(),
    [c, C] = useScelta("cliente"),
    [a, A] = useState("");
  const tipi = resi ? tags.slice(3) : tags.slice(0, 3);
  const all = (q.data || []).filter((n) => tipi.some((t) => n.titolo.startsWith(t + " · ")));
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
                f = new FormData(form);
              save.mutate(
                {
                  titolo: f.get("tipo") + " · " + f.get("nome"),
                  cliente_id: c,
                  azienda_id: a,
                  categoria: "todo",
                  priorita: resi ? "alta" : "media",
                  completata: false,
                  contenuto: `Data ${f.get("data")} · Costo € ${f.get("costo") || 0}\n${f.get("note")}`,
                  data_promemoria: String(f.get("ritorno")) + "T09:00:00",
                },
                { onSuccess: () => form.reset() },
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
              <input name="ritorno" required type="date" defaultValue={add(oggi, resi ? 1 : 7)} />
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
                    save.mutate({
                      id: n.id,
                      completata: true,
                      contenuto:
                        (n.contenuto || "") +
                        "\nEsito " +
                        oggi +
                        " · " +
                        new FormData(e.currentTarget).get("esito"),
                    });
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
export function Briefing() {
  const { os, oggi, cm, queries } = useBase(),
    notes = useNotes(),
    events = useUpcomingEventi(),
    visits = useVisitReports(),
    deals = useDeals("open"),
    rem = usePromemoria(),
    pairs = useReorderPairs();
  const mailOk = useAgenteEmailAbilitato().abilitato,
    contratti = useContrattiClienti();
  const rows: { n: string; d: string; url: string }[] = [];
  const fine = oggi.slice(0, 4) + "-12-31",
    soglia = fascia(fine, oggi);
  const num = contratti.data?.filter((x) => String(x.anno) === oggi.slice(0, 4)).length;
  if (soglia && num)
    rows.push({
      n: "Controlla i premi entro " + soglia + " giorni",
      d: num + " contratti a fine anno",
      url: "/lavoro/pfa",
    });
  for (const o of os.filter(reale)) {
    if (consegnaAperta(o, oggi))
      rows.push({ n: "Consegna · " + o.codice, d: o.clienti?.nome, url: "/lavoro/consegne?ordine=" + o.id });
    if (
      !o.verificato_conferma &&
      !o.data_conferma &&
      o.status !== "completato" &&
      Date.now() - Date.parse(o.created_at) >= 172800000
    )
      rows.push({ n: "Senza conferma da almeno 48 ore · " + o.codice, d: o.clienti?.nome, url: urlOrdine(o.id) });
  }
  for (const x of events.data || [])
    if (x.data === oggi) rows.push({ n: x.titolo, d: x.orario_inizio?.slice(0, 5), url: "/lavoro/agenda" });
  for (const x of rem.data || [])
    if (["oggi", "scaduti"].includes(gruppoDi(x)))
      rows.push({ n: x.titolo, d: date(x.data_promemoria), url: "/promemoria" });
  for (const x of notes.data || [])
    if (
      !x.completata &&
      x.data_promemoria &&
      x.data_promemoria.slice(0, 10) <= oggi &&
      tags.some((t) => x.titolo.startsWith(t + " · "))
    )
      rows.push({
        n: x.titolo,
        d: cm.get(x.cliente_id)?.nome,
        url:
          "/lavoro/" +
          (tags.slice(3).includes(x.titolo.split(" · ")[0]) ? "assistenza" : "campioni") +
          "?cliente=" +
          x.cliente_id,
      });
  for (const x of deals.data || [])
    if (x.next_action_date && x.next_action_date <= oggi)
      rows.push({ n: x.title, d: x.cliente?.nome, url: "/lavoro/trattative" });
  for (const [, xs] of group(visits.data || [], (x) => x.cliente_id)) {
    const x = xs.slice().sort((a, b) => b.data_visita.localeCompare(a.data_visita))[0];
    if (x.data_follow_up && x.data_follow_up <= oggi)
      rows.push({
        n: x.prossima_azione || "Ricontatta",
        d: cm.get(x.cliente_id)?.nome,
        url: "/prepara-visita?cliente=" + x.cliente_id,
      });
  }
  for (const r of pairs.data || [])
    if (r.da_ricontattare)
      rows.push({
        n: "Riordino · " + r.azienda_nome,
        d: r.cliente_nome,
        url: "/lavoro/occasioni?cliente=" + r.cliente_id,
      });
  return (
    <section className="box">
      <h2>DOT AMG · {date(oggi)}</h2>
      <div className="actions">
        <Link className="go" to="/assistente">
          Apri DOT
        </Link>
        {mailOk && (
          <Link className="action" to="/mail">
            Mail
          </Link>
        )}
        <Link className="action" to="/lavoro/pfa">
          Premi in scadenza
        </Link>
      </div>
      {[...queries, notes, events, visits, deals, rem, pairs, contratti].some((q) => q.isError || q.isLoading) && (
        <small>Alcune fonti non sono ancora disponibili. Elenco parziale.</small>
      )}
      <Lista
        rows={rows}
        empty="Nessuna attività nelle fonti disponibili."
        render={(x) => (
          <div className="line" key={x.url + x.n + x.d}>
            <Link className="font-semibold" to={x.url}>
              {x.n} · {x.d} →
            </Link>
            <div>
              <button
                className="action"
                onClick={() =>
                  chiediAssistente(
                    "Come procedo per questa attività? " +
                      x.n +
                      " · " +
                      x.d +
                      ". Usa i dati del CRM e proponi il prossimo passo, senza invii.",
                  )
                }
              >
                Chiedi a DOT
              </button>
            </div>
          </div>
        )}
      />
    </section>
  );
}
