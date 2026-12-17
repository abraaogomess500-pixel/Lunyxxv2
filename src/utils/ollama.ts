import type { ApiMessage } from './chat';

export const DEFAULT_OLLAMA_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

export function normalizeOllamaModel(raw: string): string {
  const clean = raw.trim().slice(0, 80);
  if (!clean || /^llama3(\.2)?$/i.test(clean)) {
    return DEFAULT_OLLAMA_MODEL;
  }
  return clean;
}

export async function streamOllamaChat(params: {
  model?: string;
  messages: ApiMessage[];
  systemInstruction: string;
  signal: AbortSignal;
  onProgress?: (progress: { text: string; progress: number }) => void;
  onDelta: (delta: string) => void;
}): Promise<string> {
  try {
    const { streamWebLlmChat } = await import('./webLlmEngine');
    const resolvedModel = normalizeOllamaModel(params.model || '');
    return await streamWebLlmChat({
      model: resolvedModel,
      messages: params.messages,
      systemInstruction: params.systemInstruction,
      signal: params.signal,
      onProgress: params.onProgress,
      onDelta: params.onDelta,
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Erro ao rodar Ollama OpenSource no navegador.';
    throw new Error(msg);
  }
}
