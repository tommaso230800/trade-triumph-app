import { format } from "date-fns";
import { it } from "date-fns/locale";
import { parseLocalDate } from "@/lib/periodRange";

/** "30 giu 2026" da una data AAAA-MM-GG. */
export const dataBreve = (iso: string) => {
  const d = parseLocalDate(iso);
  return d ? format(d, "d MMM yyyy", { locale: it }) : iso;
};
