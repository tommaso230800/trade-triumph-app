import { quando } from "@/lib/agenteEmail";
import type { FonteEmail } from "@/hooks/useAgenteEmail";

/** Righe "Da email" per le griglie etichetta/valore di ordini e promemoria. */
export function OrigineEmailRighe({ origine, labelClass, valueClass }: { origine: FonteEmail; labelClass: string; valueClass: string }) {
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
      {origine.da_verificare && (
        <p className="col-span-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">{origine.da_verificare}</p>
      )}
    </>
  );
}
