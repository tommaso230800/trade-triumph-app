import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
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
import { Badge } from "@/components/ui/badge";

export interface MultiSelectOption {
  value: string;
  label: string;
  searchTerms?: string[];
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  values: string[];
  onValuesChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  maxDisplayItems?: number;
  /**
   * Campo compatto da filtro: una sola riga ("Nome", "Nome +2") invece delle
   * etichette, voci alte 44px e "Azzera" in fondo all'elenco.
   */
  compact?: boolean;
  /** Mostra la casella di ricerca (default sì; no per elenchi brevi come gli stati). */
  searchable?: boolean;
  /** Nome accessibile del campo. */
  ariaLabel?: string;
}

export function MultiSelect({
  options,
  values,
  onValuesChange,
  placeholder = "Seleziona...",
  searchPlaceholder = "Cerca...",
  emptyMessage = "Nessun risultato",
  disabled = false,
  className,
  maxDisplayItems = 3,
  compact = false,
  searchable = true,
  ariaLabel,
}: MultiSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  const selectedOptions = options.filter((option) => values.includes(option.value));

  const filteredOptions = React.useMemo(() => {
    if (!searchQuery) return options;
    const query = searchQuery.toLowerCase();
    return options.filter((option) => {
      if (option.label.toLowerCase().includes(query)) return true;
      if (option.searchTerms?.some((term) => term.toLowerCase().includes(query))) return true;
      return false;
    });
  }, [options, searchQuery]);

  const toggleOption = (optionValue: string) => {
    if (values.includes(optionValue)) {
      onValuesChange(values.filter((v) => v !== optionValue));
    } else {
      onValuesChange([...values, optionValue]);
    }
  };

  const removeOption = (optionValue: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onValuesChange(values.filter((v) => v !== optionValue));
  };

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    onValuesChange([]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {compact ? (
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={ariaLabel}
            className={cn("w-full min-w-0 justify-between gap-2 font-normal", className)}
            disabled={disabled}
          >
            <span className={cn("min-w-0 flex-1 truncate text-left", selectedOptions.length === 0 && "text-muted-foreground")}>
              {selectedOptions.length === 0 ? placeholder : selectedOptions[0].label}
            </span>
            {selectedOptions.length > 1 && (
              <span className="shrink-0 text-xs font-semibold tabular-nums">+{selectedOptions.length - 1}</span>
            )}
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </Button>
        ) : (
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn("w-full max-w-full justify-between min-h-[40px] h-auto", className)}
            disabled={disabled}
          >
            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
              {selectedOptions.length === 0 ? (
                <span className="text-muted-foreground">{placeholder}</span>
              ) : selectedOptions.length <= maxDisplayItems ? (
                selectedOptions.map((option) => (
                  <Badge key={option.value} variant="secondary" className="mr-1 min-w-0 max-w-full">
                    <span className="truncate">{option.label}</span>
                    <X
                      className="ml-1 h-3 w-3 shrink-0 cursor-pointer"
                      onClick={(e) => removeOption(option.value, e)}
                    />
                  </Badge>
                ))
              ) : (
                <Badge variant="secondary">
                  {selectedOptions.length} selezionati
                  <X className="ml-1 h-3 w-3 cursor-pointer" onClick={clearAll} />
                </Badge>
              )}
            </div>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        className={compact ? "w-[var(--radix-popover-trigger-width)] min-w-[min(300px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] p-0" : "w-full min-w-[300px] p-0"}
        align="start"
        collisionPadding={compact ? 16 : undefined}
      >
        <Command shouldFilter={false}>
          {searchable && (
            <CommandInput
              placeholder={searchPlaceholder}
              value={searchQuery}
              onValueChange={setSearchQuery}
            />
          )}
          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <CommandGroup>
              {filteredOptions.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  onSelect={() => toggleOption(option.value)}
                  className={compact ? "min-h-11" : undefined}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      values.includes(option.value) ? "opacity-100" : "opacity-0"
                    )}
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {compact && values.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t p-2">
              <span className="px-2 text-xs tabular-nums text-muted-foreground">{values.length === 1 ? "1 selezionato" : `${values.length} selezionati`}</span>
              <Button variant="ghost" size="sm" className="min-h-11" onClick={() => onValuesChange([])}>Azzera</Button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
