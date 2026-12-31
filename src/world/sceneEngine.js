import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createProceduralTextures } from './textures.js';
import { buildTerrainAndRoads, getTerrainHeight, smoothstep, lerp } from './terrain.js';
import { buildArchitecture } from './architecture.js';
import { buildNatureAndAtmosphere } from './nature.js';
import { createDetailedCar, createPersonModel, createWaypointBeacon } from './entities.js';

export const WEATHER_META = {
  clear: { label: 'Nắng đẹp', icon: '☀️', tempOffset: 2, cloud: 0.24, rain: 0.0, fogMul: 1.0 },
  cloudy: { label: 'Nhiều mây', icon: '⛅', tempOffset: -1, cloud: 0.72, rain: 0.0, fogMul: 1.25 },
  rain: { label: 'Mưa rào', icon: '🌧️', tempOffset: -4, cloud: 0.96, rain: 1.0, fogMul: 1.85 },
  mist: { label: 'Sương sớm', icon: '🌫️', tempOffset: -3, cloud: 0.52, rain: 0.0, fogMul: 2.35 }
};

// High-craft single-pass Reflective Fresnel Water Shader (60fps on every GPU!)
function createRealisticLakeWater() {
  const geo = new THREE.PlaneGeometry(380, 175, 96, 54);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const depths = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i) + 102;
    depths[i] = Math.max(-0.5, 0.08 - getTerrainHeight(wx, wz));
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, -0.3).normalize() },
    uSunColor: { value: new THREE.Color('#fff1d6') },
    uSkyZenith: { value: new THREE.Color('#2a72c9') },
    uSkyHorizon: { value: new THREE.Color('#b6d6ee') },
    uFogColor: { value: new THREE.Color('#c8dff2') },
    uFogDensity: { value: 0.0018 },
    uNightFactor: { value: 0 },
    uRainFactor: { value: 0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      attribute float aDepth;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vDepth;
      void main() {
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        float w = sin(wp.x * 0.36 + uTime * 1.45) * 0.055 + cos(wp.z * 0.32 - uTime * 1.15) * 0.048;
        wp.y += w * clamp(aDepth * 0.6, 0.0, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNightFactor;
      uniform float uRainFactor;
      varying vec3 vWorldPos;
      varying float vDepth;

      vec3 calcNormal(vec2 p, float t) {
        float e = 0.14;
        float h0 = sin(p.x * 0.65 + t * 1.55) * 0.065 + cos(p.y * 0.58 - t * 1.25) * 0.055
                 + sin((p.x + p.y) * 1.45 + t * 2.2) * 0.028 + cos((p.x * 1.8 - p.y * 1.35) - t * 2.7) * 0.02;
        float hx = sin((p.x + e) * 0.65 + t * 1.55) * 0.065 + cos(p.y * 0.58 - t * 1.25) * 0.055
                 + sin((p.x + e + p.y) * 1.45 + t * 2.2) * 0.028 + cos(((p.x + e) * 1.8 - p.y * 1.35) - t * 2.7) * 0.02;
        float hz = sin(p.x * 0.65 + t * 1.55) * 0.065 + cos((p.y + e) * 0.58 - t * 1.25) * 0.055
                 + sin((p.x + p.y + e) * 1.45 + t * 2.2) * 0.028 + cos((p.x * 1.8 - (p.y + e) * 1.35) - t * 2.7) * 0.02;
        float rainR = uRainFactor * sin(p.x * 6.0 + t * 9.0) * cos(p.y * 6.0 - t * 8.0) * 0.024;
        return normalize(vec3((h0 - hx) / e + rainR, 1.0, (h0 - hz) / e - rainR));
      }

      void main() {
        vec3 N = calcNormal(vWorldPos.xz, uTime);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.45, 0.0, 1.0));
        // Subtle reflected mountain band near horizon
        float mtnRefl = smoothstep(0.18, 0.02, R.y) * smoothstep(-0.04, 0.04, R.y);
        skyRefl = mix(skyRefl, mix(vec3(0.16, 0.27, 0.24), vec3(0.04, 0.07, 0.11), uNightFactor), mtnRefl * 0.35);

        vec3 shallow = mix(vec3(0.14, 0.52, 0.56), vec3(0.03, 0.12, 0.18), uNightFactor);
        vec3 deep = mix(vec3(0.03, 0.18, 0.28), vec3(0.01, 0.05, 0.10), uNightFactor);
        vec3 body = mix(shallow, deep, smoothstep(0.12, 3.8, vDepth));

        vec3 col = mix(body, skyRefl, clamp(fresnel * 0.92, 0.10, 0.94));

        // Sparkling sun/moon reflection path across ripples
        vec3 H = normalize(normalize(uSunDir) + V);
        float glitter = pow(max(dot(N, H), 0.0), 220.0) * 3.6 + pow(max(dot(N, H), 0.0), 28.0) * 0.25;
        col += uSunColor * glitter * (1.0 - uRainFactor * 0.65);

        // Animated shoreline foam
        float waveF = sin(vDepth * 15.0 - uTime * 2.4 + vWorldPos.x * 0.4) * 0.5 + 0.5;
        float foam = smoothstep(0.55, 0.04, vDepth) * (0.45 + 0.55 * waveF);
        vec3 foamCol = mix(vec3(0.92, 0.96, 0.98), vec3(0.28, 0.36, 0.44), uNightFactor);
        col = mix(col, foamCol, foam * 0.62);

        // Exponential distance fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.96));

        float alpha = clamp(smoothstep(-0.04, 0.25, vDepth) * 0.94 + fresnel * 0.16, 0.0, 0.97);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.08, 102);
  return { mesh, uniforms };
}

