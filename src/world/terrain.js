import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const fract = (x) => x - Math.floor(x);
export const hash2 = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123);

export function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x, z, oct = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < oct; i++) {
    v += amp * valueNoise2D(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

export const COLLIDERS = [];
export function addCollider(x, z, w, d) {
  COLLIDERS.push({ x, z, hx: w * 0.5 + 0.35, hz: d * 0.5 + 0.35 });
}

export function isRoad(x, z) {
  const onSouth = Math.abs(z - 12) < 4.1 && x >= -66 && x <= 66;
  const onNorth = Math.abs(z + 46) < 4.1 && x >= -66 && x <= 66;
  const onWest = Math.abs(x + 62) < 4.1 && z >= -50 && z <= 16;
  const onEast = Math.abs(x - 62) < 4.1 && z >= -50 && z <= 16;
  const rCenter = Math.hypot(x, z + 17);
  const onCenter = Math.abs(x) < 3.4 && z >= -46 && z <= 12 && rCenter > 10.6;
  const onRing = Math.abs(rCenter - 11.2) < 2.6;
  return onSouth || onNorth || onWest || onEast || onCenter || onRing;
}

export function isSidewalk(x, z) {
  if (isRoad(x, z)) return false;
  const rCenter = Math.hypot(x, z + 17);
  const sS = Math.abs(z - 12) < 6.0 && x >= -68 && x <= 68;
  const sN = Math.abs(z + 46) < 6.0 && x >= -68 && x <= 68;
  const sW = Math.abs(x + 62) < 6.0 && z >= -52 && z <= 18;
  const sE = Math.abs(x - 62) < 6.0 && z >= -52 && z <= 18;
  const sC = Math.abs(x) < 5.0 && z >= -46 && z <= 12 && rCenter > 10.6;
  const sPark = rCenter <= 9.4;
  return sS || sN || sW || sE || sC || sPark;
}

export function isParkPlaza(x, z) {
  return Math.hypot(x, z + 17) < 9.2;
}

export function getTerrainHeight(x, z) {
  const shoreCurve = 21.5 + Math.sin(x * 0.042) * 3.8 + Math.cos(x * 0.021) * 2.4;
  if (z > shoreCurve) {
    const t = smoothstep(shoreCurve, shoreCurve + 25, z);
    const farMtn =
      smoothstep(106, 175, z) * (18.0 + fbm2D(x * 0.017 + 3.1, z * 0.017, 4) * 42.0);
    const lakeBed = lerp(2.0, -5.8, t) + (fbm2D(x * 0.04, z * 0.04, 3) - 0.5) * 1.1 * t;
    return lakeBed + farMtn;
  }

  const dx = Math.max(0, Math.abs(x) - 70);
  const dzN = Math.max(0, -52 - z);
  const hillDist = Math.hypot(dx, dzN);
  const hillMask = smoothstep(2, 42, hillDist);

  const n1 = fbm2D(x * 0.014 + 7.2, z * 0.014 + 2.4, 4);
  const n2 = fbm2D(x * 0.044 + 1.1, z * 0.044 + 9.3, 3);
  const hills = hillMask * (6.5 + n1 * 38.0 + n2 * 8.0 + smoothstep(32, 95, hillDist) * 28.0);
  const beachBlend = smoothstep(shoreCurve - 4.0, shoreCurve, z);
  return 2.0 + hills * (1.0 - beachBlend * 0.82);
}

export function getGroundY(x, z) {
  // Lakeside wooden pier deck elevation
  if (Math.abs(x + 12) < 2.25 && z >= 18.0 && z <= 46.0) return 1.05;
  const h = getTerrainHeight(x, z);
  if (isRoad(x, z)) return Math.max(h, 2.05);
  if (isSidewalk(x, z)) return Math.max(h, 2.13);
  return h;
}

export function resolveMovement(x, z, nx, nz, radius = 0.45) {
  nx = clamp(nx, -125, 125);
  nz = clamp(nz, -110, 48);
  const onPier = Math.abs(nx + 12) < 2.0 && nz >= 18.0 && nz <= 45.6;
  if (!onPier && getTerrainHeight(nx, nz) < 0.25) return [x, z];

  for (const c of COLLIDERS) {
    if (Math.abs(nx - c.x) < c.hx + radius && Math.abs(nz - c.z) < c.hz + radius) {
      if (Math.abs(x - c.x) >= c.hx + radius) nx = x;
      else if (Math.abs(z - c.z) >= c.hz + radius) nz = z;
      else return [x, z];
    }
  }
  return [nx, nz];
}

export function buildTerrainAndRoads(scene, tex) {
  // 1. High-resolution sculptural valley & alpine mountain terrain
  const SIZE = 380;
  const SEGS = 110;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGS, SEGS);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cMeadowA = new THREE.Color('#3e6b2c');
  const cMeadowB = new THREE.Color('#5a8637');
  const cAlpine = new THREE.Color('#2c4f28');
  const cRock = new THREE.Color('#6a665f');
  const cSnow = new THREE.Color('#e3eaf2');
  const cSandDry = new THREE.Color('#d4be92');
  const cSandWet = new THREE.Color('#8e7a5c');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getTerrainHeight(x, z);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();
  const norm = geo.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm.getY(i);
    const micro = fbm2D(x * 0.055, z * 0.055, 3);

    if (y < 1.48) {
      const wetT = smoothstep(-0.3, 1.15, y);
      tmp.copy(cSandWet).lerp(cSandDry, wetT);
    } else {
      tmp.copy(cMeadowA).lerp(cMeadowB, micro);
      tmp.lerp(cAlpine, smoothstep(5.0, 24.0, y));
      tmp.lerp(cRock, smoothstep(0.86, 0.62, ny));
      tmp.lerp(cSnow, smoothstep(37.0, 52.0, y) * smoothstep(0.55, 0.86, ny));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: tex.groundDetail.map,
    normalMap: tex.groundDetail.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.0
  });
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Crisp 3D Architectural Roads, Raised Curbs & Travertine Sidewalks
  const roadGroup = new THREE.Group();
  const roadMats = [];

  const mkAsphaltMat = (repX, repY) => {
    const m = tex.asphalt.map.clone();
    m.needsUpdate = true;
    m.repeat.set(repX, repY);
    const n = tex.asphalt.normalMap.clone();
    n.needsUpdate = true;
    n.repeat.set(repX, repY);
    const mat = new THREE.MeshStandardMaterial({
      map: m,
      normalMap: n,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.68,
      metalness: 0.05
    });
    roadMats.push(mat);
    return mat;
  };

  const addRoadSeg = (x, z, w, len, rotY = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, len), mkAsphaltMat(1, Math.max(1, Math.round(len / 9))));
    mesh.position.set(x, 2.02, z);
    mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    roadGroup.add(mesh);
  };

  // South Lakefront Boulevard & North Valley Avenue
  addRoadSeg(0, 12, 8.2, 132, Math.PI / 2);
  addRoadSeg(0, -46, 8.2, 132, Math.PI / 2);
  // West & East Avenues
  addRoadSeg(-62, -17, 8.2, 66, 0);
  addRoadSeg(62, -17, 8.2, 66, 0);
  // Central Avenue segments north & south of roundabout
  addRoadSeg(0, -2, 6.8, 18, 0);
  addRoadSeg(0, -35, 6.8, 18, 0);

  // Roundabout ring around Central Park Plaza
  const ringGeo = new THREE.RingGeometry(8.9, 13.8, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#343840',
    normalMap: tex.asphalt.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.68,
    metalness: 0.05
  });
  roadMats.push(ringMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.set(0, 2.065, -17);
  ringMesh.receiveShadow = true;
  roadGroup.add(ringMesh);

  // Raised Stone Sidewalks & Lakefront Promenade
  const mkSidewalkMat = (warm, repX, repY) => {
    const src = warm ? tex.paverWarm : tex.paverLight;
    const m = src.map.clone();
    m.needsUpdate = true;
    m.repeat.set(repX, repY);
    const n = src.normalMap.clone();
    n.needsUpdate = true;
    n.repeat.set(repX, repY);
    return new THREE.MeshStandardMaterial({
      map: m,
      normalMap: n,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.78,
      metalness: 0.02
    });
  };

  const addSidewalkSlab = (x, z, w, d, warm = false) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, d),
      mkSidewalkMat(warm, Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(d / 4)))
    );
    mesh.position.set(x, 2.05, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    roadGroup.add(mesh);
  };

  // Wide scenic Lakefront Promenade along southern boulevard
  addSidewalkSlab(0, 17.6, 136, 3.0, true);
  addSidewalkSlab(-36, 6.8, 48, 2.2, false);
  addSidewalkSlab(36, 6.8, 48, 2.2, false);
  // North sidewalk strips
  addSidewalkSlab(0, -51.4, 136, 2.4, false);
  // Home driveway & Cafe terrace stone pads
  addSidewalkSlab(-28, 3.2, 13, 8.2, true);
  addSidewalkSlab(26, -1.8, 15, 6.5, false);

  // Central Park Circular Cobblestone Plaza
  const plazaGeo = new THREE.CylinderGeometry(9.0, 9.2, 0.22, 48);
  const plazaMesh = new THREE.Mesh(plazaGeo, mkSidewalkMat(true, 6, 6));
  plazaMesh.position.set(0, 2.06, -17);
  plazaMesh.receiveShadow = true;
  roadGroup.add(plazaMesh);

  // Crisp Zebra Crosswalks near town center
  const cwMat = new THREE.MeshStandardMaterial({ color: '#ece9dc', roughness: 0.7 });
  const addCrosswalk = (cx, cz, horiz = true) => {
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(horiz ? 0.55 : 2.6, 0.02, horiz ? 2.6 : 0.55),
        cwMat
      );
      stripe.position.set(cx + (horiz ? i * 1.05 : 0), 2.068, cz + (horiz ? 0 : i * 1.05));
      stripe.receiveShadow = true;
      roadGroup.add(stripe);
    }
  };
  addCrosswalk(-12, 12, false);
  addCrosswalk(12, 12, false);
  addCrosswalk(0, -6.5, true);

  scene.add(roadGroup);
  return { terrainMesh, roadMats };
}
