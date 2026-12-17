import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMultiPhraseState,
  DISPERSED_SPIN_MS,
  interpolateMorphFragment,
  LUX_PHRASES,
  PHRASE_HOLD_MS,
  PHRASE_STEP_DURATION_MS,
  rotateAndProject3D,
  SHATTER_DURATION_MS,
  type MorphFragment,
} from './luxFragments';

test('LUX_PHRASES contains all requested phrases in exact order', () => {
  assert.deepEqual(LUX_PHRASES, [
    'Lux Code',
    'Vamos codar?',
    'Oque está Pensando?',
    'Melhor IA pra VOCÊ',
    'Ótimo para tudo e todos!',
    'Vamos conversar..',
  ]);
});

test('computeMultiPhraseState holds 10s, disperses, spins 1s, and morphs into next phrase in order', () => {
  // Start with Lux Code formed for 10 seconds
  const atStart = computeMultiPhraseState(0);
  assert.equal(atStart.currentPhrase, 'Lux Code');
  assert.equal(atStart.phase, 'formed');
  assert.equal(atStart.scatter, 0);

  const atNineSec = computeMultiPhraseState(9900);
  assert.equal(atNineSec.currentPhrase, 'Lux Code');
  assert.equal(atNineSec.phase, 'formed');
  assert.equal(atNineSec.scatter, 0);

  // Shattering right after 10s
  const shattering = computeMultiPhraseState(PHRASE_HOLD_MS + 300);
  assert.equal(shattering.phase, 'dispersing');
  assert.ok(shattering.scatter > 0 && shattering.scatter < 1);

  // Dispersed 3D spin window lasts 1 full second
  const spinStart = computeMultiPhraseState(PHRASE_HOLD_MS + SHATTER_DURATION_MS + 50);
  const spinEnd = computeMultiPhraseState(
    PHRASE_HOLD_MS + SHATTER_DURATION_MS + DISPERSED_SPIN_MS - 50
  );
  assert.equal(spinStart.phase, 'dispersed');
  assert.equal(spinStart.scatter, 1);
  assert.equal(spinEnd.phase, 'dispersed');
  assert.ok(spinEnd.spinAngle > spinStart.spinAngle);

  // Next phrase ("Vamos codar?") forms after the step duration
  const secondPhrase = computeMultiPhraseState(PHRASE_STEP_DURATION_MS + 100);
  assert.equal(secondPhrase.currentPhrase, 'Vamos codar?');
  assert.equal(secondPhrase.phase, 'formed');
  assert.equal(secondPhrase.scatter, 0);

  // Verify third phrase ("Oque está Pensando?") and wrap-around back to Lux Code
  const thirdPhrase = computeMultiPhraseState(PHRASE_STEP_DURATION_MS * 2 + 100);
  assert.equal(thirdPhrase.currentPhrase, 'Oque está Pensando?');

  const wrapped = computeMultiPhraseState(PHRASE_STEP_DURATION_MS * LUX_PHRASES.length + 50);
  assert.equal(wrapped.currentPhrase, 'Lux Code');
});

test('rotateAndProject3D scales closer points larger than distant points', () => {
  const near = rotateAndProject3D(500, 300, -150, 500, 300, 0, 0);
  const far = rotateAndProject3D(500, 300, 150, 500, 300, 0, 0);
  assert.ok(near.scale > 1);
  assert.ok(far.scale < 1);
});

test('interpolateMorphFragment lands accurately on source when formed and morphs to next target', () => {
  const frag: MorphFragment = {
    targets: [
      { x: 100, y: 200, normX: 0.2 },
      { x: 300, y: 240, normX: 0.8 },
    ],
    orbitX: 45,
    orbitY: -30,
    orbitZ: 60,
    size: 2.5,
    spinRate: 1.5,
    delay: 0.1,
    color: '#FFFFFF',
    alpha: 0.9,
  };

  const state0 = computeMultiPhraseState(0, ['Lux Code', 'Vamos codar?']);
  const p0 = interpolateMorphFragment(frag, state0, 200, 220, 0);
  assert.equal(p0.x, 100);
  assert.equal(p0.y, 200);
  assert.equal(p0.scale, 1);

  const state1 = computeMultiPhraseState(PHRASE_STEP_DURATION_MS + 10, ['Lux Code', 'Vamos codar?']);
  const p1 = interpolateMorphFragment(frag, state1, 200, 220, PHRASE_STEP_DURATION_MS + 10);
  assert.equal(p1.x, 300);
  assert.equal(p1.y, 240);
});
