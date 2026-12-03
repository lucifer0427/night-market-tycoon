import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { TOTAL_SLOTS } from '../data/stalls';
import type {
  DecorationId,
  GamePhase,
  LightingMode,
  PlacedStall,
  WorldSceneCallbacks,
} from '../types/game';
import { CustomerAgent } from './models/CustomerAgent';
import {
  buildDecorationModel,
  buildStallModel,
  createArchwayPlaqueTexture,
  createEmptyPlotMarker,
  disposeGroup,
  setPlotHighlight,
} from './models/StallBuilder';

export interface SlotLayout {
  slotIndex: number;
  side: 'left' | 'right';
  position: THREE.Vector3;
  rotationY: number;
  queuePosition: THREE.Vector3;
}

const SLOT_Z_POSITIONS = [-9, -3, 3, 9] as const;

export const STALL_SLOT_LAYOUTS: readonly SlotLayout[] = Array.from(
  { length: TOTAL_SLOTS },
  (_, index): SlotLayout => {
    const isLeft = index < 4;
    const z = SLOT_Z_POSITIONS[index % 4];
    const x = isLeft ? -4.7 : 4.7;
    const queueX = isLeft ? -2.35 : 2.35;
    return {
      slotIndex: index,
      side: isLeft ? 'left' : 'right',
      position: new THREE.Vector3(x, 0, z),
      rotationY: isLeft ? Math.PI / 2 : -Math.PI / 2,
      queuePosition: new THREE.Vector3(queueX, 0, z),
    };
  },
);

export function getSlotLayout(slotIndex: number): SlotLayout {
  const layout = STALL_SLOT_LAYOUTS[slotIndex];
  if (!layout) {
    throw new Error(`Invalid slotIndex: ${slotIndex}`);
  }
  return layout;
}

const DUSK_SKY = new THREE.Color(0x4b5c7e);
const NIGHT_SKY = new THREE.Color(0x060a14);
const DUSK_AMBIENT = new THREE.Color(0xfef3c7);
const NIGHT_AMBIENT = new THREE.Color(0x64748b);
const DUSK_DIR = new THREE.Color(0xffedd5);
const NIGHT_DIR = new THREE.Color(0x7dd3fc);

export class WorldScene {
  private readonly container: HTMLElement;
  private readonly overlayContainer: HTMLDivElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();

  private readonly ambientLight: THREE.AmbientLight;
  private readonly directionalLight: THREE.DirectionalLight;
  private readonly streetPointLights: THREE.PointLight[] = [];
  private readonly lanternMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly guideLineMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly windowMaterials: THREE.MeshStandardMaterial[] = [];
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private readonly plotMarkers = new Map<number, THREE.Group>();
  private readonly stallGroups = new Map<number, THREE.Group>();
  private readonly tipIcons = new Map<number, THREE.Group>();
  private readonly decorationGroups = new Map<DecorationId, THREE.Group>();
  private readonly customers = new Map<string, CustomerAgent>();
  private readonly placedStallsCache = new Map<number, PlacedStall>();

  private callbacks: WorldSceneCallbacks | null = null;
  private phase: GamePhase = 'prep';
  private lightingMode: LightingMode = 'night';
  private followCustomerId: string | null = null;
  private selectedSlotIndex: number | null = null;
  private hoveredSlotIndex: number | null = null;
  private nightBlend = 1; // Start in dramatic night diorama mode
  private elapsedTime = 0;
  private customerCounter = 0;
  private disposed = false;
  private needsRender = true;

  private pointerDownPos: { x: number; y: number } | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerCancelBound: () => void;
  private readonly onResizeBound: () => void;

