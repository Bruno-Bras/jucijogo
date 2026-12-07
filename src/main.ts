import * as ex from 'excalibur';
import { startOrStopDraggingVampire, updateVampires } from './ai';
import { loadGameAssets } from './assets/assetLoader';
import { ProceduralAudio } from './audio';
import { tryPlayerAttack } from './combat';
import {
  ACT_METADATA,
  DARK_INDOOR_ZONES,
  FRONT_DOOR_POS,
  GARLIC_MAX_DAYS,
  PLAYER_SPAWN_POS,
  SAVE_STORAGE_KEY,
  TILE_SIZE,
  WINDOW_MAX_HEALTH,
  createInitialGameState,
  formatClock,
  formatItemLabel
} from './core/constants';
import { TypedEventBus } from './core/eventBus';
import { migrateGameState } from './core/saveMigration';
import type {
  CampaignAct,
  DogStateKind,
  GameState,
  InteractableKind,
  InteractablePrompt,
  ItemId,
  LocationId,
  RuthStateKind,
  Vec2,
  WeatherType
} from './core/types';
import { CimarronScene } from './scenes/CimarronScene';
import { ScavengeScene } from './scenes/ScavengeScene';
import type { ScavengeLocationId } from './scenes/scavenge/scavengeMaps';
import { WorldMapScene } from './scenes/WorldMapScene';
import {
  addItem,
  approachDogSuddenly,
  bringRuthIntoHouse,
  checkGameOver,
  collectBloodSample,
  consumeItem,
  craftRecipe,
  discoverSunAtCemetery,
  disposeCorpse,
  disposeCorpsesAtFirePit,
  hangGarlicOnWindow,
  harvestGreenhouse,
  interactWithDog,
  isHouseSafeForSleep,
  leaveFoodForDog,
  refuelGenerator,
  refuelJeepAtGasStation,
  refuelJeepWithCan,
  repairBackDoor,
  repairGenerator,
  repairWindow,
  resolveRuthFinalSiege,
  scavengeLocation,
  sleepUntilDawn,
  spawnDogIfReady,
  spawnRuthIfReady,
  syncCampaignAct,
  testRuthWithGarlic,
  toggleBackDoorBar,
  toggleDoorBar,
  toggleGarageDoor,
  toggleGenerator,
  toggleTurntable,
  travelTo,
  triggerLegendEnding,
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
  travel: (location: LocationId) => Promise<boolean>;
  setDay: (day: number) => void;
  setAct: (act: CampaignAct) => void;
  setDogState: (dogState: DogStateKind) => void;
  setRuthState: (ruthState: RuthStateKind) => void;
  openMicroscope: () => void;
  triggerEnding: () => void;
}

declare global {
  interface Window {
    __GAME_DEBUG__?: GameDebugBridge;
  }
}

const DOG_STREET_ANCHOR: Vec2 = { x: 26.5 * TILE_SIZE, y: 18.2 * TILE_SIZE };

