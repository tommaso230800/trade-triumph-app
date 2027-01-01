import { useState, type ChangeEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useNomiAgenzia } from "@/hooks/useAgency";
import {
  useCreateEvento,
  useDeleteEvento,
  useUpcomingEventi,
  useUpdateEvento,
  type Evento,
  type NuovoEvento,
} from "@/hooks/useEventi";
import { usePersistentState } from "@/hooks/usePersistentState";
import { descrizioneImpegno, notaImpegno, personeImpegno, riguarda } from "@/lib/impegni";
import { add } from "@/lib/lavoro";
import { PickOne, Wait } from "./base";
import { useBase, useScelta } from "./dati";

type Bozza = {
  titolo: string;
  cliente: string;
  persone: string[];
  data: string;
  inizio: string;
  fine: string;
  luogo: string;
  nota: string;
};
const daEvento = (x: Evento, data = x.data): Bozza => ({
  titolo: x.titolo,
  cliente: x.cliente_id || "",
  persone: personeImpegno(x.descrizione),
  data,
  inizio: x.orario_inizio?.slice(0, 5) || "",
  fine: x.orario_fine?.slice(0, 5) || "",
  luogo: x.luogo || "",
  nota: notaImpegno(x.descrizione),
});
const inEvento = (b: Bozza, tipo: Evento["tipo"]): NuovoEvento => ({
  titolo: b.titolo.trim(),
  descrizione: descrizioneImpegno(b.persone, b.nota),
  data: b.data,
  orario_inizio: b.inizio || null,
  orario_fine: b.fine || null,
  luogo: b.luogo.trim() || null,
  cliente_id: b.cliente || null,
  tipo,
});
const inVista = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });
const orario = (x: Evento) => [x.orario_inizio, x.orario_fine].map((t) => t?.slice(0, 5)).filter(Boolean).join("–");

