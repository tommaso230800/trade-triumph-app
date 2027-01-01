import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useNomiAgenzia } from "@/hooks/useAgency";
import { useAuth } from "@/hooks/useAuth";
import { useContrattiClienti } from "@/hooks/useCanvass";
import { useDeals } from "@/hooks/useDeals";
import { useUpcomingEventi } from "@/hooks/useEventi";
import { useNotes } from "@/hooks/useNotes";
import { usePromemoria } from "@/hooks/usePromemoria";
import { useReorderPairs } from "@/hooks/useReorderPairs";
import { useVisitReports } from "@/hooks/useVisitReports";
import { chiediAssistente } from "@/lib/assistente";
import { idRicontatto, personeImpegno, riguarda } from "@/lib/impegni";
import { consegnaAperta, daPortale, fascia, group, reale } from "@/lib/lavoro";
import { dataRoma } from "@/lib/oggi";
import { gruppoDi } from "@/lib/promemoria";
import { Lista } from "./base";
import { date, urlOrdine, useBase } from "./dati";
import { eResoOReclamo, eRicontatto } from "./registro";

type Voce = { id: string; n: string; d?: string | null; url: string };
const unisci = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(" · ");

function Sezione({ titolo, voci, vuoto }: { titolo: string; voci: Voce[]; vuoto?: ReactNode }) {
  if (!voci.length && !vuoto) return null;
  return (
    <section className="box">
      <h2>
        {titolo}
        {!!voci.length && <span className="font-normal text-muted-foreground"> · {voci.length}</span>}
      </h2>
      {voci.length ? (
        <Lista
          rows={voci}
          step={5}
          render={(x) => (
            <div className="line flex items-center gap-3" key={x.id}>
              <Link className="min-h-11 min-w-0 flex-1" to={x.url}>
                <span className="block font-semibold">{x.n}</span>
                {x.d && <small>{x.d}</small>}
              </Link>
              <button
                className="action shrink-0"
                aria-label={"Chiedi a DOT: " + x.n}
                onClick={() =>
                  chiediAssistente(
                    "Come procedo per questa attività? " +
                      unisci(x.n, x.d) +
                      ". Usa i dati del CRM e proponi il prossimo passo, senza invii.",
                  )
                }
              >
                DOT
              </button>
            </div>
          )}
        />
      ) : (
        vuoto
      )}
    </section>
  );
}