export function createWorldEngine(canvas, initialConfig) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });

  // Detect software WebGL (SwiftShader / llvmpipe) to auto-optimize without hurting hardware GPUs
  const glCtx = renderer.getContext();
  const dbg = glCtx.getExtension('WEBGL_debug_renderer_info');
  const gpuName = dbg ? String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
  const isSoftwareGPU = /swiftshader|llvmpipe|software|mesa offscreen/i.test(gpuName);

  renderer.setPixelRatio(isSoftwareGPU ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGPU;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2('#c8dff2', 0.002);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.2, 650);

  // Post-processing pipeline (Hardware GPU gets UnrealBloom; software GPU uses crisp direct ACES render!)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.24,
    0.52,
    0.92
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // Physical Atmospheric Sky (Rayleigh + Mie scattering)
  const sky = new Sky();
  sky.scale.setScalar(950);
  scene.add(sky);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 3.2;
  skyUniforms.rayleigh.value = 1.75;
  skyUniforms.mieCoefficient.value = 0.005;
  skyUniforms.mieDirectionalG.value = 0.82;

  const pmremGen = isSoftwareGPU ? null : new THREE.PMREMGenerator(renderer);
  const skyEnvScene = isSoftwareGPU ? null : new THREE.Scene();
  const envSky = isSoftwareGPU ? null : new Sky();
  if (envSky) {
    envSky.scale.setScalar(400);
    skyEnvScene.add(envSky);
  }
  let envRT = null;
  let lastEnvBucket = -999;

  function refreshEnvironmentMap(sunVec, turbidity, rayleigh) {
    if (!pmremGen || !envSky) return;
    envSky.material.uniforms.sunPosition.value.copy(sunVec);
    envSky.material.uniforms.turbidity.value = turbidity;
    envSky.material.uniforms.rayleigh.value = rayleigh;
    if (envRT) envRT.dispose();
    envRT = pmremGen.fromScene(skyEnvScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.78;
  }

  // Lighting rig: Sun Shadow Light + Hemisphere GI + 3 Dynamic Pooled Night Lights
  const hemiLight = new THREE.HemisphereLight('#a9cef4', '#5b6346', 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff5e0', 2.6);
  sunLight.castShadow = !isSoftwareGPU;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 240;
  const shExtent = 82;
  sunLight.shadow.camera.left = -shExtent;
  sunLight.shadow.camera.right = shExtent;
  sunLight.shadow.camera.top = shExtent;
  sunLight.shadow.camera.bottom = -shExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 3 Pooled PointLights dynamically assigned to the 3 nearest lamps at dusk/night!
  const pooledLights = (isSoftwareGPU ? [0] : [0, 1, 2]).map(() => {
    const l = new THREE.PointLight('#ffbe6b', 0, 24, 1.7);
    scene.add(l);
    return l;
  });

  // Build Textures, Terrain, Roads, Architecture, Nature & Water
  const tex = createProceduralTextures();
  const { roadMats } = buildTerrainAndRoads(scene, tex);
  const arch = buildArchitecture(scene, tex);
  const nature = buildNatureAndAtmosphere(
    scene,
    tex,
    isSoftwareGPU ? 'medium' : initialConfig.quality || 'high'
  );
  const water = createRealisticLakeWater();
  scene.add(water.mesh);

  // Dynamic Entities: Player, Sport-Sedan Car, 6 Townsfolk NPCs, Waypoint Beacon
  const playerModel = createPersonModel(initialConfig.shirtColor || '#ece6d8', '#2a394c', '#1a1715');
  scene.add(playerModel.mesh);

  const carEntity = createDetailedCar(initialConfig.carColor || '#265c61');
  scene.add(carEntity.mesh);

  const beacon = createWaypointBeacon();
  scene.add(beacon.mesh);

  const npcDefs = [
    { name: 'Cô Lan', role: 'Chủ Quán Café Hoàng Hôn', x: -24, z: 7.5, route: [[-24, 7.5], [-17, 8.2], [-27, 8.4]], speed: 1.35, shirt: '#bf553b', pants: '#342c27', lines: [
      'Chào cháu! Sáng nay gió hồ mát lành quá, ghé làm ly cà phê phin rang xay nhé.',
      'Quán cô mở từ 06:30 đến 22:00. Lúc nào rảnh qua phụ pha chế kiếm thêm thu nhập nha!',
      'Hoàng hôn ở thung lũng này rực rỡ nhất khi ngồi ngoài hiên nhìn xuống mặt hồ phản chiếu.'
    ]},
    { name: 'Chú Minh', role: 'Nghệ Nhân Câu Cá Ven Hồ', x: -12, z: 32, route: [[-12, 24], [-12, 43]], speed: 1.15, shirt: '#3a6678', pants: '#463e32', lines: [
      'Hồ Bình Minh nước trong vắt, nhiều cá chép vàng với cá hồi lắm, canh đúng nhịp phao là dính ngay!',
      'Câu xong mang ra Siêu Thị Minh Tâm bán giá tốt, hoặc mang về nhà kho tộ cho ấm bụng.',
      'Hôm nào trời đổ mưa rào, cá hay nổi lên gần bến thuyền hơn đấy cháu ạ.'
    ]},
    { name: 'Bạn Linh', role: 'Kiến Trúc Sư Studio', x: 16, z: -18, route: [[8, -12], [18, -18], [24, -25], [10, -26]], speed: 1.65, shirt: '#e6d8be', pants: '#27313d', lines: [
      'Mình hay ra công viên đài phun nước hóng gió mỗi giờ nghỉ trưa ở Studio.',
      'Văn phòng Bình Minh Studio làm từ 08:00 đến 17:30. Chăm chỉ làm việc sẽ thăng cấp lương rất nhanh!',
      'Khi có dư tài chính, bạn có thể mở Điện thoại để nâng cấp Biệt thự thêm nhà kính & sân thượng đó!'
    ]},
    { name: 'Anh Tuấn', role: 'Quản Lý Siêu Thị Minh Tâm', x: 24, z: -2, route: [[22, -2], [30, -2], [26, 6]], speed: 1.45, shirt: '#2d6e4a', pants: '#2b2f35', lines: [
      'Siêu thị hôm nay nhập mới rau sạch, thịt bò tươi, hạt giống hoa hướng dương và mồi câu cá!',
      'Bạn thu hoạch nông sản từ Vườn Cộng Đồng hay câu được cá quý cứ mang qua đây mình thu mua hết.',
      'Lái xe quanh thung lũng nhớ giữ đúng làn đường nhựa và kiểm tra xăng thường xuyên nha!'
    ]},
    { name: 'Bác Hùng', role: 'Chuyên Gia Nông Nghiệp', x: -30, z: -23, route: [[-35, -23], [-23, -23], [-24, -34], [-35, -34]], speed: 1.1, shirt: '#667540', pants: '#3e3528', lines: [
      'Gieo hạt xong nhớ tưới nước đều để cây lớn nhanh gấp 4 lần nhé!',
      'Cứ hôm nào trời đổ mưa rào là cả vườn tự động xanh tươi ẩm mượt luôn.',
      'Rau hữu cơ tự trồng mang về nhà nấu canh vừa ngon vừa giúp sức khỏe hồi phục tốt.'
    ]},
    { name: 'Chị Mai', role: 'Cư Dân Thung Lũng', x: -4, z: 16.5, route: [[-36, 17.5], [38, 17.5]], speed: 1.6, shirt: '#cf7486', pants: '#2f3848', lines: [
      'Tản bộ dọc đại lộ ven hồ lúc 17:30 hoàng hôn đẹp như tranh vẽ vậy!',
      'Mỗi sáng 07:00 hệ thống tự thanh toán 60.000₫ tiền điện nước, nhớ giữ tiền mặt nhé.',
      'Bạn có thể mở Điện thoại để ghi vài dòng vào Sổ Lưu Bút Thị Trấn cho mọi người cùng đọc!'
    ]}
  ];

  const npcs = npcDefs.map((def) => {
    const model = createPersonModel(def.shirt, def.pants);
    scene.add(model.mesh);
    return { ...def, rIdx: 0, rot: 0, walkPhase: Math.random() * 6, model };
  });

  const sunVec = new THREE.Vector3();
  const fogDay = new THREE.Color('#c8dff2');
  const fogGolden = new THREE.Color('#e6a57e');
  const fogNight = new THREE.Color('#111b2c');
  const fogRain = new THREE.Color('#6c7a88');
  const tmpFog = new THREE.Color();

  let useBloom = !isSoftwareGPU && initialConfig.quality !== 'medium';

  function computeAtmosphere(hour, weather) {
    const h = ((hour % 24) + 24) % 24;
    const angle = ((h - 6.0) / 12.0) * Math.PI;
    const elev = Math.sin(angle);
    sunVec.set(Math.cos(angle) * 0.92, elev, -0.36).normalize();

    const dayFactor = smoothstep(-0.1, 0.24, elev);
    const goldenFactor = smoothstep(-0.12, 0.06, elev) * (1 - smoothstep(0.14, 0.44, elev));
    const nightFactor = 1 - smoothstep(-0.14, 0.08, elev);
    const wm = WEATHER_META[weather] || WEATHER_META.clear;

    const activeSunDir = elev > -0.04 ? sunVec : new THREE.Vector3(-sunVec.x, 0.14, -sunVec.z).normalize();
    const turbidity = lerp(2.2, 8.5, goldenFactor * 0.8 + wm.rain * 0.6);
    const rayleigh = lerp(0.45, 2.3, dayFactor) + goldenFactor * 1.4;
    skyUniforms.sunPosition.value.copy(elev > -0.06 ? sunVec : new THREE.Vector3(0, -0.25, -1));
    skyUniforms.turbidity.value = turbidity;
    skyUniforms.rayleigh.value = Math.max(0.1, rayleigh * (1 - nightFactor * 0.85));
    skyUniforms.mieCoefficient.value = 0.004 + goldenFactor * 0.012;

    const bucket = Math.round(h * 3) + (weather === 'rain' ? 500 : 0);
    if (bucket !== lastEnvBucket) {
      lastEnvBucket = bucket;
      refreshEnvironmentMap(skyUniforms.sunPosition.value, turbidity, skyUniforms.rayleigh.value);
    }

    sunLight.position.copy(activeSunDir).multiplyScalar(115);
    if (elev > -0.04) {
      const sunCol = new THREE.Color('#fff6e5').lerp(new THREE.Color('#ff9d52'), goldenFactor * 0.88);
      sunLight.color.copy(sunCol);
      sunLight.intensity = (0.35 + 2.5 * dayFactor) * (1 - wm.rain * 0.6);
    } else {
      sunLight.color.set('#7fa3d9');
      sunLight.intensity = 0.58 * (1 - wm.rain * 0.4);
    }

    hemiLight.color
      .set('#9ec6f0')
      .lerp(new THREE.Color('#f7b57c'), goldenFactor * 0.6)
      .lerp(new THREE.Color('#223454'), nightFactor * 0.85);
    hemiLight.groundColor.set('#5a6345').lerp(new THREE.Color('#18202c'), nightFactor * 0.85);
    hemiLight.intensity = lerp(0.35, 0.9, dayFactor) * (1 - wm.rain * 0.25);

    tmpFog.copy(fogNight).lerp(fogDay, dayFactor);
    tmpFog.lerp(fogGolden, goldenFactor * 0.72);
    tmpFog.lerp(fogRain, wm.rain * 0.78);
    fog.color.copy(tmpFog);
    fog.density = (0.0018 + goldenFactor * 0.0007 + nightFactor * 0.0008) * wm.fogMul;

    // Sync custom reflective water shader
    const wu = water.uniforms;
    wu.uSunDir.value.copy(activeSunDir);
    wu.uSunColor.value.copy(sunLight.color);
    wu.uSkyZenith.value
      .set('#1f66c4')
      .lerp(new THREE.Color('#52679c'), goldenFactor * 0.7)
      .lerp(new THREE.Color('#0c172b'), nightFactor * 0.9);
    wu.uSkyHorizon.value.copy(tmpFog);
    wu.uFogColor.value.copy(tmpFog);
    wu.uFogDensity.value = fog.density;
    wu.uNightFactor.value = nightFactor;
    wu.uRainFactor.value = wm.rain;

    // Assign 3 nearest dynamic PointLights around camera target at dusk/night
    if (nightFactor > 0.04) {
      const sorted = arch.lampAnchors
        .slice()
        .sort((a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
      for (let i = 0; i < pooledLights.length; i++) {
        const anchor = sorted[i];
        if (anchor) {
          pooledLights[i].position.copy(anchor.pos);
          pooledLights[i].color.set(anchor.color);
          pooledLights[i].distance = anchor.distance;
          pooledLights[i].intensity = anchor.maxIntensity * nightFactor;
        } else {
          pooledLights[i].intensity = 0;
        }
      }
    } else {
      for (const pl of pooledLights) pl.intensity = 0;
    }

    // Wet glossy roads in rain
    const roadRough = lerp(0.68, 0.16, wm.rain);
    for (const rm of roadMats) {
      rm.roughness = roadRough;
      rm.metalness = lerp(0.05, 0.34, wm.rain);
    }

    bloomPass.strength = lerp(0.18, 0.45, Math.max(nightFactor, goldenFactor * 0.65));
    renderer.toneMappingExposure = lerp(0.94, 1.08, dayFactor);

    return {
      dayFactor,
      goldenFactor,
      nightFactor,
      cloudCover: wm.cloud,
      rainFactor: wm.rain,
      tempC: Math.round(21 + dayFactor * 6 + wm.tempOffset)
    };
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  }
  window.addEventListener('resize', resize);

  return {
    isSoftwareGPU,
    renderer,
    scene,
    camera,
    water,
    sunLight,
    playerModel,
    carEntity,
    beacon,
    npcs,
    arch,
    nature,
    computeAtmosphere,
    setQuality(q) {
      useBloom = !isSoftwareGPU && q === 'high';
      renderer.setPixelRatio(
        isSoftwareGPU ? 1 : q === 'high' ? Math.min(window.devicePixelRatio || 1, 1.75) : 1
      );
    },
    render(dt) {
      water.uniforms.uTime.value += dt;
      if (useBloom) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    }
  };
}
