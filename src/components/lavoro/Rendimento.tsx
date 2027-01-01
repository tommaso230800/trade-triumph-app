import { useState } from "react";
import { Link } from "react-router-dom";
import { useFiscalCommissions } from "@/hooks/useFiscalCommissions";
import { useFiscal } from "@/hooks/useFiscal";
import { useVisitReports } from "@/hooks/useVisitReports";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cashOf, resolveMandate } from "@/lib/fiscal/engine";
import { useUploadDocumento } from "@/hooks/useDocumenti";
import { attribuisci, add, group, sum, days } from "@/lib/lavoro";
import { Scontrino } from "./Scontrino";
import { PickOne, Lista, Tiles, Wait } from "./base";
import { useBase, date, euro, money, pct, today, urlOrdine } from "./dati";
export function Visite() {
  const { sales, queries, oggi, cm } = useBase(),
    q = useVisitReports(),
    comm = useFiscalCommissions();
  const [da, D] = useState(add(oggi, -89)),
    [al, A] = useState(oggi),
    [zona, Z] = useState("");
  const visits = (q.data || [])
    .filter((x) => x.data_visita)
    .map((x) => ({
      id: x.id,
      c: x.cliente_id,
      d: x.data_visita.slice(0, 10),
      z: cm.get(x.cliente_id)?.provincia || "N/D",
      preso: x.ordine_preso,
    }));
  const matches = attribuisci(visits, sales);
  const all = visits.filter((x) => x.d >= da && x.d <= al),
    xs = all.filter((v) => !zona || v.z === zona);
  const ordini = xs.flatMap((x) => matches.get(x.id) || []);
  const rates = new Map(
    comm.data?.filter((x) => x.source === "ordine" && !x.fiscal.duplicate_of).map((x) => [x.sourceId, x.gross]),
  );
  const fee = sum(ordini, (x) => rates.get(x.id)),
    missing = ordini.filter((x) => rates.get(x.id) == null).length;
  const [km, K] = useState(""),
    [rate, R] = useState(""),
    [ore, H] = useState(""),
    [extra, E] = useState("");
  const net = fee - Number(km) * Number(rate) - Number(extra);
  const byZone = [...group(all, (v) => v.z)];
  const same = (x: (typeof visits)[number]) => matches.get(x.id)?.some((o) => o.d === x.d);
  return (
    <Wait qs={[...queries, q]}>
      <section className="box">
        <div className="controls">
          <label>
            Visite dal
            <input type="date" value={da} max={al} onChange={(e) => D(e.target.value)} />
          </label>
          <label>
            Al
            <input type="date" value={al} min={da} max={oggi} onChange={(e) => A(e.target.value)} />
          </label>
          <label>
            Provincia
            <select value={zona} onChange={(e) => Z(e.target.value)}>
              <option value="">Tutte</option>
              {byZone.map(([z]) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
        </div>
        <Tiles
          data={{
            Visite: xs.length,
            "Presi in visita": xs.filter((x) => x.preso).length,
            "Stesso giorno": xs.filter(same).length,
            "Solo nei 30 gg dopo": xs.filter((x) => matches.has(x.id) && !same(x)).length,
            "Con ordine": pct(xs.filter((x) => matches.has(x.id)).length, xs.length),
            Fatturato: euro(sum(ordini, (x) => x.eur)),
          }}
        />
        <small>
          «Presi in visita» viene dai resoconti. Ogni ordine documentato è associato una volta all’ultima visita
          del cliente nei 30 giorni precedenti, anche fuori dal filtro. È una relazione temporale. Per{" "}
          {xs.filter((x) => days(oggi, x.d) < 30).length} visite la finestra è ancora aperta.
        </small>
        <details>
          <summary>Confronta le province</summary>
          {byZone.map(([z, vs]) => (
            <button key={z} className="line block text-left" onClick={() => Z(z)}>
              {z} · {vs.length} visite · {pct(vs.filter((x) => matches.has(x.id)).length, vs.length)} con ordine ·{" "}
              {euro(sum(vs, (v) => sum(matches.get(v.id) || [], (o) => o.eur)))}
            </button>
          ))}
        </details>
      </section>
      <section className="box">
        <h2>Resa del giro</h2>
        <small>
          Inserisci i totali delle visite selezionate. Il calcolo include le provvigioni stimate sugli ordini
          associati.
        </small>
        <div className="controls">
          {[
            ["Km", km, K],
            ["Costo €/km", rate, R],
            ["Ore totali", ore, H],
            ["Altre spese €", extra, E],
          ].map(([label, v, set]: [string, string, (s: string) => void]) => (
            <label key={label}>
              {label}
              <input type="number" step="any" min={0} value={v} onChange={(e) => set(e.target.value)} />
            </label>
          ))}
        </div>
        <Wait qs={[comm]}>
          <Tiles
            data={{
              "Lordo noto": money(fee),
              "Ordini senza importo": missing,
              "Dopo spese": !missing && km && rate ? money(net) : null,
              "Per ora": !missing && km && rate && +ore > 0 ? money(net / +ore) : null,
            }}
          />
        </Wait>
      </section>
      <section className="box">
        <Lista
          rows={xs}
          render={(v) => (
            <details className="line" key={v.id}>
              <summary>
                {date(v.d)} · {cm.get(v.c)?.nome} · {matches.get(v.id)?.length || 0} ordini
              </summary>
              {matches.get(v.id)?.map((o) => (
                <Link className="action" key={o.id} to={urlOrdine(o.id)}>
                  {o.o.codice} · +{days(o.d, v.d)} gg · {euro(o.eur)}
                </Link>
              ))}
              <Link className="action" to={"/prepara-visita?cliente=" + v.c}>
                Scheda visita
              </Link>
            </details>
          )}
        />
      </section>
    </Wait>
  );
}
export function Guadagni() {
  const { as, oggi, queries } = useBase(),
    comm = useFiscalCommissions(),
    f = useFiscal();
  const [month, M] = useState(oggi.slice(0, 7)),
    [s, S] = useState(""),
    [goal, G] = useState(""),
    [cost, C] = useState(""),
    [daysLeft, L] = useState("");
  const rows = (comm.data || []).filter(
    (x) =>
      !x.fiscal.duplicate_of &&
      (!s || (x.subjectId || resolveMandate(f.mandates.data || [], x.companyId, x.competence)?.subject_id) === s),
  );
  const xs = rows.filter((x) => month && x.competence?.startsWith(month));
  const cash = rows
    .flatMap(cashOf)
    .filter((x) => x.verification === "verificato" && x.received_on?.startsWith(month));
  const expenses = (f.entries.data || []).filter(
    (x) => (!s || x.subject_id === s) && x.kind === "spesa" && x.paid_on?.startsWith(month),
  );
  const spent = sum(
    expenses.filter((x) => x.verification === "verificato"),
    (x) => x.amount,
  );
  const gross = sum(xs, (x) => x.gross),
    gap = Math.max(0, +goal + spent + Number(cost) - gross);
  const pending = sum(xs, (c) =>
    Math.max(
      0,
      (c.gross || 0) -
        sum(
          cashOf(c).filter((r) => r.verification === "verificato"),
          (r) => r.gross_amount,
        ),
    ),
  );
  const n =
    month === oggi.slice(0, 7)
      ? Array.from({ length: 31 }, (_, i) => add(oggi, i)).filter(
          (x) => x.startsWith(month) && ![0, 6].includes(new Date(x).getUTCDay()),
        ).length
      : 0;
  return (
    <Wait qs={[...queries, comm, f.entries, f.subjects, f.mandates]}>
      <section className="box">
        <div className="controls">
          <label>
            Mese
            <input
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) M(e.target.value);
              }}
            />
          </label>
          <PickOne
            label="Intestatario"
            v={s}
            set={S}
            empty="Tutta l’agenzia"
            list={f.subjects.data?.map((x) => ({ id: x.id, nome: x.name })) || []}
          />
        </div>
        <Tiles
          data={{
            "Lordo previsto": euro(gross),
            "Di cui documentato": euro(
              sum(
                xs.filter((x) => !x.estimated),
                (x) => x.gross,
              ),
            ),
            "Residuo del mese": euro(pending),
            "Incassi verificati": euro(sum(cash, (x) => x.gross_amount)),
            "Spese verificate": money(spent),
          }}
        />
        <small>
          Competenza per data iniziale, incassi lordi per data di pagamento anche su mesi precedenti.{" "}
          {xs.filter((x) => x.gross == null).length} importi mancanti e{" "}
          {expenses.filter((x) => x.verification !== "verificato").length} spese da verificare esclusi. Controlla
          eventuali sovrapposizioni fra ordini e fatture.
        </small>
        <div className="actions">
          <Link className="action" to="/provvigioni?tab=riconciliazione">
            Riconcilia
          </Link>
          <Link className="action" to="/lavoro/spese">
            Aggiungi spesa
          </Link>
        </div>
      </section>
      <section className="box">
        <h2>Quanto devo ancora vendere?</h2>
        <div className="controls">
          <label>
            Obiettivo dopo spese €<input type="number" min="0" value={goal} onChange={(e) => G(e.target.value)} />
          </label>
          <label>
            Altre spese previste €<input type="number" min="0" value={cost} onChange={(e) => C(e.target.value)} />
          </label>
          <label>
            Giorni di lavoro rimasti
            <input
              type="number"
              min={0}
              max={31}
              value={daysLeft}
              placeholder={String(n)}
              onChange={(e) => L(e.target.value)}
            />
          </label>
        </div>
        <small>
          Ipotesi sul lordo prima di imposte e contributi. Giorni suggeriti da lunedì a venerdì inclusi. Ogni
          mandante è un’alternativa alla percentuale ordinaria.
        </small>
        {+goal > 0 && (
          <>
            <Tiles
              data={{
                "Lordo mancante": money(gap),
                "Al giorno": Number(daysLeft || n) > 0 ? money(gap / Number(daysLeft || n)) : null,
              }}
            />
            <Lista
              rows={as.filter(
                (a) =>
                  a.status === "attivo" &&
                  a.provvigione_percentuale > 0 &&
                  (!s || resolveMandate(f.mandates.data || [], a.id, month + "-01")?.subject_id === s),
              )}
              render={(a) => (
                <div key={a.id} className="line">
                  {a.nome} · {a.provvigione_percentuale}% · <b>{money((gap * 100) / a.provvigione_percentuale)}</b>{" "}
                  da ordinare
                </div>
              )}
            />
          </>
        )}
      </section>
    </Wait>
  );
}
type Detector = new () => { detect: (image: ImageBitmap) => Promise<{ rawValue: string }[]> };
type Spesa = {
  id: string;
  subject_id: string;
  kind: string;
  amount: number;
  paid_on: string | null;
  verification: string;
  document_id: string | null;
  notes: string | null;
};
const formati = "image/*,application/pdf";
export function Spese() {
  const f = useFiscal(),
    carica = useUploadDocumento(),
    qc = useQueryClient(),
    [scelto, S] = useState(""),
    [d, D] = useState(today()),
    [amount, A] = useState(""),
    [notes, N] = useState(""),
    [busy, B] = useState(false),
    [raw, T] = useState(""),
    [foto, setFoto] = useState<File | null>(null),
    [campo, nuovoCampo] = useState(0),
    [elimina, setElimina] = useState("");
  // Con un solo intestatario non c’è nulla da scegliere.
  const s = scelto || (f.subjects.data?.length === 1 ? f.subjects.data[0].id : "");
  /** Archivio privato dell’agenzia: lo stesso scontrino caricato due volte resta un solo documento. */
  const archivia = async (file: File, giorno: string) =>
    (
      await carica.mutateAsync({
        file,
        entita: "generico",
        tipo: "altro",
        category: "Altri documenti",
        reference_year: Number(giorno.slice(0, 4)),
        autoClassify: false,
      })
    ).id;
  // Il database accetta una spesa verificata solo con la data di pagamento e un documento.
  const verify = useMutation({
    mutationFn: async ({ x, file }: { x: Spesa; file?: File }) => {
      const documento = x.document_id ?? (file && (await archivia(file, x.paid_on!)));
      if (!documento) throw new Error("Scontrino mancante");
      const { error } = await supabase
        .from("fiscal_entries")
        .update({ verification: "verificato", document_id: documento })
        .eq("id", x.id)
        .eq("subject_id", x.subject_id)
        .eq("kind", "spesa")
        .eq("amount", x.amount)
        .eq("paid_on", x.paid_on!)
        .eq("verification", "da_verificare")
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      f.refresh();
      toast.success("Spesa verificata e contata nel Simulatore mensile");
    },
    onError: () => toast.error("Verifica non salvata. Controlla la connessione e riprova."),
  });
  const rimuovi = useMutation({
    mutationFn: async (x: Spesa) => {
      const { error } = await supabase
        .from("fiscal_entries")
        .delete()
        .eq("id", x.id)
        .eq("subject_id", x.subject_id)
        .eq("kind", "spesa")
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: () => {
      setElimina("");
      void qc.invalidateQueries({ queryKey: ["fiscal-entries"] });
      toast.success("Spesa eliminata");
    },
    onError: () => toast.error("Spesa non eliminata. Riprova."),
  });
  const scan = async (file: File) => {
    const Reader = (window as Window & { TextDetector?: Detector }).TextDetector;
    if (!Reader || !file.type.startsWith("image/")) return;
    B(true);
    try {
      const img = await createImageBitmap(file);
      try {
        const lines = await new Reader().detect(img);
        T(lines.map((x) => x.rawValue).join("\n"));
      } finally {
        img.close();
      }
    } catch {
      toast.error("Lettura non riuscita. Scrivi data e importo a mano.");
    } finally {
      B(false);
    }
  };
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("fiscal_entries").insert({
        subject_id: s,
        year: Number(d.slice(0, 4)),
        kind: "spesa",
        nature: "altro",
        amount: +amount,
        compensation: 0,
        paid_on: d,
        due_on: null,
        verification: "da_verificare",
        deductible: false,
        deduction_percent: 0,
        document_id: foto ? await archivia(foto, d) : null,
        notes,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      f.refresh();
      T("");
      A("");
      N("");
      setFoto(null);
      nuovoCampo((n) => n + 1);
      toast.success("Spesa salvata, da verificare qui sotto");
    },
    onError: () => toast.error("Spesa non salvata. Verifica intestatario e importo."),
  });
  const spese = ((f.entries.data || []) as Spesa[])
    .filter((x) => x.subject_id === s && x.kind === "spesa")
    .sort(
      (a, b) =>
        Number(a.verification === "verificato") - Number(b.verification === "verificato") ||
        (b.paid_on || "").localeCompare(a.paid_on || ""),
    );
  const occupato = save.isPending || verify.isPending || carica.isPending;
  return (
    <Wait qs={[f.subjects]}>
      <form
        className="box"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <h2>Nuova spesa</h2>
        <label>
          Foto o PDF dello scontrino
          <input
            key={campo}
            type="file"
            accept={formati}
            disabled={busy || occupato}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setFoto(file);
              if (file) void scan(file);
            }}
          />
        </label>
        <small>
          Serve per confermare la spesa. Si salva nell’archivio privato dell’agenzia, puoi aggiungerlo anche dopo.
        </small>
        <details>
          <summary>Compila dal testo dello scontrino</summary>
          <small>Su iPhone tieni premuto sul testo nella foto, copialo e incollalo qui.</small>
          <label>
            Testo dello scontrino
            <textarea rows={3} value={raw} onChange={(e) => T(e.target.value)} />
          </label>
          <button
            type="button"
            className="action"
            disabled={!raw || busy}
            onClick={() => {
              const m = raw.match(/totale(?: complessivo| documento)?[^\d\n]{0,15}(\d+[.,]\d\d)\b/i),
                t = raw.match(/\b(\d\d)[/.-](\d\d)[/.-](20\d\d)\b/);
              if (m) A(m[1].replace(",", "."));
              if (t) D(t[3] + "-" + t[2] + "-" + t[1]);
              if (!m) toast.info("Totale non riconosciuto. Inseriscilo a mano.");
            }}
          >
            Proponi data e totale
          </button>
        </details>
        <PickOne
          label="Intestatario"
          v={s}
          set={S}
          list={f.subjects.data?.map((x) => ({ id: x.id, nome: x.name })) || []}
        />
        <div className="controls">
          <label>
            Pagata il
            <input type="date" max={today()} value={d} required onChange={(e) => D(e.target.value)} />
          </label>
          <label>
            Importo €
            <input
              type="number"
              required
              min=".01"
              step=".01"
              value={amount}
              onChange={(e) => A(e.target.value)}
            />
          </label>
        </div>
        <label>
          Descrizione
          <input required value={notes} onChange={(e) => N(e.target.value)} />
        </label>
        {!s && <small>Scegli l’intestatario per salvare e vedere le spese registrate.</small>}
        <button className="go" disabled={!s || occupato || busy}>
          {save.isPending ? "Salvo…" : "Salva spesa"}
        </button>
      </form>
      {s && (
        <Wait qs={[f.entries]}>
          <section className="box">
            <h2>Spese registrate · {spese.length}</h2>
            <small>
              Conferma dopo aver controllato data, importo e scontrino. Solo le spese verificate entrano nel
              Simulatore mensile. La deducibilità rimane invariata.
            </small>
            <Lista
              rows={spese}
              empty="Nessuna spesa registrata per questo intestatario."
              render={(x) => (
                <details key={x.id} className="line">
                  <summary>
                    {x.paid_on ? date(x.paid_on) : "Senza data"} · {money(x.amount)} · {x.notes}
                    <small>
                      {x.verification === "verificato" ? "✓ Verificata" : "Da verificare"}
                      {x.document_id ? " · con scontrino" : " · senza scontrino"}
                    </small>
                  </summary>
                  {x.verification === "da_verificare" && !x.document_id && x.paid_on && (
                    <label>
                      Allega lo scontrino e conferma data e importo
                      <input
                        type="file"
                        accept={formati}
                        disabled={occupato}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) verify.mutate({ x, file });
                        }}
                      />
                    </label>
                  )}
                  <div className="actions">
                    {x.verification === "da_verificare" && x.document_id && x.paid_on && (
                      <button className="go" disabled={occupato} onClick={() => verify.mutate({ x })}>
                        Confermo data e importo pagato
                      </button>
                    )}
                    {x.document_id && <Scontrino id={x.document_id} />}
                    {elimina === x.id ? (
                      <>
                        <button className="action" disabled={rimuovi.isPending} onClick={() => rimuovi.mutate(x)}>
                          Sì, elimina la spesa
                        </button>
                        <button className="action" onClick={() => setElimina("")}>
                          No
                        </button>
                      </>
                    ) : (
                      <button className="action" onClick={() => setElimina(x.id)}>
                        Elimina
                      </button>
                    )}
                  </div>
                </details>
              )}
            />
          </section>
        </Wait>
      )}
    </Wait>
  );
}
