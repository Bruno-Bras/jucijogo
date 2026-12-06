import * as ex from 'excalibur';
import { startOrStopDraggingVampire, updateVampires } from './ai';
import { loadGameAssets } from './assets/assetLoader';
import { ProceduralAudio } from './audio';
import { tryPlayerAttack } from './combat';
import {
  DARK_INDOOR_ZONES,
  GARLIC_MAX_DAYS,
  PLAYER_SPAWN_POS,
  SAVE_STORAGE_KEY,
  WINDOW_MAX_HEALTH,
  createInitialGameState,
  formatClock
} from './core/constants';
import { TypedEventBus } from './core/eventBus';
import type {
  GameState,
  InteractablePrompt,
  Vec2,
  WeatherType
} from './core/types';
import { CimarronScene } from './scenes/CimarronScene';
import {
  addItem,
  checkGameOver,
  consumeItem,
  craftRecipe,
  disposeCorpse,
  hangGarlicOnWindow,
  harvestGreenhouse,
  isHouseSafeForSleep,
  refuelGenerator,
  repairGenerator,
  repairWindow,
  sleepUntilDawn,
  toggleDoorBar,
  toggleGarageDoor,
  toggleGenerator,
  toggleTurntable,
  updateHouseSystems,
  updateSurvival,
  updateTimeWeather,
  windWatch
} from './systems';
import { HudController } from './ui';

interface GameDebugBridge {
  getState: () => GameState;
  advanceMinutes: (minutes: number) => void;
  setWeather: (weather: WeatherType) => void;
}

declare global {
  interface Window {
    __GAME_DEBUG__?: GameDebugBridge;
  }
}

function loadSavedGameState(): GameState {
  const fresh = createInitialGameState();
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || !parsed.time || !parsed.survival || !parsed.house || !parsed.inventory) {
      return fresh;
    }
    if (!parsed.survival.alive) {
      return fresh;
    }
    return {
      ...fresh,
      ...parsed,
      time: { ...fresh.time, ...parsed.time },
      survival: { ...fresh.survival, ...parsed.survival, draggingVampireId: null },
      house: {
        ...fresh.house,
        ...parsed.house,
        windows: { ...fresh.house.windows, ...parsed.house.windows }
      },
      inventory: { ...fresh.inventory, ...parsed.inventory },
      vampires:
        Array.isArray(parsed.vampires) && parsed.vampires.length > 0
          ? parsed.vampires.map((v) => ({ ...v, isDragged: false }))
          : fresh.vampires,
      phase2Hooks: { ...fresh.phase2Hooks, ...parsed.phase2Hooks },
      started: false,
      paused: false
    };
  } catch {
    return fresh;
  }
}

