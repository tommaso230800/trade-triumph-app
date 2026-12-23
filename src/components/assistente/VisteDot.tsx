import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, CircleHelp, FileWarning, Link2, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { formatEuro, formatEuroInt, formatNumber } from "@/lib/format";
import type { CategoriaConferma, EsitoConferma, Grafico, Scheda, Vista } from "../../../supabase/functions/_shared/assistenteTipi";

const riquadro = "space-y-3 rounded-xl border border-border bg-card p-3 arioso:rounded-2xl";

/** Viste prodotte dagli strumenti del server: numeri e record reali, mai scritti dal modello. */
export function VisteDot({ viste, onApri, onScegliOrdine }: { viste: Vista[]; onApri?: () => void; onScegliOrdine?: (testo: string) => void }) {
  return (
    <>
      {viste.map((v) =>
        v.tipo === "grafico" ? <GraficoDot key={v.id} g={v} onApri={onApri} /> : v.tipo === "scheda" ? <SchedaDot key={v.id} s={v} onApri={onApri} /> : <ConfermaDot key={v.id} c={v} onApri={onApri} onScegli={onScegliOrdine} />,
      )}
    </>
  );
}

function Titolo({ testo, link, onApri }: { testo: string; link?: string | null; onApri?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <h4 className="min-w-0 break-words text-sm font-semibold">{testo}</h4>
      {link && (
        <Link to={link} onClick={onApri} aria-label={`Apri ${testo}`} className="-my-3 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:text-foreground">
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

const COLORE = ["bg-primary", "bg-muted-foreground/40"];

/** Barre leggere: valori scritti accanto (orizzontali) o al tocco sul mese (verticali). */
export function GraficoDot({ g, onApri }: { g: Grafico; onApri?: () => void }) {
  const formato = (v: number | null | undefined) => (v == null ? "N/D" : g.unita === "euro" ? formatEuro(v) : formatNumber(v));
  const breve = (v: number | null | undefined) => (v == null ? "N/D" : g.unita === "euro" ? formatEuroInt(v) : formatNumber(v));
  const max = Math.max(1, ...g.serie.flatMap((s) => s.valori.map((v) => v ?? 0)));
  const ultimo = g.etichette.length - 1;
  const [scelto, setScelto] = useState(ultimo);
  return (
    <figure className={riquadro}>
      <Titolo testo={g.titolo} link={g.link} onApri={onApri} />
      {g.serie.length > 1 && (
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {g.serie.map((s, i) => (
            <span key={s.nome} className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("h-2 w-2 rounded-sm", COLORE[i])} />{s.nome}</span>
          ))}
        </div>
      )}
      {g.forma === "mesi" ? (
        <>
          <div className="flex h-36 items-stretch gap-px" role="group" aria-label={`Valori per mese, ${g.serie.map((s) => s.nome).join(" e ")}`}>
            {g.etichette.map((e, i) => (
              <button
                key={e}
                type="button"
                aria-pressed={scelto === i}
                aria-label={`${e}: ${g.serie.map((s) => `${s.nome} ${formato(s.valori[i])}`).join(", ")}`}
                onClick={() => setScelto(i)}
                onMouseEnter={() => setScelto(i)}
                onFocus={() => setScelto(i)}
                className={cn("flex min-w-0 flex-1 flex-col gap-1 rounded-md px-0.5 pt-1 transition-colors duration-150", scelto === i && "bg-muted")}
              >
                <span className="flex min-h-0 w-full flex-1 items-end justify-center gap-0.5">
                  {g.serie.map((s, k) => (
                    <span key={s.nome} aria-hidden className={cn("w-full max-w-3 rounded-t-sm", COLORE[k])} style={{ height: `${s.valori[i] ? Math.max(1.5, ((s.valori[i] ?? 0) / max) * 100) : 0}%` }} />
                  ))}
                </span>
                <span className={cn("w-full truncate text-center text-xs", scelto === i ? "font-medium text-foreground" : "text-muted-foreground")}>
                  <span className="sm:hidden">{g.etichette.length > 7 ? e.slice(0, 1).toUpperCase() : e}</span>
                  <span className="hidden sm:inline">{e}</span>
                </span>
              </button>
            ))}
          </div>
          <dl className="space-y-1 text-sm" aria-live="polite">
            {g.serie.map((s) => (
              <div key={s.nome} className="flex justify-between gap-3"><dt className="text-muted-foreground"><span className="capitalize">{g.etichette[scelto]}</span> · {s.nome}</dt><dd className="font-medium tabular-nums">{formato(s.valori[scelto])}</dd></div>
            ))}
          </dl>
        </>
      ) : (
        <ul className="space-y-3">
          {g.etichette.map((e, i) => (
            <li key={`${e}-${i}`} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{e}</span>
                <span className="shrink-0 font-medium tabular-nums">{breve(g.serie[0]?.valori[i])}</span>
              </div>
              {g.serie.map((s, k) => (
                <div key={s.nome} className="flex items-center gap-2">
                  <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted"><div aria-hidden className={cn("h-full rounded-sm", COLORE[k])} style={{ width: `${((s.valori[i] ?? 0) / max) * 100}%` }} /></div>
                  {k > 0 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{breve(s.valori[i])}</span>}
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
      {g.nota && <figcaption className="text-xs text-muted-foreground">{g.nota}</figcaption>}
    </figure>
  );
}

function SchedaDot({ s, onApri }: { s: Scheda; onApri?: () => void }) {
  return (
    <Link to={s.link} onClick={onApri} className={cn(riquadro, "block transition-colors duration-150 hover:bg-accent/40")}>
      <span className="flex items-center justify-between gap-2 text-sm font-semibold"><span className="min-w-0 break-words">{s.titolo}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" /></span>
      <span className="block space-y-1">
        {s.righe.map(([k, v]) => (
          <span key={k} className="flex justify-between gap-3 text-xs"><span className="text-muted-foreground">{k}</span><span className="min-w-0 break-words text-right font-medium tabular-nums">{v}</span></span>
        ))}
      </span>
    </Link>
  );
}

const CATEGORIA: Record<CategoriaConferma, { testo: string; tono: StatusTone; icona: typeof BadgeCheck }> = {
  verificata: { testo: "Corrispondenza verificata", tono: "success", icona: BadgeCheck },
  probabile: { testo: "Corrispondenza probabile da verificare", tono: "warning", icona: CircleHelp },
  nessuna: { testo: "Nessuna corrispondenza", tono: "danger", icona: SearchX },
};
const giorno = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("it-IT", { timeZone: "UTC" }) : "N/D");

/** Confronto fra conferma e ordini: categoria e differenze calcolate da regole, scelta sempre dell'utente. */
function ConfermaDot({ c, onApri, onScegli }: { c: EsitoConferma; onApri?: () => void; onScegli?: (testo: string) => void }) {
  const cat = CATEGORIA[c.categoria];
  const Icona = cat.icona;
  return (
    <section className={riquadro}>
      <div className="flex items-start gap-2">
        <Icona className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 space-y-1">
          <Link to={`/mail?id=${c.mail_id}`} onClick={onApri} className="block break-words text-sm font-semibold underline-offset-2 hover:underline">{c.oggetto || "Conferma d'ordine"}</Link>
          <p className="text-xs tabular-nums text-muted-foreground">{[c.documento.numero ? `n. ${c.documento.numero}` : "numero N/D", giorno(c.documento.data), `imponibile ${formatEuro(c.documento.imponibile)}`].join(" · ")}</p>
        </div>
      </div>
      <StatusBadge tone={cat.tono} label={cat.testo} className="max-w-full whitespace-normal" />
      {c.criteri.length > 0 && <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{c.criteri.map((x) => <li key={x}>{x}</li>)}</ul>}
      {c.collegato && <p className="text-xs">Già collegata a <Link to={`/ordini?ordine=${c.collegato.id}`} onClick={onApri} className="font-medium text-primary underline-offset-2 hover:underline">{c.collegato.etichetta}</Link></p>}
      {c.candidati.map((o) => (
        <div key={o.id} className="space-y-2 border-t border-border pt-3">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <Link to={`/ordini?ordine=${o.id}`} onClick={onApri} className="min-w-0 truncate font-medium underline-offset-2 hover:underline">{o.codice ?? "Senza codice"} <span className="font-normal text-muted-foreground">{giorno(o.data)}</span></Link>
            <span className="shrink-0 font-medium tabular-nums">{formatEuro(o.totale)}</span>
          </div>
          {o.differenze.length > 0
            ? o.differenze.map((d) => <p key={d} className="flex items-start gap-1.5 text-xs text-warning"><FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />{d}</p>)
            : <p className="text-xs text-muted-foreground">{o.motivi.join(" · ") || "Nessuna differenza rilevata"}</p>}
          {!c.collegato && onScegli && (
            <Button size="sm" variant="outline" className="min-h-11 w-full arioso:rounded-full" onClick={() => onScegli(`Abbina la conferma della mail ${c.mail_id} all'ordine ${o.codice ?? o.id} (id ${o.id})`)}><Link2 className="mr-2 h-4 w-4" />È questo ordine</Button>
          )}
        </div>
      ))}
    </section>
  );
}