function loadSavedGameState(): GameState {
  const fresh = createInitialGameState();
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return fresh;
    const parsed: unknown = JSON.parse(raw);
    const migrated = migrateGameState(parsed);
    if (!migrated.survival.alive) {
      return fresh;
    }
    migrated.started = false;
    migrated.paused = false;
    return migrated;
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

function logInfo(
  state: GameState,
  bus: TypedEventBus,
  text: string,
  severity: 'info' | 'warning' | 'danger' = 'info'
): void {
  bus.emit('narrative:log', {
    text,
    severity,
    timestamp: formatClock(state.time.timeOfDayMinutes)
  });
}

function handleCimarronLootCrate(state: GameState, crateId: string, bus: TypedEventBus): void {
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

  if (win.breached || win.woodHealth < WINDOW_MAX_HEALTH) {
    repairWindow(state, windowId, bus);
    return;
  }
  if (win.garlicFreshnessDays < GARLIC_MAX_DAYS && state.inventory.garlic_necklace > 0) {
    hangGarlicOnWindow(state, windowId, bus);
    return;
  }
  repairWindow(state, windowId, bus);
}

async function bootstrap(): Promise<void> {
  const bus = new TypedEventBus();
  let state = loadSavedGameState();
  let isSprintingThisFrame = false;
  let wasLookingPeephole = false;
  let dogScareCooldown = 0;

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

  const getActiveSceneKey = (): 'cimarron' | 'scavenge' =>
    state.phase2Hooks.currentLocation === 'CIMARRON' ? 'cimarron' : 'scavenge';

  const openWorldMap = async (): Promise<void> => {
    if (!state.started || !state.survival.alive) return;
    if (state.phase2Hooks.ruth.finalSiegeActive) {
      logInfo(
        state,
        bus,
        'A Nova Sociedade cercou a Rua Cimarron! Não é possível viajar de jipe agora.',
        'danger'
      );
      hud.update(state);
      return;
    }
    audio.setJeepEngineActive(false);
    await engine.goToScene('worldmap');
    hud.update(state);
  };

  const handleTravelSelection = async (locationId: LocationId): Promise<boolean> => {
    if (locationId === state.phase2Hooks.currentLocation) {
      await engine.goToScene(getActiveSceneKey());
      hud.update(state);
      return true;
    }

    const traveled = travelTo(state, locationId, bus);
    hud.update(state);
    audio.update(state);
    if (!traveled) {
      return false;
    }

    saveGameState(state);
    await engine.goToScene(locationId === 'CIMARRON' ? 'cimarron' : 'scavenge');
    hud.update(state);
    return true;
  };

  const handleSleep = (playerPos: Vec2): void => {
    const slept = sleepUntilDawn(state, isHouseSafeForSleep(state), bus);
    if (slept) {
      updateVampires(state, 0.016, DARK_INDOOR_ZONES, playerPos, bus);
      saveGameState(state);
      hud.update(state);
      audio.update(state);
    }
  };

  const handlePorchBowlInteract = (): void => {
    if (state.inventory.milk_can > 0) {
      leaveFoodForDog(state, 'milk_can', bus);
      audio.playDogBark();
      return;
    }
    if (state.inventory.canned_food > 0) {
      leaveFoodForDog(state, 'canned_food', bus);
      audio.playDogBark();
      return;
    }
    if (state.inventory.frozen_steak > 0 && !state.house.frozenFoodSpoiled) {
      leaveFoodForDog(state, 'frozen_steak', bus);
      audio.playDogBark();
      return;
    }
    logInfo(
      state,
      bus,
      'Você precisa de leite (Mercado de Inglewood) ou comida para deixar na tigela do cão.',
      'warning'
    );
  };

  const handleDogInteract = (): void => {
    const dog = state.phase2Hooks.dog;
    if (dog.state === 'WARY') {
      if (state.inventory.milk_can > 0 || state.inventory.canned_food > 0) {
        handlePorchBowlInteract();
      } else {
        approachDogSuddenly(state, false, bus);
        audio.playDogWhine();
      }
      return;
    }
    if (dog.state === 'SICK') {
      audio.playDogWhine();
    } else if (dog.state === 'TRUSTING') {
      audio.playDogBark();
    }
    interactWithDog(state, bus);
  };

  const handleRuthInteract = (): void => {
    const ruthState = state.phase2Hooks.ruth.state;
    if (ruthState === 'MET') {
      bringRuthIntoHouse(state, bus);
      return;
    }
    if (ruthState === 'IN_HOUSE') {
      testRuthWithGarlic(state, bus);
      return;
    }
    if (ruthState === 'REVEALED') {
      resolveRuthFinalSiege(state, bus);
    }
  };

  const handleCimarronInteract = (prompt: InteractablePrompt, playerPos: Vec2): void => {
    if (!state.started || !state.survival.alive) return;

    switch (prompt.kind) {
      case 'front_door':
        toggleDoorBar(state, bus);
        break;
      case 'back_door':
        if (state.house.backDoorHealth <= 0 && state.inventory.wood_plank > 0) {
          repairBackDoor(state, bus);
        } else {
          toggleBackDoorBar(state, bus);
        }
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
      case 'microscope':
        hud.openMicroscope(state);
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
      case 'jeep':
        if (state.phase2Hooks.jeep.fuel < 6 && state.inventory.gasoline_can > 0) {
          refuelJeepWithCan(state, bus);
        }
        void openWorldMap();
        break;
      case 'greenhouse':
        harvestGreenhouse(state, bus);
        break;
      case 'loot_crate':
        handleCimarronLootCrate(state, prompt.id, bus);
        break;
      case 'corpse_pile':
        disposeCorpse(state, bus);
        break;
      case 'porch_bowl':
        handlePorchBowlInteract();
        break;
      case 'dog':
        handleDogInteract();
        break;
      case 'ruth':
        handleRuthInteract();
        break;
      case 'peephole':
        break;
    }

    hud.update(state);
    audio.update(state);
  };

  const handleScavengeSpecial = (
    location: ScavengeLocationId,
    kind: InteractableKind,
    _id: string,
    _playerPos: Vec2,
    guaranteedItems?: Partial<Record<ItemId, number>>
  ): boolean => {
    if (!state.started || !state.survival.alive) return false;

    let result = true;
    switch (kind) {
      case 'loot_crate': {
        if (!state.phase2Hooks.lootedLocationsToday.includes(location)) {
          scavengeLocation(state, location, bus);
        } else if (guaranteedItems && Object.keys(guaranteedItems).length > 0) {
          const parts: string[] = [];
          for (const [itemId, qty] of Object.entries(guaranteedItems) as Array<[ItemId, number]>) {
            if (qty > 0) {
              addItem(state.inventory, itemId, qty);
              parts.push(`${qty}x ${formatItemLabel(itemId)}`);
            }
          }
          if (location === 'LIBRARY') {
            state.phase2Hooks.research.medicalBooks = state.inventory.medical_book;
          }
          syncCampaignAct(state, bus);
          logInfo(state, bus, `Vasculha adicional: ${parts.join(', ')}.`);
        } else {
          logInfo(state, bus, 'Nada mais útil nesta caixa hoje.');
        }
        break;
      }
      case 'gas_pump':
        result = refuelJeepAtGasStation(state, bus);
        break;
      case 'fire_pit':
        result = disposeCorpsesAtFirePit(state, bus) > 0;
        break;
      case 'crypt':
        discoverSunAtCemetery(state, bus);
        result = true;
        break;
      case 'bookshelf':
        addItem(state.inventory, 'medical_book', 1);
        state.phase2Hooks.research.medicalBooks = state.inventory.medical_book;
        logInfo(
          state,
          bus,
          `Livro médico coletado na Biblioteca (${state.phase2Hooks.research.medicalBooks}/2 para pesquisa).`
        );
        syncCampaignAct(state, bus);
        break;
      case 'microscope':
        state.phase2Hooks.research.microscopeOwned = true;
        state.phase2Hooks.microscopeUnlocked = true;
        logInfo(
          state,
          bus,
          'Você obteve o Microscópio de 3 Estágios! Leve-o para a bancada da Rua Cimarron.'
        );
        syncCampaignAct(state, bus);
        break;
      default:
        result = false;
        break;
    }

    hud.update(state);
    audio.update(state);
    return result;
  };

  const cimarronScene = new CimarronScene({
    getState: () => state,
    eventBus: bus,
    assets,
    onTickSimulation: (dtSeconds, playerPos, options) => {
      updateTimeWeather(state, dtSeconds, bus);
      updateHouseSystems(state, dtSeconds, bus);
      updateSurvival(state, dtSeconds, bus, { isSprinting: isSprintingThisFrame });

      if (dogScareCooldown > 0) {
        dogScareCooldown = Math.max(0, dogScareCooldown - dtSeconds);
      }
      if (
        isSprintingThisFrame &&
        state.phase2Hooks.dog.state === 'WARY' &&
        state.time.isDaylight &&
        dogScareCooldown <= 0
      ) {
        const d = Math.hypot(playerPos.x - DOG_STREET_ANCHOR.x, playerPos.y - DOG_STREET_ANCHOR.y);
        if (d <= 92) {
          dogScareCooldown = 4.5;
          approachDogSuddenly(state, true, bus);
          audio.playDogWhine();
        }
      }
      isSprintingThisFrame = false;

      updateVampires(state, dtSeconds, DARK_INDOOR_ZONES, playerPos, bus, options);
      checkGameOver(state, bus);
      hud.update(state);
      audio.update(state);
    },
    onInteract: handleCimarronInteract,
    onHangGarlic: (prompt) => {
      if (!state.started || !state.survival.alive || !prompt.windowId) return;
      hangGarlicOnWindow(state, prompt.windowId, bus);
      hud.update(state);
    },
    onToggleDrag: (playerPos) => {
      if (!state.started || !state.survival.alive) return;
      startOrStopDraggingVampire(state, playerPos, bus);
      hud.update(state);
    },
    onAttack: (playerPos, aimDir) => {
      if (!state.started || !state.survival.alive) return;
      if (state.survival.equippedTool === 'syringe') {
        collectBloodSample(state, playerPos, bus);
      } else {
        tryPlayerAttack(state, playerPos, aimDir, DARK_INDOOR_ZONES, bus);
      }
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
    },
    onOpenWorldMap: () => {
      void openWorldMap();
    },
    onRefuelJeep: () => {
      if (!state.started || !state.survival.alive) return;
      refuelJeepWithCan(state, bus);
      hud.update(state);
    },
    onOpenMicroscope: () => {
      hud.openMicroscope(state);
    },
    onJeepOccupiedChanged: (occupied) => {
      audio.setJeepEngineActive(occupied);
    }
  });

  const worldMapScene = new WorldMapScene({
    getState: () => state,
    eventBus: bus,
    assets,
    onSelectLocation: (locationId) => {
      void handleTravelSelection(locationId);
    },
    onCancel: () => {
      void engine.goToScene(getActiveSceneKey());
    },
    onRefuelWithCan: () => {
      if (!state.started || state.paused || !state.survival.alive) return;
      refuelJeepWithCan(state, bus);
      hud.update(state);
    }
  });

  const scavengeScene = new ScavengeScene({
    getState: () => state,
    eventBus: bus,
    assets,
    onTickSimulation: (dtSeconds) => {
      updateTimeWeather(state, dtSeconds, bus);
      updateHouseSystems(state, dtSeconds, bus);
      updateSurvival(state, dtSeconds, bus, { isSprinting: isSprintingThisFrame });
      isSprintingThisFrame = false;
      updateVampires(
        state,
        dtSeconds,
        DARK_INDOOR_ZONES,
        { x: FRONT_DOOR_POS.x, y: FRONT_DOOR_POS.y - 32 },
        bus
      );
      checkGameOver(state, bus);
      hud.update(state);
      audio.update(state);
    },
    onInteractSpecial: handleScavengeSpecial,
    onReturnToWorldMap: () => {
      void openWorldMap();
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
    onJeepOccupiedChanged: (occupied) => {
      audio.setJeepEngineActive(occupied);
    }
  });

  // Sync modal pause state every frame so DOM overlays freeze world movement/time cleanly
  const onPreFrame = (): void => {
    const modalPaused = hud.isModalOpen();
    if (state.paused !== modalPaused) {
      state.paused = modalPaused;
    }
  };
  engine.on('preframe', onPreFrame);

  // Wire HUD -> Simulation actions
  const unsubs: Array<() => void> = [
    bus.on('ui:startRequested', () => {
      state.started = true;
      logInfo(
        state,
        bus,
        'Janeiro de 1976, Rua Cimarron. Prepare o alho, as tábuas e tranque as portas antes das 18:20.'
      );
      hud.update(state);
      audio.update(state);
    }),
    bus.on('ui:restartRequested', () => {
      state = createInitialGameState();
      state.started = true;
      isSprintingThisFrame = false;
      wasLookingPeephole = false;
      dogScareCooldown = 0;
      audio.setJeepEngineActive(false);
      scavengeScene.resetAllLocations();
      saveGameState(state);
      void engine.goToScene('cimarron');
      logInfo(state, bus, 'Novo recomeço na Rua Cimarron. Sobreviva à solidão e ao cerco.');
      hud.update(state);
      audio.update(state);
      hud.showActCard(1);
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
    bus.on('ui:openWorldMap', () => {
      void openWorldMap();
    }),
    bus.on('ui:travelRequested', ({ location }) => {
      void handleTravelSelection(location);
    }),
    bus.on('time:dayStarted', () => {
      scavengeScene.resetAllLocations();
      saveGameState(state);
    }),
    bus.on('survival:gameOver', () => {
      audio.setJeepEngineActive(false);
      saveGameState(state);
    }),
    bus.on('campaign:ending', () => {
      audio.setJeepEngineActive(false);
      saveGameState(state);
      hud.update(state);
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
        if (state.phase2Hooks.currentLocation === 'CIMARRON') {
          updateVampires(state, dt, DARK_INDOOR_ZONES, { ...PLAYER_SPAWN_POS }, bus);
        }
        remaining -= dt;
      }
      hud.update(state);
      audio.update(state);
    },
    setWeather: (weather: WeatherType) => {
      state.time.weather = weather;
      hud.update(state);
    },
    travel: async (location: LocationId) => {
      if (!state.started) state.started = true;
      return handleTravelSelection(location);
    },
    setDay: (day: number) => {
      const nextDay = Math.max(1, Math.floor(day));
      if (nextDay !== state.time.day) {
        scavengeScene.resetAllLocations();
      }
      state.time.day = nextDay;
      syncCampaignAct(state, bus);
      if (state.time.isDaylight) {
        spawnDogIfReady(state, bus);
        spawnRuthIfReady(state, bus);
      }
      hud.update(state);
    },
    setAct: (act: CampaignAct) => {
      const prev = state.phase2Hooks.currentAct;
      state.phase2Hooks.currentAct = act;
      if (act >= 2) state.phase2Hooks.sunDiscovered = true;
      if (act >= 3) {
        state.phase2Hooks.sunTestCompleted = true;
        state.phase2Hooks.research.microscopeOwned = true;
        state.phase2Hooks.microscopeUnlocked = true;
        if (state.inventory.medical_book < 2) {
          state.inventory.medical_book = 2;
          state.phase2Hooks.research.medicalBooks = 2;
        }
      }
      if (act >= 4) {
        state.time.day = Math.max(state.time.day, 13);
        if (state.time.isDaylight) {
          spawnDogIfReady(state, bus);
        }
      }
      if (act >= 5) {
        state.time.day = Math.max(state.time.day, 16);
        if (state.time.isDaylight) {
          spawnRuthIfReady(state, bus);
        }
      }
      if (prev !== act) {
        const meta = ACT_METADATA[act];
        bus.emit('campaign:actChanged', {
          previousAct: prev,
          act,
          title: meta.title,
          subtitle: meta.subtitle
        });
      }
      hud.update(state);
    },
    setDogState: (dogState: DogStateKind) => {
      const prev = state.phase2Hooks.dog.state;
      state.phase2Hooks.dog.state = dogState;
      state.phase2Hooks.dogEncountered = dogState !== 'ABSENT';
      if (dogState === 'TRUSTING') {
        state.phase2Hooks.dog.trust = 80;
        state.phase2Hooks.dogTrustLevel = 80;
      }
      bus.emit('dog:stateChanged', {
        previousState: prev,
        state: dogState,
        trust: state.phase2Hooks.dog.trust
      });
      hud.update(state);
    },
    setRuthState: (ruthState: RuthStateKind) => {
      const prev = state.phase2Hooks.ruth.state;
      state.phase2Hooks.ruth.state = ruthState;
      if (ruthState === 'REVEALED') {
        state.phase2Hooks.ruth.garlicTested = true;
        state.phase2Hooks.ruth.letterRead = true;
        state.phase2Hooks.ruth.finalSiegeActive = true;
      }
      bus.emit('ruth:stateChanged', { previousState: prev, state: ruthState });
      hud.update(state);
    },
    openMicroscope: () => {
      hud.openMicroscope(state);
    },
    triggerEnding: () => {
      triggerLegendEnding(state, bus);
      hud.update(state);
    }
  };

  engine.add('cimarron', cimarronScene);
  engine.add('worldmap', worldMapScene);
  engine.add('scavenge', scavengeScene);
  await engine.start();
  await engine.goToScene(getActiveSceneKey());

  const cleanup = (): void => {
    engine.off('preframe', onPreFrame);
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
