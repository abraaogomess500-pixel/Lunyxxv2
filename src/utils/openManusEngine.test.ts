import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenManusSystemPrompt,
  selectOpenManusModel,
} from './openManusEngine';

test('selectOpenManusModel chooses OpenManus Lite for everyday questions and respects f16 vs f32', () => {
  const liteF16 = selectOpenManusModel('Oi, tudo bem? Qual a capital do Brasil?', true);
  assert.equal(liteF16.tier, 'openmanus-lite');
  assert.equal(liteF16.modelLabel, 'OpenManus Lite · Off-line');
  assert.equal(liteF16.webGpuModelId, 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC');
  assert.equal(liteF16.wasmModelId, 'onnx-community/Qwen2.5-0.5B-Instruct');

  const liteF32 = selectOpenManusModel('Explique o que é uma API', false);
  assert.equal(liteF32.webGpuModelId, 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC');
});

test('selectOpenManusModel chooses OpenManus Code for file creation and heavy projects', () => {
  const codeF16 = selectOpenManusModel(
    'Crie um arquivo index.html e um script em TypeScript para uma loja virtual',
    true
  );
  assert.equal(codeF16.tier, 'openmanus-code');
  assert.equal(codeF16.modelLabel, 'OpenManus Code · Off-line');
  assert.equal(codeF16.webGpuModelId, 'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC');
});

test('buildOpenManusSystemPrompt injects OpenManus architecture, nickname, memory, and web content', () => {
  const prompt = buildOpenManusSystemPrompt({
    modelLabel: 'OpenManus Code · Off-line',
    nickname: 'Abraão',
    memoryContext: 'Usuário gosta de projetos Three.js',
    webPagesContext: 'URL: https://example.com\nTítulo: Exemplo',
  });

  assert.match(prompt, /FoundationAgents\/OpenManus/);
  assert.match(prompt, /100% Off-line e sem Chave API/);
  assert.match(prompt, /Abraão/);
  assert.match(prompt, /Three\.js/);
  assert.match(prompt, /example\.com/);
});
