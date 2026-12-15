import * as React from "react";
import { flushSync } from "react-dom";
import { Check, ChevronsUpDown, Plus, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cercaVoci, nomiOmonimi, normalizzaTesto } from "@/lib/ricercaAnagrafica";
import type { SearchableSelectOption } from "./searchable-select";

/**
 * Selezione con ricerca inserita nel flusso del modulo (Cliente e Azienda nei
 * moduli ordine). Il pannello non è un popover: sta subito sotto il campo, la
 * ricerca resta in testa e i risultati scendono verso la tastiera. Quando la
 * tastiera si apre il contenitore che scorre porta il campo in alto nell'area
 * visibile (visualViewport) e l'elenco occupa solo lo spazio realmente libero,
 * così anche l'ultima voce si raggiunge senza chiudere la tastiera.
 */

interface Props {
  options: SearchableSelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  onCreateNew?: () => void;
  createNewLabel?: string;
  selectedLabel?: string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  ariaLabel?: string;
  id?: string;
  /** Avvisa quando il pannello si apre o si chiude (es. per liberare spazio sopra la tastiera). */
  onAperturaChange?: (aperto: boolean) => void;
}

/** Voci mostrate al massimo: oltre, si restringe scrivendo (iPhone resta fluido). */
const MAX_VOCI = 200;
/** Altezza minima dell'elenco, anche con poco spazio. */
const MIN_ELENCO = 132;
/** Altezza minima con tastiera su schermo basso (iPhone SE, orizzontale). */
const MIN_ELENCO_COMPATTO = 88;
/** Sotto questa altezza visibile (tastiera aperta) intestazione e piede della finestra si nascondono. */
const SOGLIA_COMPATTO = 480;
/** Sotto questa altezza in cima va la ricerca, non il campo: resta posto per l'elenco. */
const SOGLIA_MINIMA = 320;
/** Un solo pannello aperto alla volta in tutta l'app. */
const EVENTO_APERTURA = "selezione-inline-aperta";

function contenitoreScorrevole(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    // Il primo antenato che scorre (anche se ora il contenuto ci sta tutto:
    // lo spazio aggiunto in fondo lo renderà scorrevole).
    if (oy === "auto" || oy === "scroll") return n;
  }
  return null;
}

/** Bordo inferiore visibile (coordinate del layout): tastiera e barra iOS escluse. */
function fondoVisibile(): number {
  const vv = window.visualViewport;
  return vv ? vv.offsetTop + vv.height : window.innerHeight;
}
function cimaVisibile(): number {
  return window.visualViewport?.offsetTop ?? 0;
}

const touch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

