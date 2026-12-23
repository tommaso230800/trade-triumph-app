import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
        // Corsivo d'accento dei titoli nel design Arioso.
        serif: ['Instrument Serif', 'Georgia', 'serif'],
      },
      fontSize: {
        'display-xl': ['3.5rem', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '800' }],
        'display-lg': ['2.75rem', { lineHeight: '1.15', letterSpacing: '-0.02em', fontWeight: '700' }],
        'display-md': ['2rem', { lineHeight: '1.2', letterSpacing: '-0.01em', fontWeight: '700' }],
        'display-sm': ['1.5rem', { lineHeight: '1.25', letterSpacing: '-0.01em', fontWeight: '600' }],
        'heading-lg': ['1.25rem', { lineHeight: '1.4', fontWeight: '600' }],
        'heading-md': ['1.125rem', { lineHeight: '1.4', fontWeight: '600' }],
        'body-lg': ['1rem', { lineHeight: '1.6', fontWeight: '400' }],
        'body-md': ['0.875rem', { lineHeight: '1.5', fontWeight: '400' }],
        'body-sm': ['0.75rem', { lineHeight: '1.5', fontWeight: '400' }],
        'label': ['0.8125rem', { lineHeight: '1.4', fontWeight: '500' }],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        danger: {
          DEFAULT: "hsl(var(--danger))",
          foreground: "hsl(var(--danger-foreground))",
        },
        brand: {
          blue: "hsl(var(--accent-blue))",
          red: "hsl(var(--accent-red))",
          green: "hsl(var(--accent-green))",
          yellow: "hsl(var(--accent-yellow))",
        },
        azienda: {
          1: "hsl(var(--azienda-1))",
          2: "hsl(var(--azienda-2))",
          3: "hsl(var(--azienda-3))",
          4: "hsl(var(--azienda-4))",
          5: "hsl(var(--azienda-5))",
          6: "hsl(var(--azienda-6))",
          7: "hsl(var(--azienda-7))",
          8: "hsl(var(--azienda-8))",
          9: "hsl(var(--azienda-9))",
          10: "hsl(var(--azienda-10))",
          11: "hsl(var(--azienda-11))",
          12: "hsl(var(--azienda-12))",
        },
        kpi: {
          utile: "hsl(var(--kpi-utile))",
          margine: "hsl(var(--kpi-margine))",
          mom: "hsl(var(--kpi-mom))",
          yoy: "hsl(var(--kpi-yoy))",
          sconto1: "hsl(var(--kpi-sconto1))",
          sconto2: "hsl(var(--kpi-sconto2))",
        },
        chart: {
          1: "hsl(var(--chart-1))",
          2: "hsl(var(--chart-2))",
          3: "hsl(var(--chart-3))",
          4: "hsl(var(--chart-4))",
          5: "hsl(var(--chart-5))",
          6: "hsl(var(--chart-6))",
          7: "hsl(var(--chart-7))",
          8: "hsl(var(--chart-8))",
          9: "hsl(var(--chart-9))",
          10: "hsl(var(--chart-10))",
          11: "hsl(var(--chart-11))",
          12: "hsl(var(--chart-12))",
        },
        scatto: {
          bg: "hsl(var(--scatto-bg))",
          surface: "hsl(var(--scatto-surface))",
          ink: "hsl(var(--scatto-ink))",
          muted: "hsl(var(--scatto-muted))",
          line: "hsl(var(--scatto-line))",
          accent: "hsl(var(--scatto-accent))",
          success: "hsl(var(--scatto-success))",
          warning: "hsl(var(--scatto-warning))",
          danger: "hsl(var(--scatto-danger))",
          info: "hsl(var(--scatto-info))",
          violet: "hsl(var(--scatto-violet))",
        },
        order: {
          paper: "hsl(var(--order-paper))",
          "paper-deep": "hsl(var(--order-paper-deep))",
          ink: "hsl(var(--order-ink))",
          blue: "hsl(var(--order-blue))",
          surface: "hsl(var(--order-surface))",
          line: "hsl(var(--order-line))",
          muted: "hsl(var(--order-muted))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
          rail: "hsl(var(--sidebar-rail-background))",
          "rail-foreground": "hsl(var(--sidebar-rail-foreground))",
          item: "hsl(var(--sidebar-item-foreground))",
          "item-icon": "hsl(var(--sidebar-item-icon))",
        },
      },
      borderRadius: {
        // xl/2xl via token: il design "Pannelli" li rende più morbidi (index.css).
        "2xl": "var(--radius-2xl)",
        xl: "var(--radius-xl)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // Aperture e chiusure a tocco (Collapsible e contenuti che compaiono):
        // l'altezza cresce dal nulla. "overflow" è nei fotogrammi, così il
        // contenuto resta tagliato solo mentre si muove e dopo torna normale
        // (niente anelli di focus o ombre tagliate a riquadro aperto).
        "collapsible-down": {
          from: { height: "0", opacity: "0", overflow: "hidden" },
          to: { height: "var(--radix-collapsible-content-height)", opacity: "1", overflow: "hidden" },
        },
        "collapsible-up": {
          from: { height: "var(--radix-collapsible-content-height)", opacity: "1", overflow: "hidden" },
          to: { height: "0", opacity: "0", overflow: "hidden" },
        },
        apertura: {
          from: { height: "0", opacity: "0", overflow: "hidden" },
          to: { height: "var(--altezza-apertura)", opacity: "1", overflow: "hidden" },
        },
        // Le animazioni d'ingresso finiscono con transform "none" (non
        // translateY(0)/scale(1)): con riempimento "both" il valore finale resta
        // applicato e qualunque transform renderebbe gli elementi `fixed` interni
        // relativi alla pagina invece che allo schermo (barre in fondo alla pagina).
        "fade-in": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "none" },
        },
        "fade-in-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "none" },
        },
        "fade-in-down": {
          from: { opacity: "0", transform: "translateY(-10px)" },
          to: { opacity: "1", transform: "none" },
        },
        "slide-in": {
          from: { transform: "translateX(-100%)" },
          to: { transform: "none" },
        },
        "slide-in-right": {
          from: { transform: "translateX(100%)", opacity: "0" },
          to: { transform: "none", opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.95)" },
          to: { opacity: "1", transform: "none" },
        },
        "scale-in-bounce": {
          "0%": { opacity: "0", transform: "scale(0.9)" },
          "50%": { transform: "scale(1.02)" },
          "100%": { opacity: "1", transform: "none" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.7" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "float": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-5px)" },
        },
        "bounce-gentle": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-3px)" },
        },
        "gold-sweep": {
          "0%": { backgroundPosition: "0% 50%" },
          "100%": { backgroundPosition: "200% 50%" },
        },
        "glow-pulse": {
          "0%, 100%": { boxShadow: "0 0 0 0 hsl(42 55% 54% / 0.0)" },
          "50%": { boxShadow: "0 0 24px 4px hsl(42 55% 54% / 0.35)" },
        },
        "rise-in": {
          from: { opacity: "0", transform: "translateY(24px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "blur-in": {
          from: { opacity: "0", filter: "blur(8px)" },
          to: { opacity: "1", filter: "blur(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "collapsible-down": "collapsible-down 0.2s cubic-bezier(0.2, 0, 0, 1)",
        "collapsible-up": "collapsible-up 0.15s ease-in",
        apertura: "apertura 0.2s cubic-bezier(0.2, 0, 0, 1)",
        "fade-in": "fade-in 0.2s ease-out both",
        "fade-in-up": "fade-in-up 0.2s ease-out both",
        "fade-in-down": "fade-in-down 0.2s ease-out both",
        "slide-in": "slide-in 0.2s ease-out both",
        "slide-in-right": "slide-in-right 0.2s ease-out both",
        "scale-in": "scale-in 0.2s ease-out both",
        "scale-in-bounce": "scale-in 0.2s ease-out both",
        "pulse-soft": "none",
        "shimmer": "shimmer 2s linear infinite",
        "float": "none",
        "bounce-gentle": "none",
        "gold-sweep": "none",
        "glow-pulse": "none",
        "rise-in": "rise-in 0.2s ease-out both",
        "blur-in": "fade-in 0.2s ease-out both",
      },
      transitionDuration: {
        '250': '250ms',
        '350': '350ms',
        '400': '400ms',
      },
      transitionTimingFunction: {
        'smooth': 'cubic-bezier(0.4, 0, 0.2, 1)',
        'bounce': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
        'spring': 'cubic-bezier(0.175, 0.885, 0.32, 1.275)',
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    // Variante `panel:` = stili attivi solo con il design "Pannelli scuri"
    // (classe .design-panel su <html>, scelta in Impostazioni → Design).
    ({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("panel", ".design-panel &"),
    ({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("amg", ".design-amg &"),
    // Variante `arioso:` = stili attivi solo con il design "Arioso".
    ({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("arioso", ".design-arioso &"),
  ],
} satisfies Config;
