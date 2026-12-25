import * as THREE from 'three';

export interface ProceduralTextureSet {
  carbonAlbedo: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
  brushedBump: THREE.CanvasTexture;
  pcbAlbedo: THREE.CanvasTexture;
  pcbBlue: THREE.CanvasTexture;
  pcbBlack: THREE.CanvasTexture;
  pcbRed: THREE.CanvasTexture;
  solarCell: THREE.CanvasTexture;
  lcdScreen: THREE.CanvasTexture;
  oledScreen: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCarbonWeaveTextures(maxAnisotropy: number) {
  const size = 128;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const step = 16;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x / step) + (y / step)) % 2 === 0;
      const g = actx.createLinearGradient(
        x,
        y,
        diag ? x + step : x,
        diag ? y : y + step,
      );
      if (diag) {
        g.addColorStop(0, '#141820');
        g.addColorStop(0.5, '#2b3240');
        g.addColorStop(1, '#141820');
      } else {
        g.addColorStop(0, '#0f131a');
        g.addColorStop(0.5, '#232936');
        g.addColorStop(1, '#0f131a');
      }
      actx.fillStyle = g;
      actx.fillRect(x, y, step, step);

      const bg = bctx.createLinearGradient(
        x,
        y,
        diag ? x + step : x,
        diag ? y : y + step,
      );
      bg.addColorStop(0, '#3a3a3a');
      bg.addColorStop(0.5, '#d8d8d8');
      bg.addColorStop(1, '#3a3a3a');
      bctx.fillStyle = bg;
      bctx.fillRect(x, y, step, step);
    }
  }

  const carbonAlbedo = new THREE.CanvasTexture(albedoCanvas);
  carbonAlbedo.colorSpace = THREE.SRGBColorSpace;
  carbonAlbedo.wrapS = carbonAlbedo.wrapT = THREE.RepeatWrapping;
  carbonAlbedo.repeat.set(6, 6);
  carbonAlbedo.anisotropy = maxAnisotropy;

  const carbonBump = new THREE.CanvasTexture(bumpCanvas);
  carbonBump.wrapS = carbonBump.wrapT = THREE.RepeatWrapping;
  carbonBump.repeat.set(6, 6);
  carbonBump.anisotropy = maxAnisotropy;

  return { carbonAlbedo, carbonBump };
}

function makeBrushedMetalBump(maxAnisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const shade = 105 + Math.floor(Math.sin(y * 1.9) * 18 + Math.cos(y * 7.3) * 12);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makePcbTexture(
  maxAnisotropy: number,
  bgColor: string,
  traceColor: string,
  label: string,
) {
  const w = 256;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle copper traces
  ctx.strokeStyle = traceColor;
  ctx.lineWidth = 2;
  for (let i = 18; i < w - 18; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 12);
    ctx.lineTo(i, h / 2 - 12);
    ctx.lineTo(i + 8, h / 2 + 4);
    ctx.lineTo(i + 8, h - 14);
    ctx.stroke();
  }

  // Horizontal bus lines
  for (let y = 38; y < h - 28; y += 26) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(w - 14, y);
    ctx.stroke();
  }

  // Silkscreen border
  ctx.strokeStyle = 'rgba(235, 245, 250, 0.52)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Gold solder pads at corners
  const corners = [
    [16, 16],
    [w - 16, 16],
    [16, h - 16],
    [w - 16, h - 16],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0d1117';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // White silkscreen markings
  ctx.fillStyle = 'rgba(240, 250, 245, 0.8)';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(label, 24, 34);
  ctx.font = '9px monospace';
  ctx.fillText('VCC  GND  SDA  SCL  PWM', 24, h - 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSolarCellTexture(maxAnisotropy: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c234d';
  ctx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const grad = ctx.createLinearGradient(c * cw, r * ch, (c + 1) * cw, (r + 1) * ch);
      grad.addColorStop(0, '#0f2d63');
      grad.addColorStop(0.5, '#174082');
      grad.addColorStop(1, '#0d2552');
      ctx.fillStyle = grad;
      ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

      // Fine silver busbars
      ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.fillRect(c * cw + cw * 0.28, r * ch + 2, 1.5, ch - 4);
      ctx.fillRect(c * cw + cw * 0.72, r * ch + 2, 1.5, ch - 4);
    }
  }

  // White inter-cell border grid
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= cols; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cw, 0);
    ctx.lineTo(i * cw, size);
    ctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    ctx.beginPath();
    ctx.moveTo(0, j * ch);
    ctx.lineTo(size, j * ch);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeLcdTexture(maxAnisotropy: number) {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4d7c0f';
  ctx.fillRect(0, 0, w, h);

  // Subtle character matrix cells
  ctx.fillStyle = 'rgba(26, 46, 5, 0.22)';
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 16; c++) {
      ctx.fillRect(10 + c * 14.8, 16 + r * 34, 12, 26);
    }
  }

  ctx.fillStyle = '#112202';
  ctx.font = 'bold 19px monospace';
  ctx.fillText('ROBOT STUDIO 16x2', 14, 36);
  ctx.fillText('V:12.4  RPM:240', 20, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeOledTexture(maxAnisotropy: number) {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#050810';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('ROBOTIC STUDIO', 20, 46);

  ctx.fillStyle = '#fb923c';
  ctx.font = '15px monospace';
  ctx.fillText('BAT 12.1V  OK', 24, 76);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '13px monospace';
  ctx.fillText('LIDAR 360  4WD', 24, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const { carbonAlbedo, carbonBump } = makeCarbonWeaveTextures(maxAnisotropy);
  const brushedBump = makeBrushedMetalBump(maxAnisotropy);
  const pcbAlbedo = makePcbTexture(maxAnisotropy, '#145334', '#1f7a4c', 'CTRL-V4 STD');
  const pcbBlue = makePcbTexture(maxAnisotropy, '#0e4c6b', '#1b6f99', 'ARDUINO-STD');
  const pcbBlack = makePcbTexture(maxAnisotropy, '#161b22', '#2b3441', 'COMPUTE-SOM');
  const pcbRed = makePcbTexture(maxAnisotropy, '#7f1d1d', '#a62c2c', 'DRV-HBRIDGE');
  const solarCell = makeSolarCellTexture(maxAnisotropy);
  const lcdScreen = makeLcdTexture(maxAnisotropy);
  const oledScreen = makeOledTexture(maxAnisotropy);
  const contactShadow = makeContactShadowTexture();

  return {
    carbonAlbedo,
    carbonBump,
    brushedBump,
    pcbAlbedo,
    pcbBlue,
    pcbBlack,
    pcbRed,
    solarCell,
    lcdScreen,
    oledScreen,
    contactShadow,
    dispose: () => {
      carbonAlbedo.dispose();
      carbonBump.dispose();
      brushedBump.dispose();
      pcbAlbedo.dispose();
      pcbBlue.dispose();
      pcbBlack.dispose();
      pcbRed.dispose();
      solarCell.dispose();
      lcdScreen.dispose();
      oledScreen.dispose();
      contactShadow.dispose();
    },
  };
}
