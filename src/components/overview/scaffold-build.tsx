import { useState } from "react";

/**
 * Andaime sendo montado (dashboard de Andaimes): cada nível sobe com montantes, travessa, diagonais e piso;
 * ao fechar o nível aparece a etiqueta com o número daquele nível (de baixo para cima).
 * Desenhado em currentColor: no quadro preto fica branco. Animação em styles.css (andam-*).
 */
export function ScaffoldBuild({ levels }: { levels: { value: string; label: string }[] }) {
  const [run, setRun] = useState(0);
  const W = 340, base = 572, h = 104, x0 = 40, bays = 2, bw = 66, n = levels.length;
  const H = base + 14;
  const top = base - n * h;
  const xs = Array.from({ length: bays + 1 }, (_, i) => x0 + i * bw);
  const step = 0.62;
  const ln = (k: string, x1: number, y1: number, x2: number, y2: number, w: number, at: number, d: number) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={w} strokeLinecap="round" className="andam-draw"
      style={{ ["--len" as string]: len, ["--at" as string]: `${at}s`, ["--d" as string]: `${d}s` }} />;
  };
  const done = 0.15 + n * step;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <svg key={run} viewBox={`0 ${top - 50} ${W} ${H - top + 50}`} preserveAspectRatio="xMidYMax meet" className="min-h-0 w-full flex-1" role="img"
        aria-label={levels.map((l) => `${l.value} ${l.label}`).join(", ")}>
        <line x1={8} y1={base + 1} x2={W - 8} y2={base + 1} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.5} />
        {Array.from({ length: 26 }, (_, i) => <line key={`g${i}`} x1={12 + i * 12.5} y1={base + 2} x2={4 + i * 12.5} y2={base + 10} stroke="currentColor" strokeOpacity={0.35} />)}
        {xs.map((x) => <rect key={`f${x}`} x={x - 9} y={base - 4} width={18} height={5} fill="currentColor" />)}
        {levels.map((lv, i) => {
          const t = 0.15 + i * step, yb = base - i * h, yt = yb - h;
          const tx = xs[bays]! + 22, ty = yt + 14;
          return (
            <g key={i}>
              {xs.map((x, k) => ln(`v${k}`, x, yb, x, yt, 4, t + k * 0.04, 0.32))}
              {ln("t", xs[0]!, yt, xs[bays]!, yt, 3, t + 0.22, 0.25)}
              {i > 0 && ln("m", xs[0]!, yb - 52, xs[bays]!, yb - 52, 1.6, t + 0.26, 0.22)}
              {Array.from({ length: bays }, (_, b) => {
                const [a, c] = (i + b) % 2 ? [xs[b]!, xs[b + 1]!] : [xs[b + 1]!, xs[b]!];
                return ln(`d${b}`, a, yb, c, yt, 1.6, t + 0.3 + b * 0.04, 0.25);
              })}
              <rect x={xs[0]! - 2} y={yt - 3} width={xs[bays]! - xs[0]! + 4} height={6} rx={1} fill="currentColor" className="andam-fade" style={{ ["--at" as string]: `${t + 0.38}s` }} />
              <text x={xs[0]! - 14} y={yt + 4} textAnchor="end" fontSize={10} fill="currentColor" fillOpacity={0.45} className="andam-fade" style={{ ["--at" as string]: `${t + 0.38}s` }}>N{i + 1}</text>
              <g className="andam-pop" style={{ ["--at" as string]: `${t + 0.45}s` }}>
                <line x1={xs[bays]! + 2} y1={yt + 4} x2={tx} y2={ty + 14} stroke="currentColor" strokeOpacity={0.6} strokeDasharray="2 3" />
                <rect x={tx} y={ty} width={W - tx - 4} height={46} rx={8} className="fill-background" />
                <text x={tx + 10} y={ty + 23} className="fill-foreground font-display" fontSize={22} fontWeight={600}>{lv.value}</text>
                <text x={tx + 10} y={ty + 38} className="fill-foreground" fillOpacity={0.7} fontSize={10.5}>{lv.label}</text>
              </g>
            </g>
          );
        })}
        {ln("top1", xs[0]!, top - 30, xs[bays]!, top - 30, 3, done, 0.3)}
        {ln("top2", xs[0]!, top - 12, xs[bays]!, top - 12, 1.6, done + 0.08, 0.3)}
        {xs.map((x, k) => ln(`tp${k}`, x, top, x, top - 30, 4, done - 0.1 + k * 0.03, 0.2))}
        <g className="andam-fade" style={{ ["--at" as string]: `${done + 0.2}s` }} transform={`translate(${xs[1]! - 8},${top - 42})`} fill="currentColor">
          <circle cx={8} cy={5} r={5} />
          <path d="M2 6 Q8 -3 14 6 Z" />
          <rect x={3} y={12} width={10} height={18} rx={4} />
        </g>
      </svg>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRun((r) => r + 1); }}
        className="absolute bottom-0 right-0 rounded-full border border-background/25 px-2.5 py-0.5 text-[11px] text-background/70 transition-colors hover:text-background">
        Montar de novo
      </button>
    </div>
  );
}
