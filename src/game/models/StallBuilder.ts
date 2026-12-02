import * as THREE from 'three';
import { getStallById } from '../../data/stalls';
import type { DecorationId, StallId, StallLevel } from '../../types/game';

export type PlotHighlightState = 'none' | 'hover' | 'selected';

function createSignboardTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  accentColor: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = '#23192d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = bgColor;
  ctx.fillRect(22, 22, canvas.width - 44, canvas.height - 44);

  ctx.fillStyle = '#fff9f0';
  ctx.font = 'bold 64px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, 82);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 34px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 140);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createArchwayTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 76px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('臺灣夜市', canvas.width / 2, canvas.height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createArchwayPlaqueTexture(): THREE.CanvasTexture | null {
  return createArchwayTexture();
}

export function createEmptyPlotMarker(slotIndex: number): THREE.Group {
  const group = new THREE.Group();
  group.name = `plot-marker-${slotIndex}`;
  group.userData.slotIndex = slotIndex;
  group.userData.isPlotMarker = true;

  const baseGeo = new THREE.CylinderGeometry(1.35, 1.45, 0.08, 24);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.75,
    metalness: 0.1,
    emissive: new THREE.Color(0x1e293b),
    emissiveIntensity: 0.35,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.04;
  baseMesh.receiveShadow = true;
  baseMesh.userData.isPlotBase = true;
  group.add(baseMesh);

  const ringGeo = new THREE.TorusGeometry(1.22, 0.06, 10, 32);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.09;
  ringMesh.userData.isPlotRing = true;
  group.add(ringMesh);

  const plusMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfacc15),
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });
  const barH = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.18), plusMat);
  barH.position.y = 0.1;
  barH.userData.isPlotPlus = true;
  group.add(barH);

  const barV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.8), plusMat.clone());
  barV.position.y = 0.1;
  barV.userData.isPlotPlus = true;
  group.add(barV);

  group.userData.highlightState = 'none';
  return group;
}

export function setPlotHighlight(group: THREE.Object3D, state: PlotHighlightState): void {
  group.userData.highlightState = state;

  if (state === 'none') {
    group.scale.setScalar(1);
  } else if (state === 'hover') {
    group.scale.setScalar(1.05);
  } else {
    group.scale.setScalar(1.08);
  }

  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }
    const mat = child.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) {
      return;
    }
    if (child.userData.isPlotRing) {
      if (state === 'selected') {
        mat.color.setHex(0xfbbf24);
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 1.4;
      } else if (state === 'hover') {
        mat.color.setHex(0x7dd3fc);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 1.1;
      } else {
        mat.color.setHex(0x38bdf8);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.65;
      }
    } else if (child.userData.isPlotBase) {
      if (state === 'selected') {
        mat.emissive.setHex(0x78350f);
        mat.emissiveIntensity = 0.75;
      } else if (state === 'hover') {
        mat.emissive.setHex(0x0c4a6e);
        mat.emissiveIntensity = 0.6;
      } else {
        mat.emissive.setHex(0x1e293b);
        mat.emissiveIntensity = 0.35;
      }
    } else if (child.userData.isPlotPlus) {
      mat.emissiveIntensity = state === 'selected' ? 1.2 : state === 'hover' ? 0.9 : 0.55;
    }
  });
}

