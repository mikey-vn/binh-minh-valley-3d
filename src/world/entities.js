import * as THREE from 'three';

// Sculpted clearcoat metallic Sport-Sedan with steering wheels, alloy rims & real headlights
export function createDetailedCar(initialColor = '#265c61') {
  const car = new THREE.Group();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: initialColor,
    metalness: 0.68,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#182430',
    metalness: 0.25,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1a1d22', roughness: 0.52, metalness: 0.2 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e6ec', roughness: 0.14, metalness: 0.94 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#181a1d', roughness: 0.88 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fff9e6',
    emissive: new THREE.Color('#ffe8b3'),
    emissiveIntensity: 0.8
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#c9221c',
    emissive: new THREE.Color('#ff2e24'),
    emissiveIntensity: 0.7
  });

  // Aerodynamic sculpted side profile extruded smoothly across width!
  const profile = new THREE.Shape();
  profile.moveTo(-2.22, 0.36);
  profile.lineTo(2.22, 0.36);
  profile.lineTo(2.24, 0.68);
  profile.quadraticCurveTo(2.14, 0.88, 1.72, 0.92); // nose & hood
  profile.lineTo(0.86, 0.98);
  profile.lineTo(0.24, 1.50); // sleek angled windshield
  profile.lineTo(-0.88, 1.50); // coupe roofline
  profile.lineTo(-1.55, 1.00); // fastback rear glass
  profile.lineTo(-2.14, 0.94); // trunk deck
  profile.lineTo(-2.24, 0.72);
  profile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.76,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 3
  });
  // Extrude is in XY with depth along +Z; rotate so car faces +Z (front nose at +Z)
  bodyGeo.translate(0, 0, -0.88);
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  car.add(bodyMesh);

  // Tinted panoramic cabin greenhouse wrap
  const cabinProfile = new THREE.Shape();
  cabinProfile.moveTo(0.80, 0.98);
  cabinProfile.lineTo(0.22, 1.45);
  cabinProfile.lineTo(-0.85, 1.45);
  cabinProfile.lineTo(-1.48, 0.99);
  cabinProfile.closePath();
  const cabinGeo = new THREE.ExtrudeGeometry(cabinProfile, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  cabinGeo.translate(0, 0, -0.81);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  car.add(cabinMesh);

  // Side mirrors
  for (const sx of [-1.02, 1.02]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.16), paintMat);
    mir.position.set(sx, 1.05, 0.52);
    car.add(mir);
  }

  // Front grille, bumpers, chrome trim & license plate
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 0.14), trimMat);
  frontBumper.position.set(0, 0.42, 2.26);
  car.add(frontBumper);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.08), trimMat);
  grille.position.set(0, 0.64, 2.28);
  car.add(grille);
  const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 0.05), chromeMat);
  grilleBar.position.set(0, 0.65, 2.31);
  car.add(grilleBar);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 0.14), trimMat);
  rearBumper.position.set(0, 0.42, -2.26);
  car.add(rearBumper);

  // Glowing LED Headlights & Taillights
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), headMat);
    hl.position.set(sx, 0.72, 2.26);
    car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.08), tailMat);
    tl.position.set(sx, 0.76, -2.26);
    car.add(tl);
  }

  // Volumetric translucent headlight light cones (cinematic beams at zero per-pixel SpotLight cost!)
  const coneGeo = new THREE.ConeGeometry(1.75, 11.5, 12, 1, true);
  coneGeo.translate(0, -5.75, 0);
  coneGeo.rotateX(Math.PI * 0.48);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#ffefc4',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  for (const sx of [-0.66, 0.66]) {
    const cone = new THREE.Mesh(coneGeo, beamMat);
    cone.position.set(sx, 0.72, 2.28);
    car.add(cone);
  }

  // 4 Articulated Wheels with 5-spoke Alloy Rims
  const wheelPivots = [];
  const wheelMeshes = [];
  const wheelCoords = [
    [-0.95, 0.35, 1.34, true],
    [0.95, 0.35, 1.34, true],
    [-0.95, 0.35, -1.34, false],
    [0.95, 0.35, -1.34, false]
  ];
  for (const [wx, wy, wz, isFront] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.26, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wheel.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.275, 12), chromeMat);
    rim.rotation.z = Math.PI / 2;
    wheel.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.38, 0.06), trimMat);
    wheel.add(spoke);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.38), trimMat);
    wheel.add(spoke2);
    pivot.add(wheel);
    car.add(pivot);
    wheelPivots.push({ pivot, isFront });
    wheelMeshes.push(wheel);
  }

  return {
    mesh: car,
    setColor(hex) {
      paintMat.color.set(hex);
    },
    updateWheels(speed, steerAngle, dt, lightsOn) {
      for (const wp of wheelPivots) {
        if (wp.isFront) wp.pivot.rotation.y = steerAngle * 0.45;
      }
      for (const wm of wheelMeshes) {
        wm.rotation.x += speed * dt * 2.8;
      }
      headMat.emissiveIntensity = lightsOn ? 3.2 : 0.35;
      tailMat.emissiveIntensity = lightsOn ? 2.8 : 0.45;
      beamMat.opacity = lightsOn ? 0.14 : 0.0;
    }
  };
}

