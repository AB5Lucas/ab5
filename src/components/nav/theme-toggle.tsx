import { useEffect, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { Moon, RefreshCw, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const KEY = "theme";

/** Script curto no <head> que aplica o tema antes de a página aparecer (sem piscar claro → escuro).
 *  Vale a escolha salva ("dark"/"light"); sem escolha, segue o tema do aparelho (prefers-color-scheme). */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

/** Botão do cabeçalho que alterna modo claro/escuro (por navegador). */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  // Estado inicial = tema realmente aplicado pelo script do <head> (salvo ou do aparelho).
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  const apply = (next: boolean) => {
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem(KEY, next ? "dark" : "light"); } catch { /* sem armazenamento: vale só nesta aba */ }
  };
  // O tema novo cresce em círculo a partir do botão até cobrir a página (View Transitions; sem suporte, troca direto).
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    const next = !dark;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduce) { apply(next); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const t = doc.startViewTransition(() => { flushSync(() => apply(next)); });
    t.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 900, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
      );
      document.documentElement.animate(
        { opacity: [1, 0.85], filter: ["blur(0px)", "blur(1.5px)"], transform: ["scale(1)", "scale(0.985)"] },
        { duration: 900, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-old(root)" },
      );
    }).catch(() => { /* animação cancelada: o tema já foi trocado */ });
  };
  return (
    <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={toggle}
      title={dark ? "Usar modo claro" : "Usar modo escuro"} aria-label={dark ? "Usar modo claro" : "Usar modo escuro"}>
      <span className="relative h-4 w-4">
        <Sun className={`absolute inset-0 h-4 w-4 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${dark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"}`} />
        <Moon className={`absolute inset-0 h-4 w-4 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${dark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"}`} />
      </span>
    </Button>
  );
}

/** Botão ao lado do modo noturno: recarrega o sistema inteiro (página nova, dados e código mais recentes). */
export function ReloadButton() {
  const [spin, setSpin] = useState(false);
  return (
    <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" title="Recarregar o sistema" aria-label="Recarregar o sistema"
      onClick={() => { setSpin(true); window.location.reload(); }}>
      <RefreshCw className={`h-4 w-4 ${spin ? "animate-spin" : ""}`} />
    </Button>
  );
}
