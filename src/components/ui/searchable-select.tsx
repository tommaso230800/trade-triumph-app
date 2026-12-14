import * as React from "react";
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { SelezioneInline } from "./searchable-select-inline";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface SearchableSelectOption {
  value: string;
  label: string;
  searchTerms?: string[];
  /** Dato distintivo (città, P.IVA…) mostrato per gli omonimi o quando la ricerca trova un alias. */
  detail?: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  onCreateNew?: () => void;
  createNewLabel?: string;
  /**
   * "inline": pannello nel flusso del modulo, subito sotto il campo, con la
   * ricerca in testa e i risultati che scendono verso la tastiera (moduli
   * ordine). Predefinito "popover": comportamento storico degli altri menu.
   */
  modalita?: "popover" | "inline";
  /** Solo inline: nome da mostrare se il valore non è tra le opzioni (es. cliente nel cestino). */
  selectedLabel?: string;
  /** Solo inline: stati dell'elenco. */
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Solo inline: etichetta per lettori di schermo. */
  ariaLabel?: string;
  id?: string;
  /** Solo inline: avvisa apertura/chiusura del pannello. */
  onAperturaChange?: (aperto: boolean) => void;
}

export function SearchableSelect(props: SearchableSelectProps) {
  if (props.modalita === "inline") return <SelezioneInline {...props} />;
  return <SearchableSelectPopover {...props} />;
}

function SearchableSelectPopover({
  options,
  value,
  onValueChange,
  placeholder = "Seleziona...",
  searchPlaceholder = "Cerca...",
  emptyMessage = "Nessun risultato",
  disabled = false,
  className,
  onCreateNew,
  createNewLabel = "+ Nuovo",
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  const selectedOption = options.find((option) => option.value === value);

  const filteredOptions = React.useMemo(() => {
    if (!searchQuery) return options;
    const query = searchQuery.toLowerCase();
    return options.filter((option) => {
      if (option.label.toLowerCase().includes(query)) return true;
      if (option.searchTerms?.some((term) => term.toLowerCase().includes(query))) return true;
      return false;
    });
  }, [options, searchQuery]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full min-w-0 justify-between gap-2 font-normal", className)}
          disabled={disabled}
        >
          <span className={cn("min-w-0 flex-1 truncate text-left", !selectedOption && "text-muted-foreground")}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[min(300px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] p-0" align="start" collisionPadding={16}>
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder={searchPlaceholder} 
            value={searchQuery}
            onValueChange={setSearchQuery}
          />
          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {filteredOptions.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  onSelect={() => {
                    onValueChange(option.value);
                    setOpen(false);
                    setSearchQuery("");
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4 shrink-0",
                      value === option.value ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <span className="min-w-0 flex-1 whitespace-normal break-words">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {onCreateNew && (
              <CommandGroup>
                <CommandItem
                  onSelect={() => {
                    onCreateNew();
                    setOpen(false);
                    setSearchQuery("");
                  }}
                  className="text-primary"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  {createNewLabel}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
