import { detectPromptCapabilities } from './agentThinking';
import type { ApiMessage } from './chat';
import { classifyProjectComplexity } from './modelRouter';

export type OpenManusTier = 'openmanus-lite' | 'openmanus-code';

export interface OpenManusModelSelection {
  tier: OpenManusTier;
  modelLabel: 'OpenManus Lite · Off-line' | 'OpenManus Code · Off-line';
  webGpuModelId: string;
  wasmModelId: string;
}

export function selectOpenManusModel(
  latestMessage: string,
  hasF16: boolean = true
): OpenManusModelSelection {
  const complexity = classifyProjectComplexity(latestMessage);
  const caps = detectPromptCapabilities(latestMessage);
  const useCodeTier = complexity === 'lunyx-2.0' || caps.wantsFilesOrFolders;
  const quantSuffix = hasF16 ? 'q4f16_1-MLC' : 'q4f32_1-MLC';

  if (useCodeTier) {
    return {
      tier: 'openmanus-code',
      modelLabel: 'OpenManus Code · Off-line',
      webGpuModelId: `Qwen2.5-Coder-1.5B-Instruct-${quantSuffix}`,
      wasmModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    };
  }

  return {
    tier: 'openmanus-lite',
    modelLabel: 'OpenManus Lite · Off-line',
    webGpuModelId: `Qwen2.5-0.5B-Instruct-${quantSuffix}`,
    wasmModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
  };
}

export function buildOpenManusSystemPrompt(params: {
  modelLabel: string;
  nickname?: string;
  agentPrompt?: string;
  memoryContext?: string;
  webPagesContext?: string;
}): string {
  const parts: string[] = [
    `Você é a Lux operando com a arquitetura OpenManus (${params.modelLabel}, inspirada em FoundationAgents/OpenManus — 100% Off-line e sem Chave API).`,
    `Fluxo cognitivo OpenManus (Planning -> ToolCall -> ReAct -> Memória):
1. Analise o objetivo real do usuário com precisão antes de escrever.
2. Quando o usuário pedir criação de código, scripts, projetos ou arquivos: organize a árvore de pastas de forma clara, explique brevemente os métodos adotados e entregue cada arquivo em blocos no formato exato \`\`\`linguagem filename="caminho/arquivo.ext"\`\`\` para download direto no chat.
3. Responda sempre em português claro, direto, útil e bem formatado (a menos que o usuário peça outro idioma).`,
  ];

  const cleanNick = params.nickname?.trim();
  if (cleanNick && /^[A-Za-zÀ-ÖØ-öø-ÿ ]{1,12}$/.test(cleanNick)) {
    parts.push(`O apelido do usuário é "${cleanNick}". Chame-o sempre por esse apelido de forma amigável.`);
  }

  const cleanMemory = params.memoryContext?.trim();
  if (cleanMemory) {
    parts.push(`Memória persistente de conversas anteriores:\n${cleanMemory.slice(0, 4000)}`);
  }

  const cleanPages = params.webPagesContext?.trim();
  if (cleanPages) {
    parts.push(`Conteúdo real lido das páginas da web:\n${cleanPages.slice(0, 3500)}`);
  }

  const cleanAgentPrompt = params.agentPrompt?.trim();
  if (cleanAgentPrompt) {
    parts.push(`Diretrizes adicionais do usuário:\n${cleanAgentPrompt.slice(0, 4000)}`);
  }

  return parts.join('\n\n');
}

export async function runOpenManusOfflineChat(params: {
  messages: ApiMessage[];
  latestMessage: string;
  nickname?: string;
  agentPrompt?: string;
  memoryContext?: string;
  idToken?: string;
  signal: AbortSignal;
  onStage: (stage: string) => void;
  onModelLabel: (label: string) => void;
  onDelta: (delta: string) => void;
}): Promise<{ text: string; modelLabel: string; thinkingMs: number }> {
  const startMs = Date.now();

  params.onStage('Pensando..');
  params.onStage('Ver objetivo do Usuário..');
  params.onStage('Analisando..');

  const caps = detectPromptCapabilities(params.latestMessage);
  if (params.memoryContext?.trim()) {
    params.onStage('Adicionando a Memória..');
  }

  // ToolCallAgent: Keyless Web Page Reader via /api/read-url when URLs are present
  let webPagesContext = '';
  if (caps.urls.length > 0 && params.idToken) {
    params.onStage('Obtendo endereço..');
    params.onStage('Lendo página..');
    const chunks: string[] = [];

    for (const url of caps.urls) {
      if (params.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      try {
        const res = await fetch('/api/read-url', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.idToken}`,
          },
          body: JSON.stringify({ url }),
          signal: params.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            url?: string;
            title?: string;
            content?: string;
          };
          if (data.ok && data.content) {
            params.onStage('Lendo conteúdo..');
            chunks.push(`URL: ${data.url}\nTítulo: ${data.title || ''}\nConteúdo: ${data.content}`);
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') throw err;
      }
    }
    webPagesContext = chunks.join('\n\n---\n\n');
  }

  if (caps.wantsFilesOrFolders) {
    params.onStage('Organizar pasta..');
    params.onStage('Utilizando Métodos..');
    params.onStage('Criando arquivo..');
  } else {
    params.onStage('Utilizando Métodos..');
  }

  const { detectWebGpuCapabilities, streamWebLlmChat } = await import('./webLlmEngine');
  const gpuSupport = await detectWebGpuCapabilities();
  const selection = selectOpenManusModel(params.latestMessage, gpuSupport.hasF16);
  params.onModelLabel(selection.modelLabel);

  const systemInstruction = buildOpenManusSystemPrompt({
    modelLabel: selection.modelLabel,
    nickname: params.nickname,
    agentPrompt: params.agentPrompt,
    memoryContext: params.memoryContext,
    webPagesContext,
  });

  let accumulated = '';
  let wroteFirstDelta = false;

  const handleDelta = (delta: string) => {
    if (!wroteFirstDelta) {
      wroteFirstDelta = true;
      params.onStage('Escrevendo..');
    }
    accumulated += delta;
    params.onDelta(delta);
  };

  let usedBackend = false;

  if (gpuSupport.supported) {
    try {
      await streamWebLlmChat({
        model: selection.webGpuModelId,
        messages: params.messages,
        systemInstruction,
        signal: params.signal,
        onProgress: (p) => {
          if (p.text) {
            params.onStage('Lendo conteúdo..');
          }
        },
        onDelta: handleDelta,
      });
      usedBackend = true;
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') throw err;
      // Fallback transparently to universal WASM offline engine when WebGPU fails on device
    }
  }

  if (!usedBackend) {
    const { streamWasmChat } = await import('./transformersWasmEngine');
    await streamWasmChat({
      modelId: selection.wasmModelId,
      messages: params.messages,
      systemInstruction,
      signal: params.signal,
      onProgress: (p) => {
        if (p.text) {
          params.onStage('Lendo conteúdo..');
        }
      },
      onDelta: handleDelta,
    });
  }

  if (/```[^\n]*(?:filename|file|path)=|```[a-zA-Z0-9_+-]+:[^\s]+/i.test(accumulated)) {
    params.onStage('Criar arquivo e entregar ao usuário no chat..');
  }
  params.onStage('Adicionando a Memória..');

  return {
    text: accumulated,
    modelLabel: selection.modelLabel,
    thinkingMs: Math.max(300, Date.now() - startMs),
  };
}
