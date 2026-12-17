export type LuxPhase = 'formed' | 'dispersing' | 'dispersed' | 'reassembling';

export const LUX_PHRASES = [
  'Lux Code',
  'Vamos codar?',
  'Oque está Pensando?',
  'Melhor IA pra VOCÊ',
  'Ótimo para tudo e todos!',
  'Vamos conversar..',
] as const;

export const PHRASE_HOLD_MS = 10000;
export const SHATTER_DURATION_MS = 850;
export const DISPERSED_SPIN_MS = 1000;
export const REASSEMBLE_DURATION_MS = 950;
export const PHRASE_STEP_DURATION_MS =
  PHRASE_HOLD_MS + SHATTER_DURATION_MS + DISPERSED_SPIN_MS + REASSEMBLE_DURATION_MS;

export interface MultiPhraseState {
  phraseIndex: number;
  nextPhraseIndex: number;
  currentPhrase: string;
  nextPhrase: string;
  /** Phrase index currently owning the formed / reassembling shape */
  activeTargetIndex: number;
  phase: LuxPhase;
  /** 0 = formed wordmark, 1 = dispersed 3D fragments */
  scatter: number;
  /** 0 -> 1 progress across the 3D dispersed & morphing window */
  morphBlend: number;
  /** Accumulated 3D rotation angle in radians */
  spinAngle: number;
  /** 0..1 horizontal metallic sheen sweep during formed hold */
  sheenPosition: number;
}

export interface Point2D {
  x: number;
  y: number;
  normX: number;
}

export interface MorphFragment {
  /** Per-phrase target coordinates matching LUX_PHRASES */
  targets: Point2D[];
  /** 3D orbital vector around center when dispersed */
  orbitX: number;
  orbitY: number;
  orbitZ: number;
  size: number;
  spinRate: number;
  delay: number;
  color: string;
  alpha: number;
}

