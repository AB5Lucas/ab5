/**
 * Esqueleto de carregamento dos dashboards.
 *
 * Com o mesmo formato do dashboard: depois que um dashboard carrega, o FitScreen anota (saveDashLayout) onde está
 * cada quadro, o tamanho dele e o que tem dentro (barras, linha, medidor, tabela, mapa, número grande), por página e
 * por tipo de tela (computador/celular), no navegador. Na próxima vez, o esqueleto desenha esses mesmos quadros na
 * mesma proporção, cada um com o desenho do seu gráfico. Na primeira visita (nada anotado) usa o esqueleto genérico.
 */
import { useState, type CSSProperties } from "react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

type Kind = "bars" | "list" | "line" | "gauge" | "donut" | "table" | "map" | "blank";
/** Quadro: posição e tamanho em % da área dos quadros; k = conteúdo; n = tem número grande; d = quadro escuro (anotado, mas o esqueleto usa a cor de quadro do tema em todos). */
type Box = { x: number; y: number; w: number; h: number; k: Kind; n?: 1; d?: 1 };
type Snap = { r: number; b: Box[] };

const PREFIX = "dash-skel-v1";
const mode = () => (window.innerWidth >= 1024 ? "d" : "m");
const keyOf = (path: string) => `${PREFIX}:${mode()}:${path}`;

function readSnap(path: string): Snap | null {
  try {
    const s = JSON.parse(localStorage.getItem(keyOf(path)) ?? "null") as Snap | null;
    return s && s.r > 0 && Array.isArray(s.b) && s.b.length ? s : null;
  } catch { return null; }
}

const kindOf = (el: Element): Kind =>
  el.querySelector(".amap-stage") ? "map"
    : el.querySelector("table") ? "table"
      : el.querySelector("circle.ov-gauge") ? "donut"
        : el.querySelector(".ov-gauge, .gauge-needle") ? "gauge"
          : el.querySelector(".ov-draw, .andam-draw, path.ov-fade[fill='none']") ? "line"
            : el.querySelector(".ov-bar, .ov-grow, .ov-rise") ? "bars"
              : el.querySelector(".ov-widen") ? "list"
                : "blank";

/** Sinais de carregamento dentro do dashboard (os mesmos do motion-gate). */
const LOADING = '[role="status"], .result-skeleton, .animate-pulse';

/**
 * Anota o formato do dashboard carregado (chamado pelo FitScreen depois que tudo carregou).
 * Devolve true quando anotou; false se ainda está carregando (esqueleto na tela) ou não achou quadros.
 */
export function saveDashLayout(root: HTMLElement, path: string): boolean {
  try {
    if (root.querySelector(LOADING)) return false;
    const all = [...root.querySelectorAll<HTMLElement>(".ov-card, .cargo-box")];
    // Só os quadros de fora (um quadro dentro de outro não vira caixa própria).
    const cards = all.filter((c) => !all.some((o) => o !== c && o.contains(c)));
    const rects = cards.map((c) => c.getBoundingClientRect()).filter((r) => r.width > 8 && r.height > 8);
    if (rects.length < 2) return false;
    const x0 = Math.min(...rects.map((r) => r.left)), y0 = Math.min(...rects.map((r) => r.top));
    const W = Math.max(...rects.map((r) => r.right)) - x0, H = Math.max(...rects.map((r) => r.bottom)) - y0;
    if (W < 50 || H < 50) return false;
    const pct = (v: number, t: number) => Math.round((v / t) * 1000) / 10;
    const b: Box[] = cards.flatMap((c) => {
      const r = c.getBoundingClientRect();
      if (r.width <= 8 || r.height <= 8) return [];
      const box: Box = { x: pct(r.left - x0, W), y: pct(r.top - y0, H), w: pct(r.width, W), h: pct(r.height, H), k: kindOf(c) };
      if (c.querySelector(".text-3xl")) box.n = 1;
      if (/\bbg-foreground\b/.test(c.className)) box.d = 1;
      return [box];
    });
    const snap: Snap = { r: Math.round((W / H) * 1000) / 1000, b };
    const key = keyOf(path), text = JSON.stringify(snap);
    if (localStorage.getItem(key) !== text) localStorage.setItem(key, text);
    return true;
  } catch { return true; /* sem armazenamento: fica o esqueleto genérico */ }
}

const BARS = [35, 65, 45, 80, 55, 90, 70, 50];

