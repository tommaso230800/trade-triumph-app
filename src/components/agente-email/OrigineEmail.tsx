import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { quando } from "@/lib/agenteEmail";
import { useAgenteEmailAbilitato, type FonteEmail } from "@/hooks/useAgenteEmail";

/** Righe "Da email" per le griglie etichetta/valore di ordini e promemoria. */
export function OrigineEmailRighe({ origine, labelClass, valueClass }: { origine: FonteEmail; labelClass: string; valueClass: string }) {
  const { abilitato } = useAgenteEmailAbilitato();
  return (
    <>
      <span className={labelClass}>Da email</span>
      <span className={`min-w-0 break-words text-right tabular-nums ${valueClass}`}>{quando(origine.email_data)}</span>
      {origine.email_mittente && (
        <>
          <span className={labelClass}>Mittente</span>
          <span className={`min-w-0 break-all text-right ${valueClass}`}>{origine.email_mittente}</span>
        </>
      )}
      {(origine.documento_nome || origine.email_oggetto) && (
        <>
          <span className={labelClass}>{origine.documento_nome ? "Documento" : "Oggetto"}</span>
          <span className={`min-w-0 break-words text-right ${valueClass}`}>{origine.documento_nome ?? origine.email_oggetto}</span>
        </>
      )}
      {abilitato && origine.messaggio_rif && (
        <Link
          to={`/mail?rif=${encodeURIComponent(origine.messaggio_rif)}`}
          onClick={(e) => e.stopPropagation()}
          className="col-span-2 flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted/50"
        >
          Apri la mail e gli allegati<ArrowUpRight className="h-4 w-4 shrink-0" />
        </Link>
      )}
      {origine.da_verificare && (
        <p className="col-span-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">{origine.da_verificare}</p>
      )}
    </>
  );
}