export interface ProjectedFragment {
  x: number;
  y: number;
  z: number;
  scale: number;
  flipScaleX: number;
  rotation: number;
  opacity: number;
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function computeMultiPhraseState(
  elapsedMs: number,
  phrases: readonly string[] = LUX_PHRASES
): MultiPhraseState {
  const count = Math.max(1, phrases.length);
  const totalCycleMs = count * PHRASE_STEP_DURATION_MS;
  const wrappedMs = ((elapsedMs % totalCycleMs) + totalCycleMs) % totalCycleMs;

  const phraseIndex = Math.floor(wrappedMs / PHRASE_STEP_DURATION_MS) % count;
  const nextPhraseIndex = (phraseIndex + 1) % count;
  const localMs = wrappedMs - phraseIndex * PHRASE_STEP_DURATION_MS;

  const shatterEnd = PHRASE_HOLD_MS + SHATTER_DURATION_MS;
  const spinEnd = shatterEnd + DISPERSED_SPIN_MS;

  let phase: LuxPhase = 'formed';
  let scatter = 0;
  let morphBlend = 0;
  let activeTargetIndex = phraseIndex;
  let spinAngle = 0;

  if (localMs < PHRASE_HOLD_MS) {
    phase = 'formed';
    scatter = 0;
    morphBlend = 0;
    activeTargetIndex = phraseIndex;
    spinAngle = 0;
  } else if (localMs < shatterEnd) {
    phase = 'dispersing';
    const t = (localMs - PHRASE_HOLD_MS) / SHATTER_DURATION_MS;
    scatter = easeInOutCubic(t);
    morphBlend = scatter * 0.25;
    activeTargetIndex = phraseIndex;
    spinAngle = t * 0.9;
  } else if (localMs < spinEnd) {
    phase = 'dispersed';
    const t = (localMs - shatterEnd) / DISPERSED_SPIN_MS;
    scatter = 1;
    morphBlend = 0.25 + t * 0.5;
    activeTargetIndex = nextPhraseIndex;
    spinAngle = 0.9 + t * Math.PI * 1.45;
  } else {
    phase = 'reassembling';
    const t = (localMs - spinEnd) / REASSEMBLE_DURATION_MS;
    scatter = 1 - easeInOutCubic(t);
    morphBlend = 0.75 + t * 0.25;
    activeTargetIndex = nextPhraseIndex;
    spinAngle = 0.9 + Math.PI * 1.45 + t * 0.65;
  }

  const sheenPosition =
    phase === 'formed' ? ((localMs % 3200) / 3200) : 1;

  return {
    phraseIndex,
    nextPhraseIndex,
    currentPhrase: phrases[phraseIndex],
    nextPhrase: phrases[nextPhraseIndex],
    activeTargetIndex,
    phase,
    scatter,
    morphBlend,
    spinAngle,
    sheenPosition,
  };
}

export function rotateAndProject3D(
  x: number,
  y: number,
  z: number,
  centerX: number,
  centerY: number,
  yawRad: number,
  pitchRad: number,
  focalLength: number = 560
): { x: number; y: number; z: number; scale: number } {
  const dx = x - centerX;
  const dy = y - centerY;

  // Rotate around Y axis
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const x1 = dx * cosY - z * sinY;
  const z1 = dx * sinY + z * cosY;

  // Tilt gently around X axis
  const cosX = Math.cos(pitchRad);
  const sinX = Math.sin(pitchRad);
  const y2 = dy * cosX - z1 * sinX;
  const z2 = dy * sinX + z1 * cosX;

  const clampedDepth = Math.max(-focalLength * 0.72, z2);
  const perspective = focalLength / (focalLength + clampedDepth);

  return {
    x: centerX + x1 * perspective,
    y: centerY + y2 * perspective,
    z: z2,
    scale: perspective,
  };
}

export function interpolateMorphFragment(
  frag: MorphFragment,
  state: MultiPhraseState,
  centerX: number,
  centerY: number,
  elapsedMs: number
): ProjectedFragment {
  const fromTarget = frag.targets[state.phraseIndex] ?? frag.targets[0];
  const toTarget = frag.targets[state.nextPhraseIndex] ?? frag.targets[0];

  if (state.scatter <= 0.0001) {
    const home = frag.targets[state.activeTargetIndex] ?? fromTarget;
    return {
      x: home.x,
      y: home.y,
      z: 0,
      scale: 1,
      flipScaleX: 1,
      rotation: 0,
      opacity: frag.alpha,
    };
  }

  const blend = easeInOutCubic(state.morphBlend);
  const baseX = fromTarget.x + (toTarget.x - fromTarget.x) * blend;
  const baseY = fromTarget.y + (toTarget.y - fromTarget.y) * blend;

  const scatterEase = state.scatter;
  const worldX = baseX + frag.orbitX * scatterEase;
  const worldY = baseY + frag.orbitY * scatterEase;
  const worldZ = frag.orbitZ * scatterEase;

  // Subtle organic drift while spinning in 3D
  const driftX = Math.sin(elapsedMs * 0.0022 + frag.orbitZ * 0.05) * 6 * scatterEase;
  const driftY = Math.cos(elapsedMs * 0.0019 + frag.orbitX * 0.04) * 5 * scatterEase;

  const yaw = state.spinAngle * scatterEase;
  const pitch = Math.sin(state.spinAngle * 0.8) * 0.38 * scatterEase;

  const projected = rotateAndProject3D(
    worldX + driftX,
    worldY + driftY,
    worldZ,
    centerX,
    centerY,
    yaw,
    pitch
  );

  const flipPhase = state.spinAngle * frag.spinRate * scatterEase;
  const flipScaleX = 0.35 + 0.65 * Math.abs(Math.cos(flipPhase));
  const rotation = frag.spinRate * 0.45 * state.spinAngle * scatterEase;
  const depthBoost = Math.max(0.45, Math.min(1.35, projected.scale));
  const opacity = frag.alpha * (0.68 + 0.32 * depthBoost);

  return {
    x: projected.x,
    y: projected.y,
    z: projected.z,
    scale: projected.scale * (1 + 0.28 * scatterEase),
    flipScaleX,
    rotation,
    opacity: Math.min(1, opacity),
  };
}
