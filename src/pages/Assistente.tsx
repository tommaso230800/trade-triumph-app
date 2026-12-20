import { useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { AssistentePannello } from "@/components/assistente/AssistentePannello";

/** Pagina dell'assistente (aperta anche dalla notifica del mattino: /assistente?vista=attivita). */
export default function Assistente() {
  const [params] = useSearchParams();
  const vista = params.get("vista") === "attivita" ? "attivita" : "chat";
  return (
    <MainLayout>
      <div className="mx-auto flex h-[calc(100dvh-12rem)] min-h-[420px] max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs arioso:rounded-3xl panel:rounded-[20px] lg:h-[calc(100dvh-8rem)]">
        <div className="px-4 pt-4">
          <h1 className="text-2xl font-bold">Assistente</h1>
        </div>
        <AssistentePannello vistaIniziale={vista} className="min-h-0 flex-1" />
      </div>
    </MainLayout>
  );
}
