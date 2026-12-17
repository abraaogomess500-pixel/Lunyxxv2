import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiMessages,
  parseInlineSegments,
  parseMarkdownBlocks,
  parseSseLine,
  validateUserInput,
} from './chat';

test('validateUserInput rejects empty or whitespace-only text and trims valid input', () => {
  assert.deepEqual(validateUserInput(''), { valid: false });
  assert.deepEqual(validateUserInput('   \n\t  '), { valid: false });
  assert.deepEqual(validateUserInput('  Olá mundo  '), {
    valid: true,
    text: 'Olá mundo',
  });
});

test('buildApiMessages excludes errored or empty placeholder messages and appends nextUserText', () => {
  const messages = [
    { id: '1', role: 'user' as const, text: 'Oi', status: 'done' as const },
    { id: '2', role: 'model' as const, text: 'Olá! Como posso ajudar?', status: 'done' as const },
    { id: '3', role: 'user' as const, text: 'Falhou', status: 'error' as const },
    { id: '4', role: 'model' as const, text: '   ', status: 'streaming' as const },
  ];

  const payload = buildApiMessages(messages, '  Segunda pergunta  ');
  assert.deepEqual(payload, [
    { role: 'user', text: 'Oi' },
    { role: 'model', text: 'Olá! Como posso ajudar?' },
    { role: 'user', text: 'Segunda pergunta' },
  ]);
});

test('parseSseLine parses valid SSE data lines and ignores non-data or invalid JSON lines', () => {
  assert.equal(parseSseLine(''), null);
  assert.equal(parseSseLine(': ping'), null);
  assert.equal(parseSseLine('data: not-json'), null);
  assert.deepEqual(parseSseLine('data: {"text":"Olá"}'), {
    text: 'Olá',
    done: undefined,
    error: undefined,
    mode: undefined,
    modelLabel: undefined,
    creditCost: undefined,
    creditsRemaining: undefined,
  });
  assert.deepEqual(
    parseSseLine('data: {"done":true,"mode":"lunyx-2.0","modelLabel":"Lunyx 2.0","creditCost":10,"creditsRemaining":1290,"thinkingMs":2400}'),
    {
      text: undefined,
      done: true,
      error: undefined,
      mode: 'lunyx-2.0',
      modelLabel: 'Lunyx 2.0',
      creditCost: 10,
      creditsRemaining: 1290,
      thinkingMs: 2400,
    }
  );
  assert.deepEqual(parseSseLine('data: {"stage":"Analisando.."}'), {
    text: undefined,
    done: undefined,
    error: undefined,
    mode: undefined,
    modelLabel: undefined,
    creditCost: undefined,
    creditsRemaining: undefined,
    stage: 'Analisando..',
  });
  assert.deepEqual(parseSseLine('data: {"error":"Falha"}'), {
    text: undefined,
    done: undefined,
    error: 'Falha',
    mode: undefined,
    modelLabel: undefined,
    creditCost: undefined,
    creditsRemaining: undefined,
  });
});

test('parseMarkdownBlocks splits paragraphs, headings, lists, and fenced code blocks', () => {
  const md = [
    '## Resumo',
    '',
    'Aqui está uma lista:',
    '- Primeiro item',
    '- Segundo item',
    '',
    '```ts',
    'const x = 1;',
    '```',
    '',
    '```html filename="public/index.html"',
    '<h1>Oi</h1>',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.deepEqual(blocks, [
    { type: 'heading', level: 2, text: 'Resumo' },
    { type: 'paragraph', text: 'Aqui está uma lista:' },
    { type: 'list', ordered: false, items: ['Primeiro item', 'Segundo item'] },
    { type: 'code', language: 'ts', code: 'const x = 1;' },
    { type: 'code', language: 'html', filename: 'public/index.html', code: '<h1>Oi</h1>' },
  ]);
});

test('parseInlineSegments handles bold, italic, and inline code cleanly', () => {
  const segments = parseInlineSegments('Use **negrito**, *itálico* e `código`.');
  assert.deepEqual(segments, [
    { type: 'text', text: 'Use ' },
    { type: 'bold', text: 'negrito' },
    { type: 'text', text: ', ' },
    { type: 'italic', text: 'itálico' },
    { type: 'text', text: ' e ' },
    { type: 'code', text: 'código' },
    { type: 'text', text: '.' },
  ]);
});
