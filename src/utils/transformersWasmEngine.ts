import {
  env,
  pipeline,
  TextStreamer,
  type TextGenerationPipeline,
} from '@huggingface/transformers';
import type { ApiMessage } from './chat';

export const WASM_PRIMARY_MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';
export const WASM_LIGHTWEIGHT_FALLBACK_MODEL = 'HuggingFaceTB/SmolLM2-360M-Instruct';

let cachedPipeline: TextGenerationPipeline | null = null;
let cachedModelId = '';

export async function initWasmTextPipeline(
  modelId: string = WASM_PRIMARY_MODEL,
  onProgress?: (progress: { text: string; progress: number }) => void
): Promise<TextGenerationPipeline> {
  if (cachedPipeline && cachedModelId === modelId) {
    return cachedPipeline;
  }

  env.useBrowserCache = true;
  env.allowLocalModels = false;

  onProgress?.({
    text: `Carregando modelo Off-line (${modelId.split('/').pop()})...`,
    progress: 0.05,
  });

  const pipe = await pipeline('text-generation', modelId, {
    dtype: 'q4',
    device: 'wasm',
    progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
      const pct = typeof info.progress === 'number' ? Math.round(info.progress) : undefined;
      const label =
        pct !== undefined
          ? `Baixando/Carregando pesos Off-line (${pct}%)...`
          : 'Preparando motor WASM Off-line...';
      onProgress?.({
        text: label,
        progress: pct !== undefined ? Math.min(0.99, pct / 100) : 0.25,
      });
    },
  });

  cachedPipeline = pipe as TextGenerationPipeline;
  cachedModelId = modelId;
  onProgress?.({ text: 'Modelo Off-line pronto no dispositivo!', progress: 1 });
  return cachedPipeline;
}

export async function streamWasmChat(params: {
  modelId?: string;
  messages: ApiMessage[];
  systemInstruction?: string;
  signal?: AbortSignal;
  onProgress?: (progress: { text: string; progress: number }) => void;
  onDelta: (delta: string) => void;
}): Promise<string> {
  const candidates = Array.from(
    new Set([
      params.modelId || WASM_PRIMARY_MODEL,
      WASM_LIGHTWEIGHT_FALLBACK_MODEL,
    ])
  );

  let generator: TextGenerationPipeline | null = null;
  let lastErr: unknown;

  for (const candidate of candidates) {
    if (params.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      generator = await initWasmTextPipeline(candidate, params.onProgress);
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!generator) {
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Não foi possível inicializar o modelo Off-line no navegador.');
  }

  const chatMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  const cleanSys = params.systemInstruction?.trim();
  if (cleanSys) {
    chatMessages.push({ role: 'system', content: cleanSys });
  }

  // Keep recent context compact for fast CPU/WASM responsiveness
  for (const m of params.messages.slice(-8)) {
    const clean = m.text.trim();
    if (!clean) continue;
    chatMessages.push({
      role: m.role === 'model' ? 'assistant' : 'user',
      content: clean.slice(0, 3500),
    });
  }

  let accumulated = '';
  const streamer = new TextStreamer(generator.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (chunk: string) => {
      if (params.signal?.aborted || !chunk) return;
      accumulated += chunk;
      params.onDelta(chunk);
    },
  });

  const result = await generator(chatMessages, {
    max_new_tokens: 768,
    temperature: 0.65,
    do_sample: true,
    streamer,
  });

  if (!accumulated && Array.isArray(result) && result.length > 0) {
    const first = result[0] as { generated_text?: unknown };
    if (Array.isArray(first.generated_text)) {
      const lastMsg = first.generated_text[first.generated_text.length - 1] as {
        content?: unknown;
      };
      if (typeof lastMsg?.content === 'string') {
        accumulated = lastMsg.content;
        params.onDelta(accumulated);
      }
    } else if (typeof first.generated_text === 'string') {
      accumulated = first.generated_text;
      params.onDelta(accumulated);
    }
  }

  return accumulated.trim();
}