function addBaseCart(
  group: THREE.Group,
  canopyColors: readonly [string, string],
  themeColor: string,
  title: string,
  level: StallLevel,
): void {
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    roughness: 0.85,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    roughness: 0.6,
  });
  const counterTopMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    roughness: 0.45,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    roughness: 0.7,
  });

  // Base platform
  const platform = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 2.2), poleMat);
  platform.position.y = 0.07;
  platform.receiveShadow = true;
  platform.castShadow = true;
  group.add(platform);

  // Main cart body
  const cartBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 1.6), woodMat);
  cartBody.position.set(0, 0.61, 0);
  cartBody.castShadow = true;
  cartBody.receiveShadow = true;
  group.add(cartBody);

  // Decorative front trim
  const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 0.08), trimMat);
  frontTrim.position.set(0, 0.82, 0.81);
  group.add(frontTrim);

  // Countertop
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.1, 1.78), counterTopMat);
  counterTop.position.set(0, 1.13, 0);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  group.add(counterTop);

  // 4 Corner poles supporting awning
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.5, 8);
  const poleOffsets: readonly [number, number][] = [
    [-1.08, -0.74],
    [1.08, -0.74],
    [-1.08, 0.74],
    [1.08, 0.74],
  ];
  for (const [px, pz] of poleOffsets) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(px, 1.88, pz);
    pole.castShadow = true;
    group.add(pole);
  }

  // Striped awning
  const stripeCount = 6;
  const totalWidth = 2.64;
  const stripeWidth = totalWidth / stripeCount;
  const c0 = new THREE.MeshStandardMaterial({ color: canopyColors[0], roughness: 0.55 });
  const c1 = new THREE.MeshStandardMaterial({ color: canopyColors[1], roughness: 0.55 });

  for (let i = 0; i < stripeCount; i++) {
    const stripeMat = i % 2 === 0 ? c0 : c1;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(stripeWidth, 0.1, 2.05),
      stripeMat,
    );
    stripe.position.set(-totalWidth / 2 + stripeWidth * (i + 0.5), 2.64, 0.08);
    stripe.rotation.x = 0.14;
    stripe.castShadow = true;
    group.add(stripe);
  }

  // Glowing signboard on front awning
  const texture = createSignboardTexture(
    title,
    `Lv.${level}`,
    themeColor,
    '#fde047',
  );
  const signEmissiveIntensity = level === 1 ? 0.35 : level === 2 ? 0.55 : 0.9;
  const signMatParams: THREE.MeshStandardMaterialParameters = {
    color: texture ? 0xffffff : themeColor,
    emissive: new THREE.Color(texture ? 0xffffff : themeColor),
    emissiveIntensity: signEmissiveIntensity,
    roughness: 0.35,
  };
  if (texture) {
    signMatParams.map = texture;
    signMatParams.emissiveMap = texture;
  }
  const signMat = new THREE.MeshStandardMaterial(signMatParams);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.56, 0.1), signMat);
  signBoard.position.set(0, 2.48, 1.06);
  signBoard.castShadow = true;
  group.add(signBoard);
}

function addBubbleTeaProps(group: THREE.Group, level: StallLevel): void {
  // Giant translucent cup
  const cupMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.78,
    roughness: 0.25,
  });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.64, 16), cupMat);
  cup.position.set(-0.45, 1.5, 0.15);
  cup.castShadow = true;
  group.add(cup);

  // Dark pearl spheres inside bottom of cup
  const pearlMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.3 });
  const pearlGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const pearlOffsets: readonly [number, number, number][] = [
    [-0.52, 1.24, 0.14],
    [-0.4, 1.25, 0.22],
    [-0.45, 1.25, 0.06],
    [-0.38, 1.24, 0.12],
  ];
  for (const [x, y, z] of pearlOffsets) {
    const pearl = new THREE.Mesh(pearlGeo, pearlMat);
    pearl.position.set(x, y, z);
    group.add(pearl);
  }

  // Cup lid + angled straw
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.4 });
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16), lidMat);
  lid.position.set(-0.45, 1.83, 0.15);
  group.add(lid);

  const strawMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 });
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.46, 10), strawMat);
  straw.position.set(-0.41, 1.98, 0.15);
  straw.rotation.z = -0.22;
  group.add(straw);

  // Cocktail shaker
  const shakerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.65,
    roughness: 0.25,
  });
  const shaker = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.42, 14), shakerMat);
  shaker.position.set(0.45, 1.39, 0.1);
  shaker.castShadow = true;
  group.add(shaker);

  const shakerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.12, 14), shakerMat);
  shakerCap.position.set(0.45, 1.66, 0.1);
  group.add(shakerCap);

  if (level >= 3) {
    const extraCup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.38, 12), cupMat);
    extraCup.position.set(0.05, 1.37, 0.25);
    group.add(extraCup);
  }
}

