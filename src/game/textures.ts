import * as THREE from 'three';

export function createBuildingFacadeTexture(
  baseColor: string,
  litWarm: string,
  litCool: string,
  mullionColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Base architectural stone/steel facade
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle vertical structural pilasters
  ctx.fillStyle = mullionColor;
  for (let x = 0; x < canvas.width; x += 64) {
    ctx.fillRect(x, 0, 6, canvas.height);
  }
  // Horizontal floor spandrel slabs
  for (let y = 0; y < canvas.height; y += 48) {
    ctx.fillStyle = 'rgba(7, 11, 22, 0.55)';
    ctx.fillRect(0, y, canvas.width, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(0, y + 8, canvas.width, 2);
  }

  let seed =
    baseColor.charCodeAt(1) * 131 +
    litWarm.charCodeAt(2) * 53 +
    litCool.charCodeAt(3) * 17;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const cols = 8;
  const rows = 21;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitBias = rand() > 0.45 ? 0.16 : 0;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 10;
      const wy = r * cellH + 11;
      const ww = cellW - 18;
      const wh = cellH - 18;

      const roll = rand() + floorLitBias;
      if (roll > 0.8) {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, litWarm);
        g.addColorStop(1, '#b45309');
        ctx.fillStyle = g;
      } else if (roll > 0.66) {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, litCool);
        g.addColorStop(1, '#1e3a5f');
        ctx.fillStyle = g;
      } else {
        // Dark reflective midnight glass
        const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, '#0d1629');
        g.addColorStop(1, '#080e1c');
        ctx.fillStyle = g;
      }
      ctx.fillRect(wx, wy, ww, wh);

      // Subtle blinds/window mullion reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(wx, wy, ww, 3);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(wx + ww * 0.48, wy, 2, wh);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  return texture;
}

export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Damp midnight Manhattan asphalt
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = (i * 89) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle wet road tire wear tracks
  ctx.fillStyle = 'rgba(148, 163, 184, 0.045)';
  ctx.fillRect(150, 0, 32, 512);
  ctx.fillRect(330, 0, 32, 512);
  ctx.fillRect(0, 150, 512, 32);
  ctx.fillRect(0, 330, 512, 32);

  // Double amber avenue dividers
  ctx.fillStyle = 'rgba(245, 158, 11, 0.48)';
  ctx.fillRect(252, 0, 3, 512);
  ctx.fillRect(259, 0, 3, 512);
  ctx.fillRect(0, 252, 512, 3);
  ctx.fillRect(0, 259, 512, 3);

  // Dashed lane lines
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 24]);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 512);
  ctx.moveTo(384, 0);
  ctx.lineTo(384, 512);
  ctx.stroke();

  // Crosswalk stripes near intersections
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
  for (let s = 42; s < 470; s += 30) {
    ctx.fillRect(s, 14, 16, 24);
    ctx.fillRect(14, s, 24, 16);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 14);
  texture.anisotropy = Math.min(8, maxAnisotropy);
  return texture;
}

export function createSuitWebTexture(primaryHex: string, lineHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich tactical superhero fabric base
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven athletic micro-texture
  ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
  for (let y = 0; y < 512; y += 8) {
    for (let x = (y % 16 === 0 ? 0 : 4); x < 512; x += 8) {
      ctx.fillRect(x, y, 3, 3);
    }
  }

  // Crisp dark webbed pattern lines
  ctx.strokeStyle = lineHex;
  ctx.globalAlpha = 0.56;
  ctx.lineWidth = 3;

  for (let x = 0; x <= 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 36) {
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 32) {
      const sag = Math.sin((x / 32) * Math.PI) * 8;
      if (x === 0) ctx.moveTo(x, y + sag);
      else ctx.lineTo(x, y + sag);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  grad.addColorStop(0, 'rgba(2, 6, 16, 0.78)');
  grad.addColorStop(0.55, 'rgba(2, 6, 16, 0.34)');
  grad.addColorStop(1, 'rgba(2, 6, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createSkyGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#040814'); // Deep midnight zenith
  grad.addColorStop(0.35, '#0b152c'); // Dark cinematic navy
  grad.addColorStop(0.6, '#152544'); // Dusk steel blue
  grad.addColorStop(0.78, '#262e47'); // Subtle twilight city haze
  grad.addColorStop(0.88, '#2e2538'); // Restrained warm horizon glow
  grad.addColorStop(1.0, '#0b1222');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
