import { useCallback, useEffect, useState } from "react";
import type { MenuBadge } from "@/hooks/use-nav-badges";

/**
 * Preferências do menu guardadas neste navegador: estilo (lateral ou flutuante) e páginas favoritas.
 * "classic" antigo (menu descartado) é lido como lateral.
 */
export type MenuStyle = "modern" | "rail" | "top";
const STYLE_KEY = "menu-style-v3";
const FAV_KEY = (uid: string | undefined) => `menu-favorites:${uid ?? "anon"}`;
const EVENT = "menu-prefs";

const read = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const write = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignora */ }
  window.dispatchEvent(new Event(EVENT));
};

function useStored<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    const sync = () => setValue(read(key, fallback));
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, useCallback((v: T) => write(key, v), [key])];
}

/** Menu superior é o principal para todos (30/11); escolhas antigas (menu-style-v2) não valem mais. */
export const useMenuStyle = (): [MenuStyle, (v: MenuStyle) => void] => {
  const [v, set] = useStored<string>(STYLE_KEY, "top");
  return [v === "modern" || v === "rail" ? v : "top", set as (v: MenuStyle) => void];
};
/** Botão único "Trocar menu": superior → flutuante → lateral → superior. */
export const nextMenuStyle = (s: MenuStyle): MenuStyle => (s === "top" ? "rail" : s === "rail" ? "modern" : "top");

export function useFavorites(uid: string | undefined) {
  const [favs, setFavs] = useStored<string[]>(FAV_KEY(uid), []);
  const toggle = (url: string) => setFavs(favs.includes(url) ? favs.filter((u) => u !== url) : [...favs, url].slice(-8));
  return { favs, toggle, isFav: (url: string) => favs.includes(url) };
}

/** Texto do aviso para o mouse e para o sino. */
export const badgeText = (b: MenuBadge) => b.detail || b.title || (b.tone === "red" ? "Vencidos ou pendentes" : "A vencer");
/** Pior aviso de uma lista (vermelho ganha do laranja). */
export const worstTone = (list: (MenuBadge | undefined)[]) =>
  list.some((b) => b?.tone === "red") ? "red" : list.some((b) => b?.tone === "orange") ? "orange" : null;

export function BadgePill({ b, className = "", small = false }: { b: MenuBadge; className?: string; small?: boolean }) {
  return (
    <span title={badgeText(b)}
      className={`${small ? "min-w-3 rounded-[3px] px-[3px] text-[8px] leading-[12px]" : "min-w-3.5 rounded-[4px] px-1 text-[9px] leading-[14px]"} menu-badge text-center font-semibold tabular-nums ${b.tone === "red" ? "bg-destructive text-destructive-foreground" : "bg-warning text-warning-foreground"} ${className}`}>
      {b.label ?? (b.count > 99 ? "99+" : b.count)}
    </span>
  );
}

/** Abre a busca rápida (Ctrl+K) de qualquer lugar. */
export const openMenuSearch = () => window.dispatchEvent(new Event("open-menu-search"));
