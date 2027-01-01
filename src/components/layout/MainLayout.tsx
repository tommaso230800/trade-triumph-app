import { chiudiSplash } from "@/lib/splash";
import { ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { QuickActionsMenu } from "./QuickActions";
import { supabase } from "@/integrations/supabase/client";
import { AgencyLogo } from "@/components/brand/AgencyLogo";
import { useTheme } from "@/hooks/useTheme";
import { Loader2, Menu } from "lucide-react";
import { InternalSearch } from "./InternalSearch";
import { BarraContesto } from "./BarraContesto";
import { NotificationBell } from "@/components/notifiche/NotificationBell";
import { AssistenteButton } from "@/components/assistente/AssistenteButton";

interface MainLayoutProps {
  children: ReactNode;
}

// Protected pages reopen after sign-in (e.g. a notification tapped while signed out).
const authRedirect = () => {
  const target = window.location.pathname + window.location.search;
  return target && target !== "/" && !target.startsWith("/auth") ? `/auth?redirect=${encodeURIComponent(target)}` : "/auth";
};

export function MainLayout({ children }: MainLayoutProps) {
  const { design } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setIsAuthenticated(true);
      } else {
        setIsAuthenticated(false);
        navigate(authRedirect());
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) {
        setIsAuthenticated(false);
        navigate(authRedirect());
      } else {
        // Sessione ripristinata (es. rinnovo dopo una rete instabile): si torna alla pagina.
        setIsAuthenticated(true);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Prima pagina pronta (o richiesta di accesso): si chiude il caricamento col logo.
  useEffect(() => {
    if (isAuthenticated !== null) chiudiSplash();
  }, [isAuthenticated]);

  // Chiudi il drawer mobile a ogni cambio di pagina.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthenticated) {
    // Mai uno schermo vuoto: se la sessione non c'è (scaduta o persa per un
    // attimo) si spiega cosa succede e si offre l'accesso.
    return (
      <div role="alert" className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-base font-semibold">Sessione da rinnovare</p>
        <p className="max-w-sm text-sm text-muted-foreground">Per sicurezza serve accedere di nuovo. I tuoi dati sono salvati.</p>
        <button
          type="button"
          onClick={() => navigate(authRedirect())}
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Accedi
        </button>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen min-h-[100dvh] bg-background safe-top overflow-hidden">
      {/* Tastiera: primo Tab = salta menu e ricerca, si va diretti al contenuto della pagina */}
      <a
        href="#contenuto"
        onClick={(e) => { e.preventDefault(); document.getElementById("contenuto")?.focus(); }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Vai al contenuto
      </a>
      <Sidebar mobileOpen={mobileMenuOpen} onMobileOpenChange={setMobileMenuOpen} />
      <main
        className="lg:pl-32 xl:pl-72 min-h-screen min-h-[100dvh] overflow-y-auto overflow-x-hidden text-foreground"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="crm-page min-w-0 p-4 pt-6 pb-24 arioso:pb-28 lg:p-8 lg:pt-4 lg:pb-8 arioso:lg:pb-8 arioso:mx-auto arioso:max-w-screen-2xl panel:mx-auto panel:max-w-screen-2xl panel:md:p-6 panel:md:pb-28 panel:lg:p-8 panel:lg:pt-4">
          <div className="crm-tools mb-4 flex items-center gap-2 print:hidden">
            {design === "amg" && (
              <Link to="/" aria-label="Home AMG" className="flex h-11 min-w-0 flex-1 items-center lg:hidden">
                <AgencyLogo variant="marchio" title="" className="w-full max-w-28" />
              </Link>
            )}
            <BarraContesto />
            <div className="crm-search min-w-0 flex-1 lg:max-w-md arioso:lg:ml-auto arioso:lg:flex-none"><InternalSearch /></div>
            <div className="hidden lg:ml-auto lg:block arioso:lg:ml-0"><QuickActionsMenu /></div>
            <AssistenteButton />
            <NotificationBell />
            {design === "amg" && (
              <button type="button" className="amg-menu lg:hidden" aria-label="Altre sezioni"
                aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)}>
                <Menu className="h-5 w-5" />
              </button>
            )}
          </div>
          <div id="contenuto" tabIndex={-1} className="outline-none" data-sezione={location.pathname.split("/")[1] || "oggi"}>{children}</div>
        </div>
      </main>
      <BottomNav
        onOpenMore={() => setMobileMenuOpen(true)}
        moreActive={mobileMenuOpen}
      />
    </div>
  );
}
