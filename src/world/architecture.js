import * as THREE from 'three';
import { addCollider, getTerrainHeight } from './terrain.js';

export const FARM_PLOTS = [
  { id: 0, x: -34.5, z: -27.0, crop: null, stage: 0, watered: false, progress: 0 },
  { id: 1, x: -29.5, z: -27.0, crop: 'tomato', stage: 2, watered: true, progress: 0.72 },
  { id: 2, x: -24.5, z: -27.0, crop: null, stage: 0, watered: false, progress: 0 },
  { id: 3, x: -34.5, z: -31.5, crop: 'greens', stage: 3, watered: true, progress: 1.0 },
  { id: 4, x: -29.5, z: -31.5, crop: null, stage: 0, watered: false, progress: 0 },
  { id: 5, x: -24.5, z: -31.5, crop: 'sunflower', stage: 2, watered: true, progress: 0.65 }
];

function createGableRoof(w, h, d, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.5, 0);
  shape.lineTo(0, h);
  shape.lineTo(w * 0.5, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d * 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildArchitecture(scene, tex) {
  const group = new THREE.Group();
  const nightEmissives = []; // { mat, maxIntensity }
  const nightLights = []; // THREE.PointLight[]

  const matStuccoWarm = new THREE.MeshStandardMaterial({
    map: tex.stuccoWarm.map,
    normalMap: tex.stuccoWarm.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.85
  });
  const matStuccoCream = new THREE.MeshStandardMaterial({
    map: tex.stuccoCream.map,
    normalMap: tex.stuccoCream.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.85
  });
  const matStone = new THREE.MeshStandardMaterial({
    map: tex.paverWarm.map,
    normalMap: tex.paverWarm.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.88,
    color: '#c9c2b5'
  });
  const matWoodCedar = new THREE.MeshStandardMaterial({
    map: tex.woodCedar.map,
    normalMap: tex.woodCedar.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.72
  });
  const matWoodDark = new THREE.MeshStandardMaterial({
    map: tex.woodDark.map,
    normalMap: tex.woodDark.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.76
  });
  const matRoofTerra = new THREE.MeshStandardMaterial({
    map: tex.roofTerracotta.map,
    normalMap: tex.roofTerracotta.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.66
  });
  const matRoofSlate = new THREE.MeshStandardMaterial({
    map: tex.roofSlate.map,
    normalMap: tex.roofSlate.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.62
  });
  const matRoofEmerald = new THREE.MeshStandardMaterial({
    map: tex.roofEmerald.map,
    normalMap: tex.roofEmerald.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.62
  });
  const matDarkIron = new THREE.MeshStandardMaterial({
    color: '#22262c',
    roughness: 0.38,
    metalness: 0.78
  });
  const matWhiteTrim = new THREE.MeshStandardMaterial({
    color: '#f5f2eb',
    roughness: 0.62
  });
  const matGlassModern = new THREE.MeshPhysicalMaterial({
    color: '#9ec4d8',
    roughness: 0.08,
    metalness: 0.15,
    reflectivity: 0.9,
    clearcoat: 1.0,
    emissive: new THREE.Color('#ffcf86'),
    emissiveIntensity: 0.12
  });
  nightEmissives.push({ mat: matGlassModern, minIntensity: 0.04, maxIntensity: 1.35 });

  const matWarmWindow = new THREE.MeshStandardMaterial({
    color: '#e5d4b0',
    roughness: 0.14,
    metalness: 0.25,
    emissive: new THREE.Color('#ffbd62'),
    emissiveIntensity: 0.15
  });
  nightEmissives.push({ mat: matWarmWindow, minIntensity: 0.06, maxIntensity: 2.15 });

  const matLampBulb = new THREE.MeshStandardMaterial({
    color: '#fff4d6',
    emissive: new THREE.Color('#ffca78'),
    emissiveIntensity: 0.4,
    roughness: 0.15
  });
  nightEmissives.push({ mat: matLampBulb, minIntensity: 0.15, maxIntensity: 3.4 });

  const matStringBulb = new THREE.MeshStandardMaterial({
    color: '#fff0c8',
    emissive: new THREE.Color('#ffb854'),
    emissiveIntensity: 0.5,
    roughness: 0.1
  });
  nightEmissives.push({ mat: matStringBulb, minIntensity: 0.2, maxIntensity: 3.6 });

  const addBox = (parent, x, y, z, w, h, d, mat, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const addWindowWithMullions = (parent, x, y, z, w, h, isSide = false) => {
    const frameD = 0.14;
    if (!isSide) {
      addBox(parent, x, y, z, w + 0.18, h + 0.18, frameD, matWoodDark, false);
      addBox(parent, x, y, z + 0.03, w, h, 0.08, matWarmWindow, false);
      addBox(parent, x, y, z + 0.07, 0.06, h, 0.04, matWhiteTrim, false);
      addBox(parent, x, y, z + 0.07, w, 0.06, 0.04, matWhiteTrim, false);
      // Window sill & flower box
      addBox(parent, x, y - h * 0.5 - 0.12, z + 0.14, w + 0.22, 0.12, 0.28, matWoodCedar, false);
    } else {
      addBox(parent, x, y, z, frameD, h + 0.18, w + 0.18, matWoodDark, false);
      addBox(parent, x + Math.sign(x) * 0.03, y, z, 0.08, h, w, matWarmWindow, false);
    }
  };

  const glowSpriteMat = new THREE.SpriteMaterial({
    map: tex.glowSprite,
    color: '#ffd285',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const nightHalos = [];

  const addNightLight = (x, y, z, color = '#ffbe6b', intensity = 14, distance = 22) => {
    const halo = new THREE.Sprite(glowSpriteMat);
    halo.position.set(x, y, z);
    halo.scale.set(3.2, 3.2, 1);
    group.add(halo);
    nightHalos.push(halo);
    nightLights.push({ pos: new THREE.Vector3(x, y, z), color, maxIntensity: intensity, distance });
    return halo;
  };

  // =========================================================================
  // 1. PLAYER VILLA ("BIỆT THỰ BÌNH MINH") WITH 3 VISUAL UPGRADE TIERS
  // =========================================================================
  const homeGroup = new THREE.Group();
  const hx = -28;
  const hz = -11;
  const hy = getTerrainHeight(hx, hz);
  homeGroup.position.set(hx, hy, hz);
  addCollider(hx, hz, 11.2, 8.6);

  // Stone plinth & steps
  addBox(homeGroup, 0, 0.32, 0, 11.4, 0.64, 8.8, matStone);
  addBox(homeGroup, 0, 0.22, 5.8, 3.0, 0.44, 1.2, matStone);
  // Main 2-story warm cream stucco structure
  addBox(homeGroup, 0, 3.64, 0, 10.6, 6.0, 8.2, matStuccoWarm);
  // Horizontal cedar timber belt
  addBox(homeGroup, 0, 3.7, 0, 10.85, 0.24, 8.45, matWoodCedar);
  // Pitched terracotta tile roof with generous overhangs
  const homeRoof = createGableRoof(12.2, 2.8, 9.6, matRoofTerra);
  homeRoof.position.set(0, 6.62, 0);
  homeGroup.add(homeRoof);
  // Stone chimney
  addBox(homeGroup, 3.1, 7.6, -1.8, 0.95, 2.6, 0.95, matStone);
  // Front cedar veranda porch, columns, railings & steps
  addBox(homeGroup, 0, 0.42, 5.2, 8.4, 0.36, 2.6, matWoodCedar);
  addBox(homeGroup, 0, 3.55, 5.2, 8.8, 0.22, 2.9, matRoofTerra);
  for (const px of [-3.9, -1.8, 1.8, 3.9]) {
    addBox(homeGroup, px, 2.0, 6.3, 0.2, 3.0, 0.2, matWhiteTrim);
  }
  // Porch railing bars
  addBox(homeGroup, -2.85, 1.2, 6.3, 2.1, 0.1, 0.1, matWhiteTrim, false);
  addBox(homeGroup, 2.85, 1.2, 6.3, 2.1, 0.1, 0.1, matWhiteTrim, false);
  // Carved front oak door & brass handle
  addBox(homeGroup, 0, 1.85, 4.14, 1.45, 2.4, 0.14, matWoodDark);
  addBox(homeGroup, 0.48, 1.8, 4.24, 0.08, 0.24, 0.08, new THREE.MeshStandardMaterial({ color: '#e6b85c', metalness: 0.9, roughness: 0.2 }), false);
  // Windows
  addWindowWithMullions(homeGroup, -3.1, 2.25, 4.12, 1.65, 1.45);
  addWindowWithMullions(homeGroup, 3.1, 2.25, 4.12, 1.65, 1.45);
  addWindowWithMullions(homeGroup, -3.1, 5.15, 4.12, 1.55, 1.4);
  addWindowWithMullions(homeGroup, 0, 5.15, 4.12, 1.75, 1.4);
  addWindowWithMullions(homeGroup, 3.1, 5.15, 4.12, 1.55, 1.4);
  // Porch lantern sconce
  addBox(homeGroup, 1.15, 2.85, 4.28, 0.22, 0.34, 0.22, matLampBulb, false);
  addNightLight(hx + 1.15, hy + 2.85, hz + 5.2, '#ffc675', 14, 20);
  // Lush garden flower hedges flanking veranda
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#2e5d2c', roughness: 0.9 });
  const bloomMat = new THREE.MeshStandardMaterial({ color: '#e97d8e', roughness: 0.7 });
  for (const sx of [-4.4, 4.4]) {
    addBox(homeGroup, sx, 0.7, 6.2, 1.8, 0.8, 0.9, hedgeMat);
    for (let k = 0; k < 4; k++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), bloomMat);
      fl.position.set(sx - 0.55 + k * 0.36, 1.12, 6.2 + (k % 2 ? 0.14 : -0.14));
      homeGroup.add(fl);
    }
  }

  // Tier 2 Visual Upgrade: Side Glass Sunroom Conservatory & Garden Pergola
  const homeTier2Group = new THREE.Group();
  homeTier2Group.visible = false;
  addBox(homeTier2Group, 7.6, 0.3, 0.2, 4.6, 0.6, 6.2, matStone);
  addBox(homeTier2Group, 7.6, 2.0, 0.2, 4.2, 2.9, 5.6, matGlassModern);
  addBox(homeTier2Group, 7.6, 3.55, 0.2, 4.8, 0.24, 6.2, matWoodDark);
  for (let bz = -2.4; bz <= 2.4; bz += 0.8) {
    addBox(homeTier2Group, 7.6, 3.75, bz, 4.8, 0.16, 0.16, matWoodCedar, false);
  }
  homeGroup.add(homeTier2Group);

  // Tier 3 Visual Upgrade: Luxury Upper Glass Terrace, Golden Uplights & Garden Pond
  const homeTier3Group = new THREE.Group();
  homeTier3Group.visible = false;
  addBox(homeTier3Group, 0, 3.72, 5.2, 8.6, 0.14, 2.7, matWoodCedar);
  // Glass balcony balustrade
  addBox(homeTier3Group, 0, 4.3, 6.45, 8.4, 0.95, 0.08, matGlassModern, false);
  addBox(homeTier3Group, 0, 4.8, 6.45, 8.5, 0.08, 0.14, matWoodDark, false);
  // Decorative glowing garden columns along path
  for (const lx of [-2.4, 2.4]) {
    addBox(homeTier3Group, lx, 0.7, 8.2, 0.42, 1.4, 0.42, matStone);
    addBox(homeTier3Group, lx, 1.55, 8.2, 0.3, 0.32, 0.3, matLampBulb, false);
  }
  homeGroup.add(homeTier3Group);
  group.add(homeGroup);

  // =========================================================================
  // 2. QUÁN CAFÉ HOÀNG HÔN (LAKESIDE GLASS & CEDAR CAFÉ + FESTOON LIGHTS)
  // =========================================================================
  const cafeGroup = new THREE.Group();
  const cx = -26;
  const cz = 1.6;
  const cy = getTerrainHeight(cx, cz);
  cafeGroup.position.set(cx, cy, cz);
  addCollider(cx, cz, 12.0, 7.8);

  addBox(cafeGroup, 0, 0.28, 0, 12.2, 0.56, 8.0, matStone);
  addBox(cafeGroup, 0, 2.75, 0, 11.6, 4.4, 7.4, matStuccoCream);
  // Cedar vertical slat paneling accents
  for (let sx = -5.4; sx <= 5.4; sx += 0.45) {
    if (Math.abs(sx) < 4.5) continue;
    addBox(cafeGroup, sx, 2.75, 3.74, 0.14, 4.3, 0.08, matWoodCedar, false);
  }
  // Roof cornice & pitched terracotta roof
  addBox(cafeGroup, 0, 5.1, 0, 12.6, 0.34, 8.4, matWoodDark);
  const cafeRoof = createGableRoof(12.6, 2.1, 8.4, matRoofTerra);
  cafeRoof.position.set(0, 5.25, 0);
  cafeGroup.add(cafeRoof);
  // Huge warm glowing glass café storefront windows
  addBox(cafeGroup, -3.1, 2.35, 3.74, 3.9, 2.6, 0.12, matWarmWindow, false);
  addBox(cafeGroup, 3.1, 2.35, 3.74, 3.9, 2.6, 0.12, matWarmWindow, false);
  addBox(cafeGroup, 0, 1.9, 3.76, 1.55, 2.8, 0.14, matWoodDark);
  // Striped terracotta & cream fabric awning (tilted)
  const awningGroup = new THREE.Group();
  awningGroup.position.set(0, 3.85, 4.9);
  awningGroup.rotation.x = 0.24;
  const matAwningA = new THREE.MeshStandardMaterial({ color: '#bd4e36', roughness: 0.88 });
  const matAwningB = new THREE.MeshStandardMaterial({ color: '#f6efe2', roughness: 0.88 });
  for (let i = -5; i <= 5; i++) {
    addBox(awningGroup, i * 0.98, 0, 0, 0.98, 0.1, 2.4, i % 2 === 0 ? matAwningA : matAwningB);
  }
  cafeGroup.add(awningGroup);

  // Outdoor lakeside bistro patio tables, chairs & canvas parasols
  const parasolMat = new THREE.MeshStandardMaterial({ color: '#f7f1e3', roughness: 0.85, side: THREE.DoubleSide });
  for (const tx of [-3.8, 0, 3.8]) {
    const tz = 6.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 8), matWoodDark);
    pole.position.set(tx, 1.35, tz);
    pole.castShadow = true;
    cafeGroup.add(pole);
    const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.72, 0.08, 16), matWoodCedar);
    tabletop.position.set(tx, 0.86, tz);
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    cafeGroup.add(tabletop);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.48, 10), parasolMat);
    canopy.position.set(tx, 2.78, tz);
    canopy.castShadow = true;
    cafeGroup.add(canopy);
    // Two bistro chairs per table
    for (const side of [-1.05, 1.05]) {
      addBox(cafeGroup, tx + side, 0.48, tz, 0.44, 0.06, 0.44, matWoodCedar);
      addBox(cafeGroup, tx + side + Math.sign(side) * 0.18, 0.74, tz, 0.06, 0.48, 0.42, matDarkIron);
    }
  }

  // Magical glowing festoon string lights draped over the patio posts!
  const posts = [[-5.6, 7.2], [0, 7.5], [5.6, 7.2]];
  for (const [px, pz] of posts) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.6, 8), matWoodDark);
    p.position.set(px, 1.8, pz);
    p.castShadow = true;
    cafeGroup.add(p);
  }
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const bx = -5.4 + t * 10.8;
    const sag = Math.sin(t * Math.PI * 2) * -0.22;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), matStringBulb);
    bulb.position.set(bx, 3.45 + sag, 7.25);
    cafeGroup.add(bulb);
  }
  addNightLight(cx, cy + 3.4, cz + 6.4, '#ffb95c', 18, 25);
  group.add(cafeGroup);

  // =========================================================================
  // 3. SIÊU THỊ MINH TÂM (ORGANIC MARKET + PRODUCE STALLS)
  // =========================================================================
  const mktGroup = new THREE.Group();
  const mx = 26;
  const mz = -8.5;
  const my = getTerrainHeight(mx, mz);
  mktGroup.position.set(mx, my, mz);
  addCollider(mx, mz, 13.4, 8.8);

  addBox(mktGroup, 0, 0.28, 0, 13.6, 0.56, 9.0, matStone);
  addBox(mktGroup, 0, 2.9, 0, 13.0, 4.7, 8.4, matStuccoWarm);
  // Emerald architectural cornice & angled roof
  addBox(mktGroup, 0, 5.55, 0, 13.6, 0.9, 9.0, matRoofEmerald);
  addBox(mktGroup, 0, 5.05, 4.45, 13.2, 0.22, 0.65, matWoodCedar);
  // Wide glowing storefront windows & automatic glass entrance
  addBox(mktGroup, -3.9, 2.45, 4.24, 4.1, 2.5, 0.1, matWarmWindow, false);
  addBox(mktGroup, 3.9, 2.45, 4.24, 4.1, 2.5, 0.1, matWarmWindow, false);
  addBox(mktGroup, 0, 2.0, 4.25, 2.4, 2.9, 0.12, matGlassModern, false);
  // Fresh organic fruit & vegetable wooden crates outside
  const fruitHex = ['#e67e22', '#3aa347', '#d93829', '#f1c40f', '#9b59b6'];
  for (let i = 0; i < 5; i++) {
    const fx = -5.2 + i * 1.15;
    addBox(mktGroup, fx, 0.6, 5.15, 0.96, 0.65, 0.84, matWoodCedar);
    const prodMat = new THREE.MeshStandardMaterial({ color: fruitHex[i], roughness: 0.55 });
    for (let k = 0; k < 4; k++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), prodMat);
      fruit.position.set(fx - 0.2 + (k % 2) * 0.4, 1.0, 5.0 + Math.floor(k / 2) * 0.3);
      mktGroup.add(fruit);
    }
  }
  addNightLight(mx, my + 4.0, mz + 5.6, '#ffdfa0', 16, 24);
  group.add(mktGroup);

  // =========================================================================
  // 4. VĂN PHÒNG BÌNH MINH STUDIO (MODERN GLASS & WALNUT TOWER)
  // =========================================================================
  const offGroup = new THREE.Group();
  const ox = 28;
  const oz = -32;
  const oy = getTerrainHeight(ox, oz);
  offGroup.position.set(ox, oy, oz);
  addCollider(ox, oz, 14.0, 9.8);

  addBox(offGroup, 0, 0.35, 0, 14.4, 0.7, 10.2, matStone);
  addBox(offGroup, 0, 6.2, 0, 13.6, 11.2, 9.4, matStuccoCream);
  // 3 stories of glass curtain wall + cantilevered walnut floor slabs + vertical louvers
  for (let fl = 0; fl < 3; fl++) {
    const fy = 2.4 + fl * 3.4;
    addBox(offGroup, 0, fy, 4.74, 11.8, 2.2, 0.14, matGlassModern, false);
    addBox(offGroup, 0, fy, -4.74, 11.8, 2.2, 0.14, matGlassModern, false);
    addBox(offGroup, 0, fy + 1.4, 0, 14.4, 0.36, 10.3, matWoodCedar);
    // Vertical architectural timber louvers on flanks
    for (let lx = -5.4; lx <= 5.4; lx += 1.8) {
      addBox(offGroup, lx, fy, 4.86, 0.14, 2.2, 0.24, matWoodDark, false);
    }
  }
  // Rooftop sky-garden pergola & lush planters
  addBox(offGroup, 0, 12.0, 0, 14.0, 0.45, 9.8, matDarkIron);
  addBox(offGroup, -3.2, 12.55, 2.6, 5.2, 0.65, 1.5, hedgeMat);
  addBox(offGroup, 3.2, 12.55, -2.0, 4.8, 0.65, 1.5, hedgeMat);
  addNightLight(ox, oy + 4.2, oz + 6.4, '#ffe4b5', 16, 25);
  group.add(offGroup);

  // =========================================================================
  // 5. TRẠM XĂNG BÌNH MINH (ILLUMINATED MODERN CANOPY)
  // =========================================================================
  const fuelGroup = new THREE.Group();
  const fx = 48;
  const fz = 1.5;
  const fy = getTerrainHeight(fx, fz);
  fuelGroup.position.set(fx, fy, fz);
  addCollider(fx, fz, 5.4, 1.7);

  addBox(fuelGroup, 0, 4.6, 0, 11.6, 0.72, 7.4, matWhiteTrim);
  addBox(fuelGroup, 0, 4.62, 0, 11.75, 0.28, 7.55, new THREE.MeshStandardMaterial({ color: '#d4512e', roughness: 0.4 }));
  addBox(fuelGroup, -4.0, 2.2, 0, 0.56, 4.4, 0.56, matDarkIron);
  addBox(fuelGroup, 4.0, 2.2, 0, 0.56, 4.4, 0.56, matDarkIron);
  addBox(fuelGroup, 0, 0.22, 0, 5.4, 0.44, 1.7, matStone);
  const pumpMat = new THREE.MeshStandardMaterial({ color: '#d95333', roughness: 0.35, metalness: 0.25 });
  for (const px of [-1.45, 1.45]) {
    addBox(fuelGroup, px, 1.25, 0, 0.78, 1.75, 0.58, pumpMat);
    addBox(fuelGroup, px, 1.58, 0.31, 0.54, 0.44, 0.04, matLampBulb, false);
  }
  addNightLight(fx, fy + 4.1, fz, '#fff0d4', 18, 22);
  group.add(fuelGroup);

  // =========================================================================
  // 6. VƯỜN NÔNG TRẠI CỘNG ĐỒNG & 6 DYNAMIC 3D CROP PLOTS
  // =========================================================================
  const farmGroup = new THREE.Group();
  const farmX = -32;
  const farmZ = -32;
  const farmY = getTerrainHeight(farmX, farmZ);
  addCollider(farmX - 7.5, farmZ - 4.0, 4.8, 4.0);
  // Rustic timber garden shed
  const shed = new THREE.Group();
  shed.position.set(farmX - 7.5, farmY, farmZ - 4.0);
  addBox(shed, 0, 1.55, 0, 4.6, 3.1, 3.8, matWoodCedar);
  const shedRoof = createGableRoof(5.4, 1.4, 4.4, matRoofSlate);
  shedRoof.position.set(0, 3.1, 0);
  shed.add(shedRoof);
  addBox(shed, 0, 1.15, 1.94, 1.1, 2.0, 0.1, matWoodDark);
  farmGroup.add(shed);

  const soilDryMat = new THREE.MeshStandardMaterial({ color: '#5c412c', roughness: 0.96 });
  const soilWetMat = new THREE.MeshStandardMaterial({ color: '#332215', roughness: 0.72 });
  const plotVisuals = [];

  for (const plot of FARM_PLOTS) {
    const py = getTerrainHeight(plot.x, plot.z);
    const bed = new THREE.Group();
    bed.position.set(plot.x, py, plot.z);
    addBox(bed, 0, 0.24, 0, 3.6, 0.48, 2.5, matWoodCedar);
    const soil = addBox(bed, 0, 0.46, 0, 3.25, 0.12, 2.15, soilDryMat, false);
    const cropHolder = new THREE.Group();
    cropHolder.position.set(0, 0.52, 0);
    bed.add(cropHolder);
    farmGroup.add(bed);
    plotVisuals.push({ plot, soil, cropHolder, lastKey: '' });
  }
  group.add(farmGroup);

  const cropLeafMat = new THREE.MeshStandardMaterial({ color: '#347d2c', roughness: 0.75 });
  const cropBrightMat = new THREE.MeshStandardMaterial({ color: '#52ad38', roughness: 0.7 });
  const tomatoMat = new THREE.MeshStandardMaterial({ color: '#e5392a', roughness: 0.35 });
  const petalMat = new THREE.MeshStandardMaterial({ color: '#f7c92a', roughness: 0.65 });
  const centerMat = new THREE.MeshStandardMaterial({ color: '#472c18', roughness: 0.9 });

  function rebuildCropMesh(holder, crop, stage) {
    while (holder.children.length) holder.remove(holder.children[0]);
    if (!crop || stage <= 0) return;
    for (let ix = -1; ix <= 1; ix++) {
      for (const iz of [-0.5, 0.5]) {
        const px = ix * 0.92;
        if (stage === 1) {
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 6), cropBrightMat);
          sp.position.set(px, 0.17, iz);
          sp.castShadow = true;
          holder.add(sp);
        } else if (stage === 2) {
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), cropLeafMat);
          bush.position.set(px, 0.28, iz);
          bush.castShadow = true;
          holder.add(bush);
        } else if (crop === 'tomato') {
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), cropLeafMat);
          bush.position.set(px, 0.38, iz);
          bush.castShadow = true;
          holder.add(bush);
          for (const [dx, dy, dz] of [[0.24, 0.44, 0.22], [-0.22, 0.36, 0.2], [0.1, 0.54, -0.24]]) {
            const tm = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), tomatoMat);
            tm.position.set(px + dx, dy, iz + dz);
            holder.add(tm);
          }
        } else if (crop === 'greens') {
          const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), cropBrightMat);
          head.scale.set(1.15, 0.72, 1.15);
          head.position.set(px, 0.26, iz);
          head.castShadow = true;
          holder.add(head);
        } else if (crop === 'sunflower') {
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.15, 6), cropLeafMat);
          stem.position.set(px, 0.57, iz);
          stem.castShadow = true;
          holder.add(stem);
          const head = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12), petalMat);
          head.rotation.x = Math.PI * 0.42;
          head.position.set(px, 1.16, iz + 0.06);
          holder.add(head);
          const ctr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), centerMat);
          ctr.rotation.x = Math.PI * 0.42;
          ctr.position.set(px, 1.16, iz + 0.08);
          holder.add(ctr);
        }
      }
    }
  }

  function syncFarmVisuals() {
    for (const pv of plotVisuals) {
      pv.soil.material = pv.plot.watered ? soilWetMat : soilDryMat;
      const key = `${pv.plot.crop || 'none'}_${pv.plot.stage}`;
      if (key !== pv.lastKey) {
        pv.lastKey = key;
        rebuildCropMesh(pv.cropHolder, pv.plot.crop, pv.plot.stage);
      }
    }
  }
  syncFarmVisuals();

  // =========================================================================
  // 7. CÔNG VIÊN TRUNG TÂM & ĐÀI PHUN NƯỚC ĐA TẦNG
  // =========================================================================
  const parkGroup = new THREE.Group();
  const pkX = 0;
  const pkZ = -17;
  const pkY = 2.15;
  parkGroup.position.set(pkX, pkY, pkZ);
  addCollider(pkX, pkZ, 4.6, 4.6);

  const ftnWaterMat = new THREE.MeshPhysicalMaterial({
    color: '#3899b0',
    roughness: 0.06,
    metalness: 0.1,
    transmission: 0.3,
    clearcoat: 1.0
  });
  const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 2.95, 0.65, 28), matStone);
  basinOuter.position.y = 0.32;
  basinOuter.castShadow = true;
  basinOuter.receiveShadow = true;
  parkGroup.add(basinOuter);
  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.12, 28), ftnWaterMat);
  basinWater.position.y = 0.58;
  parkGroup.add(basinWater);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.85, 18), matStone);
  pedestal.position.y = 1.3;
  pedestal.castShadow = true;
  parkGroup.add(pedestal);
  const midBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.72, 0.42, 24), matStone);
  midBowl.position.y = 2.15;
  midBowl.castShadow = true;
  parkGroup.add(midBowl);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.95, 14), matStone);
  spire.position.y = 2.75;
  spire.castShadow = true;
  parkGroup.add(spire);

  // Animated glistening fountain water droplets
  const sprayCount = 140;
  const sprayGeo = new THREE.BufferGeometry();
  const sprayPos = new Float32Array(sprayCount * 3);
  const spraySeeds = new Float32Array(sprayCount * 3);
  for (let i = 0; i < sprayCount; i++) {
    spraySeeds[i * 3] = Math.random(); // phase
    spraySeeds[i * 3 + 1] = Math.random() * Math.PI * 2; // angle
    spraySeeds[i * 3 + 2] = 0.45 + Math.random() * 1.15; // radial speed
  }
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = new THREE.PointsMaterial({
    color: '#dff6ff',
    size: 0.18,
    transparent: true,
    opacity: 0.82,
    depthWrite: false
  });
  const fountainSpray = new THREE.Points(sprayGeo, sprayMat);
  parkGroup.add(fountainSpray);

  // Park benches around the plaza
  const addBench = (parent, bx, by, bz, rotY) => {
    const b = new THREE.Group();
    b.position.set(bx, by, bz);
    b.rotation.y = rotY;
    addBox(b, 0, 0.5, 0, 2.2, 0.08, 0.55, matWoodCedar);
    addBox(b, 0, 0.9, -0.22, 2.2, 0.42, 0.08, matWoodCedar);
    addBox(b, -0.88, 0.28, 0, 0.1, 0.54, 0.5, matDarkIron);
    addBox(b, 0.88, 0.28, 0, 0.1, 0.54, 0.5, matDarkIron);
    parent.add(b);
  };
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + Math.PI * 0.25;
    addBench(parkGroup, Math.cos(a) * 6.9, 0, Math.sin(a) * 6.9, -a - Math.PI * 0.5);
  }
  // Lakefront viewing benches
  addBench(group, 6, 2.13, 18.2, Math.PI);
  addBench(group, 22, 2.13, 18.2, Math.PI);
  addBench(group, -32, 2.13, 18.2, Math.PI);
  group.add(parkGroup);

  // =========================================================================
  // 8. BẾN THUYỀN GỖ & DU THUYỀN BUỒM TRÊN HỒ PHẢN CHIẾU
  // =========================================================================
  const pierGroup = new THREE.Group();
  const pierX = -12;
  const zStart = 18.2;
  const zEnd = 46.2;
  const deckY = 0.96;
  // Individual planked pier deck
  addBox(pierGroup, pierX, deckY, (zStart + zEnd) * 0.5, 4.4, 0.2, zEnd - zStart, matWoodCedar);
  // T-head fishing platform at pier tip
  addBox(pierGroup, pierX, deckY, zEnd - 1.5, 7.6, 0.2, 3.6, matWoodCedar);
  for (let pz = zStart + 1.5; pz <= zEnd; pz += 4.5) {
    for (const sx of [-2.0, 2.0]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 5.6, 8), matWoodDark);
      piling.position.set(pierX + sx, deckY - 1.85, pz);
      piling.castShadow = true;
      pierGroup.add(piling);
    }
    if (pz > 24 && Math.abs((pz - zStart) % 9) < 3) {
      addBox(pierGroup, pierX + 2.0, deckY + 1.1, pz, 0.26, 0.36, 0.26, matLampBulb, false);
      addNightLight(pierX + 2.0, deckY + 1.25, pz, '#ffbc66', 12, 18);
    }
  }
  addBench(pierGroup, pierX - 2.6, deckY + 0.1, zEnd - 1.5, Math.PI * 0.5);
  group.add(pierGroup);

  // Sculpted Sailboat gently bobbing next to the pier
  const boatGroup = new THREE.Group();
  boatGroup.position.set(pierX + 5.6, 0.08, zEnd - 5.0);
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 3.2);
  hullShape.quadraticCurveTo(1.2, 1.4, 1.15, -2.5);
  hullShape.lineTo(-1.15, -2.5);
  hullShape.quadraticCurveTo(-1.2, 1.4, 0, 3.2);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.78, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08 });
  hullGeo.rotateX(Math.PI / 2);
  const hullMat = new THREE.MeshPhysicalMaterial({ color: '#f4f2ec', roughness: 0.22, clearcoat: 0.85 });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.65;
  hull.castShadow = true;
  boatGroup.add(hull);
  // Navy hull waterline stripe & teak deck
  const teakDeck = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 4.6), matWoodCedar);
  teakDeck.position.set(0, 0.68, -0.1);
  boatGroup.add(teakDeck);
  addBox(boatGroup, 0, 1.0, -0.6, 1.25, 0.58, 1.85, hullMat);
  addBox(boatGroup, 0, 1.05, 0.34, 1.05, 0.32, 0.08, matGlassModern, false);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 5.6, 10), matWhiteTrim);
  mast.position.set(0, 3.4, 0.5);
  mast.castShadow = true;
  boatGroup.add(mast);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 8), matWhiteTrim);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 1.5, -0.9);
  boatGroup.add(boom);
  // Crisp billowing canvas main sail & jib
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 4.5);
  sailShape.quadraticCurveTo(-1.1, 2.1, -2.5, 0.15);
  sailShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(sailShape);
  sailGeo.rotateY(Math.PI / 2);
  const sailMat = new THREE.MeshStandardMaterial({ color: '#fbf7ed', roughness: 0.78, side: THREE.DoubleSide });
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0.04, 1.5, 0.45);
  sail.castShadow = true;
  boatGroup.add(sail);
  group.add(boatGroup);

  // =========================================================================
  // 9. NEIGHBORHOOD VILLAS & STREET LAMPS
  // =========================================================================
  const addCottage = (x, z, w, h, d, roofMat, wallMat = matStuccoWarm) => {
    const y = getTerrainHeight(x, z);
    addCollider(x, z, w, d);
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    addBox(cg, 0, 0.3, 0, w + 0.4, 0.6, d + 0.4, matStone);
    addBox(cg, 0, 0.6 + h * 0.5, 0, w, h, d, wallMat);
    const rf = createGableRoof(w + 1.2, 2.3, d + 1.0, roofMat);
    rf.position.set(0, 0.6 + h, 0);
    cg.add(rf);
    addBox(cg, 0, 1.65, d * 0.5 + 0.06, 1.3, 2.2, 0.12, matWoodDark);
    addWindowWithMullions(cg, -w * 0.28, 2.2, d * 0.5 + 0.05, 1.4, 1.3);
    addWindowWithMullions(cg, w * 0.28, 2.2, d * 0.5 + 0.05, 1.4, 1.3);
    if (h >= 5.0) {
      addWindowWithMullions(cg, -w * 0.28, 4.7, d * 0.5 + 0.05, 1.35, 1.25);
      addWindowWithMullions(cg, w * 0.28, 4.7, d * 0.5 + 0.05, 1.35, 1.25);
    }
    group.add(cg);
  };

  addCottage(-48, -11, 8.8, 4.6, 7.2, matRoofSlate, matStuccoCream);
  addCottage(-48, -31, 9.4, 5.4, 7.6, matRoofTerra, matStuccoWarm);
  addCottage(48, -26, 9.2, 5.2, 7.4, matRoofTerra, matStuccoCream);
  addCottage(4, -36, 8.8, 4.8, 7.2, matRoofEmerald, matStuccoWarm);
  addCottage(-12, -36, 8.6, 4.6, 6.8, matRoofSlate, matStuccoCream);

  // Elegant Victorian Boulevard Street Lamps
  const lampCoords = [
    [-44, 16.3], [-22, 16.3], [-2, 16.3], [18, 16.3], [38, 16.3], [54, 16.3],
    [-40, -40.5], [-10, -40.5], [16, -40.5], [44, -40.5],
    [-56.5, -17], [56.5, -17], [0, -5], [0, -29]
  ];
  lampCoords.forEach(([lx, lz], i) => {
    const ly = getTerrainHeight(lx, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 4.8, 8), matDarkIron);
    pole.position.set(lx, ly + 2.4, lz);
    pole.castShadow = true;
    group.add(pole);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 6), matDarkIron);
    cap.position.set(lx, ly + 5.05, lz);
    group.add(cap);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.42, 6), matLampBulb);
    lantern.position.set(lx, ly + 4.74, lz);
    group.add(lantern);
    if (i < 7) {
      addNightLight(lx, ly + 4.5, lz, '#ffbe6a', 14, 22);
    }
  });

  scene.add(group);

  function setHomeTier(tier) {
    homeTier2Group.visible = tier >= 2;
    homeTier3Group.visible = tier >= 3;
  }

  function updateArchitecture(elapsed, nightFactor) {
    // Smooth dusk/night warm architectural glow
    for (const item of nightEmissives) {
      item.mat.emissiveIntensity =
        item.minIntensity + (item.maxIntensity - item.minIntensity) * nightFactor;
    }
    glowSpriteMat.opacity = Math.min(0.88, nightFactor * 0.95);
    // Gentle sailboat bobbing on the reflective lake
    boatGroup.position.y = 0.06 + Math.sin(elapsed * 1.45) * 0.08;
    boatGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.04;
    boatGroup.rotation.x = Math.cos(elapsed * 0.9) * 0.025;
    // Glistening fountain spray arcs
    const pArr = fountainSpray.geometry.attributes.position.array;
    for (let i = 0; i < sprayCount; i++) {
      const t = (elapsed * 0.95 + spraySeeds[i * 3]) % 1.0;
      const ang = spraySeeds[i * 3 + 1];
      const rad = spraySeeds[i * 3 + 2] * t * 1.55;
      const y = 3.15 + 1.45 * t - 3.9 * t * t;
      pArr[i * 3] = Math.cos(ang) * rad;
      pArr[i * 3 + 1] = Math.max(0.62, y);
      pArr[i * 3 + 2] = Math.sin(ang) * rad;
    }
    fountainSpray.geometry.attributes.position.needsUpdate = true;
  }

  return { setHomeTier, syncFarmVisuals, updateArchitecture, lampAnchors: nightLights };
}
