import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTex(canvas, repeatX = 1, repeatY = 1, isSRGB = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalCanvas(heightCanvas, strength = 2.0) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const dstCtx = out.getContext('2d');
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;
  const sample = (x, y) => src[((((y + h) % h) * w + ((x + w) % w)) << 2)] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1.0);
      const idx = (y * w + x) << 2;
      dst[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  dstCtx.putImageData(dstImg, 0, 0);
  return out;
}

function buildAsphaltSet() {
  const S = 256;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');

  cCtx.fillStyle = '#2d323a';
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);

  const grad = cCtx.createLinearGradient(0, 0, S, 0);
  grad.addColorStop(0, 'rgba(18,20,24,0.22)');
  grad.addColorStop(0.26, 'rgba(72,78,88,0.14)');
  grad.addColorStop(0.5, 'rgba(20,22,26,0.16)');
  grad.addColorStop(0.74, 'rgba(72,78,88,0.14)');
  grad.addColorStop(1, 'rgba(18,20,24,0.22)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const b = 36 + Math.random() * 44;
    cCtx.fillStyle = `rgb(${b},${b + 2},${b + 5})`;
    cCtx.fillRect(x, y, 1.5, 1.5);
    const hb = 98 + Math.random() * 60;
    hCtx.fillStyle = `rgb(${hb},${hb},${hb})`;
    hCtx.fillRect(x, y, 1.5, 1.5);
  }

  // Crisp center dashed divider & shoulder lines
  cCtx.fillStyle = 'rgba(240, 236, 218, 0.9)';
  cCtx.fillRect(S * 0.5 - 3, 20, 6, 108);
  cCtx.fillStyle = 'rgba(222, 226, 230, 0.44)';
  cCtx.fillRect(11, 0, 4, S);
  cCtx.fillRect(S - 15, 0, 4, S);

  return {
    map: finalizeTex(col, 1, 1, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.4), 1, 1, false)
  };
}

function buildPaverSet(warm = false) {
  const S = 256;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');

  cCtx.fillStyle = warm ? '#786b5c' : '#6c6f73';
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#363636';
  hCtx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 4;
  const tw = S / cols;
  const th = S / rows;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (tw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * tw + offset + 2;
      const y = r * th + 2;
      const v = (Math.random() - 0.5) * 18;
      const R = Math.round((warm ? 198 : 188) + v);
      const G = Math.round((warm ? 184 : 186) + v);
      const B = Math.round((warm ? 164 : 180) + v);
      cCtx.fillStyle = `rgb(${R},${G},${B})`;
      cCtx.fillRect(x, y, tw - 4, th - 4);
      hCtx.fillStyle = '#dadada';
      hCtx.fillRect(x + 1, y + 1, tw - 6, th - 6);
    }
  }
  return {
    map: finalizeTex(col, 1, 1, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.8), 1, 1, false)
  };
}

function buildWoodSet(baseHex = '#9c6c44') {
  const S = 256;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#a0a0a0';
  hCtx.fillRect(0, 0, S, S);

  const planks = 8;
  const ph = S / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const tint = (Math.random() - 0.5) * 24;
    cCtx.fillStyle = tint > 0 ? `rgba(255,235,210,${tint / 255})` : `rgba(30,15,5,${-tint / 255})`;
    cCtx.fillRect(0, y0, S, ph);
    cCtx.fillStyle = 'rgba(28,16,8,0.65)';
    cCtx.fillRect(0, y0, S, 2);
    hCtx.fillStyle = '#242424';
    hCtx.fillRect(0, y0, S, 2.5);
    for (let g = 0; g < 22; g++) {
      const gy = y0 + 2 + Math.random() * (ph - 4);
      cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(42,22,8,0.14)' : 'rgba(255,220,180,0.09)';
      cCtx.fillRect(0, gy, S, 1.2);
    }
  }
  return {
    map: finalizeTex(col, 1, 1, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.6), 1, 1, false)
  };
}