function addFriedChickenProps(group: THREE.Group, level: StallLevel): void {
  // Stainless tray
  const trayMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.5,
    roughness: 0.35,
  });
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.65), trayMat);
  tray.position.set(-0.32, 1.22, 0.15);
  group.add(tray);

  // Golden nugget clusters
  const nuggetMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 });
  const nuggetGeo = new THREE.SphereGeometry(0.1, 10, 8);
  const nuggetPositions: readonly [number, number, number][] = [
    [-0.55, 1.32, 0.12],
    [-0.38, 1.33, 0.24],
    [-0.2, 1.32, 0.08],
    [-0.35, 1.42, 0.14],
    [-0.14, 1.33, 0.24],
  ];
  for (const [x, y, z] of nuggetPositions) {
    const nugget = new THREE.Mesh(nuggetGeo, nuggetMat);
    nugget.scale.set(1.2, 0.85, 1.0);
    nugget.position.set(x, y, z);
    nugget.castShadow = true;
    group.add(nugget);
  }

  // Fryer basket
  const basketMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.6,
    roughness: 0.4,
  });
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.26, 12), basketMat);
  basket.position.set(0.48, 1.31, -0.05);
  group.add(basket);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.35), basketMat);
  handle.position.set(0.48, 1.42, 0.22);
  group.add(handle);

  // Paper bag
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.18), bagMat);
  bag.position.set(0.48, 1.36, 0.38);
  bag.castShadow = true;
  group.add(bag);

  if (level >= 3) {
    const extraBag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.16), bagMat);
    extraBag.position.set(0.78, 1.34, 0.32);
    group.add(extraBag);
  }
}

function addOysterOmeletProps(group: THREE.Group, level: StallLevel): void {
  // Flat griddle plate
  const griddleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.5,
    roughness: 0.45,
  });
  const griddle = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.85), griddleMat);
  griddle.position.set(-0.22, 1.23, 0.1);
  group.add(griddle);

  // Golden-edged omelet disc
  const omeletMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.55 });
  const omelet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.07, 16), omeletMat);
  omelet.position.set(-0.22, 1.31, 0.1);
  group.add(omelet);

  // Green veggie flecks
  const veggieMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
  const veggieGeo = new THREE.BoxGeometry(0.1, 0.04, 0.08);
  const veggieOffsets: readonly [number, number, number][] = [
    [-0.32, 1.36, 0.05],
    [-0.14, 1.36, 0.18],
    [-0.22, 1.36, 0.02],
  ];
  for (const [x, y, z] of veggieOffsets) {
    const fleck = new THREE.Mesh(veggieGeo, veggieMat);
    fleck.position.set(x, y, z);
    group.add(fleck);
  }

  // Sauce bottle
  const bottleMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 12), bottleMat);
  bottle.position.set(0.62, 1.34, 0.2);
  group.add(bottle);

  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 10), bottleMat);
  nozzle.position.set(0.62, 1.56, 0.2);
  group.add(nozzle);

  if (level >= 3) {
    const omelet2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 14), omeletMat);
    omelet2.position.set(0.2, 1.31, -0.15);
    group.add(omelet2);
  }
}

function addStinkyTofuProps(group: THREE.Group, level: StallLevel): void {
  // Steaming pot/fryer
  const potMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.55,
    roughness: 0.35,
  });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.32, 16), potMat);
  pot.position.set(-0.45, 1.34, 0.05);
  group.add(pot);

  const brothMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.3 });
  const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), brothMat);
  broth.position.set(-0.45, 1.49, 0.05);
  group.add(broth);

  // Steam puffs
  const steamMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.55,
    roughness: 0.9,
  });
  const puff1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), steamMat);
  puff1.position.set(-0.48, 1.66, 0.05);
  group.add(puff1);
  const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), steamMat);
  puff2.position.set(-0.38, 1.78, 0.08);
  group.add(puff2);

  // Stacked golden tofu cubes
  const tofuMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
  const tofuGeo = new THREE.BoxGeometry(0.22, 0.16, 0.22);
  const tofuOffsets: readonly [number, number, number][] = [
    [0.24, 1.26, 0.15],
    [0.5, 1.26, 0.15],
    [0.37, 1.42, 0.15],
  ];
  for (const [x, y, z] of tofuOffsets) {
    const cube = new THREE.Mesh(tofuGeo, tofuMat);
    cube.position.set(x, y, z);
    cube.castShadow = true;
    group.add(cube);
  }

  // Pickled cabbage garnish
  const cabbageMat = new THREE.MeshStandardMaterial({ color: 0xd9f99d, roughness: 0.7 });
  const cabbage = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), cabbageMat);
  cabbage.scale.set(1.3, 0.6, 1.1);
  cabbage.position.set(0.78, 1.24, 0.22);
  group.add(cabbage);

  if (level >= 3) {
    const extraTofu = new THREE.Mesh(tofuGeo, tofuMat);
    extraTofu.position.set(0.37, 1.26, 0.42);
    group.add(extraTofu);
  }
}

