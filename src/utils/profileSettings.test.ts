import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLuxSystemInstruction,
  countLines,
  MAX_AGENT_PROMPT_LINES,
  NICKNAME_MAX_LENGTH,
  validateAgentPrompt,
  validateNickname,
} from './profileSettings';

test('validateNickname enforces 12-character max, letters-only rule, and blocks numbers/symbols', () => {
  assert.deepEqual(validateNickname('  Lucas  '), { valid: true, value: 'Lucas' });
  assert.deepEqual(validateNickname('Ana Clara'), { valid: true, value: 'Ana Clara' });
  assert.deepEqual(validateNickname('João Pedro'), { valid: true, value: 'João Pedro' });

  const tooLong = validateNickname('Abcdefghijklm');
  assert.equal(tooLong.valid, false);
  assert.ok(NICKNAME_MAX_LENGTH === 12);

  const withNumber = validateNickname('Lucas123');
  assert.equal(withNumber.valid, false);

  const withSymbol = validateNickname('Lucas_dev!');
  assert.equal(withSymbol.valid, false);

  const withEmoji = validateNickname('Lux🔥');
  assert.equal(withEmoji.valid, false);
});

test('validateNickname blocks inappropriate or immoral nicknames', () => {
  assert.equal(validateNickname('Porra').valid, false);
  assert.equal(validateNickname('Púta').valid, false);
  assert.equal(validateNickname('Safada').valid, false);
  assert.equal(validateNickname('Nazi').valid, false);
  assert.equal(validateNickname('Merda').valid, false);
  // Benign words containing short fragments should still pass
  assert.equal(validateNickname('Paulo').valid, true);
  assert.equal(validateNickname('Carolina').valid, true);
});

test('validateAgentPrompt enforces the 5000-line limit cleanly', () => {
  assert.deepEqual(validateAgentPrompt('   '), { valid: true, value: '', lineCount: 0 });

  const okLines = Array.from({ length: MAX_AGENT_PROMPT_LINES }, (_, i) => `L${i + 1}`).join('\n');
  const resOk = validateAgentPrompt(okLines);
  assert.equal(resOk.valid, true);
  assert.equal(resOk.lineCount, MAX_AGENT_PROMPT_LINES);

  const tooManyLines = Array.from(
    { length: MAX_AGENT_PROMPT_LINES + 1 },
    (_, i) => `L${i + 1}`
  ).join('\n');
  const resBad = validateAgentPrompt(tooManyLines);
  assert.equal(resBad.valid, false);
  assert.equal(resBad.lineCount, MAX_AGENT_PROMPT_LINES + 1);
  assert.equal(countLines('a\nb\nc'), 3);
});

test('buildLuxSystemInstruction embeds active engine (Lux Lite / Lunyx 2.0), nickname, and agent prompt', () => {
  const litePrompt = buildLuxSystemInstruction({
    nickname: 'Mateus',
    agentPrompt: 'Responda sempre com exemplos de código TypeScript.',
  });
  assert.match(litePrompt, /Lux Lite/);
  assert.match(litePrompt, /Mateus/);
  assert.match(litePrompt, /exemplos de código TypeScript/);

  const lunyxPrompt = buildLuxSystemInstruction({
    nickname: 'Mateus',
    agentPrompt: 'Crie arquitetura escalável.',
    modelLabel: 'Lunyx 2.0',
  });
  assert.match(lunyxPrompt, /Lunyx 2\.0/);
  assert.match(lunyxPrompt, /Mateus/);
  assert.match(lunyxPrompt, /arquitetura escalável/);
});