// Articulated 3D Character with swinging arms, legs, collar, eyes & hairstyle
export function createPersonModel(shirtHex, pantsHex, hairHex = '#1e1a18') {
  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e6be9e', roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#262930', roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.82 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.2 });

  const makeLimb = (w, h, d, mat, ox, oy, oz) => {
    const pivot = new THREE.Group();
    pivot.position.set(ox, oy, oz);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.y = -h * 0.5;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  };

  const legL = makeLimb(0.18, 0.76, 0.19, pantsMat, -0.13, 0.82, 0);
  const legR = makeLimb(0.18, 0.76, 0.19, pantsMat, 0.13, 0.82, 0);
  const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.10, 0.27), shoeMat);
  shoeL.position.set(0, -0.78, 0.04);
  legL.add(shoeL);
  const shoeR = shoeL.clone();
  legR.add(shoeR);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.24), shirtMat);
  torso.position.set(0, 1.13, 0);
  torso.castShadow = true;

  const armL = makeLimb(0.14, 0.54, 0.15, shirtMat, -0.31, 1.40, 0);
  const armR = makeLimb(0.14, 0.54, 0.15, shirtMat, 0.31, 1.40, 0);
  const handGeo = new THREE.SphereGeometry(0.07, 8, 6);
  const handL = new THREE.Mesh(handGeo, skinMat);
  handL.position.y = -0.56;
  armL.add(handL);
  const handR = handL.clone();
  armR.add(handR);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.62, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), skinMat);
  head.scale.set(0.96, 1.06, 0.96);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.192, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.set(0, 0.03, -0.02);
  headGroup.add(hair);

  for (const ex of [-0.06, 0.06]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), eyeMat);
    eye.position.set(ex, 0.01, 0.165);
    headGroup.add(eye);
  }

  root.add(legL, legR, torso, armL, armR, headGroup);

  return {
    mesh: root,
    setShirtColor(hex) {
      shirtMat.color.set(hex);
    },
    animate(walkPhase, speedRatio) {
      const swing = Math.sin(walkPhase) * 0.65 * speedRatio;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.85;
      armR.rotation.x = swing * 0.85;
      torso.position.y = 1.13 + Math.abs(Math.sin(walkPhase)) * 0.04 * speedRatio;
    }
  };
}

// Golden Waypoint Light Beacon in the sky when navigating to a landmark
export function createWaypointBeacon() {
  const g = new THREE.Group();
  g.visible = false;
  const beamGeo = new THREE.CylinderGeometry(0.25, 0.9, 44, 16, 1, true);
  beamGeo.translate(0, 22, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#ffd06b',
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  const ringGeo = new THREE.RingGeometry(1.1, 1.45, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffe08a',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.25;
  g.add(beam, ring);
  return {
    mesh: g,
    update(elapsed) {
      if (!g.visible) return;
      const pulse = 1 + Math.sin(elapsed * 3.5) * 0.14;
      ring.scale.set(pulse, pulse, 1);
      beamMat.opacity = 0.18 + Math.sin(elapsed * 2.5) * 0.06;
    }
  };
}
