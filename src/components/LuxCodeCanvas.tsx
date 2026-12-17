import { useEffect, useRef, useState } from 'react';
import {
  computeMultiPhraseState,
  interpolateMorphFragment,
  LUX_PHRASES,
  type LuxPhase,
  type MorphFragment,
  type Point2D,
} from '../utils/luxFragments';

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

const SILVER_PALETTE = ['#FFFFFF', '#F8FAFC', '#E2E8F0', '#CBD5E1', '#94A3B8'];

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function measurePhraseFontSize(
  ctx: CanvasRenderingContext2D,
  phrase: string,
  maxWidth: number,
  baseFontSize: number
): number {
  let size = baseFontSize;
  while (size > 22) {
    ctx.font = `700 ${size}px "Plus Jakarta Sans", sans-serif`;
    if (ctx.measureText(phrase).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  return size;
}

function samplePhrasePoints(
  phrase: string,
  width: number,
  height: number,
  baseFontSize: number
): { points: Point2D[]; fontSize: number } {
  const offscreen = document.createElement('canvas');
  offscreen.width = Math.max(1, Math.floor(width));
  offscreen.height = Math.max(1, Math.floor(height));
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { points: [], fontSize: baseFontSize };

  const maxAllowedWidth = offscreen.width * 0.84;
  const fontSize = measurePhraseFontSize(ctx, phrase, maxAllowedWidth, baseFontSize);

  ctx.clearRect(0, 0, offscreen.width, offscreen.height);
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(phrase, offscreen.width / 2, offscreen.height / 2);

  const metrics = ctx.measureText(phrase);
  const textWidth = Math.max(1, metrics.width);
  const textLeft = offscreen.width / 2 - textWidth / 2;
  const textTop = Math.max(0, Math.floor(offscreen.height / 2 - fontSize * 0.8));
  const textBottom = Math.min(offscreen.height, Math.ceil(offscreen.height / 2 + fontSize * 0.8));
  const scanLeft = Math.max(0, Math.floor(textLeft - 14));
  const scanRight = Math.min(offscreen.width, Math.ceil(textLeft + textWidth + 14));

  const { data } = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
  const step = width < 520 ? 4 : 5;
  const points: Point2D[] = [];

  for (let y = textTop; y < textBottom; y += step) {
    for (let x = scanLeft; x < scanRight; x += step) {
      const alphaByte = data[(y * offscreen.width + x) * 4 + 3];
      if (alphaByte < 95) continue;
      points.push({
        x,
        y,
        normX: Math.max(0, Math.min(1, (x - textLeft) / textWidth)),
      });
    }
  }

  return { points, fontSize };
}

function buildMorphFragments(
  width: number,
  height: number,
  baseFontSize: number
): { fragments: MorphFragment[]; fontSizes: number[] } {
  const sampled = LUX_PHRASES.map((phrase) =>
    samplePhrasePoints(phrase, width, height, baseFontSize)
  );
  const fontSizes = sampled.map((s) => s.fontSize);

  const maxPoints = Math.min(
    950,
    Math.max(1, ...sampled.map((s) => s.points.length))
  );

  const normalizedTargets: Point2D[][] = sampled.map(({ points }) => {
    if (points.length === 0) {
      return Array.from({ length: maxPoints }, () => ({
        x: width / 2,
        y: height / 2,
        normX: 0.5,
      }));
    }
    const list: Point2D[] = [];
    for (let i = 0; i < maxPoints; i++) {
      const idx = Math.floor((i * points.length) / maxPoints) % points.length;
      list.push(points[idx]);
    }
    return list;
  });

  const spreadX = Math.min(width, height) * (width < 520 ? 0.24 : 0.3);
  const fragments: MorphFragment[] = [];

  for (let i = 0; i < maxPoints; i++) {
    const r1 = seededRandom(i * 1.13 + 7);
    const r2 = seededRandom(i * 2.71 + 13);
    const r3 = seededRandom(i * 4.37 + 19);
    const r4 = seededRandom(i * 7.19 + 29);

    const theta = r1 * Math.PI * 2;
    const phi = (r2 - 0.5) * Math.PI;
    const radius = spreadX * (0.3 + r3 * 0.85);

    const orbitX = Math.cos(theta) * Math.cos(phi) * radius * 1.35;
    const orbitY = Math.sin(phi) * radius * 0.85;
    const orbitZ = Math.sin(theta) * Math.cos(phi) * radius * 1.45;

    const targets = normalizedTargets.map((arr) => arr[i]);

    fragments.push({
      targets,
      orbitX,
      orbitY,
      orbitZ,
      size: (width < 520 ? 2.1 : 2.7) + r3 * 2.0,
      spinRate: (r1 > 0.5 ? 1 : -1) * (1.2 + r4 * 2.4),
      delay: (targets[0]?.normX ?? 0.5) * 0.2,
      color: SILVER_PALETTE[Math.floor(r4 * SILVER_PALETTE.length)],
      alpha: 0.78 + r2 * 0.22,
    });
  }

  return { fragments, fontSizes };
}

function createAmbientMotes(width: number, height: number, count: number): AmbientMote[] {
  const motes: AmbientMote[] = [];
  for (let i = 0; i < count; i++) {
    const r1 = seededRandom(i + 11);
    const r2 = seededRandom(i + 47);
    const r3 = seededRandom(i + 83);
    motes.push({
      x: r1 * width,
      y: r2 * height,
      vx: (r3 - 0.5) * 0.2,
      vy: -0.1 - r1 * 0.18,
      radius: 0.7 + r2 * 1.3,
      alpha: 0.14 + r3 * 0.26,
    });
  }
  return motes;
}

interface PooledProjection {
  frag: MorphFragment;
  x: number;
  y: number;
  z: number;
  scale: number;
  flipScaleX: number;
  rotation: number;
  opacity: number;
}

export function LuxCodeCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<LuxPhase>('formed');
  const [activePhrase, setActivePhrase] = useState<string>(LUX_PHRASES[0]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 1200;
    let height = 680;
    let dpr = 1;
    let fragments: MorphFragment[] = [];
    let projectionPool: PooledProjection[] = [];
    let fontSizes: number[] = LUX_PHRASES.map(() => 84);
    let motes: AmbientMote[] = [];
    let rafId = 0;
    let startTime = performance.now();
    let lastDrawTime = -Infinity;
    let lastReportedPhase: LuxPhase = 'formed';
    let lastReportedPhrase: string = LUX_PHRASES[0];
    let disposed = false;

    const rebuildGeometry = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(260, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const baseFontSize = width < 440 ? 44 : width < 768 ? 64 : 88;
      const built = buildMorphFragments(width, height, baseFontSize);
      fragments = built.fragments;
      projectionPool = fragments.map((frag) => ({
        frag,
        x: 0,
        y: 0,
        z: 0,
        scale: 1,
        flipScaleX: 1,
        rotation: 0,
        opacity: frag.alpha,
      }));
      fontSizes = built.fontSizes;
      motes = createAmbientMotes(width, height, 42);
    };

    const drawFormedPhrase = (
      phrase: string,
      fontSize: number,
      alpha: number,
      sheenPos: number
    ) => {
      if (alpha <= 0.01) return;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      const measuredWidth = Math.max(200, ctx.measureText(phrase).width);
      const xStart = width / 2 - measuredWidth / 2;
      const xEnd = width / 2 + measuredWidth / 2;
      const sheenCenter = Math.max(0.08, Math.min(0.92, sheenPos));

      const grad = ctx.createLinearGradient(
        xStart,
        height / 2 - fontSize / 2,
        xEnd,
        height / 2 + fontSize / 2
      );
      grad.addColorStop(0, '#CBD5E1');
      grad.addColorStop(Math.max(0.02, sheenCenter - 0.16), '#E2E8F0');
      grad.addColorStop(sheenCenter, '#FFFFFF');
      grad.addColorStop(Math.min(0.98, sheenCenter + 0.16), '#CBD5E1');
      grad.addColorStop(1, '#94A3B8');

      ctx.fillStyle = grad;
      ctx.fillText(phrase, width / 2, height / 2);

      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 0.8;
      ctx.strokeText(phrase, width / 2, height / 2);

      ctx.restore();
    };

    const renderFrame = (now: number) => {
      if (disposed) return;

      const elapsed = now - startTime;
      const state = reducedMotion
        ? computeMultiPhraseState(0)
        : computeMultiPhraseState(elapsed);

      if (!reducedMotion && state.phase === 'formed' && now - lastDrawTime < 45) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawTime = now;

      const shownPhrase = LUX_PHRASES[state.activeTargetIndex] ?? LUX_PHRASES[0];

      if (state.phase !== lastReportedPhase) {
        lastReportedPhase = state.phase;
        setPhase(state.phase);
      }
      if (shownPhrase !== lastReportedPhrase) {
        lastReportedPhrase = shownPhrase;
        setActivePhrase(shownPhrase);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle drifting silver dust motes
      for (const mote of motes) {
        if (!reducedMotion) {
          mote.x += mote.vx;
          mote.y += mote.vy;
          if (mote.y < -8) mote.y = height + 8;
          if (mote.x < -8) mote.x = width + 8;
          if (mote.x > width + 8) mote.x = -8;
        }
        ctx.beginPath();
        ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(226, 232, 240, ${mote.alpha})`;
        ctx.fill();
      }

      // Seamless radial glow
      const glowRadius = Math.min(width, height) * 0.44;
      const radial = ctx.createRadialGradient(
        width / 2,
        height / 2,
        8,
        width / 2,
        height / 2,
        glowRadius
      );
      const glowIntensity = 0.14 + state.scatter * 0.08;
      radial.addColorStop(0, `rgba(255, 255, 255, ${glowIntensity})`);
      radial.addColorStop(0.5, `rgba(148, 163, 184, ${glowIntensity * 0.35})`);
      radial.addColorStop(1, 'rgba(5, 6, 8, 0)');
      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      const wordmarkAlpha = Math.max(0, 1 - state.scatter * 3.8);
      const fragmentAlphaMultiplier =
        state.scatter <= 0.01 ? 0 : Math.min(1, state.scatter * 5.2);

      if (fragmentAlphaMultiplier > 0.01) {
        const cx = width / 2;
        const cy = height / 2;

        for (let i = 0; i < projectionPool.length; i++) {
          const item = projectionPool[i];
          const proj = interpolateMorphFragment(item.frag, state, cx, cy, elapsed);
          item.x = proj.x;
          item.y = proj.y;
          item.z = proj.z;
          item.scale = proj.scale;
          item.flipScaleX = proj.flipScaleX;
          item.rotation = proj.rotation;
          item.opacity = proj.opacity;
        }

        if (state.scatter > 0.15) {
          projectionPool.sort((a, b) => b.z - a.z);
        }

        ctx.save();
        ctx.shadowBlur = 0;

        for (let i = 0; i < projectionPool.length; i++) {
          const item = projectionPool[i];
          const cos = item.rotation === 0 ? 1 : Math.cos(item.rotation);
          const sin = item.rotation === 0 ? 0 : Math.sin(item.rotation);
          const fx = item.flipScaleX;
          ctx.setTransform(
            dpr * cos * fx,
            dpr * sin * fx,
            -dpr * sin,
            dpr * cos,
            dpr * item.x,
            dpr * item.y
          );

          const s = item.frag.size * item.scale;
          ctx.globalAlpha = item.opacity * fragmentAlphaMultiplier;
          ctx.fillStyle = item.z < -20 ? '#FFFFFF' : item.frag.color;
          ctx.fillRect(-s / 2, -s / 2, s, s * 0.8);
        }
        ctx.restore();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const activeFontSize = fontSizes[state.activeTargetIndex] ?? 84;
      drawFormedPhrase(shownPhrase, activeFontSize, wordmarkAlpha, state.sheenPosition);

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const init = async () => {
      if (document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed with fallback font metrics
        }
      }
      if (disposed) return;
      rebuildGeometry();
      startTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };

    void init();

    const observer = new ResizeObserver(() => {
      rebuildGeometry();
      if (reducedMotion) {
        renderFrame(startTime);
      }
    });
    observer.observe(container);

    return () => {
      disposed = true;
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="lux-code-canvas"
      data-phase={phase}
      data-phrase={activePhrase}
      className="relative h-full w-full"
    >
      <h1 className="sr-only">{activePhrase}</h1>
      <canvas
        ref={canvasRef}
        aria-label={activePhrase}
        className="pointer-events-none block h-full w-full select-none"
      />
    </div>
  );
}
