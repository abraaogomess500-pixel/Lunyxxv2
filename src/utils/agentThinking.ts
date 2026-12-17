export interface GeneratedFileItem {
  filename: string;
  language: string;
  content: string;
}

export interface PromptCapabilities {
  urls: string[];
  wantsFilesOrFolders: boolean;
  wantsAnalysisOrMethods: boolean;
}

const URL_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;

const FILE_FOLDER_INTENT_RE =
  /\b(arquivo|arquivos|file|files|pasta|pastas|folder|folders|diret[óo]rio|projeto|script|c[óo]digo|codigo|html|css|tsx?|jsx?|python|py|json|markdown|md|baixar|download|entregar|modmenu|sistema|site|app|aplicativo|componente|gerar|criar)\b/i;

const ANALYSIS_METHOD_INTENT_RE =
  /\b(analis|estrutur|m[ée]todo|metodologia|arquitet|explic|como|por\s+que|otimiz|refator|compar|resum|pesquis|ler|leia|conte[úu]do|p[áa]gina|site|link|url|endere[çc]o|mem[óo]ria|lembr)\b/i;

export function formatThinkingDuration(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = Math.max(0.1, safeMs / 1000);

  if (totalSeconds < 60) {
    const formatted =
      totalSeconds < 10 ? totalSeconds.toFixed(1) : String(Math.round(totalSeconds));
    return `Pensou por ${formatted} seg`;
  }

  const wholeSeconds = Math.round(totalSeconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const seconds = wholeSeconds % 60;
  if (seconds === 0) {
    return `Pensou por ${minutes} min`;
  }
  return `Pensou por ${minutes} min ${seconds} seg`;
}

export function detectPromptCapabilities(prompt: string): PromptCapabilities {
  const clean = prompt.trim();
  const rawUrls = clean.match(URL_REGEX) ?? [];
  const urls = Array.from(
    new Set(
      rawUrls.map((u) => u.replace(/[.,;!?]+$/, '')).filter((u) => u.length <= 500)
    )
  ).slice(0, 3);

  return {
    urls,
    wantsFilesOrFolders: FILE_FOLDER_INTENT_RE.test(clean),
    wantsAnalysisOrMethods: ANALYSIS_METHOD_INTENT_RE.test(clean),
  };
}

export function extractUrlsFromText(text: string): string[] {
  return detectPromptCapabilities(text).urls;
}

export function parseCodeFenceMeta(rawInfo: string): {
  language: string;
  filename?: string;
} {
  const trimmed = rawInfo.trim();
  if (!trimmed) {
    return { language: '' };
  }

  // Matches: ts filename="src/app.ts" OR python path='app/main.py' OR html file=index.html
  const attrMatch = trimmed.match(
    /^([a-zA-Z0-9_+-]*)\s+(?:filename|file|path)=["']?([^"'\s]+)["']?/i
  );
  if (attrMatch) {
    return {
      language: attrMatch[1] || '',
      filename: sanitizeArtifactFilename(attrMatch[2]),
    };
  }

  // Matches: ts:src/app.ts or html:index.html
  const colonMatch = trimmed.match(/^([a-zA-Z0-9_+-]+):([^\s]+)$/);
  if (colonMatch) {
    return {
      language: colonMatch[1] || '',
      filename: sanitizeArtifactFilename(colonMatch[2]),
    };
  }

  // Matches: ts // src/app.ts or python # main.py
  const commentMatch = trimmed.match(
    /^([a-zA-Z0-9_+-]+)\s+(?:\/\/|#)\s*([^\s]+\.[a-zA-Z0-9]{1,10})$/
  );
  if (commentMatch) {
    return {
      language: commentMatch[1] || '',
      filename: sanitizeArtifactFilename(commentMatch[2]),
    };
  }

  const firstWord = trimmed.split(/\s+/)[0] || '';
  return { language: firstWord };
}

export function sanitizeArtifactFilename(raw: string): string | undefined {
  const cleaned = raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/^(\.\/)+/, '')
    .replace(/\\/g, '/');

  if (!cleaned || cleaned.includes('..') || cleaned.startsWith('/')) {
    return undefined;
  }

  const valid = /^[a-zA-Z0-9._\-/]{1,120}$/.test(cleaned);
  return valid ? cleaned : undefined;
}

export function inferExtensionForLanguage(lang: string): string {
  const clean = lang.trim().toLowerCase();
  const map: Record<string, string> = {
    ts: 'ts',
    typescript: 'ts',
    tsx: 'tsx',
    js: 'js',
    javascript: 'js',
    jsx: 'jsx',
    py: 'py',
    python: 'py',
    html: 'html',
    css: 'css',
    json: 'json',
    md: 'md',
    markdown: 'md',
    sql: 'sql',
    sh: 'sh',
    bash: 'sh',
    cpp: 'cpp',
    'c++': 'cpp',
    c: 'c',
    cs: 'cs',
    java: 'java',
    kt: 'kt',
    go: 'go',
    rs: 'rs',
    php: 'php',
    xml: 'xml',
    yaml: 'yml',
    yml: 'yml',
    txt: 'txt',
  };
  return map[clean] || 'txt';
}

export const MAX_MEMORY_SUMMARY_CHARS = 12000;

export function extractMemoryEntry(userText: string, modelText: string): string {
  const cleanUser = userText.replace(/\s+/g, ' ').trim();
  if (!cleanUser) return '';

  const userSnippet = cleanUser.slice(0, 180);
  const fileMatches = Array.from(
    modelText.matchAll(/```[^\n]*(?:filename|file|path)=["']?([^"'\s\n]+)["']?/gi)
  )
    .map((m) => m[1])
    .slice(0, 3);

  const compactModel = modelText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  const parts = [`Usuário pediu: ${userSnippet}`];
  if (fileMatches.length > 0) {
    parts.push(`Arquivos entregues: ${fileMatches.join(', ')}`);
  } else if (compactModel) {
    parts.push(`Resumo: ${compactModel}`);
  }

  return parts.join(' | ').slice(0, 360);
}

export function appendMemorySummary(
  currentSummary: string,
  userText: string,
  modelText: string
): string {
  const entry = extractMemoryEntry(userText, modelText);
  if (!entry) return currentSummary.slice(0, MAX_MEMORY_SUMMARY_CHARS);

  const lines = currentSummary
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines[lines.length - 1] === entry) {
    return lines.join('\n').slice(0, MAX_MEMORY_SUMMARY_CHARS);
  }

  lines.push(entry);
  while (lines.join('\n').length > MAX_MEMORY_SUMMARY_CHARS && lines.length > 1) {
    lines.shift();
  }

  return lines.join('\n').slice(0, MAX_MEMORY_SUMMARY_CHARS);
}

export function buildCrossChatMemoryContext(params: {
  memorySummary?: string;
  sessions?: Array<{ id: string; title: string }>;
  activeChatId: string;
}): string {
  const blocks: string[] = [];
  const cleanMemory = params.memorySummary?.trim();
  if (cleanMemory) {
    blocks.push(
      `Memória persistente de conversas anteriores do usuário:\n${cleanMemory.slice(
        -5000
      )}`
    );
  }

  const otherTitles = (params.sessions ?? [])
    .filter((s) => s.id !== params.activeChatId && s.title.trim())
    .slice(0, 12)
    .map((s) => `- ${s.title.trim()}`);

  if (otherTitles.length > 0) {
    blocks.push(`Tópicos salvos no histórico de conversas:\n${otherTitles.join('\n')}`);
  }

  return blocks.join('\n\n').slice(0, 6000);
}
