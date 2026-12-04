import * as THREE from 'three';

export interface DioramaAssets {
  windowMaterials: THREE.MeshStandardMaterial[];
  guideLineMaterials: THREE.MeshStandardMaterial[];
  vehicles: Array<{
    group: THREE.Group;
    progress: number;
    speed: number;
  }>;
  vehicleCurve: THREE.CatmullRomCurve3;
}

function createWindowGridTexture(tint: 'warm' | 'cyan'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 256);

  const cols = 6;
  const rows = 5;
  const padX = 8;
  const padY = 10;
  const cellW = (256 - padX * (cols + 1)) / cols;
  const cellH = (256 - padY * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = (r * 7 + c * 3) % 5 !== 0;
      if (!lit) {
        ctx.fillStyle = '#1e293b';
      } else if (tint === 'warm') {
        ctx.fillStyle = (r + c) % 3 === 0 ? '#fde68a' : '#fbbf24';
      } else {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#bae6fd' : '#38bdf8';
      }
      const x = padX + c * (cellW + padX);
      const y = padY + r * (cellH + padY);
      ctx.fillRect(x, y, cellW, cellH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1400; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 16);
  tex.needsUpdate = true;
  return tex;
}

function buildSupplyTruck(): THREE.Group {
  const truck = new THREE.Group();
  truck.name = 'diorama-supply-truck';

  const cabMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45 });
  const cargoMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 1.5,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 1.3,
  });

  const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.5), cargoMat);
  cargo.position.set(0, 0.56, -0.25);
  cargo.castShadow = true;
  truck.add(cargo);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 0.65), cabMat);
  cab.position.set(0, 0.48, 0.78);
  cab.castShadow = true;
  truck.add(cab);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.24, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.4,
    }),
  );
  windshield.position.set(0, 0.58, 1.11);
  truck.add(windshield);

  for (const hx of [-0.28, 0.28]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.04), headLightMat);
    hl.position.set(hx, 0.34, 1.12);
    truck.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.04), tailLightMat);
    tl.position.set(hx, 0.34, -1.01);
    truck.add(tl);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 10);
  for (const [wx, wz] of [
    [-0.44, 0.7],
    [0.44, 0.7],
    [-0.44, -0.6],
    [0.44, -0.6],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.18, wz);
    truck.add(w);
  }

  return truck;
}

function buildDeliveryScooter(): THREE.Group {
  const scooter = new THREE.Group();
  scooter.name = 'diorama-delivery-scooter';

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 1.6,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.78), bodyMat);
  chassis.position.set(0, 0.28, 0);
  chassis.castShadow = true;
  scooter.add(chassis);

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), boxMat);
  box.position.set(0, 0.52, -0.22);
  scooter.add(box);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), headMat);
  head.position.set(0, 0.42, 0.4);
  scooter.add(head);

  return scooter;
}

