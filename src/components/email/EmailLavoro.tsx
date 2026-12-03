import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCurrentMember } from "@/hooks/useAgency";
import { useAuth } from "@/hooks/useAuth";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { useOrdini } from "@/hooks/useOrdini";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Row = Database["public"]["Tables"]["email_lavoro_elementi"]["Row"];
const groups = {
  canvass: ["canvass"],
  aziende: ["listino", "proposta"],
  ordini: ["ordine", "proforma", "conferma"],
  promemoria: ["attivita", "sollecito"],
  solleciti: ["sollecito"],
};
const labels: Record<string, string> = {
  canvass: "Canvass",
  proposta: "Proposta",
  conferma: "Conferma ordine",
  proforma: "Proforma",
  ordine: "Ordine",
  sollecito: "Sollecito di pagamento",
  listino: "Listino",
  attivita: "Da fare",
};

function Review({ row, onClose }: { row: Row; onClose: () => void }) {
  const [company, setCompany] = useState(row.azienda_id ?? "");
  const [customer, setCustomer] = useState(row.cliente_id ?? "");
  const [order, setOrder] = useState(row.ordine_id ?? "");
  const [saving, setSaving] = useState(false);
  const companies = useAziende(),
    customers = useClienti(),
    orders = useOrdini();
  const options = (rows: Array<{ id: string; nome: string }> | undefined) => [
    { value: "", label: "Non indicato" },
    ...(rows ?? []).map((r) => ({ value: r.id, label: r.nome })),
  ];
  const qc = useQueryClient();
  async function save() {
    setSaving(true);
    const { error } = await supabase.rpc("verifica_elemento_email", {
      p_id: row.id,
      p_azienda: company || null,
      p_cliente: customer || null,
      p_ordine: order || null,
    });
    setSaving(false);
    if (error) {
      toast.error("Verifica non salvata. Controlla le associazioni e riprova.");
      return;
    }
    await Promise.all(
      ["email-lavoro", "promemoria"].map((key) =>
        qc.invalidateQueries({ queryKey: [key] }),
      ),
    );
    onClose();
  }
  return (
    <div className="grid gap-3">
      <label>
        Mandante
        <SearchableSelect
          value={company}
          onValueChange={(v) => {
            setCompany(v);
            setOrder("");
          }}
          options={options(companies.data)}
          placeholder="Scegli mandante"
        />
      </label>
      <label>
        Grossista
        <SearchableSelect
          value={customer}
          onValueChange={(v) => {
            setCustomer(v);
            setOrder("");
          }}
          options={options(customers.data)}
          placeholder="Scegli grossista"
        />
      </label>
      {groups.ordini.includes(row.tipo) && (
        <label>
          Ordine AMG
          <SearchableSelect
            value={order}
            onValueChange={setOrder}
            options={[
              { value: "", label: "Non associato" },
              ...(orders.data ?? [])
                .filter(
                  (o) =>
                    (!company || o.azienda_id === company) &&
                    (!customer || o.cliente_id === customer),
                )
                .map((o) => ({ value: o.id, label: o.codice })),
            ]}
            placeholder="Scegli ordine"
          />
        </label>
      )}
      <div>
        <Button disabled={saving} onClick={save}>
          Conferma verifica
        </Button>{" "}
        <Button variant="ghost" onClick={onClose}>
          Annulla
        </Button>
      </div>
    </div>
  );
}

type Props = {
  gruppo?: keyof typeof groups;
  azienda?: string;
  cliente?: string;
  impostazioni?: boolean;
};
export function EmailLavoro(props: Props) {
  const { me } = useCurrentMember();
  const { user } = useAuth();
  if (
    !user ||
    me?.user_id !== user.id ||
    !me.active ||
    me.username.toLowerCase().trim() !== "tommaso"
  )
    return null;
  return <PrivateItems key={user.id} {...props} userId={user.id} />;
}

