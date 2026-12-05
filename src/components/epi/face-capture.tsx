import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Prova de vida + reconhecimento facial no próprio navegador (face-api, código aberto, modelos em /models/face).
 * Sequência: rosto de frente → 2 desafios sorteados (fechar os olhos, virar à esquerda/direita), voltando ao centro
 * depois de cada um. Guarda um quadro de frente por etapa, com o descritor facial (128 números).
 */
export type FaceResult = { frames: string[]; descriptors: number[][]; liveness: { challenges: string[]; started_at: string; finished_at: string; device?: string } };

type Api = typeof import("@vladmandic/face-api");
let apiPromise: Promise<Api> | null = null;
export function loadFaceApi(): Promise<Api> {
  apiPromise ??= (async () => {
    const f = await import("@vladmandic/face-api");
    await Promise.all([f.nets.tinyFaceDetector.loadFromUri("/models/face"), f.nets.faceLandmark68Net.loadFromUri("/models/face"), f.nets.faceRecognitionNet.loadFromUri("/models/face")]);
    return f;
  })();
  apiPromise.catch(() => { apiPromise = null; });
  return apiPromise;
}

/** Descritor facial de uma imagem (ex.: foto do cadastro), ou null se não achar exatamente um rosto. */
export async function descriptorFromUrl(url: string): Promise<number[] | null> {
  try {
    const f = await loadFaceApi();
    const img = await f.fetchImage(url);
    const all = await f.detectAllFaces(img, new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptors();
    return all.length === 1 ? Array.from(all[0]!.descriptor) : null;
  } catch { return null; }
}

const CHALLENGES = { blink: "Feche os olhos por um instante e abra de novo", left: "Vire o rosto devagar para a SUA esquerda", right: "Vire o rosto devagar para a SUA direita" } as const;
type Ch = keyof typeof CHALLENGES;
const pick = (): Ch[] => { const all: Ch[] = ["blink", "left", "right"]; for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; } return all.slice(0, 2); };
type P = { x: number; y: number };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const ear = (p: P[], o: number) => (dist(p[o + 1]!, p[o + 5]!) + dist(p[o + 2]!, p[o + 4]!)) / (2 * dist(p[o]!, p[o + 3]!));
const STEP_TIMEOUT = 25_000;

