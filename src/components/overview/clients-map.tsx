import type React from "react";
/**
 * Mapa dos clientes (Atividades): desenho próprio (sem API). Por padrão só clientes com atividade no período
 * (faturamento, escala ou RDO); o olho mostra todos. Botão de expandir alterna SP/Brasil no próprio quadro.
 */
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Maximize2, Minimize2 } from "lucide-react";
import { AnimatedMap, BR_DRAW_MS, inState, ufOf } from "./animated-map";

export type MapClient = { id: string; name: string; lat: number; lon: number; city?: string | null; billed?: number; marginPct?: number | null; active?: boolean };

const btn = "flex h-7 w-7 items-center justify-center rounded-full border bg-background/90 shadow-sm hover:bg-background";

/** O mapa fica num quadro de destaque (bg-foreground). No claro esse quadro é preto: tema escuro dentro dele.
 *  No escuro ele é grafite com texto claro desde 14/12 (V2): invert-scope, que segue as cores do próprio quadro
 *  (antes era light-inverse, para o quadro branco, e os nomes dos clientes ficavam pretos no grafite). */
function useInvertedTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement, upd = () => setDark(el.classList.contains("dark"));
    upd(); const mo = new MutationObserver(upd); mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark ? "invert-scope" : "dark";
}

export function ClientsMap({ clients, className, fill, onSelect }: { clients: MapClient[]; className?: string; fill?: boolean; onSelect?: (id: string | null) => void }) {
  const [region, setRegion] = useState<string>("SP");
  const [all, setAll] = useState(false);
  const themeCls = useInvertedTheme();
  const base = all ? clients : clients.filter((c) => c.active);
  const list = region !== "BR" ? base.filter((c) => inState(region, c.lon, c.lat)) : base;
  const [focus, setFocus] = useState<{ lon: number; lat: number; n: number; uf?: string | null } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { onSelect?.(selected); }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  // Contador que nunca repete (o mapa usa n para saber se aquele foco já foi animado).
  const focusSeq = useRef(0);
  const pick = (c: MapClient) => {
    if (selected === c.id) { setSelected(null); setFocus(null); return; }
    const sp = inState("SP", c.lon, c.lat);
    void sp; const uf = ufOf(c.lon, c.lat);
    // SP: mapa de SP; outro estado: Brasil inteiro com as cidades só do estado do cliente.
    const target = uf || "SP";
    const go = () => { setRegion(target); setSelected(c.id); setFocus({ lon: c.lon, lat: c.lat, n: ++focusSeq.current, uf }); };
    // Troca de estado: abre o Brasil inteiro e depois entra só no estado do cliente.
    // Sai do zoom do cliente atual direto para o Brasil (focus nulo: o movimento é só o da região) e depois entra no outro estado.
    if (target !== region && region !== "BR") { setFocus(null); setSelected(c.id); setRegion("BR"); window.setTimeout(go, BR_DRAW_MS); }
    else go();
  };
  const listed = [...base].sort((a, b) => (b.billed ?? 0) - (a.billed ?? 0) || a.name.localeCompare(b.name));
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  // Os 3 que mais faturaram no período: bolinha, marcador e valor em vermelho.
  const hot = new Set(listed.filter((c) => (c.billed ?? 0) > 0).slice(0, 3).map((c) => c.id));
  const stop = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
  return (
    <div className={`${themeCls} grid gap-3 text-foreground md:grid-cols-[1fr_240px] ${fill ? "h-full min-h-0 md:grid-rows-[minmax(0,1fr)]" : ""}`}><div className={fill ? "relative h-full min-h-0" : "relative"}>
      <AnimatedMap hot={hot} clients={list} region={region} className={className ?? "h-[340px] w-full rounded-xl border"} extra={<>
        <button type="button" className={btn} title={region !== "BR" ? "Expandir (Brasil)" : "Voltar para SP"} onClick={(e) => { stop(e); setSelected(null); setFocus(null); setRegion((r) => (r !== "BR" ? "BR" : "SP")); }}>
          {region !== "BR" ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
        </button>
        <button type="button" className={btn} title={all ? "Mostrar só clientes com atividade no período" : "Mostrar todos os clientes"} aria-pressed={all} onClick={(e) => { stop(e); setAll((v) => !v); }}>
          {all ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </>} focus={focus} selected={selected} onPick={(m) => { pick(m); window.setTimeout(() => document.getElementById(`cm-${m.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50); }} />
    </div>
    <ul className={`${fill ? "max-h-[240px] md:max-h-full" : "max-h-[480px]"} space-y-0.5 overflow-y-auto pr-1 text-xs`}>
      {listed.map((c) => (
        <li key={c.id} id={`cm-${c.id}`}>
          <button type="button" onClick={(e) => { stop(e); pick(c); }}
            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted ${selected === c.id ? "bg-muted" : ""}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${hot.has(c.id) ? "bg-destructive" : c.active ? "bg-foreground" : "bg-foreground/25"}`} />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span>{c.city && <span className="block truncate text-[11px] text-muted-foreground">{c.city}</span>}</span>
            {!!c.billed && <span className={`shrink-0 tabular-nums text-[11px] ${hot.has(c.id) ? "font-medium text-destructive" : "text-muted-foreground"}`}>{brl(c.billed)}</span>}
          </button>
        </li>
      ))}
      {!listed.length && <li className="py-6 text-center text-muted-foreground">Nenhum cliente com atividade no período.</li>}
    </ul>
    </div>
  );
}
