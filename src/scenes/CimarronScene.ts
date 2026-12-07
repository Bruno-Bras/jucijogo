import * as ex from 'excalibur';
import { DogActor } from '../actors/DogActor';
import { JeepActor } from '../actors/JeepActor';
import { PlayerActor } from '../actors/PlayerActor';
import { RuthActor } from '../actors/RuthActor';
import { VampireActor } from '../actors/VampireActor';
import type { VampireUpdateOptions } from '../ai';
import type { LoadedGameAssets } from '../assets/assetLoader';
import { getMuzzleOrigin } from '../combat/CombatSystem';
import { PistolTracerActor } from './scavenge/scavengeVfx';
import {
  BACK_DOOR_POS,
  BEN_SHELTER_DARK_RECT,
  EAST_NEIGHBOR_DARK_RECT,
  FRONT_DOOR_POS,
  GARAGE_DOOR_POS,
  GENERATOR_POS,
  MAP_COLS,
  MAP_HEIGHT,
  MAP_ROWS,
  MAP_WIDTH,
  NEVILLE_GARAGE_RECT,
  NEVILLE_GREENHOUSE_RECT,
  NEVILLE_HOUSE_RECT,
  PLAYER_SPAWN_POS,
  SIDEWALK_CORPSE_POS,
  TILE_SIZE,
  WEST_NEIGHBOR_DARK_RECT
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  DayPhase,
  EquippedTool,
  GameState,
  InteractableKind,
  InteractablePrompt,
  Vec2,
  WeatherType,
  WindowId
} from '../core/types';

export interface SceneCallbacks {
  getState: () => GameState;
  eventBus: TypedEventBus;
  assets: LoadedGameAssets;
  onTickSimulation: (dtSeconds: number, playerPos: Vec2, options?: VampireUpdateOptions) => void;
  onInteract: (prompt: InteractablePrompt, playerPos: Vec2) => void;
  onHangGarlic?: (prompt: InteractablePrompt) => void;
  onToggleDrag: (playerPos: Vec2) => void;
  onAttack: (playerPos: Vec2, aimDir: Vec2) => void;
  onSelectTool: (tool: EquippedTool) => void;
  onMoveStep?: (dtSeconds: number, sprinting: boolean) => void;
  onPlayerIndoorsChanged?: (isIndoors: boolean) => void;
  onPeepholeTick?: (dtSeconds: number, isLooking: boolean) => void;
  onOpenWorldMap?: () => void;
  onOpenMicroscope?: () => void;
  onRefuelJeep?: () => void;
  onJeepOccupiedChanged?: (occupied: boolean) => void;
}

export type CimarronSceneOptions = SceneCallbacks;

interface InteractableNode {
  id: string;
  kind: InteractableKind;
  pos: Vec2;
  radius: number;
  windowId?: WindowId;
  actor: ex.Actor;
}

interface WindowVisualActors {
  id: WindowId;
  boardActor: ex.Actor;
  garlicActor: ex.Actor;
  lastBoardTier: 'intact' | 'cracked' | 'broken' | null;
  lastGarlicState: 'fresh' | 'stale' | 'none' | null;
}

