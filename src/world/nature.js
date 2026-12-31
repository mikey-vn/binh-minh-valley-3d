import * as THREE from 'three';
import { getTerrainHeight, isRoad, isSidewalk, hash2 } from './terrain.js';

export function buildNatureAndAtmosphere(scene, tex, quality = 'high') {
  const group = new THREE.Group();
  const windUniforms = { uTime: { value: 0 }, uWind: { value: 1.0 } };

  const applyWindSway = (mat, strength = 0.22) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWind = windUniforms.uWind;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWind;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hWeight = clamp(position.y, 0.0, 2.0);
           vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             instOrigin = instanceMatrix * instOrigin;
           #endif
           float swayPhase = uTime * 2.1 + instOrigin.x * 0.22 + instOrigin.z * 0.18;
           transformed.x += sin(swayPhase) * ${strength.toFixed(3)} * hWeight * uWind;
           transformed.z += cos(swayPhase * 0.85) * ${(strength * 0.65).toFixed(3)} * hWeight * uWind;`
        );
    };
  };

  // =========================================================================
  // 1. INSTANCED 3D SWAYING MEADOW GRASS & WILDFLOWERS (UNITY-STYLE FOLIAGE!)
  // =========================================================================
  const grassCount = quality === 'high' ? 1850 : 900;
  const bladeGeo = new THREE.ConeGeometry(0.14, 0.72, 3);
  bladeGeo.translate(0, 0.36, 0);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.0,
    side: THREE.DoubleSide
  });
  applyWindSway(grassMat, 0.22);

  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  grassInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < grassCount * 3 && placed < grassCount; i++) {
    const gx = (hash2(i, 1.7) - 0.5) * 164;
    const gz = -82 + hash2(i, 8.3) * 108;
    if (isRoad(gx, gz) || isSidewalk(gx, gz)) continue;
    const gy = getTerrainHeight(gx, gz);
    if (gy < 1.85 || gy > 16.0) continue;
    // Keep building footprints clear
    if (Math.abs(gx + 28) < 8 && Math.abs(gz + 11) < 7) continue;
    if (Math.abs(gx + 26) < 8 && Math.abs(gz - 1.6) < 6) continue;
    if (Math.abs(gx - 26) < 9 && Math.abs(gz + 8.5) < 7) continue;
    if (Math.abs(gx - 28) < 9 && Math.abs(gz + 32) < 8) continue;

    dummy.position.set(gx, gy - 0.03, gz);
    dummy.rotation.set((hash2(i, 2.2) - 0.5) * 0.25, hash2(i, 4.1) * Math.PI * 2, (hash2(i, 6.4) - 0.5) * 0.25);
    const sc = 0.72 + hash2(i, 9.1) * 0.95;
    dummy.scale.set(sc, sc * (0.85 + hash2(i, 3.5) * 0.65), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);

    const gHue = 0.24 + hash2(i, 5.5) * 0.08;
    const gLight = 0.28 + hash2(i, 7.2) * 0.16;
    cTmp.setHSL(gHue, 0.48, gLight);
    grassInst.setColorAt(placed, cTmp);
    placed++;
  }
  grassInst.count = placed;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  group.add(grassInst);

  // Wildflower clusters scattered through meadows & park
  const flowerCount = quality === 'high' ? 380 : 180;
  const flowerGeo = new THREE.DodecahedronGeometry(0.12, 0);
  flowerGeo.translate(0, 0.46, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 });
  applyWindSway(flowerMat, 0.2);
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const flowerColors = ['#fff5d6', '#f4a4b8', '#ffd166', '#9ec5ff', '#ffffff'];
  let fPlaced = 0;
  for (let i = 0; i < flowerCount * 3 && fPlaced < flowerCount; i++) {
    const fx = (hash2(i + 900, 2.3) - 0.5) * 145;
    const fz = -68 + hash2(i + 900, 7.1) * 90;
    if (isRoad(fx, fz) || isSidewalk(fx, fz)) continue;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 1.9 || fy > 11.0) continue;
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(0, hash2(i, 1.1) * Math.PI, 0);
    const sc = 0.72 + hash2(i, 4.9) * 0.85;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(fPlaced, dummy.matrix);
    cTmp.set(flowerColors[i % flowerColors.length]);
    flowerInst.setColorAt(fPlaced, cTmp);
    fPlaced++;
  }
  flowerInst.count = fPlaced;
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  group.add(flowerInst);

  // =========================================================================
  // 2. MULTI-SPECIES LAYERED TREES (INSTANCED TRUNKS + CANOPIES FOR 60FPS)
  // =========================================================================
  const barkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    normalMap: tex.bark.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.92,
    envMapIntensity: 0.0
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, envMapIntensity: 0.0 });
  const broadLeafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.80, envMapIntensity: 0.0 });
  applyWindSway(pineLeafMat, 0.08);
  applyWindSway(broadLeafMat, 0.11);

  const pineEntries = [];
  const broadEntries = [];

  // Curated park, lakeside & avenue hero trees
  const curatedBroad = [
    [-9.5, -10.5, 1.15, 'sakura'], [9.5, -10.5, 1.1, 'sakura'],
    [-9.5, -23.5, 1.2, 'green'], [9.5, -23.5, 1.12, 'autumn'],
    [-39, 1.5, 1.22, 'green'], [-15.5, -15, 1.05, 'sakura'],
    [15.5, -16, 1.15, 'green'], [39, -15, 1.2, 'autumn'],
    [-40, -21, 1.25, 'green'], [14, -31, 1.1, 'green'],
    [40, -5, 1.05, 'sakura'], [-6, 4.5, 1.05, 'green'],
    [16, 19.5, 1.1, 'sakura'], [-38, 19.2, 1.15, 'green']
  ];
  for (const [x, z, sc, tint] of curatedBroad) {
    broadEntries.push({ x, y: getTerrainHeight(x, z), z, sc, tint });
  }

  // Surrounding lush valley & mountain pine/broadleaf forests
  const forestTotal = quality === 'high' ? 185 : 120;
  for (let i = 0; i < forestTotal; i++) {
    const a = hash2(i, 1.3) * Math.PI * 2;
    const rad = 66 + hash2(i, 4.7) * 90;
    const tx = Math.cos(a) * rad;
    const tz = Math.sin(a) * rad - 18;
    if (tz > 18) continue;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 1.8 || ty > 36) continue;
    if (isRoad(tx, tz) || isSidewalk(tx, tz)) continue;
    const sc = 0.85 + hash2(i, 9.2) * 0.95;
    if (hash2(i, 3.1) > 0.32) {
      pineEntries.push({ x: tx, y: ty, z: tz, sc });
    } else {
      const tint = hash2(i, 7.7) > 0.78 ? 'autumn' : 'green';
      broadEntries.push({ x: tx, y: ty, z: tz, sc, tint });
    }
  }

  // Build Instanced Pine Trees (trunk + 4 tiered irregular boughs)
  const pineTrunkGeo = new THREE.CylinderGeometry(0.14, 0.32, 4.0, 7);
  pineTrunkGeo.translate(0, 2.0, 0);
  const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, barkMat, pineEntries.length);
  pineTrunks.castShadow = true;
  pineTrunks.receiveShadow = true;

  const pineConeGeo = new THREE.ConeGeometry(2.1, 2.5, 8);
  pineConeGeo.translate(0, 1.25, 0);
  const pineCones = new THREE.InstancedMesh(pineConeGeo, pineLeafMat, pineEntries.length * 4);
  pineCones.castShadow = true;
  pineCones.receiveShadow = true;

  const pineColors = ['#1f4b2c', '#255834', '#2c653a', '#357342'];
  pineEntries.forEach((p, idx) => {
    dummy.position.set(p.x, p.y - 0.15, p.z);
    dummy.rotation.set(0, hash2(idx, 2.1) * Math.PI * 2, 0);
    dummy.scale.setScalar(p.sc);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(idx, dummy.matrix);

    for (let tier = 0; tier < 4; tier++) {
      const ci = idx * 4 + tier;
      const rSc = (1.08 - tier * 0.21) * p.sc;
      const hSc = (1.0 - tier * 0.08) * p.sc;
      dummy.position.set(p.x, p.y + (1.5 + tier * 1.38) * p.sc, p.z);
      dummy.rotation.set(0, tier * 0.7 + idx, 0);
      dummy.scale.set(rSc, hSc, rSc);
      dummy.updateMatrix();
      pineCones.setMatrixAt(ci, dummy.matrix);
      cTmp.set(pineColors[tier]).offsetHSL((hash2(idx, 6.6) - 0.5) * 0.03, 0, (hash2(idx, 4.4) - 0.5) * 0.05);
      pineCones.setColorAt(ci, cTmp);
    }
  });
  pineTrunks.instanceMatrix.needsUpdate = true;
  pineCones.instanceMatrix.needsUpdate = true;
  if (pineCones.instanceColor) pineCones.instanceColor.needsUpdate = true;
  group.add(pineTrunks, pineCones);

  // Build Instanced Broadleaf / Sakura / Maple Trees (curved trunk + 5 clustered leafy puffs)
  const broadTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.3, 8);
  broadTrunkGeo.translate(0, 1.65, 0);
  const broadTrunks = new THREE.InstancedMesh(broadTrunkGeo, barkMat, broadEntries.length);
  broadTrunks.castShadow = true;
  broadTrunks.receiveShadow = true;

  const puffGeo = new THREE.IcosahedronGeometry(1.55, 2);
  const broadPuffs = new THREE.InstancedMesh(puffGeo, broadLeafMat, broadEntries.length * 5);
  broadPuffs.castShadow = true;
  broadPuffs.receiveShadow = true;

  const puffOffsets = [
    [0, 3.9, 0, 1.15, 0.92, 1.15],
    [1.2, 3.45, 0.65, 0.85, 0.78, 0.85],
    [-1.15, 3.55, -0.5, 0.9, 0.8, 0.9],
    [0.35, 4.75, -0.4, 0.78, 0.72, 0.78],
    [-0.45, 3.35, 1.1, 0.76, 0.7, 0.76]
  ];
  const palettes = {
    sakura: ['#f2a7bb', '#f8c3d1', '#e78fa8', '#fad4de', '#ec99b1'],
    autumn: ['#d87028', '#e69332', '#bf5122', '#eda83b', '#cc6224'],
    green: ['#336c2e', '#417e36', '#2b5d27', '#4e8f3c', '#387431']
  };

  broadEntries.forEach((b, idx) => {
    const rotY = hash2(idx, 3.3) * Math.PI * 2;
    dummy.position.set(b.x, b.y - 0.12, b.z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(b.sc);
    dummy.updateMatrix();
    broadTrunks.setMatrixAt(idx, dummy.matrix);

    const pal = palettes[b.tint] || palettes.green;
    const cs = Math.cos(rotY);
    const sn = Math.sin(rotY);
    for (let k = 0; k < 5; k++) {
      const po = puffOffsets[k];
      const ox = (po[0] * cs - po[2] * sn) * b.sc;
      const oz = (po[0] * sn + po[2] * cs) * b.sc;
      dummy.position.set(b.x + ox, b.y + po[1] * b.sc, b.z + oz);
      dummy.rotation.set(k * 0.6, rotY + k, 0);
      dummy.scale.set(po[3] * b.sc, po[4] * b.sc, po[5] * b.sc);
      dummy.updateMatrix();
      broadPuffs.setMatrixAt(idx * 5 + k, dummy.matrix);
      cTmp.set(pal[k]);
      broadPuffs.setColorAt(idx * 5 + k, cTmp);
    }
  });
  broadTrunks.instanceMatrix.needsUpdate = true;
  broadPuffs.instanceMatrix.needsUpdate = true;
  if (broadPuffs.instanceColor) broadPuffs.instanceColor.needsUpdate = true;
  group.add(broadTrunks, broadPuffs);

  // Coastal granite boulders
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#78746e', roughness: 0.92, flatShading: true });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 30);
  let rPlaced = 0;
  for (let i = 0; i < 40 && rPlaced < 30; i++) {
    const rx = -80 + hash2(i, 12.4) * 160;
    const rz = 19.5 + hash2(i, 8.9) * 10.5;
    if (Math.abs(rx + 12) < 6.5) continue;
    const ry = getTerrainHeight(rx, rz);
    if (ry < -0.5) continue;
    const s = 0.5 + hash2(i, 5.1) * 1.1;
    dummy.position.set(rx, ry + s * 0.25, rz);
    dummy.rotation.set(hash2(i, 1.2), hash2(i, 2.3), hash2(i, 3.4));
    dummy.scale.set(s * 1.35, s * 0.68, s * 1.05);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced++, dummy.matrix);
  }
  rockInst.count = rPlaced;
  rockInst.receiveShadow = true;
  rockInst.castShadow = true;
  rockInst.instanceMatrix.needsUpdate = true;
  group.add(rockInst);

  // =========================================================================
  // 3. SOFT VOLUMETRIC DRIFTING CLOUDS & CIRCLING VALLEY BIRDS
  // =========================================================================
  const cloudGroup = new THREE.Group();
  const cloudSprites = [];
  for (let i = 0; i < 28; i++) {
    const spMat = new THREE.SpriteMaterial({
      map: tex.cloudSprite,
      color: '#ffffff',
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const sp = new THREE.Sprite(spMat);
    const sx = (hash2(i, 11.1) - 0.5) * 420;
    const sy = 56 + hash2(i, 14.3) * 32;
    const sz = (hash2(i, 17.7) - 0.5) * 360;
    const sc = 42 + hash2(i, 19.9) * 48;
    sp.position.set(sx, sy, sz);
    sp.scale.set(sc * 1.85, sc * 0.72, 1);
    cloudGroup.add(sp);
    cloudSprites.push({ sprite: sp, speed: 0.8 + hash2(i, 21.3) * 1.4 });
  }
  group.add(cloudGroup);

  // Flapping white birds circling serenely over the valley and lake
  const birds = [];
  const birdMat = new THREE.MeshStandardMaterial({ color: '#f7f8fa', roughness: 0.5, side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.65, 0.22);
  for (let i = 0; i < 12; i++) {
    const b = new THREE.Group();
    const lw = new THREE.Mesh(wingGeo, birdMat);
    lw.position.x = -0.32;
    lw.rotation.x = Math.PI / 2;
    const rw = new THREE.Mesh(wingGeo, birdMat);
    rw.position.x = 0.32;
    rw.rotation.x = Math.PI / 2;
    b.add(lw, rw);
    group.add(b);
    birds.push({
      mesh: b,
      lw,
      rw,
      cx: (hash2(i, 3.7) - 0.5) * 40,
      cz: 18 + (hash2(i, 5.1) - 0.5) * 45,
      rad: 18 + hash2(i, 7.9) * 26,
      alt: 18 + hash2(i, 9.3) * 14,
      spd: 0.16 + hash2(i, 1.9) * 0.14,
      phase: hash2(i, 4.3) * Math.PI * 2
    });
  }

  // =========================================================================
  // 4. NIGHT STARFIELD, FALLING SAKURA PETALS, RAIN STREAKS & FIREFLIES
  // =========================================================================
  // Starfield dome
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.12 + Math.random() * 0.88);
    const r = 340;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: '#dbe8ff', size: 2.1, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // Rain streaks
  const rainCount = quality === 'high' ? 1200 : 600;
  const rainPos = new Float32Array(rainCount * 6); // line segments
  const rainSeeds = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainSeeds[i * 3] = Math.random();
    rainSeeds[i * 3 + 1] = Math.random();
    rainSeeds[i * 3 + 2] = Math.random();
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: '#c4daf0', transparent: true, opacity: 0.42 });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = false;
  group.add(rainLines);

  // Warm Fireflies / Daytime Sakura Petals
  const ffCount = 160;
  const ffPos = new Float32Array(ffCount * 3);
  const ffSeeds = new Float32Array(ffCount * 3);
  for (let i = 0; i < ffCount; i++) {
    ffSeeds[i * 3] = (Math.random() - 0.5) * 90;
    ffSeeds[i * 3 + 1] = 1.6 + Math.random() * 5.2;
    ffSeeds[i * 3 + 2] = -36 + Math.random() * 56;
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({ color: '#ffd978', size: 0.24, transparent: true, opacity: 0.0, depthWrite: false });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  group.add(fireflies);

  scene.add(group);

  function updateNature(elapsed, dt, camPos, atmo) {
    windUniforms.uTime.value = elapsed;
    windUniforms.uWind.value = 1.0 + atmo.rainFactor * 1.35;

    // Cloud tint & drift
    const cloudCol = new THREE.Color('#ffffff').lerp(new THREE.Color('#f7b482'), atmo.goldenFactor * 0.72);
    cloudCol.lerp(new THREE.Color('#5f6c7b'), atmo.rainFactor * 0.75);
    cloudCol.lerp(new THREE.Color('#192436'), atmo.nightFactor * 0.85);
    const cloudOp = Math.min(0.92, (0.28 + atmo.cloudCover * 0.62) * (1 - atmo.nightFactor * 0.45));
    for (const cs of cloudSprites) {
      cs.sprite.position.x += cs.speed * dt;
      if (cs.sprite.position.x > 220) cs.sprite.position.x = -220;
      cs.sprite.material.color.copy(cloudCol);
      cs.sprite.material.opacity = cloudOp;
    }

    // Circling birds (hide during heavy rain or deep night)
    const showBirds = atmo.nightFactor < 0.65 && atmo.rainFactor < 0.5;
    for (const b of birds) {
      b.mesh.visible = showBirds;
      if (!showBirds) continue;
      const a = elapsed * b.spd + b.phase;
      const nx = b.cx + Math.cos(a) * b.rad;
      const nz = b.cz + Math.sin(a) * b.rad;
      b.mesh.position.set(nx, b.alt + Math.sin(elapsed * 0.8 + b.phase) * 1.6, nz);
      b.mesh.rotation.y = -a;
      const flap = Math.sin(elapsed * 8.5 + b.phase) * 0.48;
      b.lw.rotation.z = flap;
      b.rw.rotation.z = -flap;
    }

    // Night stars
    starMat.opacity = Math.max(0, atmo.nightFactor * (1 - atmo.cloudCover * 0.72));
    stars.position.set(camPos.x, 0, camPos.z);

    // Rain streaks centered around camera
    rainLines.visible = atmo.rainFactor > 0.08;
    if (rainLines.visible) {
      rainMat.opacity = 0.42 * atmo.rainFactor;
      const arr = rainGeo.attributes.position.array;
      for (let i = 0; i < rainCount; i++) {
        const rx = ((rainSeeds[i * 3] * 60 - camPos.x + elapsed * 3.5) % 60 + 60) % 60 - 30 + camPos.x;
        const ry = ((rainSeeds[i * 3 + 1] * 28 - elapsed * 27) % 28 + 28) % 28 + 0.4;
        const rz = ((rainSeeds[i * 3 + 2] * 60 - camPos.z + elapsed * 1.2) % 60 + 60) % 60 - 30 + camPos.z;
        const idx = i * 6;
        arr[idx] = rx;
        arr[idx + 1] = ry;
        arr[idx + 2] = rz;
        arr[idx + 3] = rx - 0.14;
        arr[idx + 4] = ry - 0.85;
        arr[idx + 5] = rz - 0.05;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Warm night fireflies OR drifting pink sakura petals during clear sunny hours!
    const isFirefly = atmo.nightFactor > 0.25 && atmo.rainFactor < 0.2;
    const isPetal = atmo.nightFactor <= 0.25 && atmo.rainFactor < 0.2;
    fireflies.visible = isFirefly || isPetal;
    if (fireflies.visible) {
      ffMat.color.set(isFirefly ? '#ffdc78' : '#f7b2c4');
      ffMat.size = isFirefly ? 0.24 : 0.16;
      ffMat.opacity = isFirefly ? Math.min(0.9, atmo.nightFactor * 1.1) : 0.7;
      const fa = ffGeo.attributes.position.array;
      for (let i = 0; i < ffCount; i++) {
        const bx = ffSeeds[i * 3];
        const by = ffSeeds[i * 3 + 1];
        const bz = ffSeeds[i * 3 + 2];
        if (isFirefly) {
          fa[i * 3] = bx + Math.sin(elapsed * 0.8 + i) * 1.4;
          fa[i * 3 + 1] = by + Math.sin(elapsed * 1.5 + i * 1.7) * 0.65;
          fa[i * 3 + 2] = bz + Math.cos(elapsed * 0.7 + i) * 1.4;
        } else {
          // Gentle falling sakura petals around town park
          fa[i * 3] = bx * 0.55 + Math.sin(elapsed * 0.9 + i) * 2.0;
          fa[i * 3 + 1] = 2.1 + (((by * 2.2 - elapsed * 0.95) % 8.5) + 8.5) % 8.5;
          fa[i * 3 + 2] = -14 + bz * 0.45 + Math.cos(elapsed * 0.8 + i) * 1.8;
        }
      }
      ffGeo.attributes.position.needsUpdate = true;
    }
  }

  return { updateNature };
}