function addRingTossProps(group: THREE.Group, level: StallLevel): void {
  // Tiered display stand
  const standMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.6 });
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.18, 0.55), standMat);
  tier1.position.set(0, 1.27, -0.2);
  group.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.35), standMat);
  tier2.position.set(0, 1.45, -0.3);
  group.add(tier2);

  // Colorful bottle/peg cylinders
  const pegColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b];
  const pegGeo = new THREE.CylinderGeometry(0.065, 0.085, 0.36, 10);
  for (let i = 0; i < 4; i++) {
    const pegMat = new THREE.MeshStandardMaterial({ color: pegColors[i], roughness: 0.4 });
    const peg = new THREE.Mesh(pegGeo, pegMat);
    peg.position.set(-0.42 + i * 0.28, 1.72, -0.3);
    peg.castShadow = true;
    group.add(peg);
  }

  // Tossed TorusGeometry rings
  const ringColors = [0xfacc15, 0x38bdf8, 0xf43f5e];
  const ringGeo = new THREE.TorusGeometry(0.14, 0.03, 8, 18);
  for (let i = 0; i < 3; i++) {
    const rMat = new THREE.MeshStandardMaterial({ color: ringColors[i], roughness: 0.35 });
    const ring = new THREE.Mesh(ringGeo, rMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-0.4 + i * 0.4, 1.21, 0.38);
    group.add(ring);
  }

  if (level >= 3) {
    const topRing = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({ color: 0xa855f7 }));
    topRing.rotation.x = Math.PI / 2;
    topRing.position.set(-0.14, 1.62, -0.3);
    group.add(topRing);
  }
}

function addGoldfishScoopProps(group: THREE.Group, level: StallLevel): void {
  // Shallow blue water basin
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.0), rimMat);
  rim.position.set(-0.1, 1.26, 0.08);
  group.add(rim);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    roughness: 0.15,
  });
  const water = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 0.86), waterMat);
  water.position.set(-0.1, 1.29, 0.08);
  group.add(water);

  // Tiny orange fish (SphereGeometry + ConeGeometry tail)
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
  const fishPositions: readonly [number, number, number][] = [
    [-0.45, 1.32, 0.0],
    [-0.05, 1.32, 0.22],
    [0.25, 1.32, -0.05],
  ];
  for (const [fx, fy, fz] of fishPositions) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), fishMat);
    body.scale.set(1.3, 0.8, 0.8);
    body.position.set(fx, fy, fz);
    group.add(body);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 8), fishMat);
    tail.rotation.z = Math.PI / 2;
    tail.position.set(fx - 0.1, fy, fz);
    group.add(tail);
  }

  // Paper poi scoopers
  const poiFrameMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 });
  const poiPaperMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  for (let i = 0; i < 2; i++) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 16), poiFrameMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.set(0.78, 1.21, -0.05 + i * 0.34);
    group.add(hoop);

    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 14), poiPaperMat);
    paper.position.set(0.78, 1.21, -0.05 + i * 0.34);
    group.add(paper);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.03), poiFrameMat);
    handle.position.set(0.95, 1.21, -0.05 + i * 0.34);
    group.add(handle);
  }

  if (level >= 3) {
    const extraFish = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), fishMat);
    extraFish.position.set(-0.2, 1.32, -0.18);
    group.add(extraFish);
  }
}

function addLevelUpgrades(group: THREE.Group, level: StallLevel, themeColor: string): void {
  if (level >= 2) {
    // Warm string-light bulbs along awning front edge
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
    const bulbGeo = new THREE.SphereGeometry(0.065, 8, 8);
    for (let i = -2; i <= 2; i++) {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(i * 0.5, 2.48, 1.02);
      group.add(bulb);
    }

    // Side bunting flags
    const flagMat = new THREE.MeshStandardMaterial({ color: themeColor, roughness: 0.5 });
    const flagGeo = new THREE.ConeGeometry(0.1, 0.2, 4);
    for (const side of [-1.22, 1.22]) {
      for (let j = -1; j <= 1; j++) {
        const flag = new THREE.Mesh(flagGeo, flagMat);
        flag.rotation.x = Math.PI;
        flag.position.set(side, 2.42, j * 0.55);
        group.add(flag);
      }
    }
  }

  if (level >= 3) {
    // Rooftop mini-lanterns & gold pennants
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xdc2626),
      emissiveIntensity: 1.1,
      roughness: 0.35,
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 });
    for (const lx of [-0.9, 0.9]) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), lanternMat);
      lantern.scale.set(1, 1.25, 1);
      lantern.position.set(lx, 2.95, 0.6);
      group.add(lantern);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 8), capMat);
      cap.position.set(lx, 3.13, 0.6);
      group.add(cap);
    }

    const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 4), capMat);
    pennant.position.set(0, 2.96, 0);
    group.add(pennant);
  }
}

