import React, { useEffect, useRef } from 'react';

interface SnowflakeParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  phaseSpeed: number;
  alpha: number;
}

export const ChristmasSnowfall: React.FC<{ darkMode: boolean }> = ({ darkMode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let animationFrameId = 0;

    const flakeCount = width < 640 ? 22 : 38;
    const createFlake = (randomY: boolean): SnowflakeParticle => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -8 - Math.random() * 24,
      r: 1.1 + Math.random() * 2.0,
      vy: 0.35 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.2,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.008 + Math.random() * 0.012,
      alpha: 0.25 + Math.random() * 0.4,
    });

    const flakes: SnowflakeParticle[] = Array.from({ length: flakeCount }, () =>
      createFlake(true)
    );

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const render = () => {
      if (document.hidden) {
        animationFrameId = window.requestAnimationFrame(render);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += f.phaseSpeed;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * 0.28;

        if (f.y > height + 10) {
          flakes[i] = createFlake(false);
          continue;
        }
        if (f.x < -10) f.x = width + 10;
        if (f.x > width + 10) f.x = -10;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (darkMode) {
          ctx.fillStyle = `rgba(248, 250, 252, ${f.alpha.toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(148, 163, 184, ${(f.alpha * 0.72).toFixed(2)})`;
        }
        ctx.fill();
      }

      animationFrameId = window.requestAnimationFrame(render);
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
    };
  }, [darkMode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
};

const BULB_COLORS = ['#DC2626', '#D97706', '#15803D', '#E11D48', '#F59E0B', '#059669'];

export const ChristmasLightsGarland: React.FC = () => {
  const segments = 16;
  const segmentWidth = 90;
  const totalWidth = segments * segmentWidth;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute left-0 right-0 -bottom-[13px] h-[14px] overflow-hidden z-30"
    >
      <svg
        viewBox={`0 0 ${totalWidth} 16`}
        preserveAspectRatio="xMidYMin slice"
        className="w-full h-full"
        fill="none"
      >
        {Array.from({ length: segments }).map((_, i) => {
          const x0 = i * segmentWidth;
          const xm = x0 + segmentWidth / 2;
          const x1 = x0 + segmentWidth;
          const color = BULB_COLORS[i % BULB_COLORS.length];
          const twinkleClass =
            i % 3 === 0
              ? 'christmas-bulb-a'
              : i % 3 === 1
              ? 'christmas-bulb-b'
              : 'christmas-bulb-c';

          return (
            <g key={i}>
              <path
                d={`M ${x0} 1 Q ${xm} 9 ${x1} 1`}
                className="stroke-emerald-900/25 dark:stroke-emerald-200/20"
                strokeWidth="1"
              />
              <rect
                x={xm - 1.5}
                y={4.2}
                width="3"
                height="2"
                rx="0.6"
                className="fill-slate-600/70 dark:fill-slate-400/70"
              />
              <ellipse
                cx={xm}
                cy={9.4}
                rx="2.3"
                ry="3.1"
                fill={color}
                className={twinkleClass}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
