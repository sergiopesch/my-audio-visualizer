import { memo, useEffect, useRef } from "react";
import { BRAND_PIGMENTS, type SceneId } from "@/lib/visualizer/types";

// Draw once, independently of live analysis. Each button shows the structure
// of its scene even when there isn't a signal to drive the stage.
function drawPrint(ctx: CanvasRenderingContext2D, scene: SceneId) {
  ctx.scale(2, 2);
  ctx.fillStyle = ctx.strokeStyle = ctx.shadowColor = BRAND_PIGMENTS.signal;
  const { sin, cos, PI } = Math;
  let seed = 22;
  const random = () => {
    seed = Math.imul(48271, seed) >>> 0;
    return seed / 4294967296;
  };
  if (scene === "field") {
    for (let i = 0; i < 75; i++) {
      const u = i / 74;
      for (let j = 0; j < 25; j++) {
        const v = j / 24;
        const y =
          53 +
          sin(u * 6.7 - 0.2) * 20 +
          cos(u * 12 + v * 5) * 6 +
          cos(PI * v) * 18 +
          sin(u * 6 + v * 8) * 9;
        ctx.globalAlpha = 0.48 + 0.48 * cos(PI * v) ** 4;
        ctx.fillRect(i * 2.1, y, 1.25, 1.25);
        if (random() < 0.17) ctx.fillRect(i * 2.1, y + (random() - 0.6) * 37, 1, 1);
      }
    }
  } else if (scene === "orbit") {
    ctx.translate(76, 50);
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = 0.93;
    for (let i = 0; i < 36; i++) {
      ctx.rotate(PI / 18);
      ctx.beginPath();
      ctx.ellipse(0, 0, 46, 17, 0, 0, PI * 2);
      ctx.stroke();
    }
  } else if (scene === "trace") {
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.globalAlpha = i % 6 === 0 ? 1 : 0.35;
      ctx.lineWidth = i % 6 === 0 ? 1.3 : 0.8;
      ctx.shadowBlur = i % 6 === 0 ? 11 : 0;
      for (let x = 0; x < 160; x++) {
        const y = 49 + (22 + sin(i * 0.56) * 8) * cos(x / 15 + i * 0.27) + 7 * sin(x / 9.3 + i * 0.4);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (scene === "lattice") {
    for (let i = 0; i < 13; i++) {
      const n = 3 + Math.round(7 * random());
      for (let j = -n; j <= n; j++) {
        const a = 1 - Math.abs(j / (n + 0.1));
        ctx.globalAlpha = 0.35 + a * 0.65;
        ctx.shadowBlur = (i % 3 === 0 ? 12 : 3) * a;
        ctx.beginPath();
        ctx.arc(12 + i * 11, 50 + j * 4.5, (0.9 + a) * (i % 3 === 0 ? 1.19 : 0.93), 0, 2 * PI);
        ctx.fill();
      }
    }
  } else {
    for (let i = 0; i < 36; i++) {
      const band = (i % 10) / 10;
      for (let j = 0; j < 48; j++) {
        const value = random() ** 2;
        ctx.globalAlpha = Math.max(0, value * (sin(j * 0.56 + 5 * band) * 0.52 + 0.67));
        ctx.fillRect(j * 3, 6 + i * 2.5, value * 7.3, 1.8);
      }
    }
  }
}

export const ScenePrint = memo(function ScenePrint({ scene }: { scene: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 312, 200);
    ctx.save();
    drawPrint(ctx, scene);
    ctx.restore();
  }, [scene]);
  return <canvas ref={ref} aria-hidden="true" width="312" height="200" />;
});