export function buildDioramaEnvironment(scene: THREE.Scene): DioramaAssets {
  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  const guideLineMaterials: THREE.MeshStandardMaterial[] = [];

  const asphaltTex = createAsphaltTexture();
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    map: asphaltTex ?? undefined,
    roughness: 0.52,
    metalness: 0.15,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(72, 72), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  // Main street asphalt
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 0.04, 38),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      map: asphaltTex ?? undefined,
      roughness: 0.45,
      metalness: 0.2,
    }),
  );
  asphalt.position.y = 0;
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // Perimeter service lane loop (for supply trucks & scooters)
  const loopRoadMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.5,
    metalness: 0.15,
  });
  for (const lx of [-10.6, 10.6]) {
    const lane = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.03, 38), loopRoadMat);
    lane.position.set(lx, 0.01, 0);
    lane.receiveShadow = true;
    scene.add(lane);
  }
  for (const lz of [-18.2, 18.2]) {
    const crossRoad = new THREE.Mesh(new THREE.BoxGeometry(23.6, 0.03, 2.4), loopRoadMat);
    crossRoad.position.set(0, 0.01, lz);
    crossRoad.receiveShadow = true;
    scene.add(crossRoad);
  }

  // Sidewalks & glowing amber guide lines
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const guideMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.35,
    roughness: 0.22,
  });
  guideLineMaterials.push(guideMat);

  for (const sx of [-6.2, 6.2]) {
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.1, 35), sidewalkMat);
    sidewalk.position.set(sx, 0.03, 0);
    sidewalk.receiveShadow = true;
    scene.add(sidewalk);

    const curbX = sx < 0 ? -3.15 : 3.15;
    const curbStrip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 34), guideMat);
    curbStrip.position.set(curbX, 0.085, 0);
    scene.add(curbStrip);

    const outerEdgeX = sx < 0 ? -9.25 : 9.25;
    const outerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 34), guideMat);
    outerStrip.position.set(outerEdgeX, 0.085, 0);
    scene.add(outerStrip);
  }

  // Center dashed glowing street markings
  const lineGeo = new THREE.BoxGeometry(0.14, 0.025, 1.5);
  for (let z = -14; z <= 14; z += 3.2) {
    const dash = new THREE.Mesh(lineGeo, guideMat);
    dash.position.set(0, 0.025, z);
    scene.add(dash);
  }

  // Glowing crosswalks
  const crossGeo = new THREE.BoxGeometry(0.35, 0.025, 1.1);
  for (const cz of [-12.5, 12.2]) {
    for (let cx = -2.4; cx <= 2.4; cx += 0.8) {
      const bar = new THREE.Mesh(crossGeo, guideMat);
      bar.position.set(cx, 0.026, cz);
      scene.add(bar);
    }
  }

  // Multi-story glass-curtain arcade shophouse buildings
  const warmTex = createWindowGridTexture('warm');
  const cyanTex = createWindowGridTexture('cyan');
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: warmTex ?? undefined,
    emissive: new THREE.Color(0xfbbf24),
    emissiveMap: warmTex ?? undefined,
    emissiveIntensity: 1.25,
    roughness: 0.25,
  });
  const cyanWinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cyanTex ?? undefined,
    emissive: new THREE.Color(0x38bdf8),
    emissiveMap: cyanTex ?? undefined,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  windowMaterials.push(warmWinMat, cyanWinMat);

  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0x162033,
    roughness: 0.78,
    metalness: 0.2,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

  const zPositions = [-11.5, -4.5, 2.5, 9.5];
  const heights = [6.4, 8.6, 5.8, 7.6];

  for (const side of [-1, 1]) {
    const bx = side * 15.2;
    zPositions.forEach((bz, idx) => {
      const h = heights[(idx + (side > 0 ? 1 : 0)) % heights.length];
      const w = 5.4;
      const d = 6.0;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
      body.position.set(bx, h / 2, bz);
      body.castShadow = true;
      body.receiveShadow = true;
      scene.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.28, d + 0.35), trimMat);
      roof.position.set(bx, h + 0.14, bz);
      scene.add(roof);

      // Large illuminated curtain-wall glass facade facing the market
      const faceX = side < 0 ? bx + w / 2 + 0.03 : bx - w / 2 - 0.03;
      const winMat = idx % 2 === 0 ? warmWinMat : cyanWinMat;
      const glassWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 1.4, d - 0.9), winMat);
      glassWall.position.set(faceX, h / 2 + 0.35, bz);
      scene.add(glassWall);

      // Ground-floor arcade awning
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, d - 0.3), trimMat);
      awning.position.set(faceX + (side < 0 ? 0.5 : -0.5), 1.75, bz);
      scene.add(awning);

      // Rooftop water tower
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.95, 10), trimMat);
      tank.position.set(bx + side * 0.8, h + 0.72, bz - 1.1);
      scene.add(tank);
    });
  }

  // Vehicle perimeter loop curve
  const vehicleCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-10.6, 0.05, 16.5),
      new THREE.Vector3(-10.6, 0.05, -16.5),
      new THREE.Vector3(-8.5, 0.05, -18.2),
      new THREE.Vector3(8.5, 0.05, -18.2),
      new THREE.Vector3(10.6, 0.05, -16.5),
      new THREE.Vector3(10.6, 0.05, 16.5),
      new THREE.Vector3(8.5, 0.05, 18.2),
      new THREE.Vector3(-8.5, 0.05, 18.2),
    ],
    true,
    'catmullrom',
    0.2,
  );

  const truck1 = buildSupplyTruck();
  const scooter1 = buildDeliveryScooter();
  const scooter2 = buildDeliveryScooter();
  scene.add(truck1, scooter1, scooter2);

  return {
    windowMaterials,
    guideLineMaterials,
    vehicleCurve,
    vehicles: [
      { group: truck1, progress: 0.05, speed: 0.028 },
      { group: scooter1, progress: 0.38, speed: 0.045 },
      { group: scooter2, progress: 0.72, speed: 0.042 },
    ],
  };
}
