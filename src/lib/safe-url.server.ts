/** Só deixa o servidor buscar endereços públicos (http/https), sem rede interna; segue no máximo 3 redirecionamentos conferindo cada um. */
function privateHost(h: string): boolean {
  const host = h.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^\d+$/.test(host) || /^0x/i.test(host)) return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.includes(":")) return host === "::1" || host === "::" || /^(fc|fd|fe8|fe9|fea|feb)/.test(host) || host.startsWith("::ffff:");
  return false;
}

export function assertPublicUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("Link inválido"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Link inválido");
  if (u.username || u.password || privateHost(u.hostname)) throw new Error("Link não permitido");
  return u;
}

export async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
  let url = assertPublicUrl(raw).toString();
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, { ...init, redirect: "manual" });
    if (res.status < 300 || res.status >= 400) return res;
    const loc = res.headers.get("location");
    if (!loc) return res;
    url = assertPublicUrl(new URL(loc, url).toString()).toString();
  }
  throw new Error("Redirecionamentos demais");
}
