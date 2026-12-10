// IA do HUB pela API do Claude (créditos da Anthropic, chave ANTHROPIC_API_KEY nos segredos do servidor).
// Lê cotações, cupons de abastecimento, currículos e atestados: texto + (opcional) uma imagem ou PDF.
import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_MODEL = "claude-opus-5-5";
/** Limite da API para cada imagem enviada (base64). PDF vai como documento (até 32 MB). */
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** A IA recusou (filtro de segurança) ou não terminou: não repetir automaticamente. */
export class ClaudeRefusalError extends Error {}

/** Falha da API: rate = limite de uso, credit = sem crédito, auth = chave inválida/ausente, other = rede, tempo ou erro do servidor. */
export class ClaudeApiError extends Error {
  constructor(message: string, readonly kind: "rate" | "credit" | "auth" | "other", readonly status?: number) { super(message); }
}

export type ClaudeFile = { bytes: Uint8Array; mime: string };

let client: Anthropic | null = null;
function getClient(): Anthropic {
  const apiKey = process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) throw new ClaudeApiError("IA não configurada: falta a chave ANTHROPIC_API_KEY nos segredos do servidor", "auth");
  client ??= new Anthropic({ apiKey });
  return client;
}

export const hasClaudeKey = () => !!process.env["ANTHROPIC_API_KEY"];

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

function fileBlock(f: ClaudeFile): Anthropic.Beta.BetaContentBlockParam {
  const data = toBase64(f.bytes);
  if (/pdf/i.test(f.mime)) return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  if (f.bytes.length > IMAGE_MAX_BYTES) throw new Error("Imagem maior que 5 MB: reduza a foto e envie de novo");
  const media = /png/i.test(f.mime) ? "image/png" : /webp/i.test(f.mime) ? "image/webp" : /gif/i.test(f.mime) ? "image/gif" : "image/jpeg";
  return { type: "image", source: { type: "base64", media_type: media, data } };
}

/**
 * Uma pergunta ao Claude: o arquivo (foto ou PDF) vai antes do texto. Devolve o texto da resposta.
 * Erros da API viram mensagens em português; recusa vira ClaudeRefusalError.
 */
export async function askClaude(prompt: string, opts: { file?: ClaudeFile | null; maxTokens?: number; timeoutMs?: number; effort?: "low" | "medium" | "high" } = {}): Promise<string> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (opts.file) content.push(fileBlock(opts.file));
  content.push({ type: "text", text: prompt });
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await getClient().beta.messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: opts.maxTokens ?? 16000,
        output_config: { effort: opts.effort ?? "medium" },
        // Se o modelo recusar por engano, a API tenta de novo em outro modelo na mesma chamada.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content }],
      },
      { timeout: opts.timeoutMs ?? 120000 },
    );
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new ClaudeApiError("Limite de uso da IA (Claude), tente de novo em instantes", "rate", 429);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ClaudeApiError("Chave da IA (ANTHROPIC_API_KEY) inválida ou sem permissão", "auth", e.status);
    if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) throw new ClaudeApiError("Sem crédito na API do Claude", "credit", 400);
    if (e instanceof Anthropic.APIError) throw new ClaudeApiError(`IA (${e.status ?? "sem resposta"}): ${e.message.slice(0, 200)}`, "other", e.status);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new ClaudeRefusalError("A IA recusou a leitura deste arquivo");
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  if (res.stop_reason === "max_tokens" && !text.trim()) throw new ClaudeRefusalError("A leitura da IA foi interrompida; conferir antes de repetir");
  return text;
}
