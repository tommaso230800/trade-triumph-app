import { useEffect, useRef } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Occasioni, Matrice, Trattative, Concorrenza } from "@/components/lavoro/Commerciale";
import { Agenda } from "@/components/lavoro/Agenda";
import { Briefing } from "@/components/lavoro/Briefing";
import { Consegne, RegistroNote } from "@/components/lavoro/Operativo";
import { Campagne, Pfa } from "@/components/lavoro/Premi";
import { Prezzi } from "@/components/lavoro/Prezzi";
import { Visite, Guadagni, Spese } from "@/components/lavoro/Rendimento";
import { Territorio, Report, Registro } from "@/components/lavoro/Rapporti";
const gruppi = {
  Giornata: { briefing: "Briefing DOT", agenda: "Agenda", consegne: "Consegne", assistenza: "Resi e reclami" },
  Vendite: {
    occasioni: "Opportunità",
    matrice: "Matrice acquisti",
    trattative: "Trattative",
    campioni: "Campioni e materiali",
    concorrenza: "Concorrenza",
    prezzi: "Prezzi",
  },
  Risultati: {
    visite: "Rendimento visite",
    territorio: "Zone e clienti",
    campagne: "Promozioni",
    pfa: "Premi di fine anno",
    report: "Report mandante",
  },
  Gestione: {
    guadagni: "Simulatore mensile",
    spese: "Spese",
    registro: "Registro e controlli",
  },
};
const pagine = {
  briefing: Briefing,
  agenda: Agenda,
  consegne: Consegne,
  assistenza: () => <RegistroNote resi />,
  occasioni: Occasioni,
  matrice: Matrice,
  trattative: Trattative,
  campioni: RegistroNote,
  concorrenza: Concorrenza,
  prezzi: Prezzi,
  visite: Visite,
  territorio: Territorio,
  campagne: Campagne,
  pfa: Pfa,
  report: Report,
  guadagni: Guadagni,
  spese: Spese,
  registro: Registro,
};
export default function Lavoro() {
  const { sezione: k } = useParams(),
    navigate = useNavigate(),
    [params] = useSearchParams();
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = tabs.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active)
      nav.scrollLeft = Math.max(
        0,
        active.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft - 14,
      );
  }, [k]);
  const group = Object.entries(gruppi).find(([, xs]) => Object.keys(xs).includes(k));
  if (!group || !pagine[k]) return <Navigate to="/lavoro/briefing" replace />;
  const Page = pagine[k],
    customer = params.get("cliente");
  const path = (v: string) =>
    "/lavoro/" +
    v +
    (customer && ["agenda", "campioni", "occasioni", "prezzi", "matrice", "concorrenza", "assistenza"].includes(v)
      ? "?cliente=" + encodeURIComponent(customer)
      : "");
  return (
    <MainLayout>
      <div key={k} className="amg-work">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <small>{group[0]}</small>
            <h1 className="text-2xl font-bold">{group[1][k]}</h1>
          </div>
          <div className="max-w-[44%]">
            <select aria-label="Tutti gli strumenti" value="" onChange={(e) => navigate(path(e.target.value))}>
              <option value="" disabled>
                Strumenti
              </option>
              {Object.entries(gruppi).map(([nome, xs]) => (
                <optgroup key={nome} label={nome}>
                  {Object.entries(xs).map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </header>
        <nav ref={tabs} className="flex min-w-0 gap-4 overflow-x-auto" aria-label={group[0]}>
          {Object.entries(group[1]).map(([id, title]) => (
            <Link
              key={id}
              aria-current={k === id ? "page" : undefined}
              className={
                "inline-flex min-h-11 shrink-0 items-center border-b-2 font-medium " +
                (k === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground")
              }
              to={path(id)}
            >
              {String(title)}
            </Link>
          ))}
        </nav>
        <Page />
      </div>
    </MainLayout>
  );
}