/** La giornata in ordine di urgenza: prima gli appuntamenti, poi le cose da fare, gli ordini e le vendite. */
export function Briefing() {
  const { os, oggi, cm, queries } = useBase(),
    { user } = useAuth(),
    { mio, isLoading: caricoNomi } = useNomiAgenzia(),
    notes = useNotes(),
    events = useUpcomingEventi(),
    visits = useVisitReports(),
    deals = useDeals("open"),
    rem = usePromemoria(),
    pairs = useReorderPairs(),
    contratti = useContrattiClienti(),
    mailOk = useAgenteEmailAbilitato().abilitato;
  const cliente = (id?: string | null) => cm.get(id || "")?.nome;

  const impegni: Voce[] = (caricoNomi ? [] : (events.data ?? []))
    .filter((x) => x.data === oggi && riguarda(x.descrizione, mio))
    .map((x) => ({
      id: x.id,
      n: unisci(x.orario_inizio?.slice(0, 5), x.titolo),
      d: unisci(
        x.clienti?.nome,
        x.luogo,
        personeImpegno(x.descrizione)
          .filter((p) => p !== mio)
          .map((p) => "con " + p)
          .join(", "),
      ),
      url: x.cliente_id ? "/prepara-visita?cliente=" + x.cliente_id : "/lavoro/agenda",
    }));

  // Campioni, reclami e trattative hanno anche un promemoria personale: se c'è, decide lui se e
  // quando mostrarli (così rinviarlo o spuntarlo vale anche qui) e non compaiono due volte.
  const promemoria = new Map((rem.data ?? []).map((r) => [r.id, r]));
  const dovuto = (r: { stato: string; data_promemoria: string }) => ["oggi", "scaduti"].includes(gruppoDi(r));
  const giaInElenco = new Set<string>();
  const ricontatto = (scheda: string, giorno?: string | null) => {
    const r = user && promemoria.get(idRicontatto(scheda, user.id));
    if (r) giaInElenco.add(r.id);
    if (r) return dovuto(r) ? dataRoma(new Date(r.data_promemoria)) : null;
    return giorno && giorno.slice(0, 10) <= oggi ? giorno.slice(0, 10) : null;
  };
  const daFare: (Voce & { giorno: string })[] = [];
  const aggiungi = (giorno: string | null, v: Voce) => {
    if (giorno) daFare.push({ ...v, d: unisci(v.d, giorno < oggi && "dal " + date(giorno)), giorno });
  };
  for (const x of notes.data ?? [])
    if (!x.completata && eRicontatto(x.titolo))
      aggiungi(ricontatto(x.id, x.data_promemoria), {
        id: x.id,
        n: x.titolo,
        d: cliente(x.cliente_id),
        url: `/lavoro/${eResoOReclamo(x.titolo) ? "assistenza" : "campioni"}?cliente=${x.cliente_id}`,
      });
  for (const x of deals.data ?? [])
    aggiungi(ricontatto(x.id, x.next_action_date), {
      id: x.id,
      n: "Trattativa · " + x.title,
      d: unisci(x.cliente?.nome, x.next_action_note),
      url: "/lavoro/trattative",
    });
  for (const x of rem.data ?? [])
    if (dovuto(x) && !giaInElenco.has(x.id))
      aggiungi(dataRoma(new Date(x.data_promemoria)), {
        id: x.id,
        n: x.titolo,
        d: cliente(x.cliente_id),
        url: "/promemoria?id=" + x.id,
      });
  for (const [, xs] of group(visits.data ?? [], (x) => x.cliente_id)) {
    const x = xs.slice().sort((a, b) => b.data_visita.localeCompare(a.data_visita))[0];
    aggiungi(x.data_follow_up && x.data_follow_up <= oggi ? x.data_follow_up : null, {
      id: x.id,
      n: x.prossima_azione || "Ricontatta",
      d: cliente(x.cliente_id),
      url: "/prepara-visita?cliente=" + x.cliente_id,
    });
  }
  daFare.sort((a, b) => b.giorno.localeCompare(a.giorno));

  const veri = os.filter(reale);
  const problema = (o: (typeof veri)[number]) => o.stato_consegna === "problema" || o.stato_consegna === "parziale";
  const passate = veri.filter((o) => consegnaAperta(o, oggi) && !problema(o));
  const consegna = (o: (typeof veri)[number]): Voce => ({
    id: "c" + o.id,
    n: (problema(o) ? "Consegna con problema · " : "Consegna da verificare · ") + o.codice,
    d: unisci(o.clienti?.nome, o.aziende?.nome),
    url: "/lavoro/consegne?ordine=" + o.id,
  });
  const ordini: Voce[] = [
    ...veri.filter(problema).map(consegna),
    ...veri
      .filter(
        (o) =>
          !daPortale(o) &&
          !o.verificato_conferma &&
          !o.data_conferma &&
          o.status !== "completato" &&
          Date.now() - Date.parse(o.created_at) >= 172800000,
      )
      .sort((a, b) => (b.data_ordine || "").localeCompare(a.data_ordine || ""))
      .map((o) => ({
        id: "o" + o.id,
        n: "Senza conferma da almeno 48 ore · " + o.codice,
        d: unisci(o.clienti?.nome, o.aziende?.nome, o.data_ordine && "del " + date(o.data_ordine)),
        url: urlOrdine(o.id),
      })),
    ...(passate.length > 3
      ? [
          {
            id: "consegne",
            n: passate.length + " consegne con la data passata",
            d: [...group(passate, (o) => o.aziende?.nome || "Senza azienda")]
              .sort((a, b) => b[1].length - a[1].length)
              .slice(0, 3)
              .map(([nome, xs]) => nome + " " + xs.length)
              .join(" · "),
            url: "/lavoro/consegne?stato=urgenti",
          },
        ]
      : passate.map(consegna)),
  ];

  const soglia = fascia(oggi.slice(0, 4) + "-12-31", oggi),
    num = contratti.data?.filter((x) => String(x.anno) === oggi.slice(0, 4)).length;
  const vendite: Voce[] = [
    ...(soglia && num
      ? [
          {
            id: "premi",
            n: "Controlla i premi entro " + soglia + " giorni",
            d: num + " contratti a fine anno",
            url: "/lavoro/pfa",
          },
        ]
      : []),
    ...(pairs.data ?? [])
      .filter((r) => r.da_ricontattare)
      .sort((a, b) => b.giorni_ritardo - a.giorni_ritardo)
      .map((r) => ({
        id: r.cliente_id + r.azienda_id,
        n: "Riordino · " + r.cliente_nome,
        d: unisci(r.azienda_nome, r.giorni_ritardo > 0 && r.giorni_ritardo + " giorni di ritardo"),
        url: "/lavoro/occasioni?cliente=" + r.cliente_id,
      })),
  ];

  return (
    <>
      <section className="box">
        <h2>DOT AMG · {date(oggi)}</h2>
        <div className="actions">
          <Link className="go" to="/assistente">
            Apri DOT
          </Link>
          <Link className="action" to="/lavoro/agenda">
            Agenda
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
      </section>
      <Sezione
        titolo="Impegni di oggi"
        voci={impegni}
        vuoto={
          <small>
            {events.isError
              ? "Agenda non disponibile."
              : events.isLoading || caricoNomi
                ? "Carico l’agenda…"
                : "Nessun appuntamento per oggi."}
          </small>
        }
      />
      <Sezione titolo="Da fare" voci={daFare} />
      <Sezione titolo="Ordini" voci={ordini} />
      <Sezione titolo="Vendite e premi" voci={vendite} />
    </>
  );
}
