import { CanvasTexture } from 'three';

// Small textures drawn on a 2D canvas, so the scene needs no image files.

const canvasOf = (size: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
};

// A soft white dot that fades to clear at the edge. Used for glows, halos,
// sparkles and (tinted black) the soft shadows under things.
export const radialTexture = (): CanvasTexture => {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    const half = size / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.62)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    gradient.addColorStop(0.78, 'rgba(255,255,255,0.05)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
};

// A four-pointed star for sparkles.
export const starTexture = (): CanvasTexture => {
  const size = 64;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    const half = size / 2;
    const glow = ctx.createRadialGradient(half, half, 0, half, half, half);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(half, 2);
    ctx.quadraticCurveTo(half, half, size - 2, half);
    ctx.quadraticCurveTo(half, half, half, size - 2);
    ctx.quadraticCurveTo(half, half, 2, half);
    ctx.quadraticCurveTo(half, half, half, 2);
    ctx.fill();
  }
  return new CanvasTexture(canvas);
};

// A number with a dark outline, for the "where others put mirrors" counts.
export const numberTexture = (value: number): CanvasTexture => {
  const size = 64;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    ctx.font = '700 40px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(10,20,36,0.85)';
    ctx.strokeText(String(value), size / 2, size / 2 + 2);
    ctx.fillStyle = '#ffe2c2';
    ctx.fillText(String(value), size / 2, size / 2 + 2);
  }
  return new CanvasTexture(canvas);
};

// A rounded arrow pointing down, with a soft glow, for the first-tap pointer.
// It is drawn on a sprite, so it points at its tile from any angle.
export const arrowTexture = (): CanvasTexture => {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    ctx.shadowColor = 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(64, 104);
    ctx.lineTo(28, 62);
    ctx.lineTo(50, 62);
    ctx.lineTo(50, 26);
    ctx.lineTo(78, 26);
    ctx.lineTo(78, 62);
    ctx.lineTo(100, 62);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
  return new CanvasTexture(canvas);
};
