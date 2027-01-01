import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, CalendarDays, Truck, Target, ChartNoAxesCombined,
  Building2,
  Users,
  ShoppingCart,
  Settings,
  LogOut,
  X,
  BarChart3,
  Wallet,
  Tag,
  ChevronDown,
  Bot,
  Brain,
  Repeat,
  BellRing,
  Gauge,
  Activity,
  Plus,
  MapPin,
  UserPlus,
  BellPlus,
  PieChart,
  Bell,
  Stethoscope,
  Mail,
  MessagesSquare,
  Sparkles,
} from "lucide-react";

import { NOME_PREDEFINITO } from "@/lib/dot";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useMemo, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { useAziende } from "@/hooks/useAziende";
import { AgencyLogo } from "@/components/brand/AgencyLogo";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { esciDallAccount } from "@/lib/esci";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useConteggiMail } from "@/hooks/useMail";

type NavChild = {
  name: string;
  href: string;
};

type NavItem = {
  name: string;
  /** Etichetta breve per la barra compatta (iPad orizzontale). */
  short?: string;
  gruppo?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavChild[];
  /** Numero discreto accanto alla voce (es. mail da sistemare). */
  badge?: number;
};

const baseNavigation: NavItem[] = [
  { name: "Oggi", href: "/", icon: LayoutDashboard },
  { name: NOME_PREDEFINITO, href: "/assistente", icon: Sparkles },
  { name: "Ordini", href: "/ordini", icon: ShoppingCart },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
  { name: "Statistiche prodotti", short: "Statistiche", href: "/statistiche", icon: PieChart },
  { name: "Provvigioni", href: "/provvigioni", icon: Wallet },
  { name: "Canvass/PFA", short: "Canvass", href: "/canvass", icon: Tag },
  { name: "Promemoria", href: "/promemoria", icon: BellRing },
  { name: "Conversazioni", short: "Chat", href: "/conversazioni", icon: MessagesSquare },
  { name: "Riordino", href: "/riordino", icon: Repeat },
  { name: "Intelligenza", short: "Intelligenza", href: "/intelligenza-commerciale", icon: Gauge },
  { name: "Aziende", href: "/aziende", icon: Building2 },
  {
    name: "Clienti",
    href: "/clienti",
    icon: Users,
    children: [
      { name: "ADAT", href: "/clienti/consorzio/adat" },
      { name: "CBF", href: "/clienti/consorzio/cbf" },
      { name: "BEVERAGE NETWORK", href: "/clienti/consorzio/beverage-network" },
      { name: "BOTT. FIORENTINE", href: "/clienti/consorzio/bottiglierie-fiorentine" },
      { name: "RASNA", href: "/clienti/consorzio/rasna" },
      { name: "CDA", href: "/clienti/consorzio/cda" },
      { name: "SAN GEMINIANO", href: "/clienti/consorzio/san-geminiano" },
      { name: "INDIPENDENTE", href: "/clienti/consorzio/indipendente" },
    ]
  },
  { name: "Prepara Visita", short: "Visite", href: "/prepara-visita", icon: Brain },
  { name: "AI Commerciale", short: "AI", href: "/ai-commerciale", icon: Bot },
];

