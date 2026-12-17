import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendMemorySummary,
  buildCrossChatMemoryContext,
  detectPromptCapabilities,
  formatThinkingDuration,
  parseCodeFenceMeta,
  sanitizeArtifactFilename,
} from './agentThinking';

test('formatThinkingDuration formats seconds and minutes cleanly in Portuguese', () => {
  assert.equal(formatThinkingDuration(1200), 'Pensou por 1.2 seg');
  assert.equal(formatThinkingDuration(14500), 'Pensou por 15 seg');
  assert.equal(formatThinkingDuration(60000), 'Pensou por 1 min');
  assert.equal(formatThinkingDuration(74000), 'Pensou por 1 min 14 seg');
});

test('detectPromptCapabilities detects URLs, file intents, and analysis intents', () => {
  const cap = detectPromptCapabilities(
    'Analise o link https://example.com/docs e crie um arquivo index.html na pasta public'
  );
  assert.deepEqual(cap.urls, ['https://example.com/docs']);
  assert.equal(cap.wantsFilesOrFolders, true);
  assert.equal(cap.wantsAnalysisOrMethods, true);
});

test('parseCodeFenceMeta extracts filename from attribute, colon, and comment headers', () => {
  assert.deepEqual(parseCodeFenceMeta('ts filename="src/app.ts"'), {
    language: 'ts',
    filename: 'src/app.ts',
  });
  assert.deepEqual(parseCodeFenceMeta('html:public/index.html'), {
    language: 'html',
    filename: 'public/index.html',
  });
  assert.deepEqual(parseCodeFenceMeta('python # script.py'), {
    language: 'python',
    filename: 'script.py',
  });
  assert.deepEqual(parseCodeFenceMeta('tsx'), {
    language: 'tsx',
  });
});

test('sanitizeArtifactFilename blocks directory traversal and absolute paths', () => {
  assert.equal(sanitizeArtifactFilename('../secret.txt'), undefined);
  assert.equal(sanitizeArtifactFilename('/etc/passwd'), undefined);
  assert.equal(sanitizeArtifactFilename('./src/utils/helper.ts'), 'src/utils/helper.ts');
});

test('appendMemorySummary and buildCrossChatMemoryContext preserve bounded cross-chat memory', () => {
  let mem = '';
  mem = appendMemorySummary(mem, 'Quero criar um jogo 3D em Three.js', '```ts filename="src/game.ts"\ninit();\n```');
  mem = appendMemorySummary(mem, 'Qual a cor do menu?', 'Use preto e prata minimalista.');

  assert.match(mem, /jogo 3D em Three\.js/);
  assert.match(mem, /Arquivos entregues: src\/game\.ts/);

  const ctx = buildCrossChatMemoryContext({
    memorySummary: mem,
    sessions: [
      { id: 'c1', title: 'Projeto Three.js' },
      { id: 'c2', title: 'Conversa atual' },
    ],
    activeChatId: 'c2',
  });
  assert.match(ctx, /Projeto Three\.js/);
  assert.doesNotMatch(ctx, /Conversa atual/);
});
