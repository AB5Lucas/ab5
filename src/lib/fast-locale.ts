/**
 * Formatação pt-BR rápida no sistema inteiro: número.toLocaleString(idioma, opções) e data.toLocale…String(idioma, opções)
 * criam um Intl novo a cada chamada (~30 a 60 µs; milhares por tela = centenas de ms travando o clique e a animação).
 * Aqui o formatador é criado uma vez por idioma + opções e reaproveitado. O texto é exatamente o mesmo; qualquer uso
 * fora do comum (sem opções, lista de idiomas, só hora em toLocaleDateString…) segue pelo caminho original.
 */
const num = new Map<string, Intl.NumberFormat>();
const dat = new Map<string, Intl.DateTimeFormat>();
const MAX = 500;
const DATE = ["weekday", "year", "month", "day"], TIME = ["hour", "minute", "second", "dayPeriod", "fractionalSecondDigits"];
const FLAG = Symbol.for("ab5.fastLocale");

export function installFastLocale() {
  const g = globalThis as any;
  if (g[FLAG]) return;
  g[FLAG] = true;
  const n0 = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (this: number, loc?: any, o?: any) {
    if (typeof loc !== "string" || (o != null && typeof o !== "object")) return n0.call(this, loc, o);
    const k = o ? `${loc}|${JSON.stringify(o)}` : loc;
    let f = num.get(k);
    if (!f) { f = new Intl.NumberFormat(loc, o ?? undefined); if (num.size < MAX) num.set(k, f); }
    return f.format(this.valueOf());
  };
  // As partes pedidas precisam conter algo do tipo do método; senão o original completa com o padrão dele.
  const wrap = (name: "toLocaleString" | "toLocaleDateString" | "toLocaleTimeString", need: string[]) => {
    const orig = Date.prototype[name] as (l?: any, o?: any) => string;
    Date.prototype[name] = function (this: Date, loc?: any, o?: any) {
      if (typeof loc !== "string" || !o || typeof o !== "object" || !need.some((x) => o[x] !== undefined) || Number.isNaN(this.getTime())) return orig.call(this, loc, o);
      const k = `${loc}|${JSON.stringify(o)}`;
      let f = dat.get(k);
      if (!f) { f = new Intl.DateTimeFormat(loc, o); if (dat.size < MAX) dat.set(k, f); }
      return f.format(this);
    } as any;
  };
  wrap("toLocaleString", [...DATE, ...TIME]);
  wrap("toLocaleDateString", DATE);
  wrap("toLocaleTimeString", TIME);
}
installFastLocale();
