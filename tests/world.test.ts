import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DECORATION_CATALOG, STALL_CATALOG, TOTAL_SLOTS } from '../src/data/stalls';
import { CustomerAgent } from '../src/game/models/CustomerAgent';
import {
  buildDecorationModel,
  buildStallModel,
  createEmptyPlotMarker,
  disposeGroup,
  setPlotHighlight,
} from '../src/game/models/StallBuilder';
import { STALL_SLOT_LAYOUTS, getSlotLayout } from '../src/game/WorldScene';

describe('StallBuilder (src/game/models/StallBuilder.ts)', () => {
  it('builds non-empty THREE.Groups for all 6 stalls at Lv.1, Lv.2, Lv.3 with increasing detail', () => {
    for (const stall of STALL_CATALOG) {
      const lv1 = buildStallModel(stall.id, 1);
      const lv2 = buildStallModel(stall.id, 2);
      const lv3 = buildStallModel(stall.id, 3);

      expect(lv1).toBeInstanceOf(THREE.Group);
      expect(lv2).toBeInstanceOf(THREE.Group);
      expect(lv3).toBeInstanceOf(THREE.Group);

      expect(lv1.children.length).toBeGreaterThan(0);
      expect(lv2.children.length).toBeGreaterThan(lv1.children.length);
      expect(lv3.children.length).toBeGreaterThan(lv2.children.length);

      expect(lv1.userData.stallId).toBe(stall.id);
      expect(lv3.userData.level).toBe(3);

      disposeGroup(lv1);
      disposeGroup(lv2);
      disposeGroup(lv3);
    }
  });

  it('builds non-empty THREE.Groups for all 3 decorations', () => {
    for (const deco of DECORATION_CATALOG) {
      const group = buildDecorationModel(deco.id);
      expect(group).toBeInstanceOf(THREE.Group);
      expect(group.children.length).toBeGreaterThan(0);
      expect(group.userData.decorationId).toBe(deco.id);
      disposeGroup(group);
    }
  });

  it('creates empty plot markers with slotIndex and updates highlight states', () => {
    const marker = createEmptyPlotMarker(3);
    expect(marker.userData.slotIndex).toBe(3);
    expect(marker.userData.isPlotMarker).toBe(true);
    expect(marker.userData.highlightState).toBe('none');

    setPlotHighlight(marker, 'hover');
    expect(marker.userData.highlightState).toBe('hover');
    expect(marker.scale.x).toBeGreaterThan(1);

    setPlotHighlight(marker, 'selected');
    expect(marker.userData.highlightState).toBe('selected');
    expect(marker.scale.x).toBeGreaterThan(1.05);

    setPlotHighlight(marker, 'none');
    expect(marker.userData.highlightState).toBe('none');
    expect(marker.scale.x).toBe(1);

    disposeGroup(marker);
  });

  it('disposes geometries and materials cleanly via disposeGroup', () => {
    const stall = buildStallModel('bubble_tea', 2);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();

    stall.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        geometries.add(child.geometry);
        if (Array.isArray(child.material)) {
          for (const mat of child.material) {
            materials.add(mat);
          }
        } else {
          materials.add(child.material);
        }
      }
    });

    const disposeSpies = [
      ...Array.from(geometries).map((geo) => vi.spyOn(geo, 'dispose')),
      ...Array.from(materials).map((mat) => vi.spyOn(mat, 'dispose')),
    ];

    expect(disposeSpies.length).toBeGreaterThan(0);
    expect(() => disposeGroup(stall)).not.toThrow();
    for (const spy of disposeSpies) {
      expect(spy).toHaveBeenCalled();
    }
  });
});

describe('CustomerAgent (src/game/models/CustomerAgent.ts)', () => {
  it('transitions walking -> queuing -> happy and moves toward target', () => {
    const agent = new CustomerAgent({
      id: 'c1',
      spawnPosition: new THREE.Vector3(0, 0, 10),
      targetPosition: new THREE.Vector3(0, 0, 2),
      speed: 4,
      variantIndex: 0,
    });

    expect(agent.getState()).toBe('walking');
    const initialZ = agent.getPosition().z;

    // Step forward while walking
    agent.update(0.5);
    expect(agent.getState()).toBe('walking');
    expect(agent.getPosition().z).toBeLessThan(initialZ);

    // Advance until arrival at target
    for (let i = 0; i < 20; i++) {
      agent.update(0.2);
    }
    expect(agent.getState()).toBe('queuing');
    expect(agent.getPosition().z).toBeCloseTo(2, 2);

    // Trigger happy state
    agent.triggerHappy('+$35');
    expect(agent.getState()).toBe('happy');
    expect(() => agent.update(0.1)).not.toThrow();

    expect(() => agent.dispose()).not.toThrow();
  });
});

describe('WorldScene Slot Layouts (src/game/WorldScene.ts)', () => {
  it('defines 8 slots with 4 on the left and 4 on the right facing the street', () => {
    expect(STALL_SLOT_LAYOUTS).toHaveLength(TOTAL_SLOTS);
    expect(TOTAL_SLOTS).toBe(8);

    const leftSlots = STALL_SLOT_LAYOUTS.filter((s) => s.side === 'left');
    const rightSlots = STALL_SLOT_LAYOUTS.filter((s) => s.side === 'right');

    expect(leftSlots).toHaveLength(4);
    expect(rightSlots).toHaveLength(4);

    for (const left of leftSlots) {
      expect(left.position.x).toBeLessThan(0);
      expect(left.queuePosition.x).toBeGreaterThan(left.position.x);
      expect(left.queuePosition.x).toBeLessThan(0);
    }

    for (const right of rightSlots) {
      expect(right.position.x).toBeGreaterThan(0);
      expect(right.queuePosition.x).toBeLessThan(right.position.x);
      expect(right.queuePosition.x).toBeGreaterThan(0);
    }

    expect(getSlotLayout(0).slotIndex).toBe(0);
    expect(getSlotLayout(7).slotIndex).toBe(7);
    expect(() => getSlotLayout(99)).toThrow();
  });
});
