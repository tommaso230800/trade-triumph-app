import { useIsDarkUI } from "@/hooks/useTheme";
import { Toaster as Sonner, toast } from "sonner";
import { SpuntaAnimata } from "@/components/ui/moments";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const dark = useIsDarkUI();

  return (
    <Sonner
      theme={dark ? "dark" : "light"}
      className="toaster group"
      // Conferme (es. "Ordine creato"): la spunta si disegna, così si capisce
      // al volo che è andata, senza leggere.
      icons={{ success: <SpuntaAnimata className="h-4 w-4 text-success" /> }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background panel:group-[.toaster]:bg-popover group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