export function buildStallModel(stallId: StallId, level: StallLevel): THREE.Group {
  const def = getStallById(stallId);
  const group = new THREE.Group();
  group.name = `stall-${stallId}-lv${level}`;
  group.userData.stallId = stallId;
  group.userData.level = level;

  addBaseCart(group, def.canopyColors, def.themeColor, def.name, level);

  switch (stallId) {
    case 'bubble_tea':
      addBubbleTeaProps(group, level);
      break;
    case 'fried_chicken':
      addFriedChickenProps(group, level);
      break;
    case 'oyster_omelet':
      addOysterOmeletProps(group, level);
      break;
    case 'stinky_tofu':
      addStinkyTofuProps(group, level);
      break;
    case 'ring_toss':
      addRingTossProps(group, level);
      break;
    case 'goldfish_scoop':
      addGoldfishScoopProps(group, level);
      break;
  }

  addLevelUpgrades(group, level, def.themeColor);
  return group;
}

export function buildDecorationModel(decoId: DecorationId): THREE.Group {
  const group = new THREE.Group();
  group.name = `decoration-${decoId}`;
  group.userData.decorationId = decoId;

  if (decoId === 'red_lanterns') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.1, 10), woodMat);
    post.position.y = 1.55;
    post.castShadow = true;
    group.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), woodMat);
    arm.position.set(0, 2.95, 0);
    group.add(arm);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xdc2626),
      emissiveIntensity: 1.15,
      roughness: 0.3,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 });

    for (const lx of [-0.4, 0.4]) {
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), lanternMat);
      lantern.scale.set(1, 1.25, 1);
      lantern.position.set(lx, 2.55, 0);
      lantern.userData.isLanternGlow = true;
      group.add(lantern);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10), goldMat);
      cap.position.set(lx, 2.8, 0);
      group.add(cap);
    }
  } else if (decoId === 'wooden_bench') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });

    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.55), woodMat);
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    group.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.08), woodMat);
    back.position.set(0, 0.78, -0.24);
    back.castShadow = true;
    group.add(back);

    const legGeo = new THREE.BoxGeometry(0.1, 0.48, 0.46);
    for (const lx of [-0.62, 0.62]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.24, 0);
      leg.castShadow = true;
      group.add(leg);
    }
  } else {
    // lucky_tree
    const potMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.32, 0.46, 12), potMat);
    pot.position.y = 0.23;
    pot.castShadow = true;
    group.add(pot);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.3, 10), trunkMat);
    trunk.position.y = 1.05;
    trunk.castShadow = true;
    group.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75 });
    const crown1 = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 12), leafMat);
    crown1.position.y = 2.05;
    crown1.castShadow = true;
    group.add(crown1);

    const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), leafMat);
    crown2.position.set(0.32, 2.45, 0.12);
    group.add(crown2);

    const tagMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xdc2626),
      emissiveIntensity: 0.5,
    });
    const tagOffsets: readonly [number, number, number][] = [
      [-0.45, 1.78, 0.48],
      [0.42, 1.85, 0.45],
      [0.05, 1.72, -0.52],
    ];
    for (const [tx, ty, tz] of tagOffsets) {
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.03), tagMat);
      tag.position.set(tx, ty, tz);
      group.add(tag);
    }
  }

  return group;
}

function disposeMaterial(material: THREE.Material): void {
  const matRecord = material as THREE.Material & {
    map?: THREE.Texture | null;
    emissiveMap?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
    bumpMap?: THREE.Texture | null;
    normalMap?: THREE.Texture | null;
    roughnessMap?: THREE.Texture | null;
    metalnessMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
    lightMap?: THREE.Texture | null;
  };

  matRecord.map?.dispose();
  matRecord.emissiveMap?.dispose();
  matRecord.alphaMap?.dispose();
  matRecord.bumpMap?.dispose();
  matRecord.normalMap?.dispose();
  matRecord.roughnessMap?.dispose();
  matRecord.metalnessMap?.dispose();
  matRecord.aoMap?.dispose();
  matRecord.lightMap?.dispose();

  material.dispose();
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        for (const mat of child.material) {
          disposeMaterial(mat);
        }
      } else {
        disposeMaterial(child.material);
      }
    }
  });
}
