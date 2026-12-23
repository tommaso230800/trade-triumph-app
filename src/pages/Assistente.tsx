import { Link, useSearchParams } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { AssistentePannello } from "@/components/assistente/AssistentePannello";
import { useImpostazioniDot } from "@/hooks/useDot";

/** Pagina di DOT (aperta anche dalle notifiche: /assistente?vista=attivita o ?vista=centro). */
export default function Assistente() {
  const [params] = useSearchParams();
  const v = params.get("vista");
  const { impostazioni } = useImpostazioniDot();
  return (
    <MainLayout>
      <div className="mx-auto flex h-[calc(100dvh-12rem)] min-h-[420px] max-w-6xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs arioso:rounded-3xl panel:rounded-[20px] lg:h-[calc(100dvh-8rem)]">
        <div className="flex items-center justify-between gap-2 px-4 pt-2 lg:border-b lg:border-border lg:pb-2">
          <h1 className="min-w-0 truncate text-2xl font-bold">{impostazioni.nome}</h1>
          <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full"><Link to="/impostazioni#assistente" aria-label="Impostazioni dell'assistente"><Settings2 className="h-5 w-5" /></Link></Button>
        </div>
        <AssistentePannello vistaIniziale={v === "attivita" || v === "centro" ? v : "chat"} conCronologia className="min-h-0 flex-1" />
      </div>
    </MainLayout>
  );
}
