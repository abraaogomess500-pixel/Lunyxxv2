import { CreateMLCEngine, type MLCEngineInterface, type InitProgressReport } from '@mlc-ai/web-llm';
import type { ApiMessage } from './chat';

export const DEFAULT_WEB_LLM_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

let engineInstance: MLCEngineInterface | null = null;
let currentLoadedModel = '';
let initProgressText = '';

export interface WebGpuSupport {
  supported: boolean;
  hasF16: boolean;
}

export async function detectWebGpuCapabilities(): Promise<WebGpuSupport> {
  if (typeof navigator === 'undefined') {
    return { supported: false, hasF16: false };
  }
  const gpu = (navigator as unknown as {
    gpu?: {
      requestAdapter?: () => Promise<{ features?: { has?: (feat: string) => boolean } } | null>;
    };
  }).gpu;

  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return { supported: false, hasF16: false };
  }

  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return { supported: false, hasF16: false };
    }
    const hasF16 = Boolean(adapter.features?.has?.('shader-f16'));
    return { supported: true, hasF16 };
  } catch {
    return { supported: false, hasF16: false };
  }
}

export function getWebLlmStatus(): {
  loaded: boolean;
  model: string;
  progressText: string;
} {
  return {
    loaded: Boolean(engineInstance && currentLoadedModel),
    model: currentLoadedModel || DEFAULT_WEB_LLM_MODEL,
    progressText: initProgressText,
  };
}

export async function initWebLlmEngine(
  modelId: string = DEFAULT_WEB_LLM_MODEL,
  onProgress?: (progress: { text: string; progress: number }) => void
): Promise<MLCEngineInterface> {
  if (engineInstance && currentLoadedModel === modelId) {
    return engineInstance;
  }

  initProgressText = 'Iniciando motor WebGPU OpenManus...';
  onProgress?.({ text: initProgressText, progress: 0 });

  const engine = await CreateMLCEngine(modelId, {
    initProgressCallback: (report: InitProgressReport) => {
      initProgressText = report.text;
      onProgress?.({
        text: report.text,
        progress: typeof report.progress === 'number' ? report.progress : 0,
      });
    },
  });

  engineInstance = engine;
  currentLoadedModel = modelId;
  initProgressText = 'Modelo OpenManus Off-line pronto!';
  onProgress?.({ text: initProgressText, progress: 1 });
  return engine;
}

export async function streamWebLlmChat(params: {
  model?: string;
  messages: ApiMessage[];
  systemInstruction?: string;
  signal?: AbortSignal;
  onProgress?: (progress: { text: string; progress: number }) => void;
  onDelta: (delta: string) => void;
}): Promise<string> {
  const modelId = params.model || currentLoadedModel || DEFAULT_WEB_LLM_MODEL;
  const engine = await initWebLlmEngine(modelId, params.onProgress);

  const mlcMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  const cleanSys = params.systemInstruction?.trim();
  if (cleanSys) {
    mlcMessages.push({ role: 'system', content: cleanSys });
  }

  for (const m of params.messages) {
    const clean = m.text.trim();
    if (!clean) continue;
    mlcMessages.push({
      role: m.role === 'model' ? 'assistant' : 'user',
      content: clean,
    });
  }

  const completion = await engine.chat.completions.create({
    messages: mlcMessages,
    temperature: 0.7,
    stream: true,
  });

  let accumulated = '';
  for await (const chunk of completion) {
    if (params.signal?.aborted) {
      break;
    }
    const delta = chunk.choices[0]?.delta?.content ?? '';
    if (delta) {
      accumulated += delta;
      params.onDelta(delta);
    }
  }

  return accumulated;
}
