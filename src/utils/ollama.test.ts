import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OLLAMA_MODEL, normalizeOllamaModel } from './ollama';

test('Ollama OpenSource default model is configured correctly', () => {
  assert.ok(DEFAULT_OLLAMA_MODEL.length > 0);
  assert.match(DEFAULT_OLLAMA_MODEL, /MLC/);
  assert.equal(normalizeOllamaModel('llama3.2'), DEFAULT_OLLAMA_MODEL);
  assert.equal(normalizeOllamaModel(''), DEFAULT_OLLAMA_MODEL);
});
