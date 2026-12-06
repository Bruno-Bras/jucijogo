import * as ex from 'excalibur';
import { PlayerActor } from '../actors/PlayerActor';
import { VampireActor } from '../actors/VampireActor';
import type { LoadedGameAssets } from '../assets/assetLoader';
import {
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
  onTickSimulation: (dtSeconds: number, playerPos: Vec2) => void;
  onInteract: (prompt: InteractablePrompt, playerPos: Vec2) => void;
  onToggleDrag: (playerPos: Vec2) => void;
  onAttack: (playerPos: Vec2, aimDir: Vec2) => void;
  onSelectTool: (tool: EquippedTool) => void;
  onMoveStep?: (dtSeconds: number, sprinting: boolean) => void;
  onPlayerIndoorsChanged?: (isIndoors: boolean) => void;
  onPeepholeTick?: (dtSeconds: number, isLooking: boolean) => void;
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
const PEEPHOLE_POS: Vec2 = { x: 22.6 * TILE_SIZE, y: 14.7 * TILE_SIZE };
const TURNTABLE_POS: Vec2 = { x: 17.5 * TILE_SIZE, y: 12.2 * TILE_SIZE };
const WHISKEY_BAR_POS: Vec2 = { x: 25.0 * TILE_SIZE, y: 12.2 * TILE_SIZE };
const BED_POS: Vec2 = { x: 16.8 * TILE_SIZE, y: 7.7 * TILE_SIZE };
const WORKBENCH_POS: Vec2 = { x: 20.5 * TILE_SIZE, y: 7.7 * TILE_SIZE };
const BATH_MEDS_POS: Vec2 = { x: 23.5 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const SINK_POS: Vec2 = { x: 24.8 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const STOVE_POS: Vec2 = { x: 26.0 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const FREEZER_POS: Vec2 = { x: 27.2 * TILE_SIZE, y: 7.5 * TILE_SIZE };
const GREENHOUSE_POS: Vec2 = { x: 21.5 * TILE_SIZE, y: 3.8 * TILE_SIZE };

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

class TracerStreakActor extends ex.Actor {
  private life = 0;
  private readonly maxLife = 0.11;
  private readonly rectGraphic: ex.Rectangle;
  public inUse = false;

  constructor() {
    super({
      name: 'pistol-tracer',
      pos: ex.vec(0, 0),
      rotation: 0,
      z: 36,
      collisionType: ex.CollisionType.PreventCollision
    });

    this.rectGraphic = new ex.Rectangle({
      width: 16,
      height: 1.5,
      color: ex.Color.fromRGB(255, 215, 110)
    });
    this.graphics.use(this.rectGraphic);
    this.graphics.isVisible = false;
  }

  public activate(from: Vec2, to: Vec2, hit: boolean): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(8, Math.hypot(dx, dy));
    this.pos.setTo((from.x + to.x) * 0.5, (from.y + to.y) * 0.5);
    this.rotation = Math.atan2(dy, dx);
    this.rectGraphic.width = length;
    this.rectGraphic.color = hit
      ? ex.Color.fromRGB(255, 215, 110)
      : ex.Color.fromRGB(245, 240, 210);
    this.rectGraphic.opacity = 1;
    this.life = this.maxLife;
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
    this.rectGraphic.opacity = Math.max(0, this.life / this.maxLife);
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
  private readonly tracerPool: TracerStreakActor[] = [];
  private rockPoolCursor = 0;
  private tracerPoolCursor = 0;

  private player!: PlayerActor;
  private frontDoorActor!: ex.Actor;
  private mirrorActor!: ex.Actor;
  private garageDoorActor!: ex.Actor;
  private generatorActor!: ex.Actor;
  private turntableActor!: ex.Actor;

  private lightingActor!: ex.Actor;
  private lightingCanvas!: ex.Canvas;
  private dustOverlayActor!: ex.Actor;
  private dustOffsetX = 0;
  private dustOffsetY = 0;

  private lastDoorBarred: boolean | null = null;
  private lastMirrorIntact: boolean | null = null;
  private lastGarageClosed: boolean | null = null;
  private lastGeneratorRunning: boolean | null = null;
  private lastTurntablePlaying: boolean | null = null;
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

    this.configureCamera(engine);
  }

  private buildEffectPools(): void {
    for (let i = 0; i < 12; i++) {
      const rock = new RockProjectileActor(this.opts.assets.procedural.rock_projectile);
      this.rockPool.push(rock);
      this.add(rock);
    }
    for (let i = 0; i < 8; i++) {
      const tracer = new TracerStreakActor();
      this.tracerPool.push(tracer);
      this.add(tracer);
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

  override onActivate(): void {
    this.clearSubscriptions();

    const { eventBus } = this.opts;

    this.unsubscribers.push(
      eventBus.on('vampire:rockThrown', ({ from, to }) => {
        this.spawnRockProjectile(from, to);
      }),
      eventBus.on('combat:pistolFired', ({ from, to, hit }) => {
        this.spawnTracerStreak(from, to, hit);
      }),
      eventBus.on('combat:playerHurt', () => {
        this.player?.flashHurt();
        this.camera.shake(3, 3, 180);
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
    this.player.pos.setTo(PLAYER_SPAWN_POS.x, PLAYER_SPAWN_POS.y);
    this.player.vel.setTo(0, 0);
    for (const rock of this.rockPool) {
      rock.deactivate();
    }
    for (const tracer of this.tracerPool) {
      tracer.deactivate();
    }
    for (const node of this.interactables) {
      if (node.kind === 'loot_crate') {
        node.actor.graphics.opacity = 1;
      }
    }
    this.lightingCanvas.flagDirty();
  }

  private configureCamera(engine: ex.Engine): void {
    this.camera.clearAllStrategies();
    const minZoomForBounds = Math.max(
      engine.drawWidth / MAP_WIDTH,
      engine.drawHeight / MAP_HEIGHT
    );
    this.camera.zoom = Math.max(2.6, minZoomForBounds + 0.15);
    this.camera.strategy.elasticToActor(this.player, 0.18, 0.3);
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

        // 3. Neville's Garage floor (cols 29..33, rows 8..15)
        if (c >= 29 && c <= 33 && r >= 8 && r <= 15) {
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

    // Front Door (toggles solid when barred)
    this.frontDoorActor = new ex.Actor({
      name: 'front-door-collider',
      pos: ex.vec(FRONT_DOOR_POS.x, FRONT_DOOR_POS.y),
      z: 10,
      collider: ex.Shape.Box(16, 14),
      collisionType: ex.CollisionType.PreventCollision
    });
    this.frontDoorActor.graphics.use(proc.door_bar_unlocked);
    this.add(this.frontDoorActor);

    // Mirror next to front door (Ch. 1 detail)
    this.mirrorActor = this.addStaticProp(
      { x: FRONT_DOOR_POS.x - 16, y: FRONT_DOOR_POS.y - 4 },
      proc.mirror_intact,
      11
    );

    // Peephole indicator on door-side wall
    this.addStaticProp(PEEPHOLE_POS, proc.peephole_eye, 11);

    // Garage Door (toggles solid when closed)
    this.garageDoorActor = new ex.Actor({
      name: 'garage-door-collider',
      pos: ex.vec(GARAGE_DOOR_POS.x, GARAGE_DOOR_POS.y),
      z: 10,
      collider: ex.Shape.Box(16, 14),
      collisionType: ex.CollisionType.Fixed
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
    this.addStaticProp({ x: 30 * TILE_SIZE, y: 17.5 * TILE_SIZE }, ext.trash_bin, 9);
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

    // Front door + peephole
    this.interactables.push({
      id: 'front-door',
      kind: 'front_door',
      pos: { ...FRONT_DOOR_POS },
      radius: 24,
      actor: this.frontDoorActor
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

    // Bedroom / Workshop
    this.registerInteractable('bed', 'bed', BED_POS, proc.bed_neville, 24, true);
    this.registerInteractable('workbench', 'workbench', WORKBENCH_POS, proc.lathe_workbench, 24, true);

    // Kitchen / Bathroom
    this.registerInteractable('bathroom-meds', 'bathroom_meds', BATH_MEDS_POS, proc.bath_meds, 22, true);
    this.registerInteractable('sink', 'sink', SINK_POS, proc.sink_kitchen, 22, true);
    this.registerInteractable('stove', 'stove', STOVE_POS, proc.stove_kitchen, 22, true);

    const fridgeSprite =
      assets.interiorSheets.fridge.getSprite(1, 1) ?? proc.door_bar_locked;
    this.registerInteractable('freezer', 'freezer', FREEZER_POS, fridgeSprite, 22, true);

    // Garage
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
      onInteract: () => this.handleInteractPress(),
      onToggleDrag: () => {
        this.opts.onToggleDrag({ x: this.player.pos.x, y: this.player.pos.y });
      },
      onAttack: (aimDir) => {
        this.opts.onAttack({ x: this.player.pos.x, y: this.player.pos.y }, aimDir);
      },
      onSelectTool: this.opts.onSelectTool,
      onMoveStep: this.opts.onMoveStep
    });
    this.add(this.player);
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
      ambientAlpha = 0.78;
    } else if (phase === 'DUSK') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 1020) / 80));
      ambientRgb = `${Math.round(96 - 78 * t)}, ${Math.round(46 - 30 * t)}, ${Math.round(38 - 10 * t)}`;
      ambientAlpha = 0.36 + 0.36 * t;
    } else if (phase === 'DAWN') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 330) / 60));
      ambientRgb = '86, 62, 74';
      ambientAlpha = 0.34 * (1 - t);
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

      // Personal close-range awareness / flashlight halo around Neville
      const px = this.player ? this.player.pos.x : PLAYER_SPAWN_POS.x;
      const py = this.player ? this.player.pos.y : PLAYER_SPAWN_POS.y;
      const haloRadius = state.house.generatorRunning ? 42 : 52;
      const grad = ctx.createRadialGradient(px, py, 8, px, py, haloRadius);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.90)');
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

    // 3. Dark sheltered interiors of neighbor houses during daylight (coma sanctuaries)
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
    }
  }

  private handleInteractPress(): void {
    const prompt = this.computeNearestPrompt();
    if (!prompt) return;

    if (prompt.kind === 'peephole') {
      this.lookingThroughPeephole = !this.lookingThroughPeephole;
      return;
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

  private computeNearestPrompt(): InteractablePrompt | null {
    const state = this.opts.getState();
    const px = this.player.pos.x;
    const py = this.player.pos.y;

    let bestNode: InteractableNode | null = null;
    let bestDistSq = Infinity;

    for (const node of this.interactables) {
      if (node.kind === 'corpse_pile' && state.house.corpsesOnSidewalk <= 0) {
        continue;
      }
      if (node.kind === 'loot_crate' && this.lootedCrates.has(node.id)) {
        continue;
      }
      const dx = node.pos.x - px;
      const dy = node.pos.y - py;
      const dSq = dx * dx + dy * dy;
      if (dSq <= node.radius * node.radius && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNode = node;
      }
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
            ? '[E] Abrir Barra de Ferro'
            : '[E] Trancar Barra de Ferro'
        };
      case 'peephole':
        return {
          id: node.id,
          kind: 'peephole',
          keyHint: 'E',
          label: this.lookingThroughPeephole
            ? '[E] Afastar-se do Buraco de Vigia'
            : '[E] Espiar Rua pelo Buraco de Vigia'
        };
      case 'window': {
        const winId = node.windowId!;
        const win = state.house.windows[winId];
        const garlicTxt =
          win.garlicFreshnessDays > 0
            ? `Alho: ${win.garlicFreshnessDays}d`
            : 'Sem alho!';
        return {
          id: node.id,
          kind: 'window',
          windowId: winId,
          keyHint: 'E',
          label: `[E] ${win.label} (Tapume ${Math.round(win.woodHealth)}% | ${garlicTxt})`
        };
      }
      case 'turntable':
        return {
          id: node.id,
          kind: 'turntable',
          keyHint: 'E',
          label: state.house.turntablePlaying
            ? '[E] Desligar Vitrola'
            : '[E] Tocar Música Clássica na Vitrola'
        };
      case 'whiskey_bar':
        return {
          id: node.id,
          kind: 'whiskey_bar',
          keyHint: 'E',
          label: `[E] Servir Uísque (${state.inventory.whiskey} rest.)`
        };
      case 'sink':
        return {
          id: node.id,
          kind: 'sink',
          keyHint: 'E',
          label: '[E] Pia: Beber Água / Cortar Alho'
        };
      case 'stove':
        return {
          id: node.id,
          kind: 'stove',
          keyHint: 'E',
          label: `[E] Fogão: Cozinhar Costeleta (${state.inventory.frozen_steak})`
        };
      case 'freezer':
        return {
          id: node.id,
          kind: 'freezer',
          keyHint: 'E',
          label: state.house.frozenFoodSpoiled
            ? '[E] Freezer (Carne Estragada!)'
            : `[E] Freezer (${state.house.freezerPowered ? 'Ligado' : 'Sem Energia!'})`
        };
      case 'bed':
        return {
          id: node.id,
          kind: 'bed',
          keyHint: 'E',
          label: '[E] Dormir até o Amanhecer'
        };
      case 'workbench':
        return {
          id: node.id,
          kind: 'workbench',
          keyHint: 'E',
          label: '[E] Bancada e Torno (Crafting)'
        };
      case 'bathroom_meds':
        return {
          id: node.id,
          kind: 'bathroom_meds',
          keyHint: 'E',
          label: `[E] Usar Bandagem (${state.inventory.bandage})`
        };
      case 'garage_door':
        return {
          id: node.id,
          kind: 'garage_door',
          keyHint: 'E',
          label: state.house.garageDoorClosed
            ? '[E] Abrir Porta da Garagem'
            : '[E] Fechar Porta da Garagem'
        };
      case 'generator':
        return {
          id: node.id,
          kind: 'generator',
          keyHint: 'E',
          label: `[E] Gerador (${state.house.generatorRunning ? 'ON' : 'OFF'} | Comb. ${Math.round(state.house.generatorFuel)}%)`
        };
      case 'greenhouse':
        return {
          id: node.id,
          kind: 'greenhouse',
          keyHint: 'E',
          label: `[E] Estufa de Alho (${state.house.garlicPlantsReady} prontos)`
        };
      case 'loot_crate':
        return {
          id: node.id,
          kind: 'loot_crate',
          keyHint: 'E',
          label: '[E] Vasculhar Suprimentos na Casa Abandonada'
        };
      case 'corpse_pile':
        return {
          id: node.id,
          kind: 'corpse_pile',
          keyHint: 'E',
          label: `[E] Descartar Corpos na Calçada (${state.house.corpsesOnSidewalk})`
        };
    }
  }

  private syncHouseVisuals(state: GameState): void {
    const proc = this.opts.assets.procedural;
    const props = this.opts.assets.props;

    if (state.house.doorBarred !== this.lastDoorBarred) {
      this.lastDoorBarred = state.house.doorBarred;
      this.frontDoorActor.body.collisionType = state.house.doorBarred
        ? ex.CollisionType.Fixed
        : ex.CollisionType.PreventCollision;
      this.frontDoorActor.graphics.use(
        state.house.doorBarred ? proc.door_bar_locked : proc.door_bar_unlocked
      );
    }

    if (state.house.mirrorIntact !== this.lastMirrorIntact) {
      this.lastMirrorIntact = state.house.mirrorIntact;
      this.mirrorActor.graphics.use(
        state.house.mirrorIntact ? proc.mirror_intact : proc.mirror_broken
      );
    }

    if (state.house.garageDoorClosed !== this.lastGarageClosed) {
      this.lastGarageClosed = state.house.garageDoorClosed;
      this.garageDoorActor.body.collisionType = state.house.garageDoorClosed
        ? ex.CollisionType.Fixed
        : ex.CollisionType.PreventCollision;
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
    const minuteBucket = Math.floor(timeOfDayMinutes / 2);
    const pxBucket = `${Math.floor(this.player.pos.x / 6)},${Math.floor(this.player.pos.y / 6)}`;

    if (
      phase !== this.lastLightPhase ||
      weather !== this.lastLightWeather ||
      state.house.generatorRunning !== this.lastLightGen ||
      isDaylight !== this.lastLightDaylight ||
      minuteBucket !== this.lastLightMinuteBucket ||
      (!state.house.generatorRunning && pxBucket !== this.lastLightPlayerCell)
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
    if (state.survival.draggingVampireId) {
      return {
        id: 'dragging-vampire',
        kind: 'corpse_pile',
        keyHint: 'F',
        label: '[F] Soltar Vampiro (Arraste para a luz do sol!)'
      };
    }

    // Check if near any COMA_DAY vampire to show [F] drag or [E]/[Space] stake hint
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
            label: `[F] Arrastar ${v.name} | [Espaço] Cravar Estaca`
          };
        }
      }
    }

    return currentPrompt;
  }

  override onPreUpdate(_engine: ex.Engine, elapsedMs: number): void {
    const dtSeconds = Math.min(0.1, elapsedMs / 1000);
    const state = this.opts.getState();

    // Handle fresh restart detection if GameState was replaced externally
    if (this.lastStartedDayCheck && !state.started) {
      this.resetSceneState();
    }
    this.lastStartedDayCheck = state.started;

    const playerPos: Vec2 = { x: this.player.pos.x, y: this.player.pos.y };

    // Indoor detection
    const indoors =
      pointInRect(playerPos.x, playerPos.y, NEVILLE_HOUSE_RECT) ||
      pointInRect(playerPos.x, playerPos.y, NEVILLE_GARAGE_RECT);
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
      if (distSq > 22 * 22 || !state.started || !state.survival.alive) {
        this.lookingThroughPeephole = false;
      }
    }
    this.opts.onPeepholeTick?.(dtSeconds, this.lookingThroughPeephole);

    // Advance pure simulation callbacks
    if (state.started && !state.paused && state.survival.alive) {
      this.opts.onTickSimulation(dtSeconds, playerPos);
    }

    // Sync world visuals & vampire actors
    this.syncHouseVisuals(state);
    this.syncVampires(elapsedMs);
    this.syncLighting(state, dtSeconds);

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