const INTERACT_REACH_PX = 24;
const PEEPHOLE_POS: Vec2 = { x: 23.0 * TILE_SIZE, y: 14.8 * TILE_SIZE };
const TURNTABLE_POS: Vec2 = { x: 17.5 * TILE_SIZE, y: 12.2 * TILE_SIZE };
const WHISKEY_BAR_POS: Vec2 = { x: 25.0 * TILE_SIZE, y: 12.2 * TILE_SIZE };
const BED_POS: Vec2 = { x: 16.8 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const WORKBENCH_POS: Vec2 = { x: 18.6 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const MICROSCOPE_POS: Vec2 = { x: 19.4 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const BATH_MEDS_POS: Vec2 = { x: 23.5 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const SINK_POS: Vec2 = { x: 24.8 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const STOVE_POS: Vec2 = { x: 26.0 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const FREEZER_POS: Vec2 = { x: 27.2 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const GREENHOUSE_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 3.8 * TILE_SIZE };
const JEEP_PARK_POS: Vec2 = { x: 31.5 * TILE_SIZE, y: 18.2 * TILE_SIZE };
const PORCH_BOWL_POS: Vec2 = { x: 22.8 * TILE_SIZE, y: 16.6 * TILE_SIZE };
const DOG_STREET_POS: Vec2 = { x: 26.5 * TILE_SIZE, y: 18.2 * TILE_SIZE };
const DOG_HOUSE_POS: Vec2 = { x: 20.5 * TILE_SIZE, y: 12.8 * TILE_SIZE };
const RUTH_STREET_POS: Vec2 = { x: 13.5 * TILE_SIZE, y: 18.5 * TILE_SIZE };
const RUTH_HOUSE_POS: Vec2 = { x: 23.5 * TILE_SIZE, y: 12.2 * TILE_SIZE };

const CRATE_WEST_POS: Vec2 = { x: 4.5 * TILE_SIZE, y: 8.8 * TILE_SIZE };
const CRATE_EAST_POS: Vec2 = { x: 38.5 * TILE_SIZE, y: 8.8 * TILE_SIZE };
const CRATE_BACK_POS: Vec2 = { x: 15.8 * TILE_SIZE, y: 3.5 * TILE_SIZE };

const LAMP_POSITIONS: ReadonlyArray<Vec2> = [
  { x: 12.5 * TILE_SIZE, y: 17.5 * TILE_SIZE },
  { x: 24.5 * TILE_SIZE, y: 17.5 * TILE_SIZE },
  { x: 35.5 * TILE_SIZE, y: 17.5 * TILE_SIZE }
];

function pointInRect(x: number, y: number, r: { x: number; y: number; width: number; height: number }): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

class RockProjectileActor extends ex.Actor {
  private readonly startPos = ex.vec(0, 0);
  private readonly targetPos = ex.vec(0, 0);
  private elapsed = 0;
  private readonly duration = 0.34;
  public inUse = false;

  constructor(graphic: ex.Graphic) {
    super({
      name: 'rock-projectile',
      pos: ex.vec(0, 0),
      z: 35,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.graphics.use(graphic);
    this.graphics.isVisible = false;
  }

  public activate(from: Vec2, to: Vec2): void {
    this.startPos.setTo(from.x, from.y);
    this.targetPos.setTo(to.x, to.y);
    this.pos.setTo(from.x, from.y);
    this.rotation = 0;
    this.elapsed = 0;
    this.inUse = true;
    this.graphics.isVisible = true;
  }

  public deactivate(): void {
    this.inUse = false;
    this.graphics.isVisible = false;
  }

  override onPreUpdate(_engine: ex.Engine, elapsedMs: number): void {
    if (!this.inUse) return;
    this.elapsed += elapsedMs / 1000;
    const t = Math.min(1, this.elapsed / this.duration);
    const arcLift = Math.sin(t * Math.PI) * 10;
    this.pos.x = this.startPos.x + (this.targetPos.x - this.startPos.x) * t;
    this.pos.y = this.startPos.y + (this.targetPos.y - this.startPos.y) * t - arcLift;
    this.rotation += (elapsedMs / 1000) * 12;
    if (t >= 1) {
      this.deactivate();
    }
  }
}

class PooledSpriteEffectActor extends ex.Actor {
  private life = 0;
  private maxLife = 0.1;
  private startScale = 1;
  private endScale = 1;
  public inUse = false;

  constructor(name: string, z: number) {
    super({
      name,
      pos: ex.vec(0, 0),
      z,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.graphics.isVisible = false;
  }

  public activate(
    pos: Vec2,
    graphic: ex.Graphic,
    durationSec: number,
    rotationRad = 0,
    startScale = 1,
    endScale = 1
  ): void {
    this.graphics.use(graphic);
    this.pos.setTo(pos.x, pos.y);
    this.rotation = rotationRad;
    this.startScale = startScale;
    this.endScale = endScale;
    this.scale.setTo(startScale, startScale);
    this.graphics.opacity = 1;
    this.life = durationSec;
    this.maxLife = durationSec;
    this.inUse = true;
    this.graphics.isVisible = true;
  }

  public deactivate(): void {
    this.inUse = false;
    this.graphics.isVisible = false;
  }

  override onPreUpdate(_engine: ex.Engine, elapsedMs: number): void {
    if (!this.inUse) return;
    this.life -= elapsedMs / 1000;
    if (this.life <= 0) {
      this.deactivate();
      return;
    }
    const progress = 1 - this.life / this.maxLife;
    const s = this.startScale + (this.endScale - this.startScale) * progress;
    this.scale.setTo(s, s);
    this.graphics.opacity = Math.max(0, this.life / this.maxLife);
  }
}

export class CimarronScene extends ex.Scene {
  private readonly opts: CimarronSceneOptions;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly vampireActors = new Map<string, VampireActor>();
  private readonly interactables: InteractableNode[] = [];
  private readonly windowVisuals: WindowVisualActors[] = [];
  private readonly lampActors: Array<{ actor: ex.Actor; isOn: boolean | null }> = [];
  private readonly corpseActors: ex.Actor[] = [];
  private readonly lootedCrates = new Set<string>();
  private readonly rockPool: RockProjectileActor[] = [];
  private readonly tracerPool: PistolTracerActor[] = [];
  private readonly vfxPool: PooledSpriteEffectActor[] = [];
  private rockPoolCursor = 0;
  private tracerPoolCursor = 0;
  private vfxPoolCursor = 0;

  private player!: PlayerActor;
  private dogActor!: DogActor;
  private ruthActor!: RuthActor;
  private frontDoorActor!: ex.Actor;
  private backDoorActor!: ex.Actor;
  private mirrorActor!: ex.Actor;
  private garageDoorActor!: ex.Actor;
  private frontDoorBlocker: ex.Actor | null = null;
  private backDoorBlocker: ex.Actor | null = null;
  private garageDoorBlocker: ex.Actor | null = null;
  private generatorActor!: ex.Actor;
  private turntableActor!: ex.Actor;
  private microscopeActor!: ex.Actor;
  private jeep!: JeepActor;
  private structureMap!: ex.TileMap;
  private porchBowlActor!: ex.Actor;
  private jeepExitCooldownFrames = 0;
  private lastCameraTarget: 'player' | 'jeep' = 'player';

  private lightingActor!: ex.Actor;
  private lightingCanvas!: ex.Canvas;
  private dustOverlayActor!: ex.Actor;
  private benSpeechActor!: ex.Actor;
  private benSpeechCanvas!: ex.Canvas;
  private lastBenTauntText = '';
  private generatorJitterPhase = 0;
  private dustOffsetX = 0;
  private dustOffsetY = 0;

  private lastDoorBarred: boolean | null = null;
  private lastBackDoorBarred: boolean | null = null;
  private lastMirrorIntact: boolean | null = null;
  private lastGarageClosed: boolean | null = null;
  private lastGeneratorRunning: boolean | null = null;
  private lastTurntablePlaying: boolean | null = null;
  private lastMicroscopeVisible: boolean | null = null;
  private lastPorchBowlVisible: boolean | null = null;
  private lastCorpseCount = -1;

  private lastLightPhase: DayPhase | null = null;
  private lastLightWeather: WeatherType | null = null;
  private lastLightGen: boolean | null = null;
  private lastLightDaylight: boolean | null = null;
  private lastLightMinuteBucket = -1;
  private lastLightPlayerCell = '';

  private activePromptId: string | null = null;
  private lastPromptSignature = '';
  private lookingThroughPeephole = false;
  private lastIndoors: boolean | null = null;
  private lastStartedDayCheck = false;
  private hurtShakeTimer = 0;
  private hangoverTremorPhase = 0;

  constructor(options: CimarronSceneOptions) {
    super();
    this.opts = options;
  }

  override onInitialize(engine: ex.Engine): void {
    this.backgroundColor = ex.Color.fromRGB(22, 24, 22);

    this.buildTileMap();
    this.buildDoorsAndDecor();
    this.buildWindows();
    this.buildInteractables();
    this.buildCorpseMarkers();
    this.buildPlayer();
    this.buildEffectPools();
    this.syncVampires(0);
    this.buildLightingOverlay();
    this.syncHouseVisuals(this.opts.getState());

    this.configureCamera(engine);
  }

  private buildEffectPools(): void {
    for (let i = 0; i < 12; i++) {
      const rock = new RockProjectileActor(this.opts.assets.procedural.rock_projectile);
      this.rockPool.push(rock);
      this.add(rock);
    }
    for (let i = 0; i < 8; i++) {
      const tracer = new PistolTracerActor('cimarron-pistol-tracer');
      this.tracerPool.push(tracer);
      this.add(tracer);
    }
    for (let i = 0; i < 16; i++) {
      const vfx = new PooledSpriteEffectActor(`combat-vfx-${i}`, 95);
      this.vfxPool.push(vfx);
      this.add(vfx);
    }
  }

  private spawnRockProjectile(from: Vec2, to: Vec2): void {
    if (this.rockPool.length === 0) return;
    let chosen = this.rockPool.find((r) => !r.inUse);
    if (!chosen) {
      chosen = this.rockPool[this.rockPoolCursor % this.rockPool.length];
      this.rockPoolCursor += 1;
    }
    chosen.activate(from, to);
  }

  private spawnTracerStreak(from: Vec2, to: Vec2, hit: boolean): void {
    if (this.tracerPool.length === 0) return;
    let chosen = this.tracerPool.find((t) => !t.inUse);
    if (!chosen) {
      chosen = this.tracerPool[this.tracerPoolCursor % this.tracerPool.length];
      this.tracerPoolCursor += 1;
    }
    chosen.activate(from, to, hit);
  }

  private spawnSpriteVfx(
    pos: Vec2,
    graphic: ex.Graphic,
    durationSec: number,
    rotationRad = 0,
    startScale = 1,
    endScale = 1
  ): void {
    if (this.vfxPool.length === 0) return;
    let chosen = this.vfxPool.find((v) => !v.inUse);
    if (!chosen) {
      chosen = this.vfxPool[this.vfxPoolCursor % this.vfxPool.length];
      this.vfxPoolCursor += 1;
    }
    chosen.activate(pos, graphic, durationSec, rotationRad, startScale, endScale);
  }

  override onActivate(): void {
    this.clearSubscriptions();

    const { eventBus, assets } = this.opts;
    const proc = assets.procedural;

    this.unsubscribers.push(
      eventBus.on('vampire:rockThrown', ({ from, to }) => {
        this.spawnRockProjectile(from, to);
      }),
      eventBus.on('combat:pistolFired', ({ from, to, hit }) => {
        // Prefer rules' getMuzzleOrigin relative to player pos so flash & tracer always originate at Neville's gun hand
        const dx = to.x - this.player.pos.x;
        const dy = to.y - this.player.pos.y;
        const aimDir = Math.hypot(dx, dy) > 1e-4 ? { x: dx, y: dy } : this.player.getFacingVector();
        const muzzle = from ?? getMuzzleOrigin({ x: this.player.pos.x, y: this.player.pos.y }, aimDir);
        const angle = Math.atan2(to.y - muzzle.y, to.x - muzzle.x);
        this.spawnSpriteVfx(muzzle, proc.muzzle_flash, 0.055, angle, 0.85, 1.15);
        this.spawnTracerStreak(muzzle, to, hit);
        if (!hit) {
          this.spawnSpriteVfx(to, proc.impact_spark, 0.14, angle, 0.75, 1.2);
        }
      }),
      eventBus.on('combat:stakeSwing', ({ pos, dir, hit }) => {
        const angle = Math.atan2(dir.y, dir.x);
        const arcPos = {
          x: pos.x + dir.x * 11,
          y: pos.y + dir.y * 11
        };
        this.spawnSpriteVfx(arcPos, proc.stake_swing, 0.14, angle, 0.9, hit ? 1.15 : 1.0);
      }),
      eventBus.on('combat:hit', ({ pos, targetId, damageType, dir, immune }) => {
        const actor = this.vampireActors.get(targetId);
        actor?.triggerHitFeedback(dir, immune);
        const angle = Math.atan2(dir.y, dir.x);
        if (immune) {
          this.spawnSpriteVfx(pos, proc.impact_spark, 0.16, angle, 0.85, 1.25);
        } else if (damageType === 'STAKE') {
          this.spawnSpriteVfx(pos, proc.impact_blood, 0.24, angle, 1.0, 1.55);
          this.spawnSpriteVfx(pos, proc.impact_spark, 0.14, angle + 0.6, 0.85, 1.3);
        } else {
          this.spawnSpriteVfx(pos, proc.impact_blood, 0.2, angle, 0.8, 1.35);
        }
      }),
      eventBus.on('combat:playerHurt', () => {
        this.player?.flashHurt();
        this.hurtShakeTimer = 0.2;
      }),
      eventBus.on('time:dayStarted', () => {
        // Refresh neighbor crates for a new day's scavenging if player survived
        this.lootedCrates.clear();
        for (const node of this.interactables) {
          if (node.kind === 'loot_crate') {
            node.actor.graphics.opacity = 1;
          }
        }
      }),
      eventBus.on('ui:restartRequested', () => {
        this.resetSceneState();
      })
    );
  }

  override onDeactivate(): void {
    this.clearSubscriptions();
    this.lookingThroughPeephole = false;
    this.activePromptId = null;
    this.lastPromptSignature = '';
    if (this.jeep?.isOccupied()) {
      this.jeep.exitJeep();
    }
    this.opts.onJeepOccupiedChanged?.(false);
    this.opts.eventBus.emit('ui:promptChanged', { prompt: null });
  }

  private clearSubscriptions(): void {
    while (this.unsubscribers.length > 0) {
      const unsub = this.unsubscribers.pop();
      unsub?.();
    }
  }

  private resetSceneState(): void {
    this.lootedCrates.clear();
    this.lookingThroughPeephole = false;
    this.activePromptId = null;
    this.lastPromptSignature = '';
    this.lastDoorBarred = null;
    this.lastBackDoorBarred = null;
    this.lastGarageClosed = null;
    this.lastBenTauntText = '';
    this.benSpeechActor.graphics.isVisible = false;
    this.hurtShakeTimer = 0;
    if (this.jeep?.isOccupied()) {
      this.jeep.exitJeep();
    }
    if (this.jeep) {
      this.jeep.pos.setTo(JEEP_PARK_POS.x, JEEP_PARK_POS.y);
      this.jeep.rotation = 0;
    }
    this.jeepExitCooldownFrames = 0;
    this.lastCameraTarget = 'player';
    this.player.graphics.isVisible = true;
    this.player.body.collisionType = ex.CollisionType.Active;
    this.player.pos.setTo(PLAYER_SPAWN_POS.x, PLAYER_SPAWN_POS.y);
    this.player.vel.setTo(0, 0);
    this.player.resetVisualState();
    if (this.engine) {
      this.configureCamera(this.engine, this.player);
    }
    for (const rock of this.rockPool) {
      rock.deactivate();
    }
    for (const tracer of this.tracerPool) {
      tracer.deactivate();
    }
    for (const vfx of this.vfxPool) {
      vfx.deactivate();
    }
    for (const node of this.interactables) {
      if (node.kind === 'loot_crate') {
        node.actor.graphics.opacity = 1;
      }
    }
    this.lightingCanvas.flagDirty();
  }

  private configureCamera(engine: ex.Engine, target: ex.Actor = this.player): void {
    this.camera.clearAllStrategies();
    const minZoomForBounds = Math.max(
      engine.drawWidth / MAP_WIDTH,
      engine.drawHeight / MAP_HEIGHT
    );
    this.camera.zoom = Math.max(2.6, minZoomForBounds + 0.15);
    this.camera.strategy.elasticToActor(target, 0.18, 0.3);
    this.camera.strategy.limitCameraBounds(
      new ex.BoundingBox(0, 0, MAP_WIDTH, MAP_HEIGHT)
    );
  }

  private buildTileMap(): void {
    const { assets } = this.opts;
    const ext = assets.exteriors;
    const proc = assets.procedural;

    const groundMap = new ex.TileMap({
      name: 'cimarron-ground',
      pos: ex.vec(0, 0),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      columns: MAP_COLS,
      rows: MAP_ROWS,
      renderFromTopOfGraphic: true
    });

    const structureMap = new ex.TileMap({
      name: 'cimarron-structures',
      pos: ex.vec(0, 0),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      columns: MAP_COLS,
      rows: MAP_ROWS,
      renderFromTopOfGraphic: true,
      meshingLookBehind: Infinity
    });
    structureMap.z = 5;
    this.structureMap = structureMap;

    for (let r = 0; r < MAP_ROWS; r++) {
      for (let c = 0; c < MAP_COLS; c++) {
        const groundTile = groundMap.getTile(c, r);
        const wallTile = structureMap.getTile(c, r);
        if (!groundTile || !wallTile) continue;

        // 1. Base outdoor terrain
        if (r >= 20 && r <= 25) {
          groundTile.addGraphic(ext.asphalt);
          if (r === 22 && c % 3 !== 0) {
            groundTile.addGraphic(ext.road_line_h);
          }
        } else if (r === 17 || r === 18 || r === 26) {
          groundTile.addGraphic(ext.sidewalk);
        } else if (r === 19) {
          groundTile.addGraphic(ext.curb_top);
        } else {
          groundTile.addGraphic(ext.grass);
        }

        // 2. Neville's House interior floors (cols 15..28, rows 6..15)
        if (c >= 15 && c <= 28 && r >= 6 && r <= 15) {
          const inKitchenBath = c >= 22 && r <= 10;
          groundTile.addGraphic(inKitchenBath ? proc.floor_tile : proc.floor_wood);
        }

        // 3. Neville's Garage floor (cols 29..33, rows 8..15) + concrete driveway apron (cols 30..32, rows 16..18)
        if (
          (c >= 29 && c <= 33 && r >= 8 && r <= 15) ||
          (c >= 30 && c <= 32 && r >= 16 && r <= 18)
        ) {
          groundTile.addGraphic(proc.floor_concrete);
        }

        // 4. Backyard Greenhouse soil (derived from NEVILLE_GREENHOUSE_RECT)
        const ghLeft = NEVILLE_GREENHOUSE_RECT.x / TILE_SIZE;
        const ghRight = (NEVILLE_GREENHOUSE_RECT.x + NEVILLE_GREENHOUSE_RECT.width) / TILE_SIZE - 1;
        const ghTop = NEVILLE_GREENHOUSE_RECT.y / TILE_SIZE;
        const ghBottom = (NEVILLE_GREENHOUSE_RECT.y + NEVILLE_GREENHOUSE_RECT.height) / TILE_SIZE - 1;
        if (c >= ghLeft && c <= ghRight && r >= ghTop && r <= ghBottom) {
          groundTile.addGraphic(proc.floor_soil);
        }

        // 5. West & East charred neighbor houses
        const inWestHouse = c >= 3 && c <= 10 && r >= 7 && r <= 14;
        const inEastHouse = c >= 37 && c <= 44 && r >= 7 && r <= 14;
        const inBenRuin = c >= 41 && c <= 45 && r >= 26 && r <= 29;
        if (inWestHouse || inEastHouse || inBenRuin) {
          groundTile.addGraphic(proc.floor_charred);
        }

        // 6. Solid walls & doorways
        const isHousePerimeter =
          c >= 15 &&
          c <= 28 &&
          r >= 6 &&
          r <= 15 &&
          (c === 15 || c === 28 || r === 6 || r === 15);

        const isHouseFrontDoor = r === 15 && c === 21;
        const isHouseBackDoor = r === 6 && c === 20;
        const isHouseToGarageDoor = c === 28 && (r === 12 || r === 13);

        // Interior dividers inside Neville's house (with wide doorways)
        const isBedroomLivingDivider = r === 10 && (c === 16 || c === 17 || c === 18);
        const isBedroomKitchenDivider = c === 22 && (r === 7 || r === 8);

        if (isHousePerimeter) {
          if (!isHouseFrontDoor && !isHouseBackDoor && !isHouseToGarageDoor) {
            wallTile.solid = true;
            wallTile.addGraphic(ext.wall_brick_red);
          } else if (isHouseBackDoor) {
            // Door frame lintel behind the interactive back door
            wallTile.addGraphic(proc.floor_wood);
          }
        } else if (isBedroomLivingDivider || isBedroomKitchenDivider) {
          wallTile.solid = true;
          wallTile.addGraphic(ext.wall_plaster_white);
        }

        // Garage perimeter
        const isGaragePerimeter =
          c >= 29 &&
          c <= 33 &&
          r >= 8 &&
          r <= 15 &&
          (c === 33 || r === 8 || r === 15);
        const isGarageDoor = r === 15 && c === 31;
        if (isGaragePerimeter && !isGarageDoor) {
          wallTile.solid = true;
          wallTile.addGraphic(ext.wall_base_stone);
        }

        // Greenhouse chainlink fence perimeter (north/west/east enclosed against house wall, north gate col 21 row 2)
        const isGreenhouseFence =
          c >= 17 &&
          c <= 26 &&
          r >= 2 &&
          r <= 5 &&
          ((r === 2 && c !== 21) || c === 17 || c === 26);
        if (isGreenhouseFence) {
          wallTile.solid = true;
          wallTile.addGraphic(assets.props.fence_chainlink_h);
        }

        // West charred house walls (doorway at cols 6..7, row 14)
        const isWestWall =
          inWestHouse && (c === 3 || c === 10 || r === 7 || (r === 14 && c !== 6 && c !== 7));
        if (isWestWall) {
          wallTile.solid = true;
          wallTile.addGraphic(ext.wall_plaster_yellow);
        }

        // East charred house walls (doorway at cols 40..41, row 14)
        const isEastWall =
          inEastHouse && (c === 37 || c === 44 || r === 7 || (r === 14 && c !== 40 && c !== 41));
        if (isEastWall) {
          wallTile.solid = true;
          wallTile.addGraphic(ext.wall_plaster_yellow);
        }

        // Ben Cortman's dark shelter across the street (doorway facing street at col 43, row 26)
        const isBenWall =
          inBenRuin && (c === 41 || c === 45 || r === 29 || (r === 26 && c !== 43));
        if (isBenWall) {
          wallTile.solid = true;
          wallTile.addGraphic(ext.wall_base_stone);
        }

        // Map perimeter hedges/trees on outer border rows/cols for clean framing
        const isOuterTree =
          ((r === 0 || r === MAP_ROWS - 1) && c % 4 === 1) ||
          ((c === 0 || c === MAP_COLS - 1) && r % 5 === 2);
        if (isOuterTree && !wallTile.solid) {
          wallTile.solid = true;
          wallTile.addGraphic(r > 18 ? assets.props.bush_dead : ext.tree_round);
        }
      }
    }

    this.add(groundMap);
    this.add(structureMap);
  }

  private addStaticProp(
    pos: Vec2,
    graphic: ex.Graphic,
    z = 8,
    colliderSize?: { w: number; h: number }
  ): ex.Actor {
    const actor = new ex.Actor({
      pos: ex.vec(pos.x, pos.y),
      z,
      collisionType: colliderSize
        ? ex.CollisionType.Fixed
        : ex.CollisionType.PreventCollision,
      collider: colliderSize
        ? ex.Shape.Box(colliderSize.w, colliderSize.h)
        : undefined
    });
    actor.graphics.use(graphic);
    this.add(actor);
    return actor;
  }

  private buildDoorsAndDecor(): void {
    const { assets } = this.opts;
    const ext = assets.exteriors;
    const props = assets.props;
    const proc = assets.procedural;

    // Front Door visual (solid blocker actor is added/removed deterministically in syncHouseVisuals)
    this.frontDoorActor = new ex.Actor({
      name: 'front-door-visual',
      pos: ex.vec(FRONT_DOOR_POS.x, FRONT_DOOR_POS.y),
      z: 10,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.frontDoorActor.graphics.use(proc.door_bar_unlocked);
    this.add(this.frontDoorActor);

    // Back Door visual at tile col 20, row 6 (sealed with iron bar by default; blocker managed in syncHouseVisuals)
    this.backDoorActor = new ex.Actor({
      name: 'back-door-visual',
      pos: ex.vec(BACK_DOOR_POS.x, BACK_DOOR_POS.y),
      z: 10,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.backDoorActor.graphics.use(proc.door_bar_locked);
    this.add(this.backDoorActor);

    // Mirror next to front door (Ch. 1 detail)
    this.mirrorActor = this.addStaticProp(
      { x: FRONT_DOOR_POS.x - 16, y: FRONT_DOOR_POS.y - 4 },
      proc.mirror_intact,
      11
    );

    // Peephole indicator on door-side wall
    this.addStaticProp(PEEPHOLE_POS, proc.peephole_eye, 11);

    // Garage Door visual (blocker managed in syncHouseVisuals)
    this.garageDoorActor = new ex.Actor({
      name: 'garage-door-visual',
      pos: ex.vec(GARAGE_DOOR_POS.x, GARAGE_DOOR_POS.y),
      z: 10,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.garageDoorActor.graphics.use(props.barricade_wood);
    this.add(this.garageDoorActor);

    // Burned cars on Cimarron Street (solid obstacles)
    this.addStaticProp(
      { x: 10 * TILE_SIZE, y: 21.5 * TILE_SIZE },
      props.car_burnt_h,
      9,
      { w: 42, h: 22 }
    );
    this.addStaticProp(
      { x: 34 * TILE_SIZE, y: 23.5 * TILE_SIZE },
      props.car_burnt_h,
      9,
      { w: 42, h: 22 }
    );
    this.addStaticProp(
      { x: 16 * TILE_SIZE, y: 28 * TILE_SIZE },
      props.car_burnt_v,
      9,
      { w: 22, h: 40 }
    );

    // Streetlamps along Cimarron sidewalk
    for (const lp of LAMP_POSITIONS) {
      const lamp = this.addStaticProp(lp, props.street_lamp_off, 14);
      this.lampActors.push({ actor: lamp, isOn: null });
    }

    // Street clutter: mailbox, hydrant, trash bins, dead bushes, rusted barrels
    this.addStaticProp({ x: 20 * TILE_SIZE, y: 17.5 * TILE_SIZE }, ext.mailbox, 9);
    this.addStaticProp({ x: 28 * TILE_SIZE, y: 17.5 * TILE_SIZE }, ext.hydrant, 9);
    this.addStaticProp({ x: 27 * TILE_SIZE, y: 17.5 * TILE_SIZE }, ext.trash_bin, 9);
    this.addStaticProp({ x: 14 * TILE_SIZE, y: 16.5 * TILE_SIZE }, props.bush_dead, 8);
    this.addStaticProp({ x: 36 * TILE_SIZE, y: 16.5 * TILE_SIZE }, props.bush_dead, 8);
    this.addStaticProp({ x: 2 * TILE_SIZE, y: 11 * TILE_SIZE }, props.barrel_rusty, 9, {
      w: 12,
      h: 12
    });
    this.addStaticProp({ x: 45 * TILE_SIZE, y: 11 * TILE_SIZE }, props.barrel_rusty, 9, {
      w: 12,
      h: 12
    });

    // Blood spatter clues in charred neighbor houses
    const bloodTile = assets.interiorSheets.bloodSpatter.getSprite(0, 0);
    if (bloodTile) {
      this.addStaticProp({ x: 7 * TILE_SIZE, y: 11.5 * TILE_SIZE }, bloodTile, 3);
      this.addStaticProp({ x: 41 * TILE_SIZE, y: 11.5 * TILE_SIZE }, bloodTile, 3);
    }

    // Greenhouse garlic beds visual row
    for (let cx = 19; cx <= 24; cx++) {
      this.addStaticProp({ x: cx * TILE_SIZE + 8, y: 3.5 * TILE_SIZE }, proc.greenhouse_garlic, 6);
    }
  }

  private buildWindows(): void {
    const state = this.opts.getState();
    const { procedural } = this.opts.assets;
    const windows = Object.values(state.house.windows);

    for (const win of windows) {
      const boardActor = new ex.Actor({
        name: `win-board-${win.id}`,
        pos: ex.vec(win.worldPos.x, win.worldPos.y),
        z: 11,
        collisionType: ex.CollisionType.PreventCollision
      });
      boardActor.graphics.use(procedural.window_board_intact);
      this.add(boardActor);

      const garlicActor = new ex.Actor({
        name: `win-garlic-${win.id}`,
        pos: ex.vec(win.worldPos.x, win.worldPos.y - 7),
        z: 12,
        collisionType: ex.CollisionType.PreventCollision
      });
      garlicActor.graphics.use(procedural.garlic_fresh);
      this.add(garlicActor);

      this.windowVisuals.push({
        id: win.id,
        boardActor,
        garlicActor,
        lastBoardTier: null,
        lastGarlicState: null
      });

      this.interactables.push({
        id: `window-${win.id}`,
        kind: 'window',
        windowId: win.id,
        pos: { ...win.worldPos },
        radius: 30,
        actor: boardActor
      });
    }
  }

  private registerInteractable(
    id: string,
    kind: InteractableKind,
    pos: Vec2,
    graphic: ex.Graphic,
    radius = INTERACT_REACH_PX,
    solid = false
  ): ex.Actor {
    const actor = this.addStaticProp(
      pos,
      graphic,
      9,
      solid ? { w: 12, h: 12 } : undefined
    );
    this.interactables.push({ id, kind, pos, radius, actor });
    return actor;
  }

  private buildInteractables(): void {
    const { assets } = this.opts;
    const proc = assets.procedural;
    const props = assets.props;

    // Front door + Back door + peephole
    this.interactables.push({
      id: 'front-door',
      kind: 'front_door',
      pos: { ...FRONT_DOOR_POS },
      radius: 24,
      actor: this.frontDoorActor
    });
    this.interactables.push({
      id: 'back-door',
      kind: 'back_door',
      pos: { ...BACK_DOOR_POS },
      radius: 24,
      actor: this.backDoorActor
    });
    this.interactables.push({
      id: 'peephole',
      kind: 'peephole',
      pos: { ...PEEPHOLE_POS },
      radius: 18,
      actor: this.mirrorActor
    });

    // Living Room
    this.turntableActor = this.registerInteractable(
      'turntable',
      'turntable',
      TURNTABLE_POS,
      proc.turntable_off,
      22,
      true
    );
    this.registerInteractable('whiskey-bar', 'whiskey_bar', WHISKEY_BAR_POS, proc.whiskey_bar, 22, true);

    // Bedroom / Workshop + Microscope
    this.registerInteractable('bed', 'bed', BED_POS, proc.bed_neville, 24, true);
    this.registerInteractable('workbench', 'workbench', WORKBENCH_POS, proc.lathe_workbench, 24, true);
    this.microscopeActor = this.registerInteractable(
      'microscope',
      'microscope',
      MICROSCOPE_POS,
      proc.microscope,
      22,
      true
    );
    this.microscopeActor.graphics.isVisible = false;

    // Kitchen / Bathroom
    this.registerInteractable('bathroom-meds', 'bathroom_meds', BATH_MEDS_POS, proc.bath_meds, 22, true);
    this.registerInteractable('sink', 'sink', SINK_POS, proc.sink_kitchen, 22, true);
    this.registerInteractable('stove', 'stove', STOVE_POS, proc.stove_kitchen, 22, true);

    const fridgeSprite =
      assets.interiorSheets.fridge.getSprite(1, 1) ?? proc.door_bar_locked;
    this.registerInteractable('freezer', 'freezer', FREEZER_POS, fridgeSprite, 22, true);

    // Garage + Parked Willys Jeep (32x48)
    this.interactables.push({
      id: 'garage-door',
      kind: 'garage_door',
      pos: { ...GARAGE_DOOR_POS },
      radius: 24,
      actor: this.garageDoorActor
    });
    this.generatorActor = this.registerInteractable(
      'generator',
      'generator',
      GENERATOR_POS,
      proc.generator_on,
      24,
      true
    );

    this.jeep = new JeepActor({
      pos: ex.vec(JEEP_PARK_POS.x, JEEP_PARK_POS.y),
      assets: this.opts.assets,
      getState: this.opts.getState,
      eventBus: this.opts.eventBus,
      getVampires: () => this.opts.getState().vampires,
      bounds: { width: MAP_WIDTH, height: MAP_HEIGHT },
      onExitJeep: (jeepPos, exitPos) => {
        this.opts.onJeepOccupiedChanged?.(false);
        this.jeepExitCooldownFrames = 2;
        const safePos = this.resolveSafeJeepExitPos(jeepPos, exitPos);
        this.player.pos.setTo(safePos.x, safePos.y);
        this.player.graphics.isVisible = true;
        this.player.body.collisionType = ex.CollisionType.Active;
        if (this.engine) {
          this.configureCamera(this.engine, this.player);
          this.lastCameraTarget = 'player';
        }
      }
    });
    this.add(this.jeep);

    this.interactables.push({
      id: 'jeep',
      kind: 'jeep',
      pos: { ...JEEP_PARK_POS },
      radius: 34,
      actor: this.jeep
    });

    // Porch milk/food bowl & Act 4/5 NPCs (Dog + Ruth)
    this.porchBowlActor = this.registerInteractable(
      'porch-bowl',
      'porch_bowl',
      PORCH_BOWL_POS,
      proc.milk_bowl,
      22,
      false
    );
    this.porchBowlActor.graphics.isVisible = false;

    this.dogActor = new DogActor({
      assets,
      streetAnchor: DOG_STREET_POS,
      houseAnchor: DOG_HOUSE_POS
    });
    this.add(this.dogActor);
    this.interactables.push({
      id: 'dog',
      kind: 'dog',
      pos: { ...DOG_STREET_POS },
      radius: 28,
      actor: this.dogActor
    });

    this.ruthActor = new RuthActor({
      assets,
      streetAnchor: RUTH_STREET_POS,
      houseAnchor: RUTH_HOUSE_POS
    });
    this.add(this.ruthActor);
    this.interactables.push({
      id: 'ruth',
      kind: 'ruth',
      pos: { ...RUTH_STREET_POS },
      radius: 28,
      actor: this.ruthActor
    });

    // Greenhouse
    this.registerInteractable(
      'greenhouse',
      'greenhouse',
      GREENHOUSE_POS,
      proc.greenhouse_garlic,
      26,
      false
    );

    // Scavenging Crates (West neighbor, East neighbor, Backyard)
    this.registerInteractable('crate-west', 'loot_crate', CRATE_WEST_POS, props.crate, 22, true);
    this.registerInteractable('crate-east', 'loot_crate', CRATE_EAST_POS, props.crate, 22, true);
    this.registerInteractable('crate-back', 'loot_crate', CRATE_BACK_POS, props.crate, 22, true);

    // Sidewalk corpse pile spot
    const corpseMarker = this.addStaticProp(SIDEWALK_CORPSE_POS, proc.corpse_bundle, 6);
    corpseMarker.graphics.isVisible = false;
    this.interactables.push({
      id: 'corpse-pile',
      kind: 'corpse_pile',
      pos: { ...SIDEWALK_CORPSE_POS },
      radius: 26,
      actor: corpseMarker
    });
  }

  private buildCorpseMarkers(): void {
    const { corpse_bundle } = this.opts.assets.procedural;
    const offsets: Vec2[] = [
      { x: -8, y: 2 },
      { x: 8, y: 0 },
      { x: 0, y: -6 },
      { x: -6, y: -8 },
      { x: 10, y: -7 }
    ];
    for (const off of offsets) {
      const actor = new ex.Actor({
        pos: ex.vec(SIDEWALK_CORPSE_POS.x + off.x, SIDEWALK_CORPSE_POS.y + off.y),
        z: 7,
        collisionType: ex.CollisionType.PreventCollision
      });
      actor.graphics.use(corpse_bundle);
      actor.graphics.isVisible = false;
      this.add(actor);
      this.corpseActors.push(actor);
    }
  }

  private buildPlayer(): void {
    const { assets } = this.opts;
    this.player = new PlayerActor({
      pos: ex.vec(PLAYER_SPAWN_POS.x, PLAYER_SPAWN_POS.y),
      spriteSheet: assets.characters.survivor_jake,
      getState: this.opts.getState,
      onInteract: () => {
        if (!this.jeep?.isOccupied() && this.jeepExitCooldownFrames <= 0) {
          this.handleInteractPress();
        }
      },
      onSecondaryInteract: () => {
        if (!this.jeep?.isOccupied()) {
          this.handleSecondaryInteractPress();
        }
      },
      onToggleDrag: () => {
        if (!this.jeep?.isOccupied()) {
          this.opts.onToggleDrag({ x: this.player.pos.x, y: this.player.pos.y });
        }
      },
      onAttack: (aimDir) => {
        if (!this.jeep?.isOccupied()) {
          this.opts.onAttack({ x: this.player.pos.x, y: this.player.pos.y }, aimDir);
        }
      },
      onSelectTool: this.opts.onSelectTool,
      onMoveStep: (dt, sprinting) => {
        if (!this.jeep?.isOccupied()) {
          this.opts.onMoveStep?.(dt, sprinting);
        }
      }
    });
    this.add(this.player);
  }

  private resolveSafeJeepExitPos(jeepPos: Vec2, preferred: Vec2): Vec2 {
    const isTileWalkable = (p: Vec2): boolean => {
      if (p.x < 12 || p.x > MAP_WIDTH - 12 || p.y < 12 || p.y > MAP_HEIGHT - 12) {
        return false;
      }
      const col = Math.floor(p.x / TILE_SIZE);
      const row = Math.floor(p.y / TILE_SIZE);
      const tile = this.structureMap?.getTile(col, row);
      return !tile?.solid;
    };

    if (isTileWalkable(preferred)) {
      return preferred;
    }

    const candidates: Vec2[] = [
      { x: jeepPos.x - 24, y: jeepPos.y },
      { x: jeepPos.x + 24, y: jeepPos.y },
      { x: jeepPos.x, y: jeepPos.y + 24 },
      { x: jeepPos.x, y: jeepPos.y - 24 }
    ];
    for (const c of candidates) {
      if (isTileWalkable(c)) return c;
    }
    return { ...PLAYER_SPAWN_POS };
  }

  private buildLightingOverlay(): void {
    this.lightingCanvas = new ex.Canvas({
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cache: true,
      smoothing: false,
      draw: (ctx) => this.drawLightingOverlay(ctx)
    });

    this.lightingActor = new ex.Actor({
      name: 'world-lighting',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0, 0),
      z: 90,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.lightingActor.graphics.use(this.lightingCanvas);
    this.add(this.lightingActor);

    const dustCanvas = new ex.Canvas({
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cache: true,
      smoothing: false,
      draw: (ctx) => {
        ctx.fillStyle = 'rgba(180, 134, 72, 0.12)';
        ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
        ctx.fillStyle = 'rgba(218, 174, 108, 0.24)';
        for (let i = 0; i < 180; i++) {
          const sx = (i * 53) % MAP_WIDTH;
          const sy = (i * 37) % MAP_HEIGHT;
          ctx.fillRect(sx, sy, 6 + (i % 7), 1);
        }
      }
    });

    this.dustOverlayActor = new ex.Actor({
      name: 'dust-storm-overlay',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0, 0),
      z: 92,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.dustOverlayActor.graphics.use(dustCanvas);
    this.dustOverlayActor.graphics.isVisible = false;
    this.add(this.dustOverlayActor);

    this.benSpeechCanvas = new ex.Canvas({
      width: 260,
      height: 52,
      cache: true,
      smoothing: true,
      draw: (ctx) => this.drawBenSpeech(ctx)
    });

    this.benSpeechActor = new ex.Actor({
      name: 'ben-speech-banner',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0.5, 1),
      scale: ex.vec(0.36, 0.36),
      z: 96,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.benSpeechActor.graphics.use(this.benSpeechCanvas);
    this.benSpeechActor.graphics.isVisible = false;
    this.add(this.benSpeechActor);
  }

  private drawBenSpeech(ctx: CanvasRenderingContext2D): void {
    const w = this.benSpeechCanvas.width;
    const h = this.benSpeechCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const text = this.lastBenTauntText.trim();
    if (!text) return;

    ctx.font = 'bold 11px monospace';
    const maxTextWidth = 232;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxTextWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length >= 2) break;
      }
    }
    if (current && lines.length < 2) {
      lines.push(current);
    }

    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }

    const lineHeight = 14;
    const pillW = Math.min(w - 4, Math.max(72, Math.ceil(widest) + 18));
    const pillH = lines.length * lineHeight + 12;
    const pillX = Math.round((w - pillW) / 2);
    const pillY = h - pillH - 2;

    ctx.fillStyle = 'rgba(14, 11, 10, 0.90)';
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.strokeStyle = 'rgba(222, 154, 62, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pillX + 0.75, pillY + 0.75, pillW - 1.5, pillH - 1.5);

    ctx.fillStyle = '#ffd978';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerX = w / 2;
    const startY = pillY + 6 + lineHeight / 2;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], centerX, startY + i * lineHeight);
    }
  }

  private drawLightingOverlay(ctx: CanvasRenderingContext2D): void {
    const state = this.opts.getState();
    const { phase, weather, timeOfDayMinutes, isDaylight } = state.time;

    ctx.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // 1. Ambient sky tint / darkness
    let ambientAlpha = 0;
    let ambientRgb = '8, 12, 26';

    if (phase === 'NIGHT') {
      ambientRgb = '8, 12, 28';
      ambientAlpha = 0.76;
    } else if (phase === 'DUSK') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 1020) / 80));
      ambientRgb = `${Math.round(110 - 94 * t)}, ${Math.round(52 - 38 * t)}, ${Math.round(42 - 14 * t)}`;
      ambientAlpha = 0.08 + 0.66 * t;
    } else if (phase === 'DAWN') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 330) / 60));
      ambientRgb = '86, 62, 74';
      ambientAlpha = 0.38 * (1 - t);
    } else if (weather === 'OVERCAST') {
      ambientRgb = '48, 60, 72';
      ambientAlpha = 0.22;
    } else if (weather === 'DUST_STORM') {
      ambientRgb = '136, 94, 48';
      ambientAlpha = 0.30;
    }

    if (ambientAlpha > 0.01) {
      ctx.fillStyle = `rgba(${ambientRgb}, ${ambientAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

      // Punch visibility cutouts
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';

      if (state.house.generatorRunning) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
        ctx.fillRect(
          NEVILLE_HOUSE_RECT.x + 8,
          NEVILLE_HOUSE_RECT.y + 8,
          NEVILLE_HOUSE_RECT.width - 16,
          NEVILLE_HOUSE_RECT.height - 16
        );
        ctx.fillRect(
          NEVILLE_GARAGE_RECT.x + 4,
          NEVILLE_GARAGE_RECT.y + 8,
          NEVILLE_GARAGE_RECT.width - 12,
          NEVILLE_GARAGE_RECT.height - 16
        );
      }

      // Personal close-range awareness / lantern halo around Neville (wider when driving Jeep)
      const px = this.player ? this.player.pos.x : PLAYER_SPAWN_POS.x;
      const py = this.player ? this.player.pos.y : PLAYER_SPAWN_POS.y;
      const haloRadius = this.jeep?.isOccupied() ? 74 : state.house.generatorRunning ? 48 : 58;
      const grad = ctx.createRadialGradient(px, py, 10, px, py, haloRadius);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 2. Warm indoor tungsten glow when generator is running at dusk/night
    if (state.house.generatorRunning && (phase === 'NIGHT' || phase === 'DUSK')) {
      ctx.fillStyle = 'rgba(255, 198, 110, 0.09)';
      ctx.fillRect(
        NEVILLE_HOUSE_RECT.x + 8,
        NEVILLE_HOUSE_RECT.y + 8,
        NEVILLE_HOUSE_RECT.width - 16,
        NEVILLE_HOUSE_RECT.height - 16
      );
      ctx.fillRect(
        NEVILLE_GARAGE_RECT.x + 4,
        NEVILLE_GARAGE_RECT.y + 8,
        NEVILLE_GARAGE_RECT.width - 12,
        NEVILLE_GARAGE_RECT.height - 16
      );
    }

    // 3. Dark sheltered interiors of neighbor houses & Ben's shelter during daylight (coma sanctuaries)
    if (isDaylight) {
      ctx.fillStyle = 'rgba(10, 10, 16, 0.45)';
      ctx.fillRect(
        WEST_NEIGHBOR_DARK_RECT.x + 8,
        WEST_NEIGHBOR_DARK_RECT.y + 8,
        WEST_NEIGHBOR_DARK_RECT.width - 16,
        WEST_NEIGHBOR_DARK_RECT.height - 16
      );
      ctx.fillRect(
        EAST_NEIGHBOR_DARK_RECT.x + 8,
        EAST_NEIGHBOR_DARK_RECT.y + 8,
        EAST_NEIGHBOR_DARK_RECT.width - 16,
        EAST_NEIGHBOR_DARK_RECT.height - 16
      );
      ctx.fillRect(
        BEN_SHELTER_DARK_RECT.x + 8,
        BEN_SHELTER_DARK_RECT.y + 8,
        BEN_SHELTER_DARK_RECT.width - 16,
        BEN_SHELTER_DARK_RECT.height - 16
      );
    }
  }

  private handleInteractPress(): void {
    const prompt = this.computeNearestPrompt();
    if (!prompt) return;

    if (prompt.kind === 'peephole') {
      this.lookingThroughPeephole = !this.lookingThroughPeephole;
      return;
    }

    if (prompt.kind === 'jeep' && this.jeep && !this.jeep.isOccupied()) {
      this.jeep.enterJeep();
      this.opts.onJeepOccupiedChanged?.(true);
      this.player.graphics.isVisible = false;
      this.player.body.collisionType = ex.CollisionType.PreventCollision;
      if (this.engine) {
        this.configureCamera(this.engine, this.jeep);
        this.lastCameraTarget = 'jeep';
      }
      return;
    }

    if (prompt.kind === 'microscope') {
      if (this.opts.onOpenMicroscope) {
        this.opts.onOpenMicroscope();
        return;
      }
    }

    if (prompt.kind === 'loot_crate') {
      this.lootedCrates.add(prompt.id);
      const node = this.interactables.find((n) => n.id === prompt.id);
      if (node) {
        node.actor.graphics.opacity = 0.45;
      }
    }

    this.opts.onInteract(prompt, {
      x: this.player.pos.x,
      y: this.player.pos.y
    });
  }

  private handleSecondaryInteractPress(): void {
    const prompt = this.computeNearestPrompt();
    if (!prompt) return;
    if (prompt.kind === 'window') {
      this.opts.onHangGarlic?.(prompt);
      return;
    }
    if (prompt.kind === 'jeep') {
      this.opts.onRefuelJeep?.();
    }
  }

  private computeNearestPrompt(): InteractablePrompt | null {
    const state = this.opts.getState();
    if (this.jeep?.isOccupied()) {
      return {
        id: 'jeep-driving',
        kind: 'jeep',
        keyHint: 'E',
        label: '[E] Descer · [Enter] Mapa de LA · [F] Faróis · [Espaço] Buzina'
      };
    }

    const px = this.player.pos.x;
    const py = this.player.pos.y;

    let bestNode: InteractableNode | null = null;
    let bestDistSq = Infinity;
    let frontDoorInRange: InteractableNode | null = null;

    for (const node of this.interactables) {
      if (node.kind === 'corpse_pile' && state.house.corpsesOnSidewalk <= 0) {
        continue;
      }
      if (node.kind === 'loot_crate' && this.lootedCrates.has(node.id)) {
        continue;
      }
      if (node.kind === 'microscope' && !state.phase2Hooks.research.microscopeOwned) {
        continue;
      }
      if (node.kind === 'dog' && !this.dogActor.graphics.isVisible) {
        continue;
      }
      if (node.kind === 'ruth' && !this.ruthActor.graphics.isVisible) {
        continue;
      }
      if (node.kind === 'porch_bowl' && state.phase2Hooks.dog.state !== 'WARY') {
        continue;
      }
      // Keep dynamic actor node positions synced for proximity check
      if (node.kind === 'dog') {
        node.pos.x = this.dogActor.pos.x;
        node.pos.y = this.dogActor.pos.y;
      } else if (node.kind === 'ruth') {
        node.pos.x = this.ruthActor.pos.x;
        node.pos.y = this.ruthActor.pos.y;
      } else if (node.kind === 'jeep' && this.jeep) {
        node.pos.x = this.jeep.pos.x;
        node.pos.y = this.jeep.pos.y;
      }

      const dx = node.pos.x - px;
      const dy = node.pos.y - py;
      const dSq = dx * dx + dy * dy;
      if (dSq <= node.radius * node.radius) {
        if (node.kind === 'front_door') {
          frontDoorInRange = node;
        }
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestNode = node;
        }
      }
    }

    if (frontDoorInRange && bestNode?.kind === 'peephole') {
      bestNode = frontDoorInRange;
    }

    if (!bestNode) return null;
    return this.formatPromptForNode(bestNode, state);
  }

  private formatPromptForNode(
    node: InteractableNode,
    state: GameState
  ): InteractablePrompt {
    switch (node.kind) {
      case 'front_door':
        return {
          id: node.id,
          kind: 'front_door',
          keyHint: 'E',
          label: state.house.doorBarred
            ? '[E] Abrir Barra'
            : '[E] Trancar Barra'
        };
      case 'back_door':
        return {
          id: node.id,
          kind: 'back_door',
          keyHint: 'E',
          label: state.house.backDoorBarred
            ? '[E] Abrir Porta Fundos'
            : '[E] Trancar Porta Fundos'
        };
      case 'peephole':
        return {
          id: node.id,
          kind: 'peephole',
          keyHint: 'E',
          label: this.lookingThroughPeephole
            ? '[E] Sair do Vigia'
            : '[E] Espiar Rua'
        };
      case 'window': {
        const winId = node.windowId!;
        const win = state.house.windows[winId];
        const garlicTxt =
          win.garlicFreshnessDays > 0
            ? `Alho ${win.garlicFreshnessDays}d`
            : 'Sem alho';
        return {
          id: node.id,
          kind: 'window',
          windowId: winId,
          keyHint: 'E',
          secondaryHint: 'G',
          label: `[E] Tapume ${Math.round(win.woodHealth)}% · [G] Alho (${garlicTxt})`
        };
      }
      case 'turntable':
        return {
          id: node.id,
          kind: 'turntable',
          keyHint: 'E',
          label: state.house.turntablePlaying
            ? '[E] Desligar Vitrola'
            : '[E] Tocar Vitrola'
        };
      case 'whiskey_bar':
        return {
          id: node.id,
          kind: 'whiskey_bar',
          keyHint: 'E',
          label: `[E] Uísque (${state.inventory.whiskey})`
        };
      case 'sink':
        return {
          id: node.id,
          kind: 'sink',
          keyHint: 'E',
          label: state.inventory.garlic_bulb >= 2 ? '[E] Cortar Alho' : '[E] Beber Água'
        };
      case 'stove':
        return {
          id: node.id,
          kind: 'stove',
          keyHint: 'E',
          label: `[E] Cozinhar (${state.inventory.frozen_steak})`
        };
      case 'freezer':
        return {
          id: node.id,
          kind: 'freezer',
          keyHint: 'E',
          label: state.house.frozenFoodSpoiled
            ? '[E] Freezer (Estragado)'
            : `[E] Freezer (${state.inventory.frozen_steak})`
        };
      case 'bed':
        return {
          id: node.id,
          kind: 'bed',
          keyHint: 'E',
          label: '[E] Dormir'
        };
      case 'workbench':
        return {
          id: node.id,
          kind: 'workbench',
          keyHint: 'E',
          label: '[E] Bancada'
        };
      case 'microscope':
        return {
          id: node.id,
          kind: 'microscope',
          keyHint: 'E',
          label: '[E] Microscópio'
        };
      case 'bathroom_meds':
        return {
          id: node.id,
          kind: 'bathroom_meds',
          keyHint: 'E',
          label: `[E] Bandagem (${state.inventory.bandage})`
        };
      case 'garage_door':
        return {
          id: node.id,
          kind: 'garage_door',
          keyHint: 'E',
          label: state.house.garageDoorClosed
            ? '[E] Abrir Garagem'
            : '[E] Fechar Garagem'
        };
      case 'generator':
        return {
          id: node.id,
          kind: 'generator',
          keyHint: 'E',
          label: `[E] Gerador (${Math.round(state.house.generatorFuel)}%)`
        };
      case 'jeep': {
        const canRefuel = state.inventory.gasoline_can > 0 && state.phase2Hooks.jeep.fuel < 99;
        return {
          id: node.id,
          kind: 'jeep',
          keyHint: 'E',
          secondaryHint: canRefuel ? 'G' : undefined,
          label: canRefuel
            ? `[E] Entrar no Jipe · [Enter] Mapa de LA · [G] Abastecer (${Math.round(state.phase2Hooks.jeep.fuel)}%)`
            : `[E] Entrar no Jipe · [Enter] Mapa de LA (${Math.round(state.phase2Hooks.jeep.fuel)}%)`
        };
      }
      case 'greenhouse':
        return {
          id: node.id,
          kind: 'greenhouse',
          keyHint: 'E',
          label: `[E] Estufa (${state.house.garlicPlantsReady})`
        };
      case 'loot_crate':
        return {
          id: node.id,
          kind: 'loot_crate',
          keyHint: 'E',
          label: '[E] Vasculhar'
        };
      case 'corpse_pile':
        return {
          id: node.id,
          kind: 'corpse_pile',
          keyHint: 'E',
          label: `[E] Corpos (${state.house.corpsesOnSidewalk})`
        };
      case 'porch_bowl':
        return {
          id: node.id,
          kind: 'porch_bowl',
          keyHint: 'E',
          label: '[E] Tigela do Cão'
        };
      case 'dog':
        return {
          id: node.id,
          kind: 'dog',
          keyHint: 'E',
          label: state.phase2Hooks.dog.state === 'WARY' ? '[E] Acalmar Cão' : '[E] Cão'
        };
      case 'ruth':
        return {
          id: node.id,
          kind: 'ruth',
          keyHint: 'E',
          label: '[E] Falar com Ruth'
        };
      case 'gas_pump':
      case 'fire_pit':
      case 'crypt':
      case 'bookshelf':
      case 'scavenge_exit':
        return {
          id: node.id,
          kind: node.kind,
          keyHint: 'E',
          label: '[E] Interagir'
        };
    }
  }

  private syncDoorBlocker(
    current: ex.Actor | null,
    blocked: boolean,
    name: string,
    pos: Vec2
  ): ex.Actor | null {
    if (blocked) {
      if (!current || current.isKilled()) {
        const blocker = new ex.Actor({
          name,
          pos: ex.vec(pos.x, pos.y),
          collider: ex.Shape.Box(16, 16),
          collisionType: ex.CollisionType.Fixed
        });
        this.add(blocker);
        return blocker;
      }
      return current;
    }
    if (current && !current.isKilled()) {
      current.kill();
    }
    return null;
  }

  private syncHouseVisuals(state: GameState): void {
    const proc = this.opts.assets.procedural;
    const props = this.opts.assets.props;

    if (state.house.doorBarred !== this.lastDoorBarred) {
      this.lastDoorBarred = state.house.doorBarred;
      this.frontDoorBlocker = this.syncDoorBlocker(
        this.frontDoorBlocker,
        state.house.doorBarred,
        'front-door-blocker',
        FRONT_DOOR_POS
      );
      this.frontDoorActor.graphics.use(
        state.house.doorBarred ? proc.door_bar_locked : proc.door_bar_unlocked
      );
    }

    if (state.house.backDoorBarred !== this.lastBackDoorBarred) {
      this.lastBackDoorBarred = state.house.backDoorBarred;
      this.backDoorBlocker = this.syncDoorBlocker(
        this.backDoorBlocker,
        state.house.backDoorBarred,
        'back-door-blocker',
        BACK_DOOR_POS
      );
      this.backDoorActor.graphics.use(
        state.house.backDoorBarred ? proc.door_bar_locked : proc.door_bar_unlocked
      );
    }

    const hasMicroscope = state.phase2Hooks.research.microscopeOwned;
    if (hasMicroscope !== this.lastMicroscopeVisible) {
      this.lastMicroscopeVisible = hasMicroscope;
      this.microscopeActor.graphics.isVisible = hasMicroscope;
    }

    const showBowl =
      state.phase2Hooks.dog.state === 'WARY' ||
      state.phase2Hooks.dog.foodOnPorch ||
      state.phase2Hooks.dog.milkOnPorch;
    if (showBowl !== this.lastPorchBowlVisible) {
      this.lastPorchBowlVisible = showBowl;
      this.porchBowlActor.graphics.isVisible = showBowl;
    }

    if (state.house.mirrorIntact !== this.lastMirrorIntact) {
      this.lastMirrorIntact = state.house.mirrorIntact;
      this.mirrorActor.graphics.use(
        state.house.mirrorIntact ? proc.mirror_intact : proc.mirror_broken
      );
    }

    if (state.house.garageDoorClosed !== this.lastGarageClosed) {
      this.lastGarageClosed = state.house.garageDoorClosed;
      this.garageDoorBlocker = this.syncDoorBlocker(
        this.garageDoorBlocker,
        state.house.garageDoorClosed,
        'garage-door-blocker',
        GARAGE_DOOR_POS
      );
      this.garageDoorActor.graphics.opacity = state.house.garageDoorClosed ? 1 : 0.35;
    }

    if (state.house.generatorRunning !== this.lastGeneratorRunning) {
      this.lastGeneratorRunning = state.house.generatorRunning;
      this.generatorActor.graphics.use(
        state.house.generatorRunning ? proc.generator_on : proc.generator_off
      );
    }

    const turntableOn = state.house.generatorRunning && state.house.turntablePlaying;
    if (turntableOn !== this.lastTurntablePlaying) {
      this.lastTurntablePlaying = turntableOn;
      this.turntableActor.graphics.use(
        turntableOn ? proc.turntable_on : proc.turntable_off
      );
    }

    // Windows board health + garlic freshness
    for (const wv of this.windowVisuals) {
      const win = state.house.windows[wv.id];
      const boardTier: 'intact' | 'cracked' | 'broken' =
        win.breached || win.woodHealth <= 0
          ? 'broken'
          : win.woodHealth < 55
            ? 'cracked'
            : 'intact';
      if (boardTier !== wv.lastBoardTier) {
        wv.lastBoardTier = boardTier;
        wv.boardActor.graphics.use(
          boardTier === 'intact'
            ? proc.window_board_intact
            : boardTier === 'cracked'
              ? proc.window_board_cracked
              : proc.window_board_broken
        );
      }

      const garlicState: 'fresh' | 'stale' | 'none' =
        win.garlicFreshnessDays <= 0
          ? 'none'
          : win.garlicFreshnessDays === 1
            ? 'stale'
            : 'fresh';
      if (garlicState !== wv.lastGarlicState) {
        wv.lastGarlicState = garlicState;
        if (garlicState === 'none') {
          wv.garlicActor.graphics.isVisible = false;
        } else {
          wv.garlicActor.graphics.isVisible = true;
          wv.garlicActor.graphics.use(
            garlicState === 'fresh' ? proc.garlic_fresh : proc.garlic_stale
          );
        }
      }
    }

    // Streetlamps
    const lampsShouldBeOn =
      !state.time.isDaylight && state.house.generatorRunning;
    for (const lamp of this.lampActors) {
      if (lamp.isOn !== lampsShouldBeOn) {
        lamp.isOn = lampsShouldBeOn;
        lamp.actor.graphics.use(
          lampsShouldBeOn ? props.street_lamp_on : props.street_lamp_off
        );
      }
    }

    // Sidewalk corpses
    if (state.house.corpsesOnSidewalk !== this.lastCorpseCount) {
      this.lastCorpseCount = state.house.corpsesOnSidewalk;
      for (let i = 0; i < this.corpseActors.length; i++) {
        this.corpseActors[i].graphics.isVisible = i < state.house.corpsesOnSidewalk;
      }
    }
  }

  private syncVampires(elapsedMs: number): void {
    const state = this.opts.getState();
    const seen = new Set<string>();

    for (const entity of state.vampires) {
      seen.add(entity.id);
      let actor = this.vampireActors.get(entity.id);
      if (!actor) {
        actor = new VampireActor(entity, this.opts.assets);
        this.vampireActors.set(entity.id, actor);
        this.add(actor);
      }
      actor.syncFromState(entity, elapsedMs);
    }

    for (const [id, actor] of this.vampireActors.entries()) {
      if (!seen.has(id)) {
        actor.kill();
        this.vampireActors.delete(id);
      }
    }
  }

  private syncLighting(state: GameState, dtSeconds: number): void {
    const { phase, weather, timeOfDayMinutes, isDaylight } = state.time;
    const minuteBucket = Math.floor(timeOfDayMinutes);
    const pxBucket = `${Math.round(this.player.pos.x / 2)},${Math.round(this.player.pos.y / 2)}`;
    const hasAmbientDarkness =
      phase === 'NIGHT' ||
      phase === 'DUSK' ||
      phase === 'DAWN' ||
      weather === 'OVERCAST' ||
      weather === 'DUST_STORM';

    if (
      phase !== this.lastLightPhase ||
      weather !== this.lastLightWeather ||
      state.house.generatorRunning !== this.lastLightGen ||
      isDaylight !== this.lastLightDaylight ||
      minuteBucket !== this.lastLightMinuteBucket ||
      (hasAmbientDarkness && pxBucket !== this.lastLightPlayerCell)
    ) {
      this.lastLightPhase = phase;
      this.lastLightWeather = weather;
      this.lastLightGen = state.house.generatorRunning;
      this.lastLightDaylight = isDaylight;
      this.lastLightMinuteBucket = minuteBucket;
      this.lastLightPlayerCell = pxBucket;
      this.lightingCanvas.flagDirty();
    }

    if (weather === 'DUST_STORM') {
      this.dustOverlayActor.graphics.isVisible = true;
      this.dustOffsetX = (this.dustOffsetX + dtSeconds * 48) % 32;
      this.dustOffsetY = (this.dustOffsetY + dtSeconds * 16) % 16;
      this.dustOverlayActor.pos.setTo(-this.dustOffsetX, -this.dustOffsetY);
    } else {
      this.dustOverlayActor.graphics.isVisible = false;
    }
  }

  private checkDragPromptFallback(state: GameState, currentPrompt: InteractablePrompt | null): InteractablePrompt | null {
    if (this.jeep?.isOccupied()) {
      return currentPrompt;
    }
    if (state.survival.draggingVampireId) {
      return {
        id: 'dragging-vampire',
        kind: 'corpse_pile',
        keyHint: 'F',
        label: '[F] Soltar'
      };
    }

    // Check if near any COMA_DAY vampire to show [F] drag / [Espaço] stake hint
    const px = this.player.pos.x;
    const py = this.player.pos.y;
    for (const v of state.vampires) {
      if (v.state === 'COMA_DAY') {
        const dSq = (v.pos.x - px) ** 2 + (v.pos.y - py) ** 2;
        if (dSq <= 26 * 26) {
          return {
            id: `coma-${v.id}`,
            kind: currentPrompt?.kind ?? 'corpse_pile',
            keyHint: 'F',
            label: '[F] Arrastar · [Espaço] Estaca'
          };
        }
      }
    }

    return currentPrompt;
  }

  private syncCameraEffects(state: GameState, dtSeconds: number): void {
    // Combine hurt shake + hangover screen tremor safely on camera.pos offset without fighting elasticToActor
    let offsetX = 0;
    let offsetY = 0;

    if (this.hurtShakeTimer > 0) {
      this.hurtShakeTimer = Math.max(0, this.hurtShakeTimer - dtSeconds);
      const intensity = (this.hurtShakeTimer / 0.2) * 3.2;
      offsetX += Math.sin(this.hurtShakeTimer * 185) * intensity;
      offsetY += Math.cos(this.hurtShakeTimer * 210) * intensity;
    }

    if (state.started && state.survival.alive && state.survival.hangoverActive && !state.paused) {
      this.hangoverTremorPhase += dtSeconds * 22;
      offsetX += Math.sin(this.hangoverTremorPhase) * 0.8;
      offsetY += Math.cos(this.hangoverTremorPhase * 1.37) * 0.6;
    }

    if (offsetX !== 0 || offsetY !== 0) {
      this.camera.pos.setTo(this.camera.pos.x + offsetX, this.camera.pos.y + offsetY);
    }
  }

  override onPreUpdate(engine: ex.Engine, elapsedMs: number): void {
    const dtSeconds = Math.min(0.1, elapsedMs / 1000);
    const state = this.opts.getState();

    if (this.jeepExitCooldownFrames > 0) {
      this.jeepExitCooldownFrames -= 1;
    }

    // Handle fresh restart detection if GameState was replaced externally
    if (this.lastStartedDayCheck && !state.started) {
      this.resetSceneState();
    }
    this.lastStartedDayCheck = state.started;

    // Open WorldMap with [Enter] while driving the Jeep or standing beside it
    if (state.started && !state.paused && state.survival.alive) {
      if (this.jeep?.isOccupied()) {
        this.player.pos.setTo(this.jeep.pos.x, this.jeep.pos.y);
        if (engine.input.keyboard.wasPressed(ex.Keys.Enter)) {
          this.opts.onOpenWorldMap?.();
          return;
        }
      } else if (
        this.jeepExitCooldownFrames <= 0 &&
        engine.input.keyboard.wasPressed(ex.Keys.Enter) &&
        this.computeNearestPrompt()?.kind === 'jeep'
      ) {
        this.opts.onOpenWorldMap?.();
        return;
      }
    }

    const playerPos: Vec2 = this.jeep?.isOccupied()
      ? { x: this.jeep.pos.x, y: this.jeep.pos.y }
      : { x: this.player.pos.x, y: this.player.pos.y };

    // Indoor detection
    const indoors =
      !this.jeep?.isOccupied() &&
      (pointInRect(playerPos.x, playerPos.y, NEVILLE_HOUSE_RECT) ||
        pointInRect(playerPos.x, playerPos.y, NEVILLE_GARAGE_RECT));
    if (indoors !== this.lastIndoors) {
      this.lastIndoors = indoors;
      if (this.opts.onPlayerIndoorsChanged) {
        this.opts.onPlayerIndoorsChanged(indoors);
      } else {
        state.survival.isIndoors = indoors;
      }
    }

    // Cancel peephole gaze if player walks away
    if (this.lookingThroughPeephole) {
      const distSq =
        (playerPos.x - PEEPHOLE_POS.x) ** 2 + (playerPos.y - PEEPHOLE_POS.y) ** 2;
      if (distSq > 22 * 22 || !state.started || !state.survival.alive || this.jeep?.isOccupied()) {
        this.lookingThroughPeephole = false;
      }
    }
    this.opts.onPeepholeTick?.(dtSeconds, this.lookingThroughPeephole);

    // Advance pure simulation callbacks
    if (state.started && !state.paused && state.survival.alive) {
      this.opts.onTickSimulation(
        dtSeconds,
        playerPos,
        this.jeep?.isOccupied() ? { inJeepSpeed: this.jeep.getCurrentSpeed() } : undefined
      );
    }

    // Keep camera following active target (Jeep vs Player)
    if (this.jeep?.isOccupied() && this.lastCameraTarget !== 'jeep') {
      this.configureCamera(engine, this.jeep);
      this.lastCameraTarget = 'jeep';
    } else if (!this.jeep?.isOccupied() && this.lastCameraTarget !== 'player') {
      this.configureCamera(engine, this.player);
      this.lastCameraTarget = 'player';
    }

    // Sync world visuals, NPCs & vampire actors
    this.syncHouseVisuals(state);
    this.dogActor.syncFromState(state.phase2Hooks.dog, state.time.isDaylight, elapsedMs);
    this.ruthActor.syncFromState(state.phase2Hooks.ruth, state.time.isDaylight, elapsedMs);
    this.syncVampires(elapsedMs);
    this.syncLighting(state, dtSeconds);
    this.syncCameraEffects(state, dtSeconds);

    // Subtle generator vibration while running
    if (state.house.generatorRunning && state.started) {
      this.generatorJitterPhase += dtSeconds * 42;
      this.generatorActor.pos.setTo(
        GENERATOR_POS.x + Math.sin(this.generatorJitterPhase) * 0.55,
        GENERATOR_POS.y + Math.cos(this.generatorJitterPhase * 1.3) * 0.35
      );
    } else {
      this.generatorActor.pos.setTo(GENERATOR_POS.x, GENERATOR_POS.y);
    }

    // Sync Ben Cortman floating speech bubble above night darkness
    const benActor = this.vampireActors.get('vamp-ben-cortman');
    const benTaunt = benActor?.getVisibleTaunt() ?? null;
    if (benActor && benTaunt) {
      if (benTaunt !== this.lastBenTauntText) {
        this.lastBenTauntText = benTaunt;
        this.benSpeechCanvas.flagDirty();
      }
      const clampedX = Math.max(56, Math.min(MAP_WIDTH - 56, benActor.pos.x));
      const clampedY = Math.max(24, Math.min(MAP_HEIGHT - 12, benActor.pos.y - 12));
      this.benSpeechActor.pos.setTo(clampedX, clampedY);
      this.benSpeechActor.graphics.isVisible = true;
    } else {
      this.benSpeechActor.graphics.isVisible = false;
    }

    // Contextual HUD prompt updates (only emitted on change)
    const nearest = this.computeNearestPrompt();
    const effectivePrompt = this.checkDragPromptFallback(state, nearest);
    const sig = effectivePrompt
      ? `${effectivePrompt.id}:${effectivePrompt.label}`
      : 'none';
    if (sig !== this.lastPromptSignature) {
      this.lastPromptSignature = sig;
      this.activePromptId = effectivePrompt?.id ?? null;
      this.opts.eventBus.emit('ui:promptChanged', { prompt: effectivePrompt });
    }
    void this.activePromptId;
  }
}