function Fill({ k }: { k: Kind }) {
  const bg = "bg-muted";
  const stroke = "stroke-muted";
  if (k === "bars") return <div className="mt-auto flex min-h-0 flex-1 items-end gap-2 pt-3">{BARS.map((h) => <span key={h} className={cn("flex-1 rounded-sm", bg, `result-skeleton-bar-${h}`)} />)}</div>;
  if (k === "line") return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-auto min-h-0 w-full flex-1 pt-3">
      <polyline points="0,32 14,26 28,29 42,18 57,22 71,12 85,16 100,8" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className={stroke} />
    </svg>
  );
  if (k === "gauge") return (
    <div className="mt-auto flex min-h-0 flex-1 items-end justify-center pt-2">
      <svg viewBox="0 0 180 100" className="h-full max-h-28 max-w-[220px]"><path d="M 20 90 A 70 70 0 0 1 160 90" fill="none" strokeWidth="12" strokeLinecap="round" className={stroke} /></svg>
    </div>
  );
  if (k === "donut") return (
    <div className="mt-auto flex min-h-0 flex-1 items-center justify-center pt-2">
      <svg viewBox="0 0 100 100" className="h-full max-h-36"><circle cx="50" cy="50" r="38" fill="none" strokeWidth="12" className={stroke} /></svg>
    </div>
  );
  if (k === "list") return (
    <div className="mt-auto flex min-h-0 flex-1 flex-col justify-end gap-2.5 overflow-hidden pt-3">
      {[90, 70, 55, 40].map((w) => <div key={w} className="shrink-0"><div className={cn("h-2.5 w-24 max-w-[50%] rounded", bg)} /><div className={cn("mt-1.5 h-1.5 rounded-full", bg)} style={{ width: `${w}%` }} /></div>)}
    </div>
  );
  if (k === "table") return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {Array.from({ length: 12 }, (_, i) => <div key={i} className={cn("h-3 shrink-0 rounded", bg, i % 4 === 0 ? "w-full" : "w-11/12")} />)}
    </div>
  );
  if (k === "map") return <div className={cn("mt-3 min-h-0 flex-1 rounded-xl", bg)} />;
  return <div className={cn("mt-3 min-h-0 flex-1 rounded-lg opacity-60", bg)} />;
}

/** Esqueleto no formato do dashboard anotado. */
function ShapedSkeleton({ snap, label }: { snap: Snap; label: string }) {
  return (
    <div role="status" aria-label={label} className="relative w-full shrink-0" style={{ aspectRatio: String(snap.r) }}>
      <span className="sr-only">{label}…</span>
      {snap.b.map((b, i) => {
        const style: CSSProperties = { left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` };
        // Só a silhueta: todos os quadros na cor de quadro do tema (claro no claro, escuro no escuro), sem copiar os quadros pretos do dashboard (pedido do usuário).
        return (
          <div key={i} style={style} className="result-skeleton absolute flex flex-col overflow-hidden rounded-2xl border bg-card p-4">
            <div className="h-3 w-28 max-w-[60%] shrink-0 rounded bg-muted" />
            {b.n && <div className="mt-4 h-8 w-36 max-w-[70%] shrink-0 rounded bg-muted" />}
            {!(b.k === "blank" && b.n) && <Fill k={b.k} />}
          </div>
        );
      })}
    </div>
  );
}

/** Shared dashboard loading state; uses the same motion and theme tokens as Results. */
export function DashboardSkeleton({ label = "Carregando dashboard" }: { label?: string }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [snap] = useState(() => (typeof window === "undefined" ? null : readSnap(path)));
  if (snap) return <ShapedSkeleton snap={snap} label={label} />;
  return <div role="status" aria-label={label} className="flex min-h-0 flex-1 flex-col gap-3">
    <span className="sr-only">{label}…</span>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => <div key={i} className="result-skeleton h-[13.25rem] rounded-2xl border bg-card p-4">
        <div className="h-3 w-28 rounded bg-muted" /><div className="mt-6 h-9 w-40 max-w-full rounded bg-muted" />
        <div className="mt-8 flex h-16 items-end gap-2">{[35, 65, 45, 80, 55, 90, 70].map((h, j) => <span key={j} className={`flex-1 rounded-sm bg-muted result-skeleton-bar-${h}`} />)}</div>
      </div>)}
    </div>
    <div className="grid min-h-72 flex-1 gap-3 md:grid-cols-2">
      {[0, 1].map((i) => <div key={i} className="result-skeleton min-h-72 rounded-2xl border bg-card p-4">
        <div className="h-3 w-36 rounded bg-muted" />
        <div className="mt-6 flex h-52 items-end gap-2">{[35, 65, 45, 80, 55, 90, 70, 50].map((h, j) => <span key={j} className={`flex-1 rounded-sm bg-muted result-skeleton-bar-${h}`} />)}</div>
      </div>)}
    </div>
  </div>;
}
