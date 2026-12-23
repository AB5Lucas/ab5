/**
 * Devolve a vez ao navegador no meio de uma conta longa (para pintar a tela e atender cliques) e volta logo em seguida.
 * Usado pelos cálculos em pedaços de ~12 ms (Financeiro, Resultados, orçado da frota). Antes era setTimeout(0), que o
 * navegador segura por pelo menos 4 ms a cada volta depois de algumas seguidas: a conta levava ~25% mais tempo parada
 * à toa. Mensagem por MessageChannel volta sem essa espera (é o que o próprio React usa para fatiar o trabalho).
 */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") { setTimeout(resolve, 0); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); ch.port2.close(); resolve(); };
    ch.port2.postMessage(0);
  });
}
