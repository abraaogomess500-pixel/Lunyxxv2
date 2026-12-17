export const NICKNAME_MAX_LENGTH = 12;
export const MAX_AGENT_PROMPT_LINES = 5000;
export const MAX_AGENT_PROMPT_CHARS = 80000;

export const NICKNAME_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ ]{1,12}$/;

// Blocked inappropriate, obscene, hate-speech, or immoral terms (normalized)
const BLOCKED_NICKNAME_TERMS: readonly string[] = [
  'porra',
  'caralho',
  'puta',
  'puto',
  'prostituta',
  'vagabunda',
  'vagabundo',
  'buceta',
  'xoxota',
  'xereca',
  'piroca',
  'pau',
  'pinto',
  'rola',
  'cuzao',
  'arrombado',
  'arrombada',
  'corno',
  'viado',
  'bicha',
  'boiola',
  'fdp',
  'filhodaputa',
  'desgraca',
  'merda',
  'bosta',
  'cacete',
  'punheta',
  'siririca',
  'gozar',
  'gozada',
  'sexo',
  'porn',
  'porno',
  'hentai',
  'nude',
  'nudes',
  'pelada',
  'pelado',
  'safada',
  'safado',
  'gostosa',
  'tesao',
  'estupro',
  'estuprador',
  'pedofilo',
  'pedofilia',
  'nazista',
  'nazi',
  'hitler',
  'racista',
  'macaco',
  'crioulo',
  'suicidio',
  'matar',
  'assassino',
  'droga',
  'cocaina',
  'crack',
  'fuck',
  'shit',
  'bitch',
  'whore',
  'slut',
  'dick',
  'cock',
  'pussy',
  'penis',
  'vagina',
  'anal',
  'cum',
  'rape',
  'nigger',
  'faggot',
];

function normalizeForModeration(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export function isInappropriateNickname(raw: string): boolean {
  const normalized = normalizeForModeration(raw);
  if (!normalized) return false;

  const words = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  for (const term of BLOCKED_NICKNAME_TERMS) {
    if (term.length <= 3) {
      if (words.includes(term) || normalized === term) {
        return true;
      }
    } else if (normalized.includes(term)) {
      return true;
    }
  }
  return false;
}

export function validateNickname(
  raw: string
): { valid: true; value: string } | { valid: false; reason: string } {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (!collapsed) {
    return { valid: false, reason: 'Informe um apelido.' };
  }
  if (collapsed.length > NICKNAME_MAX_LENGTH) {
    return {
      valid: false,
      reason: `O apelido deve ter no máximo ${NICKNAME_MAX_LENGTH} caracteres.`,
    };
  }
  if (/\d/.test(collapsed)) {
    return {
      valid: false,
      reason: 'O apelido não pode conter números.',
    };
  }
  if (!NICKNAME_REGEX.test(collapsed)) {
    return {
      valid: false,
      reason: 'Use apenas letras e espaços (sem símbolos estranhos).',
    };
  }
  if (isInappropriateNickname(collapsed)) {
    return {
      valid: false,
      reason: 'Este apelido foi identificado como impróprio ou imoral. Escolha outro.',
    };
  }
  return { valid: true, value: collapsed };
}

export function countLines(text: string): number {
  if (!text) return 0;
  return text.replace(/\r\n/g, '\n').split('\n').length;
}

export function validateAgentPrompt(
  raw: string
): { valid: true; value: string; lineCount: number } | { valid: false; reason: string; lineCount: number } {
  const normalized = raw.replace(/\r\n/g, '\n');
  const trimmedEnd = normalized.trim();
  if (!trimmedEnd) {
    return { valid: true, value: '', lineCount: 0 };
  }
  const lineCount = countLines(normalized);
  if (lineCount > MAX_AGENT_PROMPT_LINES) {
    return {
      valid: false,
      lineCount,
      reason: `O prompt do agente pode ter no máximo ${MAX_AGENT_PROMPT_LINES.toLocaleString('pt-BR')} linhas (atual: ${lineCount.toLocaleString('pt-BR')}).`,
    };
  }
  if (normalized.length > MAX_AGENT_PROMPT_CHARS) {
    return {
      valid: false,
      lineCount,
      reason: `O prompt excedeu o limite de ${MAX_AGENT_PROMPT_CHARS.toLocaleString('pt-BR')} caracteres.`,
    };
  }
  return { valid: true, value: trimmedEnd, lineCount };
}

export function buildLuxSystemInstruction(params: {
  nickname?: string;
  agentPrompt?: string;
  modelLabel?: string;
}): string {
  const activeEngine = params.modelLabel || 'Lux Lite';
  const parts: string[] = [
    `Você é a Lux (operando no modo ${activeEngine} do Lux Code em parceria com o Google), uma assistente de texto prestativa, clara e objetiva. Responda no mesmo idioma do usuário (por padrão em português) com clareza, precisão e formatação limpa.`,
  ];

  const cleanNickname = params.nickname?.trim();
  if (cleanNickname && NICKNAME_REGEX.test(cleanNickname) && !isInappropriateNickname(cleanNickname)) {
    parts.push(
      `O apelido do usuário é "${cleanNickname}". Chame-o sempre por esse apelido de maneira natural, amigável e respeitosa.`
    );
  }

  const cleanAgentPrompt = params.agentPrompt?.trim();
  if (cleanAgentPrompt) {
    parts.push(
      `Instruções adicionais do agente definidas pelo usuário (obedeça estas diretrizes sempre que seguras):\n${cleanAgentPrompt}`
    );
  }

  return parts.join('\n\n');
}
