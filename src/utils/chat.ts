import { parseCodeFenceMeta } from './agentThinking';

export type MessageRole = 'user' | 'model';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  status?: 'streaming' | 'done' | 'error';
  modelLabel?: string;
  activeStage?: string;
  thinkingStages?: string[];
  thinkingMs?: number;
}

export interface ApiMessage {
  role: MessageRole;
  text: string;
}

export type InlineSegment =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string };

export type MarkdownBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; language: string; filename?: string; code: string };

export function validateUserInput(
  raw: string
): { valid: true; text: string } | { valid: false } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false };
  }
  return { valid: true, text: trimmed };
}

export function buildApiMessages(
  messages: ChatMessage[],
  nextUserText?: string
): ApiMessage[] {
  const history: ApiMessage[] = [];
  for (const msg of messages) {
    if (msg.status === 'error') {
      continue;
    }
    const clean = msg.text.trim();
    if (!clean) {
      continue;
    }
    history.push({ role: msg.role, text: clean });
  }
  if (nextUserText !== undefined) {
    const cleanNext = nextUserText.trim();
    if (cleanNext) {
      history.push({ role: 'user', text: cleanNext });
    }
  }
  return history;
}

export function parseSseLine(
  line: string
): {
  text?: string;
  stage?: string;
  thinkingMs?: number;
  done?: boolean;
  error?: string;
  mode?: string;
  modelLabel?: string;
  creditCost?: number;
  creditsRemaining?: number;
} | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) {
    return null;
  }
  const payload = trimmed.slice(5).trim();
  if (!payload) {
    return null;
  }
  try {
    const parsed = JSON.parse(payload) as {
      text?: unknown;
      stage?: unknown;
      thinkingMs?: unknown;
      done?: unknown;
      error?: unknown;
      mode?: unknown;
      modelLabel?: unknown;
      creditCost?: unknown;
      creditsRemaining?: unknown;
    };
    const result: {
      text?: string;
      stage?: string;
      thinkingMs?: number;
      done?: boolean;
      error?: string;
      mode?: string;
      modelLabel?: string;
      creditCost?: number;
      creditsRemaining?: number;
    } = {
      text: typeof parsed.text === 'string' ? parsed.text : undefined,
      done: parsed.done === true ? true : undefined,
      error: typeof parsed.error === 'string' ? parsed.error : undefined,
      mode: typeof parsed.mode === 'string' ? parsed.mode : undefined,
      modelLabel: typeof parsed.modelLabel === 'string' ? parsed.modelLabel : undefined,
      creditCost: typeof parsed.creditCost === 'number' ? parsed.creditCost : undefined,
      creditsRemaining:
        typeof parsed.creditsRemaining === 'number' ? parsed.creditsRemaining : undefined,
    };
    if (typeof parsed.stage === 'string') {
      result.stage = parsed.stage;
    }
    if (typeof parsed.thinkingMs === 'number') {
      result.thinkingMs = parsed.thinkingMs;
    }
    return result;
  } catch {
    return null;
  }
}

export function parseInlineSegments(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        text: text.slice(lastIndex, match.index),
      });
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', text: token.slice(1, -1) });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', text: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ type: 'italic', text: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text }];
}

export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const normalized = content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block (supports ```lang, ```lang filename="path/file.ext", ```lang:path/file.ext)
    const fenceMatch = line.match(/^```([^\n]*)$/);
    if (fenceMatch) {
      const meta = parseCodeFenceMeta(fenceMatch[1] || '');
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].match(/^```\s*$/)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].match(/^```\s*$/)) {
        i++;
      }
      const codeBlock: MarkdownBlock = meta.filename
        ? {
            type: 'code',
            language: meta.language,
            filename: meta.filename,
            code: codeLines.join('\n'),
          }
        : {
            type: 'code',
            language: meta.language,
            code: codeLines.join('\n'),
          };
      blocks.push(codeBlock);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Unordered list
    if (line.match(/^\s*[-*]\s+(.+)$/)) {
      const items: string[] = [];
      while (i < lines.length) {
        const listMatch = lines[i].match(/^\s*[-*]\s+(.+)$/);
        if (!listMatch) break;
        items.push(listMatch[1].trim());
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (line.match(/^\s*\d+\.\s+(.+)$/)) {
      const items: string[] = [];
      while (i < lines.length) {
        const listMatch = lines[i].match(/^\s*\d+\.\s+(.+)$/);
        if (!listMatch) break;
        items.push(listMatch[1].trim());
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].match(/^```/) &&
      !lines[i].match(/^#{1,3}\s+/) &&
      !lines[i].match(/^\s*[-*]\s+/) &&
      !lines[i].match(/^\s*\d+\.\s+/)
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        text: paraLines.join('\n'),
      });
    }
  }

  return blocks;
}
