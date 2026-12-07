import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Quadro em forma de contêiner marítimo (escuro, com nervuras, trilhos, cantoneiras e as barras da porta à direita).
 * Ao entrar na página, uma lança de guindaste desce do alto da tela trazendo o contêiner pelo spreader, assenta-o no lugar,
 * solta e sobe de volta. Só a lança aparece; a torre fica fora da tela. A animação roda uma vez (animate = true) e respeita
 * "reduzir movimento".
 */
export function CraneContainer({ title, code = "AB5U 220417 · 22G1", className, animate = true, onDone, children }: {
  title: string; code?: string; className?: string; animate?: boolean; onDone?: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [stage, setStage] = useState<"wait" | "fly" | "landed">(animate ? "wait" : "landed");
  const [geo, setGeo] = useState<{ r: DOMRect; w: number; h: number; scale: number } | null>(null);

  useLayoutEffect(() => {
    if (!animate) return;
    let a = 0, b = 0;
    // Dois quadros de espera: o FitScreen já aplicou a escala quando medimos.
    a = requestAnimationFrame(() => { b = requestAnimationFrame(() => {
      const el = ref.current;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!el || reduce) { setStage("landed"); onDone?.(); return; }
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.bottom < 0 || r.top > window.innerHeight) { setStage("landed"); onDone?.(); return; }
      setGeo({ r, w: el.offsetWidth, h: el.offsetHeight, scale: r.width / Math.max(1, el.offsetWidth) });
      setStage("fly");
    }); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <section ref={ref} className={cn("invert-scope cargo-box flex min-w-0 flex-col text-foreground", stage !== "landed" && "invisible", className)}>
        <CargoDressing />
        <div className="relative z-[1] mb-2 flex items-center justify-between gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
          <span className="hidden font-mono text-[9px] tracking-[0.18em] text-muted-foreground/70 sm:inline">{code}</span>
        </div>
        <div className={cn("relative z-[1] min-h-0 flex-1 transition-opacity duration-500", stage === "landed" ? "opacity-100" : "opacity-0")}>{children}</div>
      </section>
      {stage === "fly" && geo && createPortal(<CraneFlight geo={geo} title={title} code={code} onLand={() => setStage("landed")} onEnd={() => { setGeo(null); onDone?.(); }} />, document.body)}
    </>
  );
}

/** Trilhos, cantoneiras com furo oval e as barras de travamento da porta. */
function CargoDressing() {
  return (
    <>
      <span aria-hidden className="cargo-rail top-0" />
      <span aria-hidden className="cargo-rail bottom-0" />
      {(["left-0 top-0", "right-0 top-0", "left-0 bottom-0", "right-0 bottom-0"] as const).map((p) => <span key={p} aria-hidden className={cn("cargo-corner", p)} />)}
      <span aria-hidden className="cargo-door">
        <i /><i />
      </span>
    </>
  );
}

const DUR = 3000;

/** Lança, cabo, moitão, spreader e uma cópia vazia do contêiner descendo; no pouso o quadro real aparece por baixo. */
function CraneFlight({ geo, title, code, onLand, onEnd }: {
  geo: { r: DOMRect; w: number; h: number; scale: number }; title: string; code: string; onLand: () => void; onEnd: () => void;
}) {
  const { r, w, h, scale } = geo;
  const halo = `halo${useId().replace(/:/g, "")}`;
  const rig = useRef<HTMLDivElement>(null), load = useRef<HTMLDivElement>(null), rope = useRef<HTMLDivElement>(null), shell = useRef<HTMLDivElement>(null);
  const cx = r.left + r.width / 2;
  const beamY = r.top - 12;               // spreader
  const hookY = beamY - Math.min(70, Math.max(48, r.width * 0.08)); // moitão
  const tipY = Math.max(34, hookY - 80); // ponta da lança
  const ropeLen = hookY - tipY;
  const L = r.bottom + 260;               // distância para sair da tela por cima
  const hover = 46;                       // o contêiner chega suspenso e desce o resto no cabo

  useEffect(() => {
    const ease = "cubic-bezier(0.32, 0.72, 0, 1)";
    const soft = "cubic-bezier(0.45, 0, 0.25, 1)";
    const o = { duration: DUR, fill: "both" as const };
    const anims = [
      rig.current?.animate([
        { offset: 0, transform: `translateY(${-L}px)`, easing: ease },
        { offset: 0.3, transform: "translateY(0)" },
        { offset: 0.7, transform: "translateY(0)", easing: "cubic-bezier(0.55, 0, 0.8, 0.4)" },
        { offset: 1, transform: `translateY(${-L}px)` },
      ], o),
      load.current?.animate([
        { offset: 0, transform: `translateY(${-hover}px)` },
        { offset: 0.3, transform: `translateY(${-hover}px)`, easing: soft },
        { offset: 0.52, transform: "translateY(0)", easing: soft },
        { offset: 0.555, transform: "translateY(-3px)", easing: soft },
        { offset: 0.59, transform: "translateY(0)" },
        { offset: 0.64, transform: "translateY(0)", easing: soft },
        { offset: 0.72, transform: "translateY(-34px)" },
        { offset: 1, transform: "translateY(-34px)" },
      ], o),
      rope.current?.animate([
        { offset: 0, height: `${ropeLen - hover}px` },
        { offset: 0.3, height: `${ropeLen - hover}px`, easing: soft },
        { offset: 0.52, height: `${ropeLen}px`, easing: soft },
        { offset: 0.555, height: `${ropeLen - 3}px`, easing: soft },
        { offset: 0.59, height: `${ropeLen}px` },
        { offset: 0.64, height: `${ropeLen}px`, easing: soft },
        { offset: 0.72, height: `${ropeLen - 34}px` },
        { offset: 1, height: `${ropeLen - 34}px` },
      ], o),
      // A cópia do contêiner acompanha a lança e o cabo até pousar; depois fica parada e some sobre o quadro real.
      shell.current?.animate([
        { offset: 0, transform: `translateY(${-L - hover}px)`, easing: ease },
        { offset: 0.3, transform: `translateY(${-hover}px)`, easing: soft },
        { offset: 0.52, transform: "translateY(0)", easing: soft },
        { offset: 0.555, transform: "translateY(-3px)", easing: soft },
        { offset: 0.59, transform: "translateY(0)", opacity: 1 },
        { offset: 0.66, transform: "translateY(0)", opacity: 0 },
        { offset: 1, transform: "translateY(0)", opacity: 0 },
      ], o),
    ];
    const t1 = window.setTimeout(onLand, DUR * 0.59);
    const t2 = window.setTimeout(onEnd, DUR + 50);
    return () => { anims.forEach((a) => a?.cancel()); clearTimeout(t1); clearTimeout(t2); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Lança treliçada: da ponta sobe para a direita até sair da tela.
  const ang = (30 * Math.PI) / 180;
  const D = (tipY + 120) / Math.sin(ang);
  const ux = Math.cos(ang), uy = -Math.sin(ang), nx = -uy, ny = ux; // eixo e normal
  const half = 9;
  const P = (s: number, side: number) => `${(cx + ux * s + nx * side * half).toFixed(1)},${(tipY + uy * s + ny * side * half).toFixed(1)}`;
  const chordA = `M${P(8, 1)} L${P(D, 1)}`, chordB = `M${P(8, -1)} L${P(D, -1)}`;
  let lace = "";
  for (let s = 8, k = 0; s < D; s += 18, k++) lace += `M${P(s, k % 2 ? 1 : -1)} L${P(s + 18, k % 2 ? -1 : 1)} `;
  const tieEnd = { x: cx + ((tipY + 120) / Math.tan((62 * Math.PI) / 180)), y: -120 };

  const slingL = r.left + r.width * 0.2, slingR = r.right - r.width * 0.2;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <div ref={shell} className="absolute" style={{ left: r.left, top: r.top, width: r.width, height: r.height, transformOrigin: "50% 0" }}>
        <div className="invert-scope cargo-box flex flex-col text-foreground" style={{ width: w, height: h, transform: scale === 1 ? undefined : `scale(${scale})`, transformOrigin: "top left" }}>
          <CargoDressing />
          <div className="relative z-[1] mb-2 flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
            <span className="hidden font-mono text-[9px] tracking-[0.18em] text-muted-foreground/70 sm:inline">{code}</span>
          </div>
        </div>
      </div>
      <div ref={rig} className="absolute inset-0">
        {/* Contorno na cor do fundo da página: o guindaste continua visível ao passar sobre os quadros escuros. */}
        <svg className="absolute h-0 w-0">
          <filter id={halo} x="-5%" y="-5%" width="110%" height="110%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="1.6" result="d" />
            <feFlood floodColor="var(--background)" />
            <feComposite in2="d" operator="in" result="h" />
            <feMerge><feMergeNode in="h" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </svg>
        <svg className="absolute inset-0 h-full w-full overflow-visible text-foreground">
          <g filter={`url(#${halo})`}>
            <g fill="none" stroke="currentColor" strokeLinecap="round">
              <path d={`M${cx},${tipY} L${tieEnd.x.toFixed(1)},${tieEnd.y}`} strokeWidth="1" />
              <path d={chordA} strokeWidth="2.4" />
              <path d={chordB} strokeWidth="2.4" />
              <path d={lace} strokeWidth="1" />
            </g>
            <circle cx={cx} cy={tipY} r="7" className="fill-card stroke-foreground" strokeWidth="2" />
            <circle cx={cx} cy={tipY} r="2" className="fill-foreground" />
          </g>
        </svg>
        <div ref={rope} className="absolute w-[2px] bg-foreground" style={{ left: cx - 1, top: tipY, height: ropeLen, boxShadow: "0 0 0 1.6px var(--background)" }} />
        <div ref={load} className="absolute inset-0" style={{ transformOrigin: `${cx}px ${tipY}px` }}>
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            <g filter={`url(#${halo})`}>
            <g className="stroke-foreground" fill="none" strokeLinecap="round">
              <path d={`M${cx},${hookY + 18} L${slingL},${beamY}`} strokeWidth="1.4" />
              <path d={`M${cx},${hookY + 18} L${slingR},${beamY}`} strokeWidth="1.4" />
              <path d={`M${r.left + 10},${beamY + 3} L${r.left + 10},${r.top + 4}`} strokeWidth="2" />
              <path d={`M${r.right - 10},${beamY + 3} L${r.right - 10},${r.top + 4}`} strokeWidth="2" />
            </g>
            <rect x={r.left + 2} y={beamY - 3} width={r.width - 4} height="7" rx="1.5" className="fill-foreground" />
            <rect x={cx - 9} y={hookY - 2} width="18" height="20" rx="4" className="fill-foreground" />
            <circle cx={cx} cy={hookY + 6} r="3" className="fill-card" />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
