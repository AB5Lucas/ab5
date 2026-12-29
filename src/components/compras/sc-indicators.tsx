import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tile } from "@/components/compras/tile";
import { todayISO } from "@/components/compras/sc-shared";
import { dueBucket, priorityClass, SC_PRIORITIES } from "@/lib/purchase-requests";
import { cn } from "@/lib/utils";

type DueRow = { due_date: string | null; priority: string | null };
type FocusSet<T> = { rows: T[]; text: string };

/**
 * Indicadores das telas de SC e de requisição (`noun`): cada quadro conta e, clicado, mostra só as suas SCs (`focused`).
 * `open` = as SCs que ainda dependem de alguém naquela tela; `what` = como chamá-las ("em aberto", "em validação").
 */
export function useScFocus<T extends DueRow>(open: T[], what: string, extra: Record<string, FocusSet<T>> = {}, noun = "SCs") {
  const [focus, setFocus] = useState("");
  const today = todayISO();
  const due = (b: "late" | "soon" | "ok") => open.filter((r) => dueBucket(r.due_date, today) === b);
  const sets: Record<string, FocusSet<T>> = {
    ...extra,
    late: { rows: due("late"), text: `${what} atrasadas` },
    soon: { rows: due("soon"), text: `${what} que vencem de hoje até 3 dias` },
    ok: { rows: due("ok"), text: `${what} dentro do prazo (mais de 3 dias)` },
    ...Object.fromEntries(SC_PRIORITIES.map((p) => [p.value, { rows: open.filter((r) => r.priority === p.value), text: `${what} com prioridade ${p.value}` }])),
  };
  const focused = sets[focus]?.rows.length ? sets[focus] : undefined;
  const button = (key: string) => {
    const on = !!focused && focus === key;
    return { type: "button" as const, "aria-pressed": on, disabled: !sets[key]!.rows.length, onClick: () => setFocus(on ? "" : key), title: on ? "Voltar à lista completa" : `Ver só as ${noun} ${sets[key]!.text.split(".")[0]}` };
  };
  const ring = (key: string) => (focused && focus === key ? "ring-2 ring-primary" : "");
  return { sets, focused, button, ring, what, noun, clear: () => setFocus("") };
}
export type ScFocus = ReturnType<typeof useScFocus<DueRow>>;

/** Atrasadas, Vencem em 3 dias, Dentro do prazo e o semáforo das prioridades. `first` = quadro a mais no começo (Comprador). */
export function ScIndicators({ focus, ready, first }: { focus: ScFocus; ready: boolean; first?: ReactNode }) {
  const { sets, button, ring } = focus;
  const What = focus.what.charAt(0).toUpperCase() + focus.what.slice(1);
  const tile = (key: "late" | "soon" | "ok", label: string, sub: string, tone: string) => (
    <button {...button(key)} className={cn("rounded-lg text-left disabled:cursor-default", ring(key))}>
      <Tile label={label} value={ready ? sets[key]!.rows.length : "—"} sub={sub} tone={sets[key]!.rows.length ? tone : undefined} />
    </button>
  );
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", first ? "lg:grid-cols-[minmax(0,1.25fr)_repeat(3,minmax(0,1fr))_minmax(0,1.5fr)]" : "lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.5fr)]")}>
      {first}
      {tile("late", "Atrasadas", `${What} com o prazo vencido`, "text-destructive")}
      {tile("soon", "Vencem em 3 dias", `${What}, de hoje até 3 dias`, "text-amber-600 dark:text-amber-400")}
      {tile("ok", "Dentro do prazo", `${What}, com mais de 3 dias`, "text-emerald-700 dark:text-emerald-400")}
      <div className={cn("panel p-4 lg:col-span-1", first && "sm:col-span-2")}>
        <p className="text-sm text-muted-foreground">{focus.noun} {focus.what} por prioridade</p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {SC_PRIORITIES.map((p) => {
            const name = p.value.split(" - ")[1]!;
            return (
              <button key={p.value} {...button(p.value)} className={cn("flex flex-col items-center gap-1 rounded-md p-1 disabled:cursor-default", ring(p.value))}>
                <span className={cn("flex h-9 w-9 items-center justify-center rounded-full text-lg font-medium", priorityClass(p.value))}>{ready ? sets[p.value]!.rows.length : "—"}</span>
                <span className="text-[11px] text-muted-foreground">{name.charAt(0) + name.slice(1).toLowerCase()}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Aviso de que a lista está só com as SCs do quadro clicado. */
export function ScFocusNote({ focus }: { focus: ScFocus }) {
  if (!focus.focused) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      Mostrando só as {focus.noun} {focus.focused.text}.
      <Button size="sm" variant="outline" onClick={focus.clear}>Ver todas</Button>
    </p>
  );
}