export function SelezioneInline({
  options,
  value,
  onValueChange,
  placeholder = "Seleziona...",
  searchPlaceholder = "Cerca...",
  emptyMessage = "Nessun risultato",
  disabled = false,
  className,
  onCreateNew,
  createNewLabel = "+ Nuovo",
  selectedLabel,
  loading = false,
  error = false,
  onRetry,
  ariaLabel,
  id,
  onAperturaChange,
}: Props) {
  const autoId = React.useId();
  const pannelloId = `${id ?? autoId}-pannello`;
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [attiva, setAttiva] = React.useState("");
  const [altezzaElenco, setAltezzaElenco] = React.useState<number | null>(null);
  const [spazioExtra, setSpazioExtra] = React.useState(0);
  const radiceRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const elencoRef = React.useRef<HTMLDivElement>(null);
  const contenitoreRef = React.useRef<HTMLElement | null>(null);
  const spazioExtraRef = React.useRef(0);

  const avvisaRef = React.useRef(onAperturaChange);
  avvisaRef.current = onAperturaChange;
  React.useEffect(() => {
    avvisaRef.current?.(open);
  }, [open]);
  React.useEffect(() => () => avvisaRef.current?.(false), []);

  const selezionata = options.find((o) => o.value === value);
  const etichetta = selezionata?.label ?? (value ? selectedLabel : undefined);

  const omonimi = React.useMemo(() => nomiOmonimi(options), [options]);
  const risultati = React.useMemo(() => cercaVoci(options, query), [options, query]);
  const visibili = risultati.slice(0, MAX_VOCI);

  // La voce evidenziata (Invio) è sempre la prima dei risultati correnti.
  React.useEffect(() => {
    setAttiva(visibili[0]?.voce.value ?? "");
    if (elencoRef.current) elencoRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, options, open]);

  const chiudi = React.useCallback((rimettiFocus: boolean) => {
    setOpen(false);
    setQuery("");
    setSpazioExtra(0);
    setAltezzaElenco(null);
    if (rimettiFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const apri = () => {
    if (disabled || open) return;
    window.dispatchEvent(new CustomEvent(EVENTO_APERTURA, { detail: pannelloId }));
    setQuery("");
    // Montaggio sincrono: su iPhone la tastiera si apre solo se il focus
    // avviene dentro lo stesso tocco.
    flushSync(() => setOpen(true));
    inputRef.current?.focus({ preventScroll: true });
  };

  const scegli = (v: string) => {
    onValueChange(v);
    inputRef.current?.blur(); // chiude la tastiera
    chiudi(!touch());
  };

  // Un solo pannello aperto: se se ne apre un altro, questo si chiude.
  React.useEffect(() => {
    const altro = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== pannelloId) chiudi(false);
    };
    window.addEventListener(EVENTO_APERTURA, altro);
    return () => window.removeEventListener(EVENTO_APERTURA, altro);
  }, [pannelloId, chiudi]);

  // Tocco fuori: chiude senza cambiare il valore. Esc: chiude il solo pannello
  // (ascolto su window in cattura, prima che la finestra ordine si chiuda).
  React.useEffect(() => {
    if (!open) return;
    const fuori = (e: PointerEvent) => {
      if (radiceRef.current && !radiceRef.current.contains(e.target as Node)) chiudi(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      chiudi(true);
    };
    document.addEventListener("pointerdown", fuori, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", fuori, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open, chiudi]);

  // Posizionamento: campo in alto nell'area utile, elenco fino al bordo
  // visibile. Ricalcolato a ogni cambio di tastiera, rotazione o ridimensiono.
  React.useLayoutEffect(() => {
    if (!open) return;
    contenitoreRef.current = contenitoreScorrevole(radiceRef.current);
    let frame = 0;
    let allineato = false;

    // allinea=false: solo nuova altezza dell'elenco (es. scorrimento della
    // vista), senza riportare il campo in alto mentre l'utente scorre.
    // Schermo basso con tastiera: la finestra nasconde intestazione e piede
    // (elementi con data-nascondi-in-ricerca) finché il pannello è aperto.
    const finestra = radiceRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null;
    let compatto = false;
    const misura = (allinea: boolean) => {
      const trigger = triggerRef.current;
      const elenco = elencoRef.current;
      if (!trigger || !elenco) return;
      const altezzaVista = window.visualViewport?.height ?? window.innerHeight;
      compatto = touch() && altezzaVista < SOGLIA_COMPATTO;
      if (finestra) {
        if (compatto) finestra.setAttribute("data-ricerca-compatta", "");
        else finestra.removeAttribute("data-ricerca-compatta");
      }
      const c = contenitoreRef.current;
      const cr = c?.getBoundingClientRect();
      const cima = Math.max(cr?.top ?? 0, cimaVisibile());
      const fondo = Math.min(cr?.bottom ?? Infinity, fondoVisibile());
      const altezzaUtile = fondo - cima;

      // Con pochissimo spazio (iPhone in orizzontale) sale in cima la ricerca.
      const riferimento =
        compatto && altezzaVista < SOGLIA_MINIMA ? (inputRef.current?.parentElement ?? trigger) : trigger;

      // Spazio in fondo: serve solo se il contenuto sotto il campo è più corto
      // dell'area visibile (altrimenti il campo non può salire in alto).
      if (c) {
        const sottoCampo = c.scrollHeight - spazioExtraRef.current - (riferimento.getBoundingClientRect().top - cr!.top + c.scrollTop);
        const serve = Math.max(0, Math.ceil(c.clientHeight - sottoCampo + 16));
        if (serve !== spazioExtraRef.current) {
          spazioExtraRef.current = serve;
          setSpazioExtra(serve);
        }
      }

      // Campo in alto: sempre su touch (la tastiera lascia poco spazio), su
      // computer solo se sotto il campo non c'è spazio per un elenco comodo.
      const tr = riferimento.getBoundingClientRect();
      const spazioSotto = fondo - tr.bottom;
      const deveSalire = touch() ? tr.top - cima > 8 || tr.top < cima : spazioSotto < 320 || tr.top < cima;
      if (allinea && deveSalire && (!allineato || touch())) {
        const delta = tr.top - cima - 8;
        if (Math.abs(delta) > 2) {
          if (c) c.scrollTop += delta;
          else window.scrollBy({ top: delta });
        }
        allineato = true;
      }

      const lr = elenco.getBoundingClientRect();
      const disponibile = Math.floor(fondo - lr.top - 8);
      const minimo = compatto ? MIN_ELENCO_COMPATTO : MIN_ELENCO;
      setAltezzaElenco(Math.max(minimo, Math.min(disponibile, Math.max(altezzaUtile, minimo))));
    };
    const pianifica = (allinea = true) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => misura(allinea));
    };
    const soloAltezza = () => pianifica(false);
    // La tastiera iOS si apre in ~300 ms e le altezze in dvh si aggiornano
    // dopo l'evento di ridimensionamento: rimisura subito e a fine animazione.
    const timer: number[] = [];
    const riallinea = () => {
      pianifica(true);
      timer.push(window.setTimeout(() => pianifica(true), 150), window.setTimeout(() => pianifica(true), 400));
    };

    riallinea();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", riallinea);
    vv?.addEventListener("scroll", soloAltezza);
    window.addEventListener("resize", riallinea);
    window.addEventListener("orientationchange", riallinea);
    return () => {
      cancelAnimationFrame(frame);
      timer.forEach((t) => window.clearTimeout(t));
      vv?.removeEventListener("resize", riallinea);
      vv?.removeEventListener("scroll", soloAltezza);
      window.removeEventListener("resize", riallinea);
      window.removeEventListener("orientationchange", riallinea);
      finestra?.removeAttribute("data-ricerca-compatta");
      spazioExtraRef.current = 0;
    };
  }, [open]);

  const mostraDettaglio = (o: SearchableSelectOption, daTermini: boolean) =>
    !!o.detail && (daTermini || omonimi.has(normalizzaTesto(o.label)));

  return (
    <div ref={radiceRef} className="min-w-0">
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? pannelloId : undefined}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className={cn("w-full min-w-0 justify-between gap-2 font-normal", className)}
        disabled={disabled}
        onClick={() => (open ? chiudi(false) : apri())}
      >
        <span className={cn("min-w-0 flex-1 truncate text-left", !etichetta && "text-muted-foreground")}>
          {etichetta ?? placeholder}
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>

      {open && (
        <div id={pannelloId} className="mt-2 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-sm">
          <Command shouldFilter={false} value={attiva} onValueChange={setAttiva} loop label={ariaLabel ?? placeholder}>
            <CommandInput
              ref={inputRef}
              placeholder={searchPlaceholder}
              value={query}
              onValueChange={setQuery}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              // 16px: sotto questa misura Safari ingrandisce la pagina al focus.
              className="text-base sm:text-sm"
            />
            <CommandList
              ref={elencoRef}
              className="max-h-none overscroll-contain"
              style={{ maxHeight: altezzaElenco ?? 300, WebkitOverflowScrolling: "touch" }}
            >
              {loading && options.length === 0 ? (
                <div className="space-y-2 p-2" aria-label="Caricamento" role="status">
                  {[0, 1, 2, 3].map((i) => <div key={i} className="h-9 animate-pulse rounded-md bg-muted" />)}
                </div>
              ) : error && options.length === 0 ? (
                <div className="flex flex-col items-center gap-2 p-4 text-center text-sm" role="alert">
                  <p className="text-muted-foreground">Elenco non caricato. Controlla la connessione.</p>
                  {onRetry && (
                    <Button type="button" variant="outline" size="sm" className="h-11 gap-2" onClick={onRetry}>
                      <RefreshCw className="h-4 w-4" /> Riprova
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <CommandEmpty>{emptyMessage}</CommandEmpty>
                  <CommandGroup>
                    {visibili.map(({ voce, daTermini }) => (
                      <CommandItem key={voce.value} value={voce.value} onSelect={() => scegli(voce.value)} className="min-h-11">
                        <Check className={cn("mr-2 h-4 w-4 shrink-0", value === voce.value ? "opacity-100" : "opacity-0")} />
                        <span className="min-w-0 flex-1">
                          <span className="block whitespace-normal break-words">{voce.label}</span>
                          {mostraDettaglio(voce, daTermini) && (
                            <span className="block truncate text-xs text-muted-foreground">{voce.detail}</span>
                          )}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  {risultati.length > MAX_VOCI && (
                    <p className="px-3 py-2 text-xs text-muted-foreground tabular-nums">
                      Mostro {MAX_VOCI} di {risultati.length.toLocaleString("it-IT")}: scrivi per restringere.
                    </p>
                  )}
                  {onCreateNew && (
                    <CommandGroup>
                      <CommandItem
                        value="__crea_nuovo__"
                        onSelect={() => {
                          chiudi(false);
                          onCreateNew();
                        }}
                        className="min-h-11 text-primary"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        {createNewLabel}
                      </CommandItem>
                    </CommandGroup>
                  )}
                </>
              )}
            </CommandList>
          </Command>
        </div>
      )}
      {open && spazioExtra > 0 && <div aria-hidden style={{ height: spazioExtra }} />}
    </div>
  );
}