function Modulo({
  iniziale,
  clienti,
  nomi,
  oggi,
  attesa,
  salva,
  etichetta,
  children,
}: {
  iniziale: Bozza;
  clienti: { id: string; nome: string }[];
  nomi: string[];
  oggi: string;
  attesa: boolean;
  salva: (b: Bozza) => void;
  etichetta: string;
  children?: ReactNode;
}) {
  const [b, set] = useState(iniziale);
  const campo = (k: "titolo" | "data" | "inizio" | "fine" | "luogo" | "nota") => ({
    value: b[k],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ ...b, [k]: e.target.value }),
  });
  const persone = [...new Set([...nomi, ...iniziale.persone])];
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (b.fine && (!b.inizio || b.fine <= b.inizio)) {
          toast.error("L’ora di fine deve venire dopo quella di inizio.");
          return;
        }
        salva(b);
      }}
    >
      <label>
        Titolo
        <input required {...campo("titolo")} />
      </label>
      <PickOne
        label="Cliente"
        v={b.cliente}
        set={(v) => set({ ...b, cliente: v })}
        list={clienti}
        empty="Facoltativo"
      />
      {!!persone.length && (
        <div role="group" aria-label="Per chi è" className="grid gap-1">
          <span className="text-[0.8125rem] font-medium">Per chi</span>
          <div className="actions">
            {persone.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={b.persone.includes(n)}
                className={b.persone.includes(n) ? "go" : "action"}
                onClick={() =>
                  set({ ...b, persone: persone.filter((x) => (x === n) !== b.persone.includes(x)) })
                }
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="controls">
        <label>
          Giorno
          <input type="date" required min={oggi} {...campo("data")} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            Dalle
            <input type="time" {...campo("inizio")} />
          </label>
          <label>
            Alle
            <input type="time" {...campo("fine")} />
          </label>
        </div>
        <label>
          Luogo
          <input {...campo("luogo")} />
        </label>
      </div>
      <label>
        Note
        <textarea rows={2} {...campo("nota")} />
      </label>
      <div className="actions">
        <button className="go" disabled={attesa}>
          {attesa ? "Salvo…" : etichetta}
        </button>
        {children}
      </div>
    </form>
  );
}

export function Agenda() {
  const { cs, queries, oggi } = useBase(),
    { mio, nomi, isLoading: caricoNomi } = useNomiAgenzia(),
    q = useUpcomingEventi(),
    create = useCreateEvento(),
    update = useUpdateEvento(),
    remove = useDeleteEvento();
  const [c, C] = useScelta("cliente"),
    [start, set] = useState(oggi),
    [scelta, sceglie] = usePersistentState("agenda:persona", ""),
    // Impegno aperto e giorno proposto (diverso dal suo quando lo si trascina).
    [edit, E] = useState<{ x: Evento; giorno: string } | null>(null),
    [aggiungi, apri] = useState(!!c),
    [nuovo, altro] = useState(0);
  const persona = nomi.includes(scelta) ? scelta : "";
  const visibili = (q.data || []).filter((x) => riguarda(x.descrizione, persona));
  const attesa = create.isPending || update.isPending || remove.isPending;
  return (
    <Wait qs={[...queries, q, { isLoading: caricoNomi, isError: false }]}>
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
        {nomi.length > 1 && (
          <PickOne
            label="Agenda di"
            v={persona}
            set={sceglie}
            list={nomi.map((n) => ({ id: n, nome: n }))}
            empty="Tutta l’agenzia"
          />
        )}
        <details open={aggiungi} onToggle={(e) => apri(e.currentTarget.open)}>
          <summary>Nuovo appuntamento</summary>
          <Modulo
            key={nuovo + c}
            iniziale={{
              titolo: "",
              cliente: c,
              persone: persona || mio ? [persona || mio!] : [],
              data: start,
              inizio: "",
              fine: "",
              luogo: "",
              nota: "",
            }}
            clienti={cs}
            nomi={nomi}
            oggi={oggi}
            attesa={attesa}
            etichetta="Aggiungi in agenda"
            salva={(b) =>
              create.mutate(inEvento(b, b.cliente ? "visita" : "meeting"), {
                onSuccess: () => {
                  set(b.data);
                  altro((n) => n + 1);
                  apri(false);
                  C("");
                },
              })
            }
          />
        </details>
        <small>Tocca un appuntamento per cambiarlo o eliminarlo. Da computer puoi trascinarlo su un altro giorno.</small>
        {Array.from({ length: 7 }, (_, i) => add(start, i)).map((day) => (
          <div
            className="line min-h-16"
            key={day}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const x = visibili.find((x) => x.id === e.dataTransfer.getData("text/plain"));
              if (x) E({ x, giorno: day });
            }}
          >
            <b>
              {new Date(day + "T12:00").toLocaleDateString("it-IT", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </b>
            {visibili
              .filter((x) => x.data === day)
              .map((x) => {
                const aperto = edit?.x.id === x.id;
                return (
                  <div key={x.id} className="mt-2 grid gap-2">
                    <button
                      className="grid min-h-11 w-full gap-1 rounded-lg border bg-card px-3 py-2 text-left hover:bg-muted"
                      draggable
                      aria-expanded={aperto}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", x.id)}
                      onClick={() => E(aperto ? null : { x, giorno: day })}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <strong className="min-w-0 break-words">
                          {orario(x) && <span className="tabular-nums">{orario(x)} · </span>}
                          {x.titolo}
                        </strong>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                          {personeImpegno(x.descrizione).join(", ") || "Non assegnato"}
                        </span>
                      </span>
                      {(x.clienti?.nome || x.luogo) && (
                        <small>{[x.clienti?.nome, x.luogo].filter(Boolean).join(" · ")}</small>
                      )}
                      {notaImpegno(x.descrizione) && <small>{notaImpegno(x.descrizione)}</small>}
                    </button>
                    {aperto && (
                      <div className="rounded-lg border p-3" ref={inVista}>
                        <Modulo
                          key={edit.giorno}
                          iniziale={daEvento(edit.x, edit.giorno)}
                          clienti={cs}
                          nomi={nomi}
                          oggi={oggi}
                          attesa={attesa}
                          etichetta="Salva modifiche"
                          salva={(b) =>
                            update.mutate(
                              { prima: edit.x, dopo: inEvento(b, x.tipo) },
                              {
                                onSuccess: () => {
                                  E(null);
                                  if (b.data < start || b.data > add(start, 6)) set(b.data);
                                },
                                onError: (e) => e.message === "cambiato" && E(null),
                              },
                            )
                          }
                        >
                          <button type="button" className="action" onClick={() => E(null)}>
                            Chiudi
                          </button>
                          <button
                            type="button"
                            className="action text-destructive"
                            disabled={attesa}
                            onClick={() => remove.mutate(edit.x, { onSuccess: () => E(null) })}
                          >
                            Elimina
                          </button>
                        </Modulo>
                      </div>
                    )}
                    {x.cliente_id && !aperto && (
                      <Link
                        className="inline-flex min-h-11 items-center text-sm font-medium text-primary"
                        to={"/prepara-visita?cliente=" + x.cliente_id}
                      >
                        Prepara visita →
                      </Link>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </section>
    </Wait>
  );
}