function buildRoofTileSet(baseR = 178, baseG = 78, baseB = 54) {
  const S = 256;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');

  cCtx.fillStyle = `rgb(${baseR - 35},${baseG - 22},${baseB - 18})`;
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#303030';
  hCtx.fillRect(0, 0, S, S);

  const rows = 8;
  const cols = 10;
  const tw = S / cols;
  const th = S / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * tw;
      const y = r * th;
      const v = (Math.random() - 0.5) * 22;
      const grad = cCtx.createLinearGradient(x, y, x + tw, y + th);
      grad.addColorStop(0, `rgb(${Math.min(255, baseR + 22 + v)},${Math.min(255, baseG + 14 + v)},${Math.min(255, baseB + 10 + v)})`);
      grad.addColorStop(0.65, `rgb(${baseR + v},${baseG + v},${baseB + v})`);
      grad.addColorStop(1, `rgb(${Math.max(0, baseR - 42 + v)},${Math.max(0, baseG - 26 + v)},${Math.max(0, baseB - 20 + v)})`);
      cCtx.fillStyle = grad;
      cCtx.fillRect(x + 1, y + 1, tw - 2, th - 2);
      hCtx.fillStyle = '#dcdcdc';
      hCtx.fillRect(x + 2, y + 2, tw - 4, th - 5);
    }
  }
  return {
    map: finalizeTex(col, 2, 2, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 2.2), 2, 2, false)
  };
}

function buildStuccoSet(hex = '#f3ece0') {
  const S = 128;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');
  cCtx.fillStyle = hex;
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const a = Math.random() * 0.06;
    cCtx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(80,68,52,${a})`;
    cCtx.fillRect(x, y, 2, 2);
    const hv = 112 + Math.random() * 32;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }
  return {
    map: finalizeTex(col, 2, 2, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.0), 2, 2, false)
  };
}

function buildGrassGroundDetail() {
  const S = 256;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');
  cCtx.fillStyle = '#d6dacd';
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 5500; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const g = 185 + Math.random() * 68;
    cCtx.fillStyle = `rgb(${g - 14},${g},${g - 22})`;
    cCtx.fillRect(x, y, 2, 3);
    const hv = 96 + Math.random() * 64;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }
  return {
    map: finalizeTex(col, 28, 28, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.1), 28, 28, false)
  };
}

function buildBarkSet() {
  const S = 128;
  const col = makeCanvas(S, S);
  const hgt = makeCanvas(S, S);
  const cCtx = col.getContext('2d');
  const hCtx = hgt.getContext('2d');
  cCtx.fillStyle = '#5a402c';
  cCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * S;
    const w = 1.5 + Math.random() * 3.5;
    cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(34,20,12,0.45)' : 'rgba(130,98,70,0.28)';
    cCtx.fillRect(x, 0, w, S);
    hCtx.fillStyle = Math.random() > 0.5 ? '#3c3c3c' : '#c4c4c4';
    hCtx.fillRect(x, 0, w, S);
  }
  return {
    map: finalizeTex(col, 1, 2, true),
    normalMap: finalizeTex(heightToNormalCanvas(hgt, 1.8), 1, 2, false)
  };
}

function buildCloudSpriteTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const puffs = [
    [64, 67, 36],
    [41, 72, 26],
    [88, 71, 27],
    [54, 54, 28],
    [76, 55, 25]
  ];
  for (const [px, py, r] of puffs) {
    const g = ctx.createRadialGradient(px, py - r * 0.2, r * 0.1, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.55, 'rgba(244,248,255,0.52)');
    g.addColorStop(1, 'rgba(230,238,248,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 1, 1, true);
}

// Soft radial light-bloom glow sprite (renders silky golden lamp & headlight halos at zero GPU cost!)
function buildGlowSpriteTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 244, 210, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 200, 110, 0.58)');
  g.addColorStop(0.65, 'rgba(255, 165, 72, 0.18)');
  g.addColorStop(1, 'rgba(255, 140, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finalizeTex(c, 1, 1, true);
}

export function createProceduralTextures() {
  return {
    asphalt: buildAsphaltSet(),
    paverLight: buildPaverSet(false),
    paverWarm: buildPaverSet(true),
    woodCedar: buildWoodSet('#9c6b42'),
    woodDark: buildWoodSet('#5c3d26'),
    roofTerracotta: buildRoofTileSet(176, 76, 52),
    roofSlate: buildRoofTileSet(68, 82, 96),
    roofEmerald: buildRoofTileSet(52, 102, 76),
    stuccoWarm: buildStuccoSet('#f4ede0'),
    stuccoCream: buildStuccoSet('#ece4d4'),
    groundDetail: buildGrassGroundDetail(),
    bark: buildBarkSet(),
    cloudSprite: buildCloudSpriteTexture(),
    glowSprite: buildGlowSpriteTexture()
  };
}