export function FaceCapture({ onDone, title = "Reconhecimento facial" }: { onDone: (r: FaceResult) => void; title?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "running" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [progress, setProgress] = useState(0);
  const stop = useRef(false);
  const stream = useRef<MediaStream | null>(null);

  const release = () => { stop.current = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => release, []);

  async function start() {
    stop.current = false; setProgress(0);
    setPhase("loading"); setMsg("Carregando reconhecimento facial…");
    try {
      const [f, s] = await Promise.all([loadFaceApi(), navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })]);
      stream.current = s;
      const v = video.current!; v.srcObject = s; await v.play();
      setPhase("running");
      const r = await run(f, v);
      release();
      if (r) { setPhase("done"); setMsg("Prova de vida concluída."); onDone(r); }
    } catch (e) {
      release(); setPhase("error");
      setMsg((e as Error).name === "NotAllowedError" ? "Permita o uso da câmera para continuar." : (e as Error).message || "Falha na câmera");
    }
  }

  async function run(f: Api, v: HTMLVideoElement): Promise<FaceResult | null> {
    const opts = new f.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
    const challenges = pick();
    const started = new Date().toISOString();
    const frames: string[] = []; const descriptors: number[][] = [];
    let baseEar = 0;
    type Read = { n: number; yaw: number; ear: number; box: { width: number } };
    const read = async (): Promise<Read> => {
      const all = await f.detectAllFaces(v, opts).withFaceLandmarks();
      if (all.length !== 1) return { n: all.length, yaw: 0, ear: 0, box: { width: 0 } };
      const p = all[0]!.landmarks.positions as P[];
      const l = p[36]!, r = p[45]!, nose = p[30]!;
      const yaw = (nose.x - (l.x + r.x) / 2) / dist(l, r);
      return { n: 1, yaw, ear: (ear(p, 36) + ear(p, 42)) / 2, box: all[0]!.detection.box };
    };
    const snap = async (): Promise<boolean> => {
      const c = document.createElement("canvas"); c.width = 480; c.height = Math.round(480 * v.videoHeight / v.videoWidth);
      c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      const d = await f.detectSingleFace(c, opts).withFaceLandmarks().withFaceDescriptor();
      if (!d) return false;
      frames.push(c.toDataURL("image/jpeg", 0.8)); descriptors.push(Array.from(d.descriptor));
      return true;
    };
    /** Espera o rosto de frente e estável e tira o quadro. */
    const frontal = async (label: string) => {
      setMsg(label); let ok = 0; const t0 = Date.now();
      while (!stop.current) {
        if (Date.now() - t0 > STEP_TIMEOUT) throw new Error("Tempo esgotado. Tente de novo com boa iluminação.");
        const s = await read();
        if (s.n === 0) { setMsg("Rosto não encontrado: centralize o rosto na câmera"); ok = 0; continue; }
        if (s.n > 1) { setMsg("Só uma pessoa deve aparecer na câmera"); ok = 0; continue; }
        if (Math.abs(s.yaw) < 0.12 && s.box.width > v.videoWidth * 0.2) { ok++; if (!baseEar) baseEar = s.ear; else baseEar = baseEar * 0.8 + s.ear * 0.2; setMsg(label); } else { ok = 0; setMsg(s.box.width <= v.videoWidth * 0.2 ? "Aproxime o rosto da câmera" : "Olhe de frente para a câmera"); }
        if (ok >= 4 && await snap()) return;
      }
      throw new Error("Cancelado");
    };
    const challenge = async (ch: Ch) => {
      setMsg(CHALLENGES[ch]); let closed = false; let hits = 0; const t0 = Date.now();
      while (!stop.current) {
        if (Date.now() - t0 > STEP_TIMEOUT) throw new Error("Tempo esgotado no desafio. Tente de novo.");
        const s = await read();
        if (s.n !== 1) { if (s.n > 1) throw new Error("Mais de uma pessoa na câmera"); continue; }
        if (ch === "blink") { if (s.ear < baseEar * 0.7) closed = true; else if (closed && s.ear > baseEar * 0.85) return; }
        // imagem da câmera não espelhada: virar para a própria esquerda leva o nariz para a direita da imagem
        else if ((ch === "left" ? s.yaw > 0.22 : s.yaw < -0.22) && ++hits >= 2) return;
      }
      throw new Error("Cancelado");
    };
    await frontal("Olhe de frente para a câmera");
    setProgress(1);
    for (const [i, ch] of challenges.entries()) {
      await challenge(ch);
      await frontal("Ótimo! Agora olhe de frente de novo");
      setProgress(i + 2);
    }
    return { frames, descriptors, liveness: { challenges: ["frente", ...challenges], started_at: started, finished_at: new Date().toISOString(), device: navigator.userAgent.slice(0, 200) } };
  }

  return <div className="space-y-3">
    <div className="flex items-center justify-between"><p className="text-sm font-medium">{title}</p><span className="text-xs text-muted-foreground">{phase === "running" ? `Etapa ${Math.min(progress + 1, 3)} de 3` : ""}</span></div>
    <div className="relative mx-auto aspect-[4/3] w-full max-w-sm overflow-hidden rounded-lg bg-black">
      <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
      {phase !== "running" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-white">
        {phase === "loading" ? <Loader2 className="h-6 w-6 animate-spin" /> : phase === "done" ? <CheckCircle2 className="h-8 w-8 text-emerald-400" /> : <Camera className="h-8 w-8 opacity-70" />}
        <span>{phase === "idle" ? "A câmera será usada para a prova de vida e o reconhecimento facial." : msg}</span></div>}
      {phase === "running" && <div className="absolute inset-x-0 bottom-0 bg-black/60 p-2 text-center text-sm font-medium text-white">{msg}</div>}
      {phase === "running" && <div className="pointer-events-none absolute left-1/2 top-1/2 h-3/4 w-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-white/60" />}
    </div>
    {(phase === "idle" || phase === "error") && <Button type="button" className="w-full" onClick={start}>{phase === "error" ? <><RotateCcw className="h-4 w-4" />Tentar de novo</> : <><Camera className="h-4 w-4" />Iniciar câmera</>}</Button>}
  </div>;
}
