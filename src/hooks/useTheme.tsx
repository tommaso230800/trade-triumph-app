import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export type ThemeStyle = "modern" | "classic" | "minimal" | "vibrant" | "dark";

/**
 * Design dell'interfaccia, indipendente dal tema colore:
 * - "classico": l'aspetto storico dell'app
 * - "amg": predefinito in assenza di preferenze, con palette propria
 * - "pannelli": grafite scura a pannelli, accento blu, sidebar staccata,
 *   card morbide. Ha una palette propria, quindi il tema colore non si applica.
 * - "unslop": valori dello skill unslop (github.com/heydamir/unslop, di
 *   Damir Sokolovsky, CC BY 4.0). Palette propria, il tema colore non si applica.
 * - "tremor": valori del tema di Tremor (github.com/tremorlabs/tremor,
 *   Apache-2.0), libreria per cruscotti. Palette propria, il tema colore non si applica.
 * - "arioso": chiaro e luminoso, barra di navigazione blu notte a pillola,
 *   card bianche molto arrotondate, pulsanti a pillola, titoli con una
 *   parola in corsivo. Palette propria, il tema colore non si applica.
 */
export type DesignStyle = "amg" | "classico" | "pannelli" | "unslop" | "tremor" | "arioso";

const DESIGNS: DesignStyle[] = ["amg", "classico", "pannelli", "unslop", "tremor", "arioso"];
export const isDesign = (v: unknown): v is DesignStyle => typeof v === "string" && (DESIGNS as string[]).includes(v);

/**
 * Scelta del design salvata per profilo (nei metadati dell'utente), così
 * Tommaso, Gabriele e Andrea ritrovano ciascuno la propria su ogni dispositivo.
 * Ordine: scelta del profilo → ultima scelta del profilo su questo dispositivo
 * → design attuale del dispositivo (chi non ha mai scelto resta com'è).
 */
export function designIniziale(profilo: unknown, perUtente: string | null, dispositivo: string | null): DesignStyle {
  if (isDesign(profilo)) return profilo;
  if (isDesign(perUtente)) return perUtente;
  return isDesign(dispositivo) ? dispositivo : "amg";
}

export const designConfigs: Record<DesignStyle, { name: string; description: string }> = {
  amg: { name: "AMG", description: "Predefinito · Grafite, rosso AMG e colori delle aziende" },
  classico: { name: "Classico", description: "L'aspetto di sempre, chiaro" },
  pannelli: { name: "Pannelli scuri", description: "Scuro a pannelli, angoli morbidi, accento blu" },
  unslop: { name: "Unslop", description: "Interfaccia quieta, un solo accento, cifre da bolla" },
  tremor: { name: "Tremor", description: "Stile da cruscotto: grigi chiari, bordi sottili, numeri in evidenza" },
  arioso: { name: "Arioso", description: "Luminoso: barra blu notte, card bianche arrotondate, pulsanti a pillola" },
};

interface ThemeContextType {
  theme: ThemeStyle;
  setTheme: (theme: ThemeStyle) => void;
  design: DesignStyle;
  setDesign: (design: DesignStyle) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const themeConfigs: Record<ThemeStyle, { name: string; description: string; colors: Record<string, string> }> = {
  modern: {
    name: "Moderno",
    description: "Design pulito con accenti blu",
    colors: {
      "--primary": "217 91% 50%",
      "--accent": "152 69% 45%",
      "--background": "210 20% 98%",
      "--card": "0 0% 100%",
    }
  },
  classic: {
    name: "Classico",
    description: "Elegante con toni caldi",
    colors: {
      "--primary": "25 95% 53%",
      "--accent": "38 92% 50%",
      "--background": "30 15% 97%",
      "--card": "30 20% 99%",
    }
  },
  minimal: {
    name: "Minimal",
    description: "Bianco e nero essenziale",
    colors: {
      "--primary": "220 10% 25%",
      "--accent": "220 10% 40%",
      "--background": "0 0% 100%",
      "--card": "220 10% 98%",
    }
  },
  vibrant: {
    name: "Vibrante",
    description: "Colori vivaci e energici",
    colors: {
      "--primary": "262 83% 58%",
      "--accent": "330 81% 60%",
      "--background": "270 30% 98%",
      "--card": "270 40% 100%",
    }
  },
  dark: {
    name: "Scuro",
    description: "Tema scuro per gli occhi",
    colors: {
      "--primary": "217 91% 60%",
      "--accent": "152 69% 50%",
      "--background": "220 25% 8%",
      "--card": "220 25% 12%",
    }
  }
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeStyle>(() => {
    const saved = localStorage.getItem("app-theme");
    return saved && saved in themeConfigs ? (saved as ThemeStyle) : "modern";
  });

  const { user } = useAuth();
  const userId = user?.id ?? null;
  const designProfilo = (user?.user_metadata as { design?: unknown } | undefined)?.design;

  const [design, setDesignState] = useState<DesignStyle>(() => designIniziale(null, null, localStorage.getItem("app-design")));

  // All'accesso (o al cambio di profilo) si applica la scelta di quel profilo.
  useEffect(() => {
    if (!userId) return;
    const d = designIniziale(designProfilo, localStorage.getItem(`app-design:${userId}`), localStorage.getItem("app-design"));
    setDesignState(d);
    localStorage.setItem("app-design", d);
    localStorage.setItem(`app-design:${userId}`, d);
  }, [userId, designProfilo]);

  const setDesign = (newDesign: DesignStyle) => {
    setDesignState(newDesign);
    localStorage.setItem("app-design", newDesign);
    if (userId) {
      localStorage.setItem(`app-design:${userId}`, newDesign);
      // Salvataggio sul profilo: se la rete manca resta comunque su questo dispositivo.
      void supabase.auth.updateUser({ data: { design: newDesign } }).catch(() => undefined);
    }
  };

  const setTheme = (newTheme: ThemeStyle) => {
    setThemeState(newTheme);
    localStorage.setItem("app-theme", newTheme);
  };

  useEffect(() => {
    const root = document.documentElement;
    const config = themeConfigs[theme];
    // Sidebar colors are paired in global CSS; discard the legacy one-color override.
    root.style.removeProperty("--sidebar-background");
    
    const amg = design === "amg";
    root.classList.toggle("design-amg", amg);
    const panel = design === "pannelli";
    const unslop = design === "unslop";
    const tremor = design === "tremor";
    const arioso = design === "arioso";
    root.classList.toggle("design-panel", panel);
    root.classList.toggle("design-unslop", unslop);
    root.classList.toggle("design-tremor", tremor);
    root.classList.toggle("design-arioso", arioso);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", amg ? "#f3f3f4" : panel ? "#121419" : unslop ? "#fafafa" : tremor ? "#f9fafb" : arioso ? "#eef0f7" : "#f2f5fa");

    // Apply colors (solo con il design Classico: gli altri hanno la loro palette)
    Object.entries(config.colors).forEach(([key, value]) => {
      if (design !== "classico") root.style.removeProperty(key);
      else root.style.setProperty(key, value);
    });

    // Apply dark class for dark theme
    if (panel || (theme === "dark" && design === "classico")) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme, design]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, design, setDesign }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

/** Vero quando l'interfaccia è scura (tema Scuro o design Pannelli scuri). */
export function useIsDarkUI() {
  const { theme, design } = useTheme();
  return design === "pannelli" || (theme === "dark" && design === "classico");
}
