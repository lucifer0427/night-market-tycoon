import './ui/style.css';
import { Economy } from './game/Economy';
import { GameEngine } from './game/GameEngine';
import { SaveManager } from './game/SaveManager';
import { SoundFX } from './game/SoundFX';
import { WorldScene } from './game/WorldScene';
import { HUD } from './ui/HUD';
import { MiniGameOverlay } from './ui/MiniGames';
import { Modals } from './ui/Modals';

function getRequiredElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el;
}

const canvasContainer = getRequiredElement('canvas-container');
const hudRoot = getRequiredElement('hud-root');
const modalRoot = getRequiredElement('modal-root');

const saveManager = new SaveManager();
const economy = new Economy(saveManager.load());
const soundFX = new SoundFX();
const world = new WorldScene(canvasContainer);

const engine = new GameEngine({
  economy,
  saveManager,
  world,
  soundFX,
});

const actions = engine.getUIActions();
const hud = new HUD(hudRoot, actions, {
  onOpenEncyclopedia: () => engine.openEncyclopedia(),
  onOpenTutorial: () => engine.openTutorial(),
  onOpenDecoDrawer: () => engine.openDecoDrawer(),
  onOpenGacha: () => engine.openGacha(),
  onSelectSlot: (slotIndex) => engine.selectSlot(slotIndex),
});
const modals = new Modals(modalRoot, actions);
const miniGames = new MiniGameOverlay(modalRoot, soundFX);

engine.attachUI(hud, modals, miniGames);

const unlockAudio = (): void => {
  soundFX.unlock();
};
window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
window.addEventListener('click', unlockAudio, { once: true, passive: true });
window.addEventListener('keydown', unlockAudio, { once: true, passive: true });

if (!engine.getSnapshot().tutorialCompleted) {
  modals.showTutorial();
}

let lastTimestamp = performance.now();
const frameLoop = (now: number): void => {
  let remaining = Math.min(Math.max((now - lastTimestamp) / 1000, 0), 1.0);
  lastTimestamp = now;
  if (remaining <= 0.0001) {
    engine.tick(0, true);
  } else {
    while (remaining > 0.0001) {
      const step = Math.min(remaining, 0.1);
      remaining -= step;
      const isFinalStep = remaining <= 0.0001;
      engine.tick(step, isFinalStep);
    }
  }
  window.requestAnimationFrame(frameLoop);
};

window.requestAnimationFrame(frameLoop);
