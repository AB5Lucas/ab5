import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { matchesWords } from "@/lib/word-search";

export type SearchOption = { value: string; label: string; hint?: string | undefined };

/** Select em que se digita para achar a opção (busca pelo texto e pela dica, ex.: nº do pedido, CC). */
export function SearchSelect({ value, onChange, options, placeholder = "Selecione", searchPlaceholder = "Digite para buscar", className, disabled, id, words, contentClassName }: {
  value: string; onChange: (v: string) => void; options: SearchOption[]; placeholder?: string; searchPlaceholder?: string;
  className?: string; disabled?: boolean; id?: string;
  /** Busca por palavras inteiras do texto (sem acento), na ordem da lista, e com rolagem do mouse dentro de quadros (Dialog). */
  words?: boolean; contentClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen} modal={!!words}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled}
          className={cn("w-full justify-between px-3 font-normal", className)}>
          <span className={cn("truncate", !cur && "text-muted-foreground")}>{cur ? cur.label : placeholder}</span>
          <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn("w-[--radix-popover-trigger-width] min-w-72 p-0", contentClassName)} align="start">
        <Command {...(words ? { filter: (v: string, q: string) => (matchesWords(v.slice(0, v.lastIndexOf(" ")), q) ? 1 : 0) } : {})}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="max-h-72">
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ""} ${o.value}`} onSelect={() => { onChange(o.value); setOpen(false); }}>
                  <Check className={cn("h-3.5 w-3.5", o.value === value ? "opacity-100" : "opacity-0")} />
                  <span className={cn("flex-1", !words && "truncate")}>{o.label}</span>
                  {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

