/**
 * Carimbo de tempo RFC 3161 sem dependências: monta o TimeStampReq (DER) para um SHA-256 e lê o essencial da resposta.
 * O token guardado (base64) pode ser conferido por perícia com `openssl ts -verify`.
 */

/** Serviços gratuitos de carimbo de tempo, tentados em ordem. */
export const FREE_TSAS = ["https://freetsa.org/tsr", "http://timestamp.digicert.com", "http://timestamp.sectigo.com"];

const SHA256_ALG = [0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00];

export const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));

/** TimeStampReq { version 1, messageImprint (sha256), nonce, certReq TRUE }. */
export function buildTsReq(sha256Hex: string, nonce: Uint8Array): Uint8Array {
  const hash = hexToBytes(sha256Hex);
  if (hash.length !== 32) throw new Error("SHA-256 inválido");
  if (nonce.length !== 8) throw new Error("nonce de 8 bytes");
  const n = Uint8Array.from(nonce); n[0] = (n[0]! & 0x7f) | 0x01; // inteiro positivo, sem zero à esquerda
  const imprint = [0x30, SHA256_ALG.length + 34, ...SHA256_ALG, 0x04, 0x20, ...hash];
  const body = [0x02, 0x01, 0x01, ...imprint, 0x02, 0x08, ...n, 0x01, 0x01, 0xff];
  return Uint8Array.from([0x30, body.length, ...body]);
}

function readLen(b: Uint8Array, i: number): [len: number, next: number] {
  const f = b[i]!;
  if (f < 0x80) return [f, i + 1];
  const k = f & 0x7f; let len = 0;
  for (let j = 0; j < k; j++) len = len * 256 + b[i + 1 + j]!;
  return [len, i + 1 + k];
}

/** Status do PKIStatusInfo (0 = concedido, 1 = concedido com modificações); genTime do TSTInfo; hash presente no token. */
export function parseTsResp(b: Uint8Array, sha256Hex: string): { status: number; genTime: string | null; hashMatches: boolean } {
  if (b[0] !== 0x30) throw new Error("Resposta de carimbo inválida");
  const [, i1] = readLen(b, 1);              // TimeStampResp
  if (b[i1] !== 0x30) throw new Error("Resposta de carimbo inválida");
  const [, i2] = readLen(b, i1 + 1);         // PKIStatusInfo
  if (b[i2] !== 0x02) throw new Error("Resposta de carimbo inválida");
  const [sl, i3] = readLen(b, i2 + 1);
  let status = 0; for (let j = 0; j < sl; j++) status = status * 256 + b[i3 + j]!;
  let genTime: string | null = null;
  for (let i = 0; i < b.length - 16; i++) {
    if (b[i] === 0x18 && b[i + 1]! >= 15 && b[i + 1]! <= 23) {
      const s = String.fromCharCode(...b.subarray(i + 2, i + 2 + b[i + 1]!));
      const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/);
      if (m) { genTime = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`; break; }
    }
  }
  const h = hexToBytes(sha256Hex);
  let hashMatches = false;
  outer: for (let i = 0; i <= b.length - h.length; i++) { for (let j = 0; j < h.length; j++) if (b[i + j] !== h[j]) continue outer; hashMatches = true; break; }
  return { status, genTime, hashMatches };
}

export const bytesToB64 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
export const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export type TsaStamp = { url: string; token_b64: string; gen_time: string | null; requested_at: string };

/** Pede o carimbo aos serviços gratuitos; devolve null se nenhum responder (o registro segue válido com a hora do servidor). */
export async function requestTimestamp(sha256Hex: string, fetcher: typeof fetch = fetch): Promise<TsaStamp | null> {
  const nonce = crypto.getRandomValues(new Uint8Array(8));
  const req = buildTsReq(sha256Hex, nonce);
  for (const url of FREE_TSAS) {
    try {
      const r = await fetcher(url, { method: "POST", headers: { "Content-Type": "application/timestamp-query" }, body: req as BodyInit, signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      const p = parseTsResp(bytes, sha256Hex);
      if (p.status > 1 || !p.hashMatches) continue;
      return { url, token_b64: bytesToB64(bytes), gen_time: p.genTime, requested_at: new Date().toISOString() };
    } catch { /* tenta o próximo */ }
  }
  return null;
}
