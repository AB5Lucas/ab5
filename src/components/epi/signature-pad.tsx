import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Assinatura desenhada com o dedo/caneta/mouse. onChange recebe o PNG (data URL) ou null se apagada/curta demais. */
export function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const length = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  const reset = () => {
    const c = ref.current!; const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#e5e7eb"; g.beginPath(); g.moveTo(20, c.height - 40); g.lineTo(c.width - 20, c.height - 40); g.stroke();
    length.current = 0; setEmpty(true); onChange(null);
  };
  useEffect(reset, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) * (ref.current!.width / r.width), y: (e.clientY - r.top) * (ref.current!.height / r.height) }; };
  const down = (e: React.PointerEvent) => { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e); const g = ref.current!.getContext("2d")!;
    g.strokeStyle = "#111827"; g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke();
    length.current += Math.hypot(p.x - last.current.x, p.y - last.current.y); last.current = p;
  };
  const up = () => {
    if (!drawing.current) return; drawing.current = false; last.current = null;
    const ok = length.current > 150; setEmpty(!ok);
    onChange(ok ? ref.current!.toDataURL("image/png") : null);
  };

  return <div className="space-y-2">
    <canvas ref={ref} width={600} height={200} className="w-full touch-none rounded-md border bg-white" style={{ aspectRatio: "3 / 1" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} aria-label="Área para assinar" />
    <div className="flex items-center justify-between text-xs text-muted-foreground">
      <span>{empty ? "Assine com o dedo ou a caneta na área acima" : "Assinatura registrada"}</span>
      <Button type="button" size="sm" variant="ghost" onClick={reset}><Eraser className="h-4 w-4" />Limpar</Button></div>
  </div>;
}

/** Localização do aparelho (opcional: se negada, segue sem). */
export function getGeo(): Promise<{ lat: number; lon: number; accuracy?: number } | null> {
  return new Promise((res) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }), () => res(null), { timeout: 6000, maximumAge: 60_000 });
  });
}
