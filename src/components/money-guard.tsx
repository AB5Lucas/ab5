import { useLayoutEffect } from "react";
import { useCurrentUser } from "@/hooks/use-auth";

/**
 * Dashboards com valores (03/12): todos veem os gráficos, mas só coordenador (e admin) veem os valores em R$.
 * Para os demais, enquanto a página está aberta, todo texto com R$ (ou "12 mil", "1,2 mi" dos eixos) tem os
 * dígitos trocados por zeros e fica borrado — inclusive em dicas, diálogos e rótulos dos gráficos (SVG).
 * Um único ponto cobre todos os quadros, sem precisar mexer em cada formatador.
 */
const MONEY = /R\$\s*-?\s*\d|\d\s?(mil|mi)\b/;
const NUM_IN_MONEY = /(R\$\s*-?\s*)([\d.,]+)|([\d.,]+)(\s?(?:mil|mi)\b)/g;
const zeros = (s: string) => s.replace(/\d/g, "0");
const maskText = (s: string) => s.replace(NUM_IN_MONEY, (_m, pre, n, n2, suf) => (pre !== undefined ? pre + zeros(n) : zeros(n2) + suf));
/** Textos trocados e o original de cada um, para devolver ao sair do dashboard (cabeçalho e menu continuam na tela). */
const masked = new Map<Text, { from: string; to: string }>();
const ATTRS = ["title", "aria-label"] as const;

function maskTextNode(t: Text) {
  const v = t.nodeValue ?? "";
  const p = t.parentElement;
  if (!p || p.closest("input, textarea, [contenteditable=true]")) return;
  // "R$ " e o número podem vir em nós separados: olha o texto do elemento quando é curto.
  const ctx = (p.textContent ?? "").length <= 160 ? p.textContent ?? "" : v;
  if (!MONEY.test(v) && !(MONEY.test(ctx) && /\d/.test(v))) return;
  const next = MONEY.test(v) ? maskText(v) : zeros(v);
  if (next !== v) { masked.set(t, { from: v, to: next }); t.nodeValue = next; }
  if (!p.hasAttribute("data-money")) p.setAttribute("data-money", "");
}

function maskEl(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && MONEY.test(v)) { const next = maskText(v); if (next !== v) el.setAttribute(a, next); }
  }
}

function scan(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { maskTextNode(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  maskEl(el);
  el.querySelectorAll("[title], [aria-label]").forEach(maskEl);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) maskTextNode(n as Text);
}

function unmask() {
  for (const [t, { from, to }] of masked) if (t.isConnected && t.nodeValue === to) t.nodeValue = from;
  masked.clear();
}

let mounted = 0;

/** Coloque uma vez no dashboard. Não faz nada para quem pode ver os valores (`allow` = exceção daquela página). */
export function MoneyGuard({ allow = false }: { allow?: boolean }) {
  const { canSeeValues, loading } = useCurrentUser();
  const hide = !loading && !canSeeValues && !allow;
  // Layout effect, não effect: ao trocar de página o observador precisa parar no mesmo passo em que a página nova entra na tela.
  // Com useEffect ele parava depois, zerava os R$ da página nova (ex.: SC aberta a partir de um dashboard) e nada os trazia de volta.
  useLayoutEffect(() => {
    if (!hide) return;
    mounted++;
    const html = document.documentElement;
    html.setAttribute("data-hide-money", "");
    scan(document.body);
    const obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") scan(m.target);
        else if (m.type === "attributes") maskEl(m.target as Element);
        else m.addedNodes.forEach(scan);
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    return () => {
      obs.disconnect();
      if (--mounted === 0) { html.removeAttribute("data-hide-money"); unmask(); }
    };
  }, [hide]);
  return null;
}
