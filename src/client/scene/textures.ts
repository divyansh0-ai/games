import { CanvasTexture, SRGBColorSpace } from 'three';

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

// A pirate's black sail: a white skull over crossed bones, on cloth with a
// paler hem so the sail stands out against the night sea.
export const skullTexture = (): CanvasTexture => {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    ctx.fillStyle = '#5a6070';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#1e2027';
    ctx.fillRect(6, 6, size - 12, size - 12);

    const bone = '#ece6d8';
    ctx.strokeStyle = bone;
    ctx.fillStyle = bone;
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    const bones: Array<[number, number, number, number]> = [
      [30, 74, 98, 112],
      [98, 74, 30, 112],
    ];
    for (const [x1, y1, x2, y2] of bones) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      for (const [x, y] of [
        [x1, y1],
        [x2, y2],
      ]) {
        ctx.beginPath();
        ctx.arc((x ?? 0) - 4, (y ?? 0) - 2, 6, 0, Math.PI * 2);
        ctx.arc((x ?? 0) + 4, (y ?? 0) + 2, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // The skull: a round crown, a jaw, dark eyes and nose.
    ctx.beginPath();
    ctx.arc(64, 50, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(49, 60, 30, 24);
    ctx.fillStyle = '#1e2027';
    for (const x of [53, 75]) {
      ctx.beginPath();
      ctx.arc(x, 51, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(64, 59);
    ctx.lineTo(59, 68);
    ctx.lineTo(69, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(56, 76, 3, 8);
    ctx.fillRect(63, 76, 3, 8);
    ctx.fillRect(70, 76, 3, 8);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

// A red danger badge with a skull and crossbones, shown over a pirate ship
// that sees the light.
export const alertTexture = (): CanvasTexture => {
  const size = 128;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    ctx.shadowColor = 'rgba(255,60,40,0.95)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#e8322a';
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    for (const [x1, y1, x2, y2] of [
      [40, 76, 88, 100],
      [88, 76, 40, 100],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x1 ?? 0, y1 ?? 0);
      ctx.lineTo(x2 ?? 0, y2 ?? 0);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(64, 54, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(53, 62, 22, 16);
    ctx.fillStyle = '#e8322a';
    for (const x of [56, 72]) {
      ctx.beginPath();
      ctx.arc(x, 55, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(57, 72, 2.5, 6);
    ctx.fillRect(62.7, 72, 2.5, 6);
    ctx.fillRect(68.5, 72, 2.5, 6);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

// A bird seen from below: two swept wings, for gulls at dawn and dusk.
export const birdTexture = (): CanvasTexture => {
  const size = 64;
  const { canvas, ctx } = canvasOf(size);
  if (ctx) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(6, 26);
    ctx.quadraticCurveTo(20, 18, 32, 34);
    ctx.quadraticCurveTo(44, 18, 58, 26);
    ctx.stroke();
  }
  return new CanvasTexture(canvas);
};
