import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProjectComplexity,
  LITE_CREDIT_COST,
  LUNYX_CREDIT_COST,
  resolveModelRoute,
} from './modelRouter';

test('classifyProjectComplexity keeps everyday chat and small questions on Lux Lite', () => {
  assert.equal(classifyProjectComplexity('Oi, tudo bem?'), 'lite');
  assert.equal(classifyProjectComplexity('Como centralizar uma div no CSS?'), 'lite');
  assert.equal(
    classifyProjectComplexity('Me dê uma ideia de nome para uma loja de roupas'),
    'lite'
  );
  assert.equal(classifyProjectComplexity('Crie uma função simples que soma dois números'), 'lite');
});

test('classifyProjectComplexity routes ambitious and heavy projects to Lunyx 2.0', () => {
  assert.equal(
    classifyProjectComplexity('Crie um projeto completo de SaaS com pagamentos e painel'),
    'lunyx-2.0'
  );
  assert.equal(
    classifyProjectComplexity(
      'Desenvolva uma plataforma full-stack com React, backend Express, banco de dados PostgreSQL e autenticação JWT'
    ),
    'lunyx-2.0'
  );
  assert.equal(
    classifyProjectComplexity('Quero criar um jogo 3D multiplayer com WebGL e Three.js'),
    'lunyx-2.0'
  );
});

test('resolveModelRoute selects model ID, credit cost, and falls back gracefully on low credits', () => {
  const normal = resolveModelRoute('Qual a capital da França?', 1300);
  assert.ok(normal);
  assert.equal(normal.tier, 'lite');
  assert.equal(normal.modelId, 'gemini-3.5-flash-lite');
  assert.equal(normal.creditCost, LITE_CREDIT_COST);

  const heavy = resolveModelRoute('Crie um sistema completo de e-commerce full-stack', 1300);
  assert.ok(heavy);
  assert.equal(heavy.tier, 'lunyx-2.0');
  assert.equal(heavy.modelId, 'gemini-4-hydrogen');
  assert.equal(heavy.creditCost, LUNYX_CREDIT_COST);

  // Between 2 and 9 credits: heavy request gracefully degrades to Lux Lite
  const lowCreditsHeavy = resolveModelRoute('Crie um sistema completo de e-commerce', 6);
  assert.ok(lowCreditsHeavy);
  assert.equal(lowCreditsHeavy.tier, 'lite');
  assert.equal(lowCreditsHeavy.creditCost, LITE_CREDIT_COST);

  // Below 2 credits: returns null so Ollama Off-line activates automatically
  assert.equal(resolveModelRoute('Oi', 1), null);
  assert.equal(resolveModelRoute('Oi', 0), null);
});