function saveGameState(state: GameState): void {
  try {
    if (!state.survival.alive) {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      return;
    }
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function logInfo(state: GameState, bus: TypedEventBus, text: string, severity: 'info' | 'warning' | 'danger' = 'info'): void {
  bus.emit('narrative:log', {
    text,
    severity,
    timestamp: formatClock(state.time.timeOfDayMinutes)
  });
}

function handleLootCrate(state: GameState, crateId: string, bus: TypedEventBus): void {
  if (crateId === 'crate-west') {
    addItem(state.inventory, 'wood_plank', 2);
    addItem(state.inventory, 'pistol_ammo', 4);
    addItem(state.inventory, 'cloth_foam', 1);
    addItem(state.inventory, 'canned_food', 1);
    logInfo(
      state,
      bus,
      'Casa Oeste vasculhada: +2 Tábuas, +4 Munições, +1 Espuma/Tecido, +1 Enlatado.'
    );
    return;
  }

  if (crateId === 'crate-east') {
    addItem(state.inventory, 'gasoline_can', 1);
    addItem(state.inventory, 'whiskey', 1);
    addItem(state.inventory, 'bandage', 1);
    addItem(state.inventory, 'wood_plank', 1);
    logInfo(
      state,
      bus,
      'Casa Leste vasculhada: +1 Galão de Gasolina, +1 Uísque, +1 Bandagem, +1 Tábua.'
    );
    return;
  }

  addItem(state.inventory, 'cloth_foam', 1);
  addItem(state.inventory, 'water_bottle', 2);
  addItem(state.inventory, 'garlic_bulb', 2);
  addItem(state.inventory, 'pistol_ammo', 2);
  logInfo(
    state,
    bus,
    'Depósito dos fundos vasculhado: +1 Espuma/Tecido, +2 Águas, +2 Alhos, +2 Munições.'
  );
}

function handleWindowInteract(state: GameState, prompt: InteractablePrompt, bus: TypedEventBus): void {
  const windowId = prompt.windowId;
  if (!windowId) return;
  const win = state.house.windows[windowId];
  if (!win) return;

  if (state.survival.equippedTool === 'repair_hammer') {
    if (win.breached || win.woodHealth < WINDOW_MAX_HEALTH) {
      repairWindow(state, windowId, bus);
      return;
    }
    if (win.garlicFreshnessDays < GARLIC_MAX_DAYS && state.inventory.garlic_necklace > 0) {
      hangGarlicOnWindow(state, windowId, bus);
      return;
    }
    repairWindow(state, windowId, bus);
    return;
  }

  if (win.garlicFreshnessDays <= 0 && state.inventory.garlic_necklace > 0) {
    hangGarlicOnWindow(state, windowId, bus);
    return;
  }
  if ((win.breached || win.woodHealth < WINDOW_MAX_HEALTH) && state.inventory.wood_plank > 0) {
    repairWindow(state, windowId, bus);
    return;
  }
  if (win.garlicFreshnessDays < GARLIC_MAX_DAYS && state.inventory.garlic_necklace > 0) {
    hangGarlicOnWindow(state, windowId, bus);
    return;
  }

  if (win.breached || win.woodHealth < WINDOW_MAX_HEALTH) {
    repairWindow(state, windowId, bus);
  } else {
    hangGarlicOnWindow(state, windowId, bus);
  }
}

async function bootstrap(): Promise<void> {
  const bus = new TypedEventBus();
  let state = loadSavedGameState();
  let isSprintingThisFrame = false;
  let wasLookingPeephole = false;

  const assets = await loadGameAssets();
  const audio = new ProceduralAudio(bus);
  const hud = new HudController(bus, { audio });
  hud.update(state);

  const engine = new ex.Engine({
    canvasElementId: 'game-canvas',
    width: 640,
    height: 360,
    displayMode: ex.DisplayMode.FitContainer,
    pixelArt: true,
    antialiasing: false,
    suppressPlayButton: true,
    backgroundColor: ex.Color.fromHex('#121316')
  });

  const handleSleep = (playerPos: Vec2): void => {
    const slept = sleepUntilDawn(state, isHouseSafeForSleep(state), bus);
    if (slept) {
      updateVampires(state, 0.016, DARK_INDOOR_ZONES, playerPos, bus);
      saveGameState(state);
      hud.update(state);
      audio.update(state);
    }
  };

  const handleInteract = (prompt: InteractablePrompt, playerPos: Vec2): void => {
    if (!state.started || !state.survival.alive) return;

    switch (prompt.kind) {
      case 'front_door':
        toggleDoorBar(state, bus);
        break;
      case 'window':
        handleWindowInteract(state, prompt, bus);
        break;
      case 'turntable':
        toggleTurntable(state, bus);
        break;
      case 'whiskey_bar':
        consumeItem(state, 'whiskey', bus);
        break;
      case 'sink':
        if (state.inventory.garlic_bulb >= 2) {
          craftRecipe(state, 'craft_garlic_necklace', bus);
        } else {
          state.survival.thirst = Math.min(100, state.survival.thirst + 35);
          bus.emit('survival:changed', {
            hp: state.survival.hp,
            sanity: state.survival.sanity,
            hunger: state.survival.hunger,
            thirst: state.survival.thirst,
            stamina: state.survival.stamina
          });
          logInfo(
            state,
            bus,
            'Você bebeu água da pia (+35 Sede). Junte 2 bulbos de alho para preparar colares aqui.'
          );
        }
        break;
      case 'stove':
        craftRecipe(state, 'cook_steak', bus);
        break;
      case 'freezer':
        if (state.house.frozenFoodSpoiled) {
          logInfo(state, bus, 'O freezer ficou desligado por tempo demais — a carne estragou.', 'warning');
        } else {
          logInfo(
            state,
            bus,
            `Freezer ${state.house.freezerPowered ? 'energizado' : 'sem energia'}: ${state.inventory.frozen_steak} costeleta(s) congelada(s).`
          );
        }
        break;
      case 'bed':
        handleSleep(playerPos);
        break;
      case 'workbench':
        bus.emit('ui:toggleCraftModal', { open: true });
        break;
      case 'bathroom_meds':
        consumeItem(state, 'bandage', bus);
        break;
      case 'garage_door':
        toggleGarageDoor(state, bus);
        break;
      case 'generator':
        if (state.house.generatorHealth < 100 && state.inventory.wood_plank > 0) {
          repairGenerator(state, bus);
        } else if (state.house.generatorFuel < 80 && state.inventory.gasoline_can > 0) {
          refuelGenerator(state, bus);
        } else {
          toggleGenerator(state, bus);
        }
        break;
      case 'greenhouse':
        harvestGreenhouse(state, bus);
        break;
      case 'loot_crate':
        handleLootCrate(state, prompt.id, bus);
        break;
      case 'corpse_pile':
        disposeCorpse(state, bus);
        break;
      case 'peephole':
        break;
    }

    hud.update(state);
    audio.update(state);
  };

  const scene = new CimarronScene({
    getState: () => state,
    eventBus: bus,
    assets,
    onTickSimulation: (dtSeconds, playerPos) => {
      updateTimeWeather(state, dtSeconds, bus);
      updateHouseSystems(state, dtSeconds, bus);
      updateSurvival(state, dtSeconds, bus, { isSprinting: isSprintingThisFrame });
      isSprintingThisFrame = false;
      updateVampires(state, dtSeconds, DARK_INDOOR_ZONES, playerPos, bus);
      checkGameOver(state, bus);
      hud.update(state);
      audio.update(state);
    },
    onInteract: handleInteract,
    onToggleDrag: (playerPos) => {
      if (!state.started || !state.survival.alive) return;
      startOrStopDraggingVampire(state, playerPos, bus);
      hud.update(state);
    },
    onAttack: (playerPos, aimDir) => {
      if (!state.started || !state.survival.alive) return;
      tryPlayerAttack(state, playerPos, aimDir, DARK_INDOOR_ZONES, bus);
      hud.update(state);
    },
    onSelectTool: (tool) => {
      state.survival.equippedTool = tool;
      hud.update(state);
    },
    onMoveStep: (_dtSeconds, sprinting) => {
      if (sprinting) {
        isSprintingThisFrame = true;
      }
    },
    onPlayerIndoorsChanged: (isIndoors) => {
      state.survival.isIndoors = isIndoors;
    },
    onPeepholeTick: (dtSeconds, isLooking) => {
      if (isLooking) {
        if (!wasLookingPeephole) {
          const outsideCount = state.vampires.filter(
            (v) => v.state !== 'DEAD' && v.state !== 'COMA_DAY'
          ).length;
          logInfo(
            state,
            bus,
            outsideCount > 0
              ? `Pelo buraco de vigia, você vê ${outsideCount} figura(s) rondando a Rua Cimarron.`
              : 'Pelo buraco de vigia, a Rua Cimarron parece deserta sob o sol.'
          );
        }
        state.survival.staringPeepholeSeconds += dtSeconds;
      } else {
        state.survival.staringPeepholeSeconds = 0;
      }
      wasLookingPeephole = isLooking;
    }
  });

  // Wire HUD -> Simulation actions
  const unsubs: Array<() => void> = [
    bus.on('ui:startRequested', () => {
      state.started = true;
      logInfo(
        state,
        bus,
        'Janeiro de 1976, Rua Cimarron. Prepare o alho, as tábuas e tranque a porta antes das 18:20.'
      );
      hud.update(state);
      audio.update(state);
    }),
    bus.on('ui:restartRequested', () => {
      state = createInitialGameState();
      state.started = true;
      isSprintingThisFrame = false;
      wasLookingPeephole = false;
      saveGameState(state);
      logInfo(state, bus, 'Novo recomeço na Rua Cimarron. Sobreviva à solidão e ao cerco.');
      hud.update(state);
      audio.update(state);
    }),
    bus.on('ui:windWatchRequested', () => {
      if (!state.started || !state.survival.alive) return;
      windWatch(state, bus);
      hud.update(state);
    }),
    bus.on('ui:craftRequested', ({ recipeId }) => {
      if (!state.started || !state.survival.alive) return;
      craftRecipe(state, recipeId, bus);
      hud.update(state);
    }),
    bus.on('ui:consumeRequested', ({ itemId }) => {
      if (!state.started || !state.survival.alive) return;
      consumeItem(state, itemId, bus);
      hud.update(state);
    }),
    bus.on('ui:toolSelected', ({ tool }) => {
      state.survival.equippedTool = tool;
      hud.update(state);
    }),
    bus.on('ui:sleepRequested', () => {
      if (!state.started || !state.survival.alive) return;
      handleSleep({ ...PLAYER_SPAWN_POS });
    }),
    bus.on('time:dayStarted', () => {
      saveGameState(state);
    }),
    bus.on('survival:gameOver', () => {
      saveGameState(state);
    })
  ];

  // Expose deterministic debug/verification hook for Playwright / browser checks
  window.__GAME_DEBUG__ = {
    getState: () => state,
    advanceMinutes: (minutes: number) => {
      if (!state.started || !state.survival.alive || minutes <= 0) return;
      const totalSeconds = minutes / 2.4;
      const step = 0.5;
      let remaining = totalSeconds;
      while (remaining > 0) {
        const dt = Math.min(step, remaining);
        updateTimeWeather(state, dt, bus);
        updateHouseSystems(state, dt, bus);
        updateVampires(state, dt, DARK_INDOOR_ZONES, { ...PLAYER_SPAWN_POS }, bus);
        remaining -= dt;
      }
      hud.update(state);
      audio.update(state);
    },
    setWeather: (weather: WeatherType) => {
      state.time.weather = weather;
      hud.update(state);
    }
  };

  engine.add('cimarron', scene);
  await engine.start();
  await engine.goToScene('cimarron');

  const cleanup = (): void => {
    for (const unsub of unsubs) {
      unsub();
    }
    hud.dispose();
    audio.dispose();
    bus.clear();
  };
  window.addEventListener('beforeunload', cleanup, { once: true });
}

void bootstrap();
