import * as THREE from 'three';
import { disposeGroup } from './StallBuilder';

export type CustomerState = 'walking' | 'queuing' | 'happy';

const CLOTHING_PALETTE = [
  0xf97316, // warm orange
  0x38bdf8, // sky blue
  0xf43f5e, // rose pink
  0xa855f7, // lavender purple
  0x22c55e, // fresh green
  0xfacc15, // sunny yellow
] as const;

const SKIN_TONES = [0xfde2c4, 0xf8d4b4, 0xf5c8a8] as const;

export interface CustomerAgentOptions {
  id: string;
  spawnPosition: THREE.Vector3;
  targetPosition: THREE.Vector3;
  overlayContainer?: HTMLElement | null;
  speed?: number;
  variantIndex?: number;
}

export class CustomerAgent {
  public readonly id: string;
  public readonly group: THREE.Group;

  private state: CustomerState = 'walking';
  private targetPosition: THREE.Vector3;
  private lookTarget: THREE.Vector3 | null = null;
  private readonly speed: number;
  private animTime = 0;
  private happyTimer = 0;
  private disposed = false;

  private readonly bodyGroup: THREE.Group;
  private readonly headAnchor: THREE.Object3D;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;

  private readonly overlayContainer: HTMLElement | null;
  private overlayEl: HTMLDivElement | null = null;
  private readonly projectedPos = new THREE.Vector3();

  constructor(options: CustomerAgentOptions) {
    this.id = options.id;
    this.speed = options.speed ?? 2.6;
    this.targetPosition = options.targetPosition.clone();
    this.overlayContainer = options.overlayContainer ?? null;

    const variant =
      options.variantIndex ?? Math.floor(Math.random() * CLOTHING_PALETTE.length * 3);
    const shirtColor = CLOTHING_PALETTE[variant % CLOTHING_PALETTE.length];
    const skinColor = SKIN_TONES[variant % SKIN_TONES.length];

    this.group = new THREE.Group();
    this.group.name = `customer-${this.id}`;
    this.group.position.copy(options.spawnPosition);

    this.bodyGroup = new THREE.Group();
    this.group.add(this.bodyGroup);

    // Legs
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const legGeo = new THREE.CylinderGeometry(0.065, 0.06, 0.28, 8);
    this.leftLeg = new THREE.Mesh(legGeo, legMat);
    this.leftLeg.position.set(-0.1, 0.14, 0);
    this.leftLeg.castShadow = true;
    this.bodyGroup.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, legMat.clone());
    this.rightLeg.position.set(0.1, 0.14, 0);
    this.rightLeg.castShadow = true;
    this.bodyGroup.add(this.rightLeg);

