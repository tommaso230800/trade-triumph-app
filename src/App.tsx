import { consentiCacheLocale } from "@/lib/cacheLocale";
import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { WidgetIphoneCollegamento } from "@/hooks/useWidgetIphone";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { queryClient, persister } from "@/lib/queryClient";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PageLoader } from "@/components/PageLoader";

import Auth from "./pages/Auth";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { defaultShouldDehydrateQuery } from "@tanstack/react-query";

// Tutte le altre pagine sono caricate on-demand (code splitting per rotta):
// riduce il bundle iniziale, soprattutto rilevante per l'avvio dell'app mobile.
const OggiAMG = lazy(() => import("./pages/OggiAMG"));
const FiscalitaNetto = lazy(() => import("./pages/FiscalitaNetto"));
const Lavoro = lazy(() => import("./pages/Lavoro"));
const Index = lazy(() => import("./pages/Index"));
const Aziende = lazy(() => import("./pages/Aziende"));
const AgenteEmail = lazy(() => import("./pages/AgenteEmail"));
const Mail = lazy(() => import("./pages/Mail"));
const AziendaDettaglio = lazy(() => import("./pages/AziendaDettaglio"));
const Clienti = lazy(() => import("./pages/Clienti"));
const ClienteDettaglio = lazy(() => import("./pages/ClienteDettaglio"));
const ConsorzioDettaglio = lazy(() => import("./pages/ConsorzioDettaglio"));
const Ordini = lazy(() => import("./pages/Ordini"));
const Analytics = lazy(() => import("./pages/Analytics"));
const AnalyticsAzienda = lazy(() => import("./pages/AnalyticsAzienda"));
const Provvigioni = lazy(() => import("./pages/Provvigioni"));
const Canvass = lazy(() => import("./pages/Canvass"));
const AssistenteAICommerciale = lazy(() => import("./pages/AssistenteAICommerciale"));
function RouteErrorBoundary({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}

const RiordinoForecast = lazy(() => import("./pages/RiordinoForecast"));
const Promemoria = lazy(() => import("./pages/Promemoria"));
const Assistente = lazy(() => import("./pages/Assistente"));
const Conversazioni = lazy(() => import("./pages/Conversazioni"));
const IntelligenzaCommerciale = lazy(() => import("./pages/IntelligenzaCommerciale"));
const Diagnostica = lazy(() => import("./pages/Diagnostica"));
const CentroNotifiche = lazy(() => import("./pages/CentroNotifiche"));
const Impostazioni = lazy(() => import("./pages/Impostazioni"));
const Problematiche = lazy(() => import("./pages/Problematiche"));
const PannelloDati = lazy(() => import("./pages/PannelloDati"));
const PreparaVisita = lazy(() => import("./pages/PreparaVisita"));
const MappaClienti = lazy(() => import("./pages/MappaClienti"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const StatisticheProdotti = lazy(() => import("./pages/StatisticheProdotti"));

const App = () => (
  <PersistQueryClientProvider
    client={queryClient}
    persistOptions={{
      persister: persister!,
      maxAge: 1000 * 60 * 60 * 24,
      buster: "v5",
      // Dati personali (promemoria, notifiche, assistente) mai salvati sul dispositivo:
      // con un altro account sullo stesso telefono non devono essere leggibili.
      dehydrateOptions: {
        shouldDehydrateQuery: (q) =>
          defaultShouldDehydrateQuery(q) && consentiCacheLocale(q.queryKey),
      },
    }}
  >
    <AuthProvider>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <OfflineBanner />
          <BrowserRouter>
            <WidgetIphoneCollegamento />
            <RouteErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<OggiAMG />} />
                <Route path="/lavoro/netto" element={<FiscalitaNetto />} />
                <Route path="/lavoro/:sezione" element={<Lavoro />} />
                <Route path="/andamento" element={<Index />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/aziende" element={<Aziende />} />
                <Route path="/aziende/:id" element={<AziendaDettaglio />} />
                <Route path="/clienti" element={<Clienti />} />
                <Route path="/clienti/:id" element={<ClienteDettaglio />} />
                <Route path="/clienti/consorzio/:slug" element={<ConsorzioDettaglio />} />
                <Route path="/ordini" element={<Ordini />} />
                <Route path="/mail" element={<Mail />} />
                <Route path="/pannello-dati" element={<PannelloDati />} />
                <Route path="/proposte" element={<Navigate to="/" replace />} />
                {/* Pagina "File e documenti" rimossa: i documenti restano nelle schede cliente/azienda. */}
                <Route path="/file-documenti" element={<Navigate to="/aziende" replace />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/analytics/azienda/:id" element={<AnalyticsAzienda />} />
                <Route path="/statistiche" element={<StatisticheProdotti />} />
                {/* Vecchio percorso KPI: reindirizza ad Analytics */}
                <Route path="/kpi" element={<Navigate to="/analytics" replace />} />
                <Route path="/provvigioni" element={<Provvigioni />} />
                <Route path="/fiscalita-netto" element={<Navigate to="/provvigioni" replace />} />
                <Route path="/fiscalita" element={<Navigate to="/provvigioni" replace />} />
                <Route path="/netto" element={<Navigate to="/provvigioni" replace />} />
                <Route path="/canvass" element={<Canvass />} />
                <Route path="/ai-commerciale" element={<AssistenteAICommerciale />} />
                <Route path="/riordino" element={<RiordinoForecast />} />
                <Route path="/promemoria" element={<Promemoria />} />
                <Route path="/assistente" element={<Assistente />} />
                <Route path="/conversazioni" element={<Conversazioni />} />
                <Route path="/conversazioni/:clienteId" element={<Conversazioni />} />
                <Route path="/posta" element={<Navigate to="/impostazioni/agente-email" replace />} />
                <Route path="/intelligenza-commerciale" element={<IntelligenzaCommerciale />} />
                <Route path="/impostazioni" element={<Impostazioni />} />
                <Route path="/impostazioni/problematiche" element={<Problematiche />} />
                <Route path="/impostazioni/agente-email" element={<AgenteEmail />} />
                <Route path="/diagnostica" element={<Diagnostica />} />
                <Route path="/notifiche" element={<CentroNotifiche />} />
                <Route path="/prepara-visita" element={<PreparaVisita />} />
                <Route path="/mappa" element={<MappaClienti />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </RouteErrorBoundary>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </AuthProvider>
  </PersistQueryClientProvider>
);

export default App;