  constructor(container: HTMLElement) {
    this.container = container;

    const computedStyle = window.getComputedStyle(container);
    if (computedStyle.position === 'static') {
      container.style.position = 'relative';
    }

    this.overlayContainer = document.createElement('div');
    this.overlayContainer.style.position = 'absolute';
    this.overlayContainer.style.inset = '0';
    this.overlayContainer.style.pointerEvents = 'none';
    this.overlayContainer.style.overflow = 'hidden';
    this.container.appendChild(this.overlayContainer);

    this.scene = new THREE.Scene();
    this.scene.background = NIGHT_SKY.clone();
    this.scene.fog = new THREE.FogExp2(NIGHT_SKY.getHex(), 0.013);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const aspect = width / height;
    const isPortrait = aspect < 1.0;
    const fov = aspect < 0.85 ? 54 : 42;

    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 140);
    if (isPortrait) {
      this.camera.position.set(11, 17, 22);
    } else {
      this.camera.position.set(15.5, 13.5, 16.5);
    }

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    const isSoftwareWebGL = /SwiftShader|llvmpipe|Software/i.test(rendererName);

    this.renderer.setPixelRatio(
      isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !isSoftwareWebGL;
    if (!isSoftwareWebGL) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.insertBefore(this.renderer.domElement, this.overlayContainer);

    if (!isSoftwareWebGL) {
      try {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          0.32,
          0.55,
          0.82,
        );
        this.composer.addPass(this.bloomPass);
      } catch {
        this.composer = null;
        this.bloomPass = null;
      }
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = Math.PI * 0.43;
    this.controls.minDistance = 8;
    this.controls.maxDistance = isPortrait ? 38 : 28;
    this.controls.target.set(0, 1.2, 0);
    this.controls.update();
    this.controls.addEventListener('change', () => {
      this.needsRender = true;
    });
    this.controls.addEventListener('start', () => {
      if (this.followCustomerId !== null) {
        this.followCustomerId = null;
        this.callbacks?.onFollowStateChanged?.(false);
      }
    });

    this.ambientLight = new THREE.AmbientLight(DUSK_AMBIENT.getHex(), 0.95);
    this.scene.add(this.ambientLight);

    this.directionalLight = new THREE.DirectionalLight(DUSK_DIR.getHex(), 1.25);
    this.directionalLight.position.set(10, 18, 12);
    this.directionalLight.castShadow = true;
    this.directionalLight.shadow.mapSize.set(1024, 1024);
    this.directionalLight.shadow.camera.near = 2;
    this.directionalLight.shadow.camera.far = 55;
    this.directionalLight.shadow.camera.left = -16;
    this.directionalLight.shadow.camera.right = 16;
    this.directionalLight.shadow.camera.top = 20;
    this.directionalLight.shadow.camera.bottom = -20;
    this.scene.add(this.directionalLight);

    this.buildEnvironment();
    this.buildPlotMarkers();

    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onPointerCancelBound = this.handlePointerCancel.bind(this);
    this.onResizeBound = this.handleResize.bind(this);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    dom.addEventListener('pointermove', this.onPointerMoveBound);
    dom.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('pointercancel', this.onPointerCancelBound);
    window.addEventListener('resize', this.onResizeBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  public setCallbacks(callbacks: WorldSceneCallbacks): void {
    this.callbacks = callbacks;
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.needsRender = true;
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    this.needsRender = true;
  }

  public getLightingMode(): LightingMode {
    return this.lightingMode;
  }

  public toggleFollowCustomer(): boolean {
    if (this.followCustomerId !== null) {
      this.followCustomerId = null;
      this.callbacks?.onFollowStateChanged?.(false);
      this.needsRender = true;
      return false;
    }

    const firstEntry = this.customers.keys().next();
    if (firstEntry.done) {
      this.callbacks?.onFollowStateChanged?.(false);
      return false;
    }

    this.followCustomerId = firstEntry.value;
    this.callbacks?.onFollowStateChanged?.(true);
    this.needsRender = true;
    return true;
  }

  public isFollowingCustomer(): boolean {
    return this.followCustomerId !== null && this.customers.has(this.followCustomerId);
  }

  public syncStalls(stalls: readonly PlacedStall[]): void {
    const incomingBySlot = new Map<number, PlacedStall>(
      stalls.map((s) => [s.slotIndex, s]),
    );

    // Remove stalls that no longer exist or changed
    for (const [slotIndex, existingGroup] of this.stallGroups.entries()) {
      const next = incomingBySlot.get(slotIndex);
      const prev = this.placedStallsCache.get(slotIndex);
      if (
        !next ||
        !prev ||
        next.stallId !== prev.stallId ||
        next.level !== prev.level
      ) {
        this.scene.remove(existingGroup);
        disposeGroup(existingGroup);
        this.stallGroups.delete(slotIndex);
        this.placedStallsCache.delete(slotIndex);
      }
    }

    // Add or update stalls and toggle plot markers
    for (let slotIndex = 0; slotIndex < TOTAL_SLOTS; slotIndex++) {
      const placed = incomingBySlot.get(slotIndex);
      const marker = this.plotMarkers.get(slotIndex);

      if (placed) {
        if (marker) {
          marker.visible = false;
        }
        if (!this.stallGroups.has(slotIndex)) {
          const layout = getSlotLayout(slotIndex);
          const stallGroup = buildStallModel(placed.stallId, placed.level);
          stallGroup.position.copy(layout.position);
          stallGroup.rotation.y = layout.rotationY;
          stallGroup.userData.slotIndex = slotIndex;
          stallGroup.userData.isStall = true;
          this.scene.add(stallGroup);
          this.stallGroups.set(slotIndex, stallGroup);
        }
        this.placedStallsCache.set(slotIndex, { ...placed });
      } else {
        if (marker) {
          marker.visible = true;
        }
        this.placedStallsCache.delete(slotIndex);
      }
    }

    this.refreshPlotHighlights();
    this.needsRender = true;
  }

  public syncDecorations(decorations: readonly DecorationId[]): void {
    const activeSet = new Set<DecorationId>(decorations);

    for (const [decoId, group] of this.decorationGroups.entries()) {
      if (!activeSet.has(decoId)) {
        this.scene.remove(group);
        disposeGroup(group);
        this.decorationGroups.delete(decoId);
      }
    }

    for (const decoId of activeSet) {
      if (this.decorationGroups.has(decoId)) {
        continue;
      }
      const containerGroup = new THREE.Group();
      containerGroup.name = `deco-cluster-${decoId}`;

      if (decoId === 'red_lanterns') {
        const positions: readonly [number, number, number, number][] = [
          [-3.1, 0, -6, 0],
          [3.1, 0, -6, Math.PI],
          [-3.1, 0, 6, 0],
          [3.1, 0, 6, Math.PI],
        ];
        for (const [x, y, z, rotY] of positions) {
          const item = buildDecorationModel(decoId);
          item.position.set(x, y, z);
          item.rotation.y = rotY;
          containerGroup.add(item);
        }
      } else if (decoId === 'wooden_bench') {
        const positions: readonly [number, number, number, number][] = [
          [-2.8, 0, 0, Math.PI / 2],
          [2.8, 0, 0, -Math.PI / 2],
          [-2.8, 0, 12, Math.PI / 2],
        ];
        for (const [x, y, z, rotY] of positions) {
          const item = buildDecorationModel(decoId);
          item.position.set(x, y, z);
          item.rotation.y = rotY;
          containerGroup.add(item);
        }
      } else if (decoId === 'lucky_tree') {
        const positions: readonly [number, number, number][] = [
          [-6.5, 0, 13.5],
          [6.5, 0, 13.5],
          [-6.8, 0, -13],
          [6.8, 0, -13],
        ];
        for (const [x, y, z] of positions) {
          const item = buildDecorationModel(decoId);
          item.position.set(x, y, z);
          containerGroup.add(item);
        }
      }

      this.scene.add(containerGroup);
      this.decorationGroups.set(decoId, containerGroup);
    }
    this.needsRender = true;
  }

  public setSelectedSlot(slotIndex: number | null): void {
    this.selectedSlotIndex = slotIndex;
    this.refreshPlotHighlights();
    this.needsRender = true;
  }

  public showTipIcon(slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= TOTAL_SLOTS) {
      return;
    }
    if (this.tipIcons.has(slotIndex)) {
      return;
    }

    const layout = getSlotLayout(slotIndex);
    const tipGroup = new THREE.Group();
    tipGroup.name = `tip-icon-${slotIndex}`;
    tipGroup.userData.isTipIcon = true;
    tipGroup.userData.slotIndex = slotIndex;
    tipGroup.position.set(layout.position.x, 3.65, layout.position.z);

    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.3,
    });
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18), coinMat);
    coin.rotation.x = Math.PI / 2;
    coin.userData.isTipIcon = true;
    coin.userData.slotIndex = slotIndex;
    tipGroup.add(coin);

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xfde047),
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 20), ringMat);
    ring.userData.isTipIcon = true;
    ring.userData.slotIndex = slotIndex;
    tipGroup.add(ring);

    this.scene.add(tipGroup);
    this.tipIcons.set(slotIndex, tipGroup);
    this.needsRender = true;
  }

  public hideTipIcon(slotIndex: number): void {
    const existing = this.tipIcons.get(slotIndex);
    if (!existing) {
      return;
    }
    this.scene.remove(existing);
    disposeGroup(existing);
    this.tipIcons.delete(slotIndex);
    this.needsRender = true;
  }

  public spawnCustomer(targetSlotIndex: number | null): string {
    this.customerCounter += 1;
    const id = `cust-${this.customerCounter}`;

    const spawnX = (Math.random() - 0.5) * 2.4;
    const spawnPos = new THREE.Vector3(spawnX, 0, 16.5);

    let targetPos: THREE.Vector3;
    let lookAt: THREE.Vector3 | undefined;

    if (targetSlotIndex !== null && targetSlotIndex >= 0 && targetSlotIndex < TOTAL_SLOTS) {
      const layout = getSlotLayout(targetSlotIndex);
      const jitterZ = (Math.random() - 0.5) * 0.9;
      targetPos = new THREE.Vector3(layout.queuePosition.x, 0, layout.queuePosition.z + jitterZ);
      lookAt = layout.position;
    } else {
      targetPos = new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, (Math.random() - 0.5) * 18);
    }

    const agent = new CustomerAgent({
      id,
      spawnPosition: spawnPos,
      targetPosition: targetPos,
      overlayContainer: this.overlayContainer,
      variantIndex: this.customerCounter,
    });
    if (lookAt) {
      agent.setTarget(targetPos, lookAt);
    }

    this.scene.add(agent.group);
    this.customers.set(id, agent);
    this.needsRender = true;
    return id;
  }

  public moveCustomerToQueue(customerId: string, slotIndex: number): void {
    const agent = this.customers.get(customerId);
    if (!agent || slotIndex < 0 || slotIndex >= TOTAL_SLOTS) {
      return;
    }
    const layout = getSlotLayout(slotIndex);
    const jitterZ = (Math.random() - 0.5) * 0.8;
    const queuePos = new THREE.Vector3(layout.queuePosition.x, 0, layout.queuePosition.z + jitterZ);
    agent.moveToQueue(queuePos, layout.position);
    this.needsRender = true;
  }

  public triggerCustomerHappy(customerId: string, text: string): void {
    const agent = this.customers.get(customerId);
    if (!agent) {
      return;
    }
    agent.triggerHappy(text);
    this.needsRender = true;
  }

  public despawnCustomer(customerId: string): void {
    const agent = this.customers.get(customerId);
    if (!agent) {
      return;
    }
    if (this.followCustomerId === customerId) {
      const nextKey = Array.from(this.customers.keys()).find((k) => k !== customerId) ?? null;
      this.followCustomerId = nextKey;
      if (!nextKey) {
        this.callbacks?.onFollowStateChanged?.(false);
      }
    }
    this.scene.remove(agent.group);
    agent.dispose();
    this.customers.delete(customerId);
    this.needsRender = true;
  }

  public update(dt: number, shouldRender = true): void {
    if (this.disposed) {
      return;
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsedTime += clampedDt;

    // Smooth dusk <-> cozy night transition (respecting manual lighting override)
    const targetNight =
      this.lightingMode === 'dusk'
        ? 0
        : this.lightingMode === 'night'
          ? 1
          : this.phase === 'prep'
            ? 0
            : 1;
    this.nightBlend += (targetNight - this.nightBlend) * Math.min(1, clampedDt * 2.5);

    const skyColor = DUSK_SKY.clone().lerp(NIGHT_SKY, this.nightBlend);
    this.scene.background = skyColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(skyColor);
    }

    this.ambientLight.color.copy(DUSK_AMBIENT).lerp(NIGHT_AMBIENT, this.nightBlend);
    this.ambientLight.intensity = THREE.MathUtils.lerp(0.95, 0.65, this.nightBlend);

    this.directionalLight.color.copy(DUSK_DIR).lerp(NIGHT_DIR, this.nightBlend);
    this.directionalLight.intensity = THREE.MathUtils.lerp(1.25, 0.72, this.nightBlend);

    const pointIntensity = THREE.MathUtils.lerp(0.6, 2.2, this.nightBlend);
    for (const pt of this.streetPointLights) {
      pt.intensity = pointIntensity;
    }

    const lanternEmissive = THREE.MathUtils.lerp(0.45, 1.45, this.nightBlend);
    for (const mat of this.lanternMaterials) {
      mat.emissiveIntensity = lanternEmissive;
    }

    const guideEmissive = THREE.MathUtils.lerp(0.25, 1.35, this.nightBlend);
    for (const mat of this.guideLineMaterials) {
      mat.emissiveIntensity = guideEmissive;
    }

    const windowEmissive = THREE.MathUtils.lerp(0.15, 1.25, this.nightBlend);
    for (const mat of this.windowMaterials) {
      mat.emissiveIntensity = windowEmissive;
    }

    // Animate tip icons
    for (const [slotIndex, tipGroup] of this.tipIcons.entries()) {
      tipGroup.position.y = 3.65 + Math.sin(this.elapsedTime * 3.4 + slotIndex) * 0.18;
      tipGroup.rotation.y += clampedDt * 1.8;
    }

    // Update customers & projected 2D overlays
    const vw = this.container.clientWidth || 1;
    const vh = this.container.clientHeight || 1;
    for (const agent of this.customers.values()) {
      agent.update(clampedDt, this.camera, vw, vh);
    }

    // Smooth camera follow mode when tracking a customer
    if (this.followCustomerId !== null) {
      const targetAgent = this.customers.get(this.followCustomerId);
      if (targetAgent) {
        const targetPos = targetAgent.group.position;
        const lerpAlpha = Math.min(1, clampedDt * 4.0);
        this.controls.target.lerp(
          new THREE.Vector3(targetPos.x, 1.0, targetPos.z),
          lerpAlpha,
        );
        const desiredCamPos = new THREE.Vector3(
          targetPos.x + 4.8,
          7.2,
          targetPos.z + 8.5,
        );
        this.camera.position.lerp(desiredCamPos, lerpAlpha * 0.7);
      } else {
        this.followCustomerId = null;
        this.callbacks?.onFollowStateChanged?.(false);
      }
    }

    // Clamp OrbitControls target to street bounds
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -5, 5);
    this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.2, 3.0);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -12, 12);
    const controlsChanged = this.controls.update();

    const isTransitioning = Math.abs(targetNight - this.nightBlend) > 0.001;
    const hasActiveAnimations =
      this.phase === 'open' ||
      this.customers.size > 0 ||
      this.tipIcons.size > 0 ||
      this.followCustomerId !== null;

    if (controlsChanged || isTransitioning || hasActiveAnimations) {
      this.needsRender = true;
    }

    if (shouldRender && this.needsRender) {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.needsRender = false;
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    dom.removeEventListener('pointermove', this.onPointerMoveBound);
    dom.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('pointercancel', this.onPointerCancelBound);
    window.removeEventListener('resize', this.onResizeBound);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    for (const customer of this.customers.values()) {
      this.scene.remove(customer.group);
      customer.dispose();
    }
    this.customers.clear();

    for (const group of this.stallGroups.values()) {
      this.scene.remove(group);
      disposeGroup(group);
    }
    this.stallGroups.clear();

    for (const marker of this.plotMarkers.values()) {
      this.scene.remove(marker);
      disposeGroup(marker);
    }
    this.plotMarkers.clear();

    for (const tip of this.tipIcons.values()) {
      this.scene.remove(tip);
      disposeGroup(tip);
    }
    this.tipIcons.clear();

    for (const deco of this.decorationGroups.values()) {
      this.scene.remove(deco);
      disposeGroup(deco);
    }
    this.decorationGroups.clear();

    disposeGroup(this.scene);
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (dom.parentElement) {
      dom.parentElement.removeChild(dom);
    }
    if (this.overlayContainer.parentElement) {
      this.overlayContainer.parentElement.removeChild(this.overlayContainer);
    }
  }

  private buildEnvironment(): void {
    // Ground plane (deep slate apron)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 64),
      new THREE.MeshStandardMaterial({ color: 0x0a0f1d, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Asphalt street (dark high-contrast)
    const asphalt = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 0.04, 38),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }),
    );
    asphalt.position.y = 0;
    asphalt.receiveShadow = true;
    this.scene.add(asphalt);

    // Left & right sidewalks + glowing amber curb guide strips
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const guideMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    this.guideLineMaterials.push(guideMat);

    for (const sx of [-6.2, 6.2]) {
      const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.1, 38), sidewalkMat);
      sidewalk.position.set(sx, 0.03, 0);
      sidewalk.receiveShadow = true;
      this.scene.add(sidewalk);

      const curbX = sx < 0 ? -3.15 : 3.15;
      const curbStrip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 36), guideMat);
      curbStrip.position.set(curbX, 0.085, 0);
      this.scene.add(curbStrip);

      const outerEdgeX = sx < 0 ? -9.2 : 9.2;
      const outerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 36), guideMat);
      outerEdgeX && outerStrip.position.set(outerEdgeX, 0.085, 0);
      this.scene.add(outerStrip);
    }

    // Center dashed glowing street markings
    const lineGeo = new THREE.BoxGeometry(0.14, 0.025, 1.5);
    for (let z = -14; z <= 14; z += 3.2) {
      const dash = new THREE.Mesh(lineGeo, guideMat);
      dash.position.set(0, 0.025, z);
      this.scene.add(dash);
    }

    // Glowing crosswalks at entrance (z = 12.2) and far end (z = -12.5)
    const crossGeo = new THREE.BoxGeometry(0.35, 0.025, 1.1);
    for (const cz of [-12.5, 12.2]) {
      for (let cx = -2.4; cx <= 2.4; cx += 0.8) {
        const bar = new THREE.Mesh(crossGeo, guideMat);
        bar.position.set(cx, 0.026, cz);
        this.scene.add(bar);
      }
    }

    // Surrounding multi-story Taiwanese shophouse buildings with glowing windows
    this.buildSurroundingBuildings();

    // 臺灣夜市 Entrance Archway at z = 14.5
    this.buildEntranceArchway(14.5);

    // Overhead red lantern strings spanning across the street
    for (const lz of [-10, -4, 2, 8]) {
      this.buildOverheadLanternString(lz);
    }

    // Roadside ambient trees outside the main stall strip
    const treePositions: readonly [number, number][] = [
      [-8.2, -13.5],
      [8.2, -13.5],
      [-8.2, 13.5],
      [8.2, 13.5],
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
    for (const [tx, tz] of treePositions) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.4, 8), trunkMat);
      trunk.position.set(tx, 0.7, tz);
      trunk.castShadow = true;
      this.scene.add(trunk);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), leafMat);
      crown.position.set(tx, 1.9, tz);
      crown.castShadow = true;
      this.scene.add(crown);
    }
  }

  private buildSurroundingBuildings(): void {
    const facadeMat = new THREE.MeshStandardMaterial({
      color: 0x172033,
      roughness: 0.82,
      metalness: 0.15,
    });
    const roofTrimMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.7,
    });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const cyanWindowMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    this.windowMaterials.push(warmWindowMat, cyanWindowMat);

    const zPositions = [-11.5, -4.5, 2.5, 9.5];
    const heights = [6.2, 8.0, 5.4, 7.2];

    for (const side of [-1, 1]) {
      const bx = side * 12.6;
      zPositions.forEach((bz, idx) => {
        const h = heights[(idx + (side > 0 ? 1 : 0)) % heights.length];
        const w = 5.2;
        const d = 5.8;

        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
        body.position.set(bx, h / 2, bz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.scene.add(body);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.28, d + 0.3), roofTrimMat);
        roof.position.set(bx, h + 0.14, bz);
        this.scene.add(roof);

        // Glowing window strips facing the night market street
        const faceX = side < 0 ? bx + w / 2 + 0.02 : bx - w / 2 - 0.02;
        const floors = Math.floor(h / 1.8);
        for (let f = 1; f <= floors; f++) {
          const wy = f * 1.55;
          const winMat = (f + idx) % 3 === 0 ? cyanWindowMat : warmWindowMat;
          const winStrip = new THREE.Mesh(
            new THREE.BoxGeometry(0.06, 0.55, d - 1.2),
            winMat,
          );
          winStrip.position.set(faceX, wy, bz);
          this.scene.add(winStrip);
        }

        // Rooftop water tower / AC unit silhouette
        const tank = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.45, 0.9, 10),
          roofTrimMat,
        );
        tank.position.set(bx + side * 0.8, h + 0.7, bz - 1.1);
        this.scene.add(tank);
      });
    }
  }

  private buildEntranceArchway(zPos: number): void {
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35 });

    for (const px of [-3.5, 3.5]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.6, 12), pillarMat);
      pillar.position.set(px, 2.3, zPos);
      pillar.castShadow = true;
      this.scene.add(pillar);

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.35, 0.75), goldMat);
      base.position.set(px, 0.175, zPos);
      this.scene.add(base);
    }

    // Main beam & tiered roof eaves
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.35, 0.6), pillarMat);
    beam.position.set(0, 4.4, zPos);
    beam.castShadow = true;
    this.scene.add(beam);

    const roof1 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.28, 1.4), roofMat);
    roof1.position.set(0, 4.8, zPos);
    this.scene.add(roof1);

    const roof2 = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.26, 1.0), goldMat);
    roof2.position.set(0, 5.1, zPos);
    this.scene.add(roof2);

    // 臺灣夜市 glowing plaque
    const plaqueTex = createArchwayPlaqueTexture();
    const plaqueMatParams: THREE.MeshStandardMaterialParameters = {
      color: plaqueTex ? 0xffffff : 0x991b1b,
      emissive: new THREE.Color(plaqueTex ? 0xffffff : 0xfbbf24),
      emissiveIntensity: 0.75,
      roughness: 0.3,
    };
    if (plaqueTex) {
      plaqueMatParams.map = plaqueTex;
      plaqueMatParams.emissiveMap = plaqueTex;
    }
    const plaqueMat = new THREE.MeshStandardMaterial(plaqueMatParams);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.16), plaqueMat);
    plaque.position.set(0, 3.95, zPos + 0.28);
    this.scene.add(plaque);
  }

  private buildOverheadLanternString(zPos: number): void {
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 9.6, 6), cableMat);
    cable.rotation.z = Math.PI / 2;
    cable.position.set(0, 4.5, zPos);
    this.scene.add(cable);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xf97316),
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    this.lanternMaterials.push(lanternMat);

    const lanternGeo = new THREE.SphereGeometry(0.22, 10, 10);
    for (let x = -3.6; x <= 3.6; x += 1.44) {
      const lantern = new THREE.Mesh(lanternGeo, lanternMat);
      lantern.scale.set(1, 1.25, 1);
      lantern.position.set(x, 4.22, zPos);
      this.scene.add(lantern);
    }

    const ptLight = new THREE.PointLight(0xffedd5, 0.6, 11, 1.6);
    ptLight.position.set(0, 4.0, zPos);
    this.scene.add(ptLight);
    this.streetPointLights.push(ptLight);
  }

  private buildPlotMarkers(): void {
    for (const layout of STALL_SLOT_LAYOUTS) {
      const marker = createEmptyPlotMarker(layout.slotIndex);
      marker.position.copy(layout.position);
      marker.rotation.y = layout.rotationY;
      this.scene.add(marker);
      this.plotMarkers.set(layout.slotIndex, marker);
    }
  }

  private refreshPlotHighlights(): void {
    for (const [slotIndex, marker] of this.plotMarkers.entries()) {
      if (!marker.visible) {
        continue;
      }
      if (slotIndex === this.selectedSlotIndex) {
        setPlotHighlight(marker, 'selected');
      } else if (slotIndex === this.hoveredSlotIndex) {
        setPlotHighlight(marker, 'hover');
      } else {
        setPlotHighlight(marker, 'none');
      }
    }
  }

  private getPointerNdc(event: PointerEvent): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const y = -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    return new THREE.Vector2(x, y);
  }

  private findSlotIndexFromObject(obj: THREE.Object3D | null): number | null {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (typeof curr.userData.slotIndex === 'number') {
        return curr.userData.slotIndex;
      }
      curr = curr.parent;
    }
    return null;
  }

  private raycastHit(event: PointerEvent): { type: 'tip' | 'slot'; slotIndex: number } | null {
    const ndc = this.getPointerNdc(event);
    this.raycaster.setFromCamera(ndc, this.camera);

    // Priority 1: floating tip icons
    const tipTargets = Array.from(this.tipIcons.values());
    if (tipTargets.length > 0) {
      const tipHits = this.raycaster.intersectObjects(tipTargets, true);
      if (tipHits.length > 0) {
        const slotIndex = this.findSlotIndexFromObject(tipHits[0].object);
        if (slotIndex !== null) {
          return { type: 'tip', slotIndex };
        }
      }
    }

    // Priority 2: stalls & visible plot markers
    const slotTargets: THREE.Object3D[] = [
      ...Array.from(this.stallGroups.values()),
      ...Array.from(this.plotMarkers.values()).filter((m) => m.visible),
    ];
    if (slotTargets.length > 0) {
      const slotHits = this.raycaster.intersectObjects(slotTargets, true);
      if (slotHits.length > 0) {
        const slotIndex = this.findSlotIndexFromObject(slotHits[0].object);
        if (slotIndex !== null) {
          return { type: 'slot', slotIndex };
        }
      }
    }

    return null;
  }

  private handlePointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
  }

  private handlePointerCancel(): void {
    this.pointerDownPos = null;
  }

  private handlePointerMove(event: PointerEvent): void {
    const hit = this.raycastHit(event);
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';

    const nextHover = hit && hit.type === 'slot' ? hit.slotIndex : null;
    if (nextHover !== this.hoveredSlotIndex) {
      this.hoveredSlotIndex = nextHover;
      this.refreshPlotHighlights();
      this.needsRender = true;
    }
  }

  private handlePointerUp(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (!this.pointerDownPos) {
      return;
    }
    const dx = event.clientX - this.pointerDownPos.x;
    const dy = event.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;

    // < 8px pointerdown-to-pointerup distance threshold for click-vs-drag
    if (Math.hypot(dx, dy) >= 8) {
      return;
    }

    const hit = this.raycastHit(event);
    if (!hit || !this.callbacks) {
      return;
    }

    if (hit.type === 'tip') {
      this.callbacks.onTipClicked(hit.slotIndex);
    } else {
      this.callbacks.onSlotSelected(hit.slotIndex);
    }
  }

  private handleResize(): void {
    if (this.disposed) {
      return;
    }
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const isPortrait = aspect < 1.0;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? 62 : 48;
    this.controls.maxDistance = isPortrait ? 38 : 28;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.bloomPass?.resolution.set(width, height);
    this.needsRender = true;
  }
}