    // Chibi torso
    const torsoMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.6 });
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.23, 0.42, 12),
      torsoMat,
    );
    torso.position.y = 0.48;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    // Arms
    const armMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.6 });
    const armGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.28, 8);
    this.leftArm = new THREE.Mesh(armGeo, armMat);
    this.leftArm.position.set(-0.24, 0.5, 0);
    this.leftArm.rotation.z = 0.25;
    this.bodyGroup.add(this.leftArm);

    this.rightArm = new THREE.Mesh(armGeo, armMat.clone());
    this.rightArm.position.set(0.24, 0.5, 0);
    this.rightArm.rotation.z = -0.25;
    this.bodyGroup.add(this.rightArm);

    // Rounded Q-version head
    const headMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), headMat);
    head.position.y = 0.88;
    head.castShadow = true;
    this.bodyGroup.add(head);

    // Cute eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
    const eyeGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.09, 0.9, 0.22);
    this.bodyGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.09, 0.9, 0.22);
    this.bodyGroup.add(rightEye);

    // Optional accessory based on variant
    const accessoryType = variant % 4;
    if (accessoryType === 0) {
      // Cap
      const capMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.255, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
        capMat,
      );
      dome.position.y = 0.92;
      this.bodyGroup.add(dome);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.16), capMat);
      visor.position.set(0, 0.98, 0.22);
      this.bodyGroup.add(visor);
    } else if (accessoryType === 1) {
      // Beret
      const beretMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.6 });
      const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.08, 12), beretMat);
      beret.position.set(0.04, 1.12, 0);
      beret.rotation.z = -0.18;
      this.bodyGroup.add(beret);
    } else if (accessoryType === 2) {
      // Bow
      const bowMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 });
      const leftWing = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), bowMat);
      leftWing.rotation.z = -Math.PI / 2;
      leftWing.position.set(-0.07, 1.13, 0);
      this.bodyGroup.add(leftWing);

      const rightWing = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), bowMat);
      rightWing.rotation.z = Math.PI / 2;
      rightWing.position.set(0.07, 1.13, 0);
      this.bodyGroup.add(rightWing);
    }

    // Head anchor for 2D HTML overlay projection
    this.headAnchor = new THREE.Object3D();
    this.headAnchor.position.set(0, 1.38, 0);
    this.bodyGroup.add(this.headAnchor);
  }

  public getState(): CustomerState {
    return this.state;
  }

  public getPosition(): THREE.Vector3 {
    return this.group.position.clone();
  }

  public setTarget(target: THREE.Vector3, lookAt?: THREE.Vector3): void {
    this.targetPosition.copy(target);
    this.lookTarget = lookAt ? lookAt.clone() : null;
    if (this.state !== 'happy') {
      this.state = 'walking';
    }
  }

  public moveToQueue(queuePosition: THREE.Vector3, stallPosition: THREE.Vector3): void {
    this.targetPosition.copy(queuePosition);
    this.lookTarget = stallPosition.clone();
    this.state = 'walking';
  }

  public setState(state: CustomerState): void {
    this.state = state;
  }

  public triggerHappy(text: string): void {
    this.state = 'happy';
    this.happyTimer = 1.6;
    this.ensureOverlayElement();
    if (this.overlayEl) {
      this.overlayEl.textContent = text;
      this.overlayEl.style.opacity = '1';
      this.overlayEl.style.display = 'block';
    }
  }

  public update(
    dt: number,
    camera?: THREE.Camera,
    viewportWidth?: number,
    viewportHeight?: number,
  ): void {
    if (this.disposed) {
      return;
    }

    this.animTime += dt;

    if (this.state === 'happy') {
      this.happyTimer = Math.max(0, this.happyTimer - dt);
      const hop = Math.abs(Math.sin(this.animTime * 9)) * 0.42;
      this.bodyGroup.position.y = hop;
      this.bodyGroup.rotation.z = Math.sin(this.animTime * 10) * 0.08;
      this.leftArm.rotation.z = 0.8;
      this.rightArm.rotation.z = -0.8;
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;

      if (this.happyTimer <= 0 && this.overlayEl) {
        this.overlayEl.style.display = 'none';
      }
    } else {
      const dx = this.targetPosition.x - this.group.position.x;
      const dz = this.targetPosition.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.08) {
        this.state = 'walking';
        const step = Math.min(dist, this.speed * dt);
        this.group.position.x += (dx / dist) * step;
        this.group.position.z += (dz / dist) * step;

        const targetAngle = Math.atan2(dx, dz);
        this.group.rotation.y = targetAngle;

        // Waddle animation
        const swing = Math.sin(this.animTime * 11);
        this.leftLeg.rotation.x = swing * 0.45;
        this.rightLeg.rotation.x = -swing * 0.45;
        this.leftArm.rotation.x = -swing * 0.35;
        this.rightArm.rotation.x = swing * 0.35;
        this.leftArm.rotation.z = 0.25;
        this.rightArm.rotation.z = -0.25;
        this.bodyGroup.position.y = Math.abs(swing) * 0.05;
        this.bodyGroup.rotation.z = swing * 0.06;
      } else {
        this.group.position.x = this.targetPosition.x;
        this.group.position.z = this.targetPosition.z;
        this.state = 'queuing';

        if (this.lookTarget) {
          const lx = this.lookTarget.x - this.group.position.x;
          const lz = this.lookTarget.z - this.group.position.z;
          if (Math.hypot(lx, lz) > 0.01) {
            this.group.rotation.y = Math.atan2(lx, lz);
          }
        }

        // Gentle idle bob
        this.leftLeg.rotation.x = 0;
        this.rightLeg.rotation.x = 0;
        this.leftArm.rotation.x = 0;
        this.rightArm.rotation.x = 0;
        this.leftArm.rotation.z = 0.22;
        this.rightArm.rotation.z = -0.22;
        this.bodyGroup.rotation.z = 0;
        this.bodyGroup.position.y = Math.sin(this.animTime * 3.2) * 0.03 + 0.03;
      }
    }

    this.updateOverlayProjection(camera, viewportWidth, viewportHeight);
  }

  private ensureOverlayElement(): void {
    if (this.overlayEl || !this.overlayContainer || typeof document === 'undefined') {
      return;
    }
    const el = document.createElement('div');
    el.className = 'customer-float-label';
    el.style.position = 'absolute';
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.transform = 'translate(-50%, -100%)';
    el.style.pointerEvents = 'none';
    el.style.fontWeight = '800';
    el.style.fontSize = '15px';
    el.style.color = '#fde047';
    el.style.textShadow = '0 2px 6px rgba(15, 23, 42, 0.9)';
    el.style.whiteSpace = 'nowrap';
    el.style.display = 'none';
    el.style.zIndex = '5';
    this.overlayContainer.appendChild(el);
    this.overlayEl = el;
  }

  private updateOverlayProjection(
    camera?: THREE.Camera,
    viewportWidth?: number,
    viewportHeight?: number,
  ): void {
    if (!this.overlayEl) {
      return;
    }
    if (this.happyTimer <= 0 || !camera || !viewportWidth || !viewportHeight) {
      this.overlayEl.style.display = 'none';
      return;
    }

    this.group.updateMatrixWorld(true);
    this.headAnchor.getWorldPosition(this.projectedPos);
    this.projectedPos.project(camera);

    if (this.projectedPos.z >= 1 || this.projectedPos.z < -1) {
      this.overlayEl.style.display = 'none';
      return;
    }

    const screenX = (this.projectedPos.x * 0.5 + 0.5) * viewportWidth;
    const progress = 1 - this.happyTimer / 1.6;
    const floatOffsetY = progress * 24;
    const screenY = (-this.projectedPos.y * 0.5 + 0.5) * viewportHeight - floatOffsetY;

    this.overlayEl.style.display = 'block';
    this.overlayEl.style.left = `${Math.round(screenX)}px`;
    this.overlayEl.style.top = `${Math.round(screenY)}px`;
    this.overlayEl.style.opacity = `${Math.max(0, Math.min(1, 1 - progress * 0.65)).toFixed(2)}`;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    if (this.overlayEl && this.overlayEl.parentElement) {
      this.overlayEl.parentElement.removeChild(this.overlayEl);
    }
    this.overlayEl = null;

    disposeGroup(this.group);
  }
}
