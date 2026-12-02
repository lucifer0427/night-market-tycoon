import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DECORATION_CATALOG, STALL_CATALOG } from '../src/data/stalls';
import { CustomerAgent } from '../src/game/models/CustomerAgent';
import {
  buildDecorationModel,
  buildStallModel,
  createEmptyPlotMarker,
  disposeGroup,
  setPlotHighlight,
} from '../src/game/models/StallBuilder';

describe('StallBuilder Adversarial Models (src/game/models/StallBuilder.ts)', () => {
  it('builds and disposes all 6 stalls x Lv.1-3 and all 3 decorations without DOM', () => {
    for (const stall of STALL_CATALOG) {
      for (const level of [1, 2, 3] as const) {
        const group = buildStallModel(stall.id, level);
        expect(group).toBeInstanceOf(THREE.Group);
        expect(group.userData.stallId).toBe(stall.id);
        expect(group.userData.level).toBe(level);
        expect(group.children.length).toBeGreaterThan(0);
        expect(() => disposeGroup(group)).not.toThrow();
      }
    }

    for (const deco of DECORATION_CATALOG) {
      const group = buildDecorationModel(deco.id);
      expect(group).toBeInstanceOf(THREE.Group);
      expect(group.userData.decorationId).toBe(deco.id);
      expect(group.children.length).toBeGreaterThan(0);
      expect(() => disposeGroup(group)).not.toThrow();
    }
  });

  it('toggles plot highlight states and disposes cleanly', () => {
    const marker = createEmptyPlotMarker(7);
    expect(marker.userData.slotIndex).toBe(7);

    setPlotHighlight(marker, 'hover');
    expect(marker.userData.highlightState).toBe('hover');

    setPlotHighlight(marker, 'selected');
    expect(marker.userData.highlightState).toBe('selected');

    setPlotHighlight(marker, 'none');
    expect(marker.userData.highlightState).toBe('none');

    const disposeSpy = vi.spyOn(
      (marker.children[0] as THREE.Mesh).geometry,
      'dispose',
    );
    disposeGroup(marker);
    expect(disposeSpy).toHaveBeenCalled();
  });
});

describe('CustomerAgent Adversarial Lifecycle (src/game/models/CustomerAgent.ts)', () => {
  it('transitions walking -> queuing -> happy and supports idempotent dispose()', () => {
    const agent = new CustomerAgent({
      id: 'adv-cust-1',
      spawnPosition: new THREE.Vector3(0, 0, 12),
      targetPosition: new THREE.Vector3(0, 0, 4),
      speed: 5,
      variantIndex: 3,
    });

    expect(agent.getState()).toBe('walking');
    agent.update(0.5);
    expect(agent.getState()).toBe('walking');

    // Move to queue
    for (let i = 0; i < 20; i++) {
      agent.update(0.1);
    }
    expect(agent.getState()).toBe('queuing');

    // Happy state
    agent.triggerHappy('+$46');
    expect(agent.getState()).toBe('happy');
    agent.update(0.2);

    // Idempotent dispose()
    expect(() => {
      agent.dispose();
      agent.dispose();
    }).not.toThrow();
  });
});