function PrivateItems({
  gruppo,
  azienda,
  cliente,
  impostazioni,
  userId,
}: Props & { userId: string }) {
  const [limit, setLimit] = useState(12),
    [review, setReview] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState(false);
  const qc = useQueryClient();
  const result = useQuery({
    queryKey: [
      "email-lavoro",
      userId,
      gruppo,
      azienda,
      cliente,
      limit,
      archived,
    ],
    refetchInterval: 60000,
    queryFn: async () => {
      let q = supabase
        .from("email_lavoro_elementi")
        .select("*")
        .eq("user_id", userId)
        .eq("completato", archived);
      if (gruppo) q = q.in("tipo", groups[gruppo]);
      if (azienda) q = q.eq("azienda_id", azienda);
      if (cliente) q = q.eq("cliente_id", cliente);
      const { data } = await q
        .order("created_at", { ascending: false })
        .order("id")
        .limit(limit + 1)
        .throwOnError();
      return data ?? [];
    },
  });
  async function sync() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "sync-email-orders",
        { body: {} },
      );
      if (error || !Array.isArray(data?.report)) throw Error();
      setStatus(
        data.report
          .map(
            (r: { casella: string; errore?: string; elementi?: number }) =>
              r.casella +
              " · " +
              (r.errore ?? r.elementi + " elementi importati"),
          )
          .join(" / "),
      );
      await Promise.all(
        ["email-lavoro", "promemoria"].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
    } catch {
      setStatus(
        "Controllo non disponibile. Verifica la configurazione delle caselle e riprova.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function openFile(r: Row) {
    if (!r.allegato) return;
    const { data, error } = await supabase.storage
      .from("email-lavoro-private")
      .download(r.allegato);
    if (error || !data) {
      toast.error("Allegato non disponibile");
      return;
    }
    const url = URL.createObjectURL(data),
      link = document.createElement("a");
    link.href = url;
    link.download = r.nome_file ?? "documento";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  if (!impostazioni && !result.isError && !result.data?.length) return null;
  return (
    <section className="my-4 space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h2 className="text-base font-semibold">
        {impostazioni ? "Agente email personale" : "Dalla posta di lavoro"}
      </h2>
      {impostazioni && (
        <>
          <Button variant="outline" disabled={busy} onClick={sync}>
            {busy ? "Controllo in corso…" : "Controlla le caselle"}
          </Button>
          <Button
            variant="ghost"
            aria-pressed={archived}
            onClick={() => setArchived(!archived)}
          >
            {archived ? "Torna agli attivi" : "Mostra archiviati"}
          </Button>
          <p role="status">{status}</p>
        </>
      )}
      {result.isError ? (
        <Button variant="outline" onClick={() => result.refetch()}>
          Elementi non disponibili · Riprova
        </Button>
      ) : (
        impostazioni &&
        !result.data?.length && (
          <p>
            {result.isLoading ? "Caricamento…" : "Nessun elemento da gestire."}
          </p>
        )
      )}
      {result.data?.slice(0, limit).map((r) => (
        <details key={r.id} className="border-t py-2">
          <summary className="min-h-11 cursor-pointer break-words py-2">
            <strong>{r.titolo}</strong> · {labels[r.tipo]}
            {r.verifica ? " · Da verificare" : ""}
          </summary>
          <div className="space-y-2 py-2">
            <p className="whitespace-pre-line break-words">{r.dettagli}</p>
            <p>{[r.mandante, r.grossista].filter(Boolean).join(" · ")}</p>
            {r.scadenza && (
              <p>
                Scadenza {r.scadenza.split("-").reverse().join("/")}
                {r.ora ? " · " + r.ora.slice(0, 5) : ""}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {r.azienda_id && (
                <Link className="underline" to={"/aziende/" + r.azienda_id}>
                  Mandante
                </Link>
              )}
              {r.cliente_id && (
                <Link className="underline" to={"/clienti/" + r.cliente_id}>
                  Grossista
                </Link>
              )}
              {r.ordine_id && (
                <Link
                  className="underline"
                  to={"/ordini?storico=1&ordine=" + r.ordine_id}
                >
                  Ordine AMG
                </Link>
              )}
              {r.allegato && (
                <Button variant="outline" onClick={() => openFile(r)}>
                  Scarica documento
                </Button>
              )}
              <Button variant="outline" onClick={() => setReview(r.id)}>
                Verifica associazioni
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  const { error } = await supabase
                    .from("email_lavoro_elementi")
                    .update({ completato: !r.completato })
                    .eq("id", r.id)
                    .eq("user_id", userId);
                  if (error) toast.error("Archiviazione non riuscita");
                  else
                    await qc.invalidateQueries({ queryKey: ["email-lavoro"] });
                }}
              >
                {r.completato ? "Ripristina" : "Archivia"}
              </Button>
            </div>
            {review === r.id && (
              <Review row={r} onClose={() => setReview(null)} />
            )}
          </div>
        </details>
      ))}
      {(result.data?.length ?? 0) > limit && (
        <Button variant="outline" onClick={() => setLimit((n) => n + 20)}>
          Mostra altri
        </Button>
      )}
    </section>
  );
}