interface SidebarProps {
  /** Stato del drawer mobile, controllato dal genitore (MainLayout + BottomNav). */
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

export function Sidebar({ mobileOpen, onMobileOpenChange }: SidebarProps) {
  const amg = useTheme().design === "amg";
  const location = useLocation();
  const navigate = useNavigate();
  const [openMenus, setOpenMenus] = useState<string[]>([]);
  const { data: aziende } = useAziende();
  const { abilitato: mailAbilitata } = useAgenteEmailAbilitato();
  const daSistemare = useConteggiMail(mailAbilitata).data?.intervento ?? 0;

  // Analytics ha una sottopagina per ogni azienda: l'elenco è generato dal
  // database, quindi ogni nuova azienda compare qui automaticamente.
  const navigation = useMemo<NavItem[]>(() => {
    const children = (aziende || [])
      .slice()
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .map((a) => ({ name: a.nome, href: `/analytics/azienda/${a.id}` }));
    const items = baseNavigation.map((item) =>
      item.href === "/analytics" && children.length > 0 ? { ...item, children } : item
    );
    // Mail: solo per il profilo che usa l'agente email, subito dopo Ordini.
    if (mailAbilitata) items.splice(items.findIndex(item => item.href === "/ordini") + 1, 0, { name: "Mail", href: "/mail", icon: Mail, badge: daSistemare || undefined });
    items.push(
      {name:"Agenda",href:"/lavoro/agenda",icon:CalendarDays},
      {name:"Consegne",href:"/lavoro/consegne",icon:Truck},
      {name:"Opportunità",href:"/lavoro/occasioni",icon:Target},
      {name:"Rendimento",href:"/lavoro/visite",icon:ChartNoAxesCombined},
      {name:"Mappa",href:"/mappa",icon:MapPin},
      {name:"Andamento",href:"/andamento",icon:Activity},
    );
    const sezioni = [
      ["Giornata","/","/lavoro/agenda","/promemoria","/assistente","/mail"],
      ["Commerciale","/clienti","/ordini","/lavoro/consegne","/lavoro/occasioni","/riordino","/aziende","/canvass"],
      ["Sul territorio","/prepara-visita","/mappa","/conversazioni","/ai-commerciale"],
      ["Risultati","/andamento","/analytics","/lavoro/visite","/statistiche","/provvigioni","/intelligenza-commerciale"]
    ];
    return sezioni.flatMap(([gruppo,...links])=>links.flatMap((link,index)=>{
      const item=items.find(n=>n.href===link);
      return item?[{...item, gruppo:index===0?gruppo:undefined}]:[];
    }));
  }, [aziende, mailAbilitata, daSistemare, amg]);

  const nuovoOrdine = amg && (
    <Link to="/ordini?nuovo=1" className="amg-order amg-new" onClick={() => onMobileOpenChange(false)}>
      <Plus size={20} aria-hidden /> Nuovo ordine
    </Link>
  );


  const closeMobile = () => onMobileOpenChange(false);

  const handleSignOut = async () => {
    await esciDallAccount();
    navigate("/auth");
  };

  const toggleMenu = (name: string) => {
    setOpenMenus(prev =>
      prev.includes(name)
        ? prev.filter(n => n !== name)
        : [...prev, name]
    );
  };

  const isChildActive = (item: NavItem) => {
    if (!item.children) return false;
    if (item.children.some(child => location.pathname === child.href)) return true;
    if (item.href === "/clienti") return location.pathname.startsWith('/clienti/consorzio/');
    if (item.href === "/analytics") return location.pathname.startsWith('/analytics/azienda/');
    return false;
  };

  const NavItemComponent = ({ item }: { item: NavItem }) => {
    // Attiva anche sulle sottopagine (es. scheda cliente /clienti/:id), così si capisce sempre dove si è.
    const isActive = location.pathname === item.href || (item.href !== "/" && location.pathname.startsWith(item.href + "/") && !(item.children ?? []).some((c) => location.pathname === c.href));
    const hasChildren = item.children && item.children.length > 0;
    const isOpen = openMenus.includes(item.name) || isChildActive(item);
    const childActive = isChildActive(item);

    if (hasChildren) {
      return (
        <Collapsible open={isOpen} onOpenChange={() => toggleMenu(item.name)}>
          <div className="space-y-1">
            <div className="relative">
            <Link
              to={item.href}
              onClick={closeMobile}
              className={cn(
                "flex items-center gap-3 rounded-full px-4 py-2 pr-12 text-sm font-medium transition-colors duration-150 touch-target",
                isActive
                  ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
                  : childActive
                    ? "text-sidebar-item bg-sidebar-accent"
                    : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <item.icon
                className={cn("h-5 w-5 flex-shrink-0", isActive ? "text-sidebar-primary arioso:text-sidebar-primary-foreground" : "text-sidebar-item-icon")}
              />
              <span className="truncate flex-1 text-sm">{item.name}</span>
            </Link>
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Sottomenu ${item.name}`}
                  className={cn("absolute right-0 top-0 rounded-full text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-100", isActive && "text-sidebar-primary arioso:text-sidebar-primary-foreground")}
                >
                  <ChevronDown className={cn(
                    "h-4 w-4 transition-transform duration-200 motion-reduce:transition-none",
                    isOpen && "rotate-180"
                  )} />
                </Button>
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent className="overflow-hidden">
              <div className="ml-4 space-y-1 border-l border-sidebar-border pl-3 max-h-[300px] overflow-y-auto">
                {item.children?.map((child) => {
                  const isChildItemActive = location.pathname === child.href;
                  return (
                    <Link
                      key={child.name}
                      to={child.href}
                      onClick={closeMobile}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150",
                        isChildItemActive
                          ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
                          : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      )}
                    >
                      <span className="truncate">{child.name}</span>
                    </Link>
                  );
                })}
              </div>
            </CollapsibleContent>
          </div>
        </Collapsible>
      );
    }

    return (
      <Link
        to={item.href}
        onClick={closeMobile}
        className={cn(
          "flex items-center gap-3 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 touch-target",
          isActive
            ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
            : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <item.icon
          className={cn("h-5 w-5 flex-shrink-0", isActive ? "text-sidebar-primary arioso:text-sidebar-primary-foreground" : "text-sidebar-item-icon")}
        />
        <span className="truncate text-sm">{item.name}</span>
        {!!item.badge && <span className="ml-auto text-xs font-semibold tabular-nums text-muted-foreground arioso:text-sidebar-item-icon" aria-label={`${item.badge} da sistemare`}>{item.badge}</span>}
      </Link>
    );
  };

  /** Voce della barra compatta: icona + nome breve sempre visibili (sul tocco i tooltip non esistono). */
  const NavRailItem = ({ item }: { item: NavItem }) => {
    const isActive = item.href === "/" ? location.pathname === "/" : location.pathname === item.href || location.pathname.startsWith(item.href + "/") || isChildActive(item);
    return (
      <Link
        to={item.href}
        aria-label={item.name}
        aria-current={isActive ? "page" : undefined}
        title={item.name}
        className={cn(
          "flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-xs font-medium leading-tight transition-colors duration-150",
          isActive
            ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
            : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-sidebar-primary arioso:text-sidebar-primary-foreground" : "text-sidebar-item-icon")} />
        <span className="w-full truncate">{item.short ?? item.name}{item.badge ? <span className="tabular-nums text-muted-foreground arioso:text-sidebar-item-icon"> {item.badge}</span> : null}</span>
      </Link>
    );
  };

  const BottomActionsSection = () => (
    <div className="shrink-0 border-t border-sidebar-border p-3 space-y-1 safe-bottom">
      <Link
        to="/impostazioni"
        onClick={closeMobile}
        className={cn(
          "flex items-center gap-3 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 touch-target",
          location.pathname === "/impostazioni"
            ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
            : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <Settings className="h-5 w-5 flex-shrink-0" />
        <span className="truncate text-sm">Impostazioni</span>
      </Link>
      <NavItemComponent item={{ name: "Pannello dati", href: "/pannello-dati", icon: Activity }} />
      <NavItemComponent item={{ name: "Centro notifiche", href: "/notifiche", icon: Bell }} />
      <Link
        to="/diagnostica"
        onClick={closeMobile}
        className={cn(
          "flex items-center gap-3 rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 touch-target",
          location.pathname === "/diagnostica"
            ? "bg-sidebar-accent text-sidebar-primary arioso:bg-sidebar-primary arioso:text-sidebar-primary-foreground"
            : "text-sidebar-item hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <Stethoscope className="h-5 w-5 flex-shrink-0" />
        <span className="truncate text-sm">Diagnostica</span>
      </Link>
      <Button
        variant="ghost"
        onClick={handleSignOut}
        className="flex w-full justify-start items-center gap-3 rounded-full px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 arioso:text-sidebar-item arioso:hover:bg-sidebar-accent arioso:hover:text-sidebar-accent-foreground transition-colors duration-150 touch-target"
      >
        <LogOut className="h-5 w-5 flex-shrink-0" />
        <span className="truncate text-sm">Esci</span>
      </Button>
    </div>
  );

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 amg:z-50 bg-foreground/40 panel:bg-black/60 lg:hidden"
          onClick={closeMobile}
        />
      )}

      {/* iPad orizzontale e finestre medie (1024-1279px): barra compatta con
          icona + nome breve, così al contenuto resta quasi tutta la larghezza. */}
      <aside aria-label="Navigazione principale" className="fixed bottom-4 left-4 top-4 z-50 hidden w-24 flex-col overflow-hidden rounded-xl border border-sidebar-border bg-sidebar arioso:rounded-2xl arioso:border-transparent arioso:shadow-lg lg:flex xl:hidden">
        <div className="flex justify-center pb-2 pt-4">
          <Link to="/" aria-label="Agenzia Mazzi Group, Home" className="flex h-11 items-center justify-center rounded-lg px-2 text-sidebar-foreground">
            <AgencyLogo variant="marchio" title="" className="w-16" />
          </Link>
        </div>
        {/* Un solo elenco scorrevole: su iPad orizzontale (768px di altezza) le
            sezioni restano tutte raggiungibili senza un blocco fisso in basso. */}
        {amg && <Link to="/ordini?nuovo=1" aria-label="Nuovo ordine" className="amg-order amg-rail"><Plus size={20} />Ordine</Link>}
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-1 py-2 safe-bottom">
          {navigation.map((item) => (
            <NavRailItem key={item.name} item={item} />
          ))}
          <div className="my-2 border-t border-sidebar-border" />
          <NavRailItem item={{ name: "Impostazioni", short: "Impostazioni", href: "/impostazioni", icon: Settings }} />
          <NavRailItem item={{ name: "Pannello dati", short: "Dati", href: "/pannello-dati", icon: Activity }} />
          <NavRailItem item={{ name: "Centro notifiche", short: "Notifiche", href: "/notifiche", icon: Bell }} />
          <NavRailItem item={{ name: "Diagnostica", short: "Diagnostica", href: "/diagnostica", icon: Stethoscope }} />
          <button
            type="button"
            onClick={handleSignOut}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium text-destructive transition-colors duration-150 hover:bg-destructive/10 arioso:text-sidebar-item arioso:hover:bg-sidebar-accent"
          >
            <LogOut className="h-5 w-5" />
            Esci
          </button>
        </nav>
      </aside>

      {/* Computer (da 1280px): colonna completa staccata dai bordi come una card. */}
      <aside aria-label="Navigazione principale" className="fixed bottom-4 left-4 top-4 z-50 hidden w-64 flex-col overflow-hidden rounded-xl border border-sidebar-border bg-sidebar arioso:rounded-2xl arioso:border-transparent arioso:shadow-lg xl:flex">
        <div className="px-6 pb-2 pt-6">
          <Link to="/" aria-label="Agenzia Mazzi Group, Home" className="block w-48 rounded-lg text-sidebar-foreground">
            <AgencyLogo variant={amg ? "marchio" : "compatto"} title="" className="w-full" />
          </Link>
        </div>
        {nuovoOrdine}
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navigation.map((item) => (
            <div key={item.href}>
              {item.gruppo && <p className="nav-heading">{item.gruppo}</p>}
              <NavItemComponent item={item} />
            </div>
          ))}
        </nav>
        <BottomActionsSection />
      </aside>


      {/* Mobile sidebar - with safe areas */}
      <aside
        aria-hidden={!mobileOpen}
        ref={node => { if (node) node.inert = !mobileOpen; }}
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-72 max-w-full bg-sidebar rounded-r-xl arioso:rounded-r-2xl border-r border-sidebar-border flex flex-col transition-transform duration-200 motion-reduce:transition-none ease-out lg:hidden safe-top safe-bottom",
          mobileOpen ? "translate-x-0 shadow-lg" : "-translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex h-16 sm:h-20 items-center gap-3 px-3 sm:px-4 border-b border-sidebar-border">
          <div className="flex-1 min-w-0 text-sidebar-foreground">
            <AgencyLogo variant={amg ? "marchio" : "compatto"} className="w-36 sm:w-44" />
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="text-sidebar-foreground shrink-0 rounded-lg hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-100"
            onClick={closeMobile}
            aria-label="Chiudi menu"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Navigation - touch friendly */}
        <nav className="min-h-0 flex-1 space-y-1 px-3 py-4 overflow-y-auto">
          {nuovoOrdine}
          {amg && (
            <>
              <NavItemComponent item={{ name: "Nuovo cliente", href: "/clienti?nuovo=1", icon: UserPlus }} />
              <NavItemComponent item={{ name: "Nuovo promemoria", href: "/promemoria?nuovo=1", icon: BellPlus }} />
            </>
          )}
          {navigation.map((item) => (
            <div key={item.href}>
              {item.gruppo && <p className="nav-heading">{item.gruppo}</p>}
              <NavItemComponent item={item} />
            </div>
          ))}
        </nav>

        <BottomActionsSection />
      </aside>
    </>
  );
}
