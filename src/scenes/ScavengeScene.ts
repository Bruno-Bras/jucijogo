import * as ex from 'excalibur';
import { JeepActor } from '../actors/JeepActor';
import { PlayerActor } from '../actors/PlayerActor';
import { VampireActor } from '../actors/VampireActor';
import { applyParkedJeepNightAttack, startOrStopDraggingVampire } from '../ai';
import type { LoadedGameAssets } from '../assets/assetLoader';
import {
  applyVampireDamage,
  isPointInRect,
  isPositionInSunlight,
  tryPlayerAttack
} from '../combat';
import {
  SUNLIGHT_BURN_DURATION_SECONDS,
  TILE_SIZE,
  TRAVEL_LOCATIONS,
  formatClock
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  EquippedTool,
  GameState,
  InteractableKind,
  InteractablePrompt,
  Rect,
  VampireEntityState,
  Vec2
} from '../core/types';
import {
  checkGameOver,
  collectBloodSample,
  refuelJeepWithCan,
  syncCampaignAct
} from '../systems';
import {
  SCAVENGE_MAPS,
  type ScavengeLocationId,
  type ScavengeMapDef,
  buildWallRectsForMap,
  buildingToRect,
  createScavengeVampiresForMap
} from './scavenge/scavengeMaps';
import { ScavengeTracerActor, ScavengeVfxActor } from './scavenge/scavengeVfx';

export interface ScavengeSceneOptions {
  getState: () => GameState;
  eventBus: TypedEventBus;
  assets: LoadedGameAssets;
  onTickSimulation: (dtSeconds: number, playerPos: Vec2) => void;
  onInteractSpecial: (
    location: ScavengeLocationId,
    kind: InteractableKind,
    id: string,
    playerPos: Vec2,
    guaranteedItems?: Partial<Record<import('../core/types').ItemId, number>>
  ) => boolean | void;
  onReturnToWorldMap: () => void;
  onSelectTool: (tool: EquippedTool) => void;
  onMoveStep?: (dtSeconds: number, sprinting: boolean) => void;
  onJeepOccupiedChanged?: (occupied: boolean) => void;
}

interface ScavengeInteractable {
  id: string;
  kind: InteractableKind;
  label: string;
  pos: Vec2;
  radius: number;
  actor: ex.Actor;
  guaranteedItems?: Partial<Record<import('../core/types').ItemId, number>>;
}

interface LocationRuntimeState {
  lootedCrates: Set<string>;
  collectedSpecials: Set<string>;
  vampires: VampireEntityState[];
  nightAmbushSpawned: boolean;
}

const VAMPIRE_MELEE_REACH_PX = 22;
const VAMPIRE_MELEE_COOLDOWN = 1.45;

function isBlockedByWalls(pos: Vec2, radius: number, walls: readonly Rect[]): boolean {
  for (const w of walls) {
    if (
      pos.x + radius > w.x &&
      pos.x - radius < w.x + w.width &&
      pos.y + radius > w.y &&
      pos.y - radius < w.y + w.height
    ) {
      return true;
    }
  }
  return false;
}

function moveWithWallSlide(pos: Vec2, target: Vec2, maxStep: number, walls: readonly Rect[]): void {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-4 || maxStep <= 0) return;

  const step = Math.min(dist, maxStep);
  const nx = (dx / dist) * step;
  const ny = (dy / dist) * step;

  const tryX = { x: pos.x + nx, y: pos.y };
  if (!isBlockedByWalls(tryX, 5, walls)) {
    pos.x = tryX.x;
  }
  const tryY = { x: pos.x, y: pos.y + ny };
  if (!isBlockedByWalls(tryY, 5, walls)) {
    pos.y = tryY.y;
  }
}

export class ScavengeScene extends ex.Scene {
  private readonly opts: ScavengeSceneOptions;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly locationCache = new Map<ScavengeLocationId, LocationRuntimeState>();

  private activeLocationId: ScavengeLocationId = 'GAS_STATION';
  private mapDef: ScavengeMapDef = SCAVENGE_MAPS.GAS_STATION;
  private mapWidthPx = 40 * TILE_SIZE;
  private mapHeightPx = 24 * TILE_SIZE;
  private wallRects: Rect[] = [];
  private darkZones: Rect[] = [];

  private worldActors: ex.Actor[] = [];
  private interactables: ScavengeInteractable[] = [];
  private vampireActors = new Map<string, VampireActor>();
  private tracerPool: ScavengeTracerActor[] = [];
  private vfxPool: ScavengeVfxActor[] = [];
  private tracerCursor = 0;
  private vfxCursor = 0;

  private player: PlayerActor | null = null;
  private jeep: JeepActor | null = null;
  private lightingCanvas: ex.Canvas | null = null;
  private lightingActor: ex.Actor | null = null;
  private dustOverlayActor: ex.Actor | null = null;

  private dustOffsetX = 0;
  private dustOffsetY = 0;
  private lastLightSig = '';
  private lastPromptSig = '';
  private hurtShakeTimer = 0;
  private jeepExitCooldownFrames = 0;
  private lastCacheDay = -1;
  private lastCameraTarget: 'player' | 'jeep' = 'player';
  private firePitEmberGraphic: ex.Canvas | null = null;
  private cryptGraphic: ex.Canvas | null = null;

  constructor(options: ScavengeSceneOptions) {
    super();
    this.opts = options;
  }

  private getFirePitGraphic(): ex.Canvas {
    if (!this.firePitEmberGraphic) {
      this.firePitEmberGraphic = new ex.Canvas({
        width: 32,
        height: 32,
        cache: true,
        smoothing: false,
        draw: (ctx) => {
          ctx.fillStyle = '#2d2622';
          ctx.fillRect(2, 2, 28, 28);
          ctx.fillStyle = '#47362b';
          ctx.fillRect(4, 4, 24, 24);
          ctx.fillStyle = '#9e3315';
          ctx.fillRect(7, 8, 18, 16);
          ctx.fillStyle = '#e86a17';
          ctx.fillRect(10, 10, 12, 11);
          ctx.fillStyle = '#ffd15c';
          ctx.fillRect(13, 13, 6, 5);
        }
      });
    }
    return this.firePitEmberGraphic;
  }

  private getCryptGraphic(): ex.Canvas {
    if (!this.cryptGraphic) {
      this.cryptGraphic = new ex.Canvas({
        width: 32,
        height: 24,
        cache: true,
        smoothing: false,
        draw: (ctx) => {
          ctx.fillStyle = '#52565c';
          ctx.fillRect(2, 3, 28, 18);
          ctx.fillStyle = '#737880';
          ctx.fillRect(4, 5, 24, 14);
          ctx.fillStyle = '#9ea4ad';
          ctx.fillRect(14, 7, 4, 10);
          ctx.fillRect(11, 10, 10, 3);
        }
      });
    }
    return this.cryptGraphic;
  }

  public resetAllLocations(): void {
    this.locationCache.clear();
    this.lastCacheDay = -1;
  }

  private getOrCreateLocationRuntime(locId: ScavengeLocationId, isDaylight: boolean): LocationRuntimeState {
    let entry = this.locationCache.get(locId);
    if (!entry) {
      const def = SCAVENGE_MAPS[locId];
      entry = {
        lootedCrates: new Set<string>(),
        collectedSpecials: new Set<string>(),
        vampires: createScavengeVampiresForMap(def, isDaylight),
        nightAmbushSpawned: false
      };
      this.locationCache.set(locId, entry);
    }
    return entry;
  }

  override onActivate(): void {
    this.clearSubscriptions();
    const { eventBus } = this.opts;

    this.unsubscribers.push(
      eventBus.on('combat:pistolFired', ({ from, to, hit }) => {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        this.spawnVfx(from, this.opts.assets.procedural.muzzle_flash, 0.055, angle, 0.85, 1.15);
        this.spawnTracer(from, to, hit);
        if (!hit) {
          this.spawnVfx(to, this.opts.assets.procedural.impact_spark, 0.14, angle, 0.75, 1.2);
        }
      }),
      eventBus.on('combat:stakeSwing', ({ pos, dir, hit }) => {
        const angle = Math.atan2(dir.y, dir.x);
        this.spawnVfx(
          { x: pos.x + dir.x * 11, y: pos.y + dir.y * 11 },
          this.opts.assets.procedural.stake_swing,
          0.14,
          angle,
          0.9,
          hit ? 1.15 : 1.0
        );
      }),
      eventBus.on('combat:hit', ({ pos, targetId, dir, immune }) => {
        const actor = this.vampireActors.get(targetId);
        actor?.triggerHitFeedback(dir, immune);
        const angle = Math.atan2(dir.y, dir.x);
        const proc = this.opts.assets.procedural;
        this.spawnVfx(
          pos,
          immune ? proc.impact_spark : proc.impact_blood,
          0.18,
          angle,
          0.85,
          1.3
        );
      }),
      eventBus.on('combat:playerHurt', () => {
        this.player?.flashHurt();
        this.hurtShakeTimer = 0.2;
      }),
      eventBus.on('time:dayStarted', () => {
        this.locationCache.clear();
      }),
      eventBus.on('ui:restartRequested', () => {
        this.locationCache.clear();
      })
    );

    const state = this.opts.getState();
    if (this.lastCacheDay !== -1 && this.lastCacheDay !== state.time.day) {
      this.locationCache.clear();
    }
    this.lastCacheDay = state.time.day;

    const loc = state.phase2Hooks.currentLocation;
    const targetLoc: ScavengeLocationId = loc === 'CIMARRON' ? 'GAS_STATION' : loc;
    this.loadLocation(targetLoc);
  }

  override onDeactivate(): void {
    this.clearSubscriptions();
    const state = this.opts.getState();
    state.survival.draggingVampireId = null;
    if (this.jeep?.isOccupied()) {
      this.jeep.exitJeep();
    }
    this.opts.onJeepOccupiedChanged?.(false);
    this.opts.eventBus.emit('ui:promptChanged', { prompt: null });
    this.lastPromptSig = '';
  }

  private clearSubscriptions(): void {
    while (this.unsubscribers.length > 0) {
      const unsub = this.unsubscribers.pop();
      unsub?.();
    }
  }

  private clearSceneActors(): void {
    for (const actor of this.worldActors) {
      actor.kill();
    }
    this.worldActors = [];
    this.interactables = [];
    for (const va of this.vampireActors.values()) {
      va.kill();
    }
    this.vampireActors.clear();
    for (const tr of this.tracerPool) {
      tr.kill();
    }
    this.tracerPool = [];
    for (const vf of this.vfxPool) {
      vf.kill();
    }
    this.vfxPool = [];
    this.player?.kill();
    this.player = null;
    this.jeep?.kill();
    this.jeep = null;
    this.lightingActor?.kill();
    this.lightingActor = null;
    this.lightingCanvas = null;
    this.dustOverlayActor?.kill();
    this.dustOverlayActor = null;
    this.lastLightSig = '';
    this.lastPromptSig = '';
  }

  private trackActor<T extends ex.Actor>(actor: T): T {
    this.add(actor);
    this.worldActors.push(actor);
    return actor;
  }

  public loadLocation(locId: ScavengeLocationId): void {
    this.clearSceneActors();

    this.activeLocationId = locId;
    this.mapDef = SCAVENGE_MAPS[locId];
    this.mapWidthPx = this.mapDef.cols * TILE_SIZE;
    this.mapHeightPx = this.mapDef.rows * TILE_SIZE;
    this.wallRects = buildWallRectsForMap(this.mapDef);
    this.darkZones = this.mapDef.buildings.map(buildingToRect);

    const state = this.opts.getState();
    state.survival.draggingVampireId = null;
    const runtime = this.getOrCreateLocationRuntime(locId, state.time.isDaylight);

    this.backgroundColor = ex.Color.fromRGB(20, 22, 20);
    this.buildTileMap();
    this.buildPropsAndInteractables(state, runtime);
    this.buildJeepAndPlayer(state);
    this.buildPools();
    this.syncVampires(0);
    this.buildLightingOverlay();

    if (this.engine && this.player) {
      this.configureCamera(this.engine, this.player);
    }

    const defMeta = TRAVEL_LOCATIONS[locId];
    this.opts.eventBus.emit('narrative:log', {
      text: `${defMeta.name}: vasculhe o local e volte ao jipe antes das 18:20.`,
      severity: 'info',
      timestamp: formatClock(state.time.timeOfDayMinutes)
    });
  }

  private configureCamera(engine: ex.Engine, target: ex.Actor): void {
    this.camera.clearAllStrategies();
    const minZoom = Math.max(
      engine.drawWidth / this.mapWidthPx,
      engine.drawHeight / this.mapHeightPx
    );
    this.camera.zoom = Math.max(2.3, minZoom + 0.15);
    this.camera.strategy.elasticToActor(target, 0.2, 0.32);
    this.camera.strategy.limitCameraBounds(
      new ex.BoundingBox(0, 0, this.mapWidthPx, this.mapHeightPx)
    );
  }

  private buildTileMap(): void {
    const { assets } = this.opts;
    const ext = assets.exteriors;
    const proc = assets.procedural;
    const def = this.mapDef;

    const groundMap = new ex.TileMap({
      name: `scavenge-ground-${def.locationId}`,
      pos: ex.vec(0, 0),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      columns: def.cols,
      rows: def.rows,
      renderFromTopOfGraphic: true
    });

    const wallMap = new ex.TileMap({
      name: `scavenge-walls-${def.locationId}`,
      pos: ex.vec(0, 0),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      columns: def.cols,
      rows: def.rows,
      renderFromTopOfGraphic: true,
      meshingLookBehind: Infinity
    });
    wallMap.z = 5;

    for (let r = 0; r < def.rows; r++) {
      for (let c = 0; c < def.cols; c++) {
        const gTile = groundMap.getTile(c, r);
        if (!gTile) continue;

        if (r >= def.streetRowStart + 1) {
          gTile.addGraphic(ext.asphalt);
          if (r === def.streetRowStart + 3 && c % 3 !== 0) {
            gTile.addGraphic(ext.road_line_h);
          }
        } else if (r === def.streetRowStart) {
          gTile.addGraphic(ext.curb_top);
        } else if (r === def.streetRowStart - 1) {
          gTile.addGraphic(ext.sidewalk);
        } else {
          gTile.addGraphic(
            def.outdoorGround === 'asphalt'
              ? ext.asphalt
              : def.outdoorGround === 'soil'
                ? proc.floor_soil
                : ext.grass
          );
        }

        // Map edge framing trees
        if (
          (r === 0 || r === def.rows - 1 || c === 0 || c === def.cols - 1) &&
          (c + r) % 7 === 0 &&
          r < def.streetRowStart
        ) {
          const wTile = wallMap.getTile(c, r);
          if (wTile) {
            wTile.solid = true;
            wTile.addGraphic(assets.props.bush_dead);
          }
        }
      }
    }

    for (const b of def.buildings) {
      const doorwaySet = new Set(b.doorways.map((d) => `${d.c},${d.r}`));
      const floorGraphic =
        b.floorStyle === 'wood'
          ? proc.floor_wood
          : b.floorStyle === 'tile'
            ? proc.floor_tile
            : b.floorStyle === 'charred'
              ? proc.floor_charred
              : proc.floor_concrete;
      const wallGraphic =
        b.wallStyle === 'brick'
          ? ext.wall_brick_red
          : b.wallStyle === 'yellow'
            ? ext.wall_plaster_yellow
            : ext.wall_base_stone;

      for (let r = b.r1; r <= b.r2; r++) {
        for (let c = b.c1; c <= b.c2; c++) {
          const gTile = groundMap.getTile(c, r);
          gTile?.addGraphic(floorGraphic);

          const isPerimeter = c === b.c1 || c === b.c2 || r === b.r1 || r === b.r2;
          if (isPerimeter && !doorwaySet.has(`${c},${r}`)) {
            const wTile = wallMap.getTile(c, r);
            if (wTile) {
              wTile.solid = true;
              wTile.addGraphic(wallGraphic);
            }
          }
        }
      }
    }

    this.add(groundMap);
    this.add(wallMap);
    // Track TileMaps via lightweight cleanup wrapper array
    this.worldActors.push(groundMap as unknown as ex.Actor, wallMap as unknown as ex.Actor);
  }

  private addStaticProp(
    pos: Vec2,
    graphic: ex.Graphic,
    z = 9,
    colliderSize?: { w: number; h: number }
  ): ex.Actor {
    const actor = new ex.Actor({
      pos: ex.vec(pos.x, pos.y),
      z,
      collisionType: colliderSize ? ex.CollisionType.Fixed : ex.CollisionType.PreventCollision,
      collider: colliderSize ? ex.Shape.Box(colliderSize.w, colliderSize.h) : undefined
    });
    actor.graphics.use(graphic);
    return this.trackActor(actor);
  }

  private buildPropsAndInteractables(state: GameState, runtime: LocationRuntimeState): void {
    const { assets } = this.opts;
    const props = assets.props;
    const proc = assets.procedural;
    const ext = assets.exteriors;

    for (const car of this.mapDef.burntCars) {
      this.addStaticProp(
        car.pos,
        car.vertical ? props.car_burnt_v : props.car_burnt_h,
        9,
        car.vertical ? { w: 22, h: 40 } : { w: 42, h: 22 }
      );
    }

    for (const treePos of this.mapDef.trees) {
      this.addStaticProp(treePos, ext.tree_round, 10, { w: 12, h: 12 });
    }

    // Loot crates
    for (const crate of this.mapDef.crates) {
      const actor = this.addStaticProp(crate.pos, props.crate, 9, { w: 12, h: 12 });
      if (runtime.lootedCrates.has(crate.id)) {
        actor.graphics.opacity = 0.4;
      }
      this.interactables.push({
        id: crate.id,
        kind: 'loot_crate',
        label: `[E] Vasculhar: ${crate.label}`,
        pos: crate.pos,
        radius: 26,
        actor,
        guaranteedItems: crate.guaranteedItems
      });
    }

    // Location-specific beats
    for (const sp of this.mapDef.specials) {
      if (sp.kind === 'microscope' && state.phase2Hooks.research.microscopeOwned) {
        continue;
      }

      let graphic: ex.Graphic = proc.icon_book;
      let solid: { w: number; h: number } | undefined = { w: 14, h: 14 };
      if (sp.kind === 'gas_pump') {
        graphic = assets.icons.gasoline;
      } else if (sp.kind === 'fire_pit') {
        graphic = this.getFirePitGraphic();
        solid = { w: 24, h: 24 };
      } else if (sp.kind === 'crypt') {
        graphic = this.getCryptGraphic();
        solid = { w: 26, h: 18 };
      } else if (sp.kind === 'microscope') {
        graphic = proc.microscope;
      }

      const actor = this.addStaticProp(sp.pos, graphic, 10, solid);
      if (runtime.collectedSpecials.has(sp.id)) {
        actor.graphics.opacity = 0.45;
      }
      this.interactables.push({
        id: sp.id,
        kind: sp.kind,
        label: `[E] ${sp.label}`,
        pos: sp.pos,
        radius: sp.radius,
        actor
      });
    }

    // Exit marker back to Los Angeles World Map
    const exitActor = this.addStaticProp(this.mapDef.exitPos, ext.mailbox, 9);
    this.interactables.push({
      id: 'scavenge-exit',
      kind: 'scavenge_exit',
      label: '[E] Abrir Mapa / Retornar de Jipe',
      pos: this.mapDef.exitPos,
      radius: 38,
      actor: exitActor
    });
  }

  private buildJeepAndPlayer(state: GameState): void {
    this.jeep = new JeepActor({
      pos: ex.vec(this.mapDef.jeepSpawn.x, this.mapDef.jeepSpawn.y),
      assets: this.opts.assets,
      getState: this.opts.getState,
      eventBus: this.opts.eventBus,
      getVampires: () => this.getActiveVampires(),
      bounds: { width: this.mapWidthPx, height: this.mapHeightPx },
      onExitJeep: (_jeepPos, exitPos) => {
        this.opts.onJeepOccupiedChanged?.(false);
        this.jeepExitCooldownFrames = 2;
        if (!this.player) return;
        this.player.pos.setTo(exitPos.x, exitPos.y);
        this.player.graphics.isVisible = true;
        this.player.body.collisionType = ex.CollisionType.Active;
        if (this.engine) {
          this.configureCamera(this.engine, this.player);
          this.lastCameraTarget = 'player';
        }
      },
      onHornLure: () => {
        // Wakes/attracts any nearby outdoor vampires
      }
    });
    this.add(this.jeep);

    this.interactables.push({
      id: 'scavenge-jeep',
      kind: 'jeep',
      label: '[E] Entrar no Jipe · [Enter] Mapa de LA',
      pos: this.mapDef.jeepSpawn,
      radius: 30,
      actor: this.jeep
    });

    this.player = new PlayerActor({
      pos: ex.vec(this.mapDef.playerSpawn.x, this.mapDef.playerSpawn.y),
      spriteSheet: this.opts.assets.characters.survivor_jake,
      getState: this.opts.getState,
      bounds: { width: this.mapWidthPx, height: this.mapHeightPx },
      onInteract: () => {
        if (!this.jeep?.isOccupied() && this.jeepExitCooldownFrames <= 0) {
          this.handleInteract();
        }
      },
      onSecondaryInteract: () => {
        if (!this.jeep?.isOccupied()) {
          this.handleSecondaryInteract();
        }
      },
      onToggleDrag: () => {
        if (!this.jeep?.isOccupied()) {
          this.handleToggleDrag();
        }
      },
      onAttack: (aimDir) => {
        if (!this.jeep?.isOccupied()) {
          this.handleAttack(aimDir);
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
    state.survival.isIndoors = false;
  }

  private buildPools(): void {
    for (let i = 0; i < 6; i++) {
      const tr = new ScavengeTracerActor();
      this.tracerPool.push(tr);
      this.add(tr);
    }
    for (let i = 0; i < 12; i++) {
      const vfx = new ScavengeVfxActor();
      this.vfxPool.push(vfx);
      this.add(vfx);
    }
  }

  private spawnTracer(from: Vec2, to: Vec2, hit: boolean): void {
    if (this.tracerPool.length === 0) return;
    const item =
      this.tracerPool.find((t) => !t.inUse) ??
      this.tracerPool[this.tracerCursor++ % this.tracerPool.length];
    item.activate(from, to, hit);
  }

  private spawnVfx(
    pos: Vec2,
    graphic: ex.Graphic,
    durationSec: number,
    rotation = 0,
    startScale = 1,
    endScale = 1
  ): void {
    if (this.vfxPool.length === 0) return;
    const item =
      this.vfxPool.find((v) => !v.inUse) ??
      this.vfxPool[this.vfxCursor++ % this.vfxPool.length];
    item.activate(pos, graphic, durationSec, rotation, startScale, endScale);
  }

  private buildLightingOverlay(): void {
    this.lightingCanvas = new ex.Canvas({
      width: this.mapWidthPx,
      height: this.mapHeightPx,
      cache: true,
      smoothing: false,
      draw: (ctx) => this.drawLighting(ctx)
    });

    this.lightingActor = new ex.Actor({
      name: 'scavenge-lighting',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0, 0),
      z: 90,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.lightingActor.graphics.use(this.lightingCanvas);
    this.add(this.lightingActor);

    const dustCanvas = new ex.Canvas({
      width: this.mapWidthPx,
      height: this.mapHeightPx,
      cache: true,
      smoothing: false,
      draw: (ctx) => {
        ctx.fillStyle = 'rgba(180, 134, 72, 0.12)';
        ctx.fillRect(0, 0, this.mapWidthPx, this.mapHeightPx);
        ctx.fillStyle = 'rgba(218, 174, 108, 0.24)';
        for (let i = 0; i < 150; i++) {
          const sx = (i * 53) % this.mapWidthPx;
          const sy = (i * 37) % this.mapHeightPx;
          ctx.fillRect(sx, sy, 6 + (i % 7), 1);
        }
      }
    });

    this.dustOverlayActor = new ex.Actor({
      name: 'scavenge-dust',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0, 0),
      z: 92,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.dustOverlayActor.graphics.use(dustCanvas);
    this.dustOverlayActor.graphics.isVisible = false;
    this.add(this.dustOverlayActor);
  }

  private drawLighting(ctx: CanvasRenderingContext2D): void {
    const state = this.opts.getState();
    const { phase, weather, timeOfDayMinutes, isDaylight } = state.time;

    ctx.clearRect(0, 0, this.mapWidthPx, this.mapHeightPx);

    let ambientAlpha = 0;
    let ambientRgb = '8, 12, 26';
    if (phase === 'NIGHT') {
      ambientRgb = '8, 12, 28';
      ambientAlpha = 0.78;
    } else if (phase === 'DUSK') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 1020) / 80));
      ambientRgb = `${Math.round(110 - 94 * t)}, ${Math.round(52 - 38 * t)}, ${Math.round(42 - 14 * t)}`;
      ambientAlpha = 0.1 + 0.66 * t;
    } else if (phase === 'DAWN') {
      const t = Math.max(0, Math.min(1, (timeOfDayMinutes - 330) / 60));
      ambientRgb = '86, 62, 74';
      ambientAlpha = 0.36 * (1 - t);
    } else if (weather === 'OVERCAST') {
      ambientRgb = '48, 60, 72';
      ambientAlpha = 0.2;
    } else if (weather === 'DUST_STORM') {
      ambientRgb = '136, 94, 48';
      ambientAlpha = 0.28;
    }

    if (ambientAlpha > 0.01) {
      ctx.fillStyle = `rgba(${ambientRgb}, ${ambientAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.mapWidthPx, this.mapHeightPx);

      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const focus = this.jeep?.isOccupied() ? this.jeep.pos : this.player?.pos;
      const px = focus?.x ?? this.mapDef.playerSpawn.x;
      const py = focus?.y ?? this.mapDef.playerSpawn.y;
      const radius = this.jeep?.isOccupied() ? 76 : 56;
      const grad = ctx.createRadialGradient(px, py, 10, px, py, radius);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dark sheltered building interiors during daylight (coma sanctuaries)
    if (isDaylight) {
      ctx.fillStyle = 'rgba(10, 10, 16, 0.48)';
      for (const dz of this.darkZones) {
        ctx.fillRect(dz.x + 8, dz.y + 8, dz.width - 16, dz.height - 16);
      }

      // Punch small personal visibility around Neville inside dark buildings
      if (this.player && !this.jeep?.isOccupied()) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const grad = ctx.createRadialGradient(
          this.player.pos.x,
          this.player.pos.y,
          6,
          this.player.pos.x,
          this.player.pos.y,
          44
        );
        grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(this.player.pos.x, this.player.pos.y, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private getActiveVampires(): VampireEntityState[] {
    return this.getOrCreateLocationRuntime(
      this.activeLocationId,
      this.opts.getState().time.isDaylight
    ).vampires;
  }

  private syncVampires(elapsedMs: number): void {
    const vampires = this.getActiveVampires();
    const seen = new Set<string>();
    for (const v of vampires) {
      seen.add(v.id);
      let actor = this.vampireActors.get(v.id);
      if (!actor) {
        actor = new VampireActor(v, this.opts.assets);
        this.vampireActors.set(v.id, actor);
        this.add(actor);
      }
      actor.syncFromState(v, elapsedMs);
    }
    for (const [id, actor] of this.vampireActors.entries()) {
      if (!seen.has(id)) {
        actor.kill();
        this.vampireActors.delete(id);
      }
    }
  }

  private updateScavengeVampires(state: GameState, dtSeconds: number): void {
    const runtime = this.getOrCreateLocationRuntime(this.activeLocationId, state.time.isDaylight);
    const vampires = runtime.vampires;
    const sunLethal = state.time.isDaylight;
    const focusActor = this.jeep?.isOccupied() ? this.jeep : this.player;
    const focusPos: Vec2 = focusActor
      ? { x: focusActor.pos.x, y: focusActor.pos.y }
      : this.mapDef.playerSpawn;

    // Night danger: wake indoor vampires & spawn street ambushers after 18:20
    if (!sunLethal && !runtime.nightAmbushSpawned) {
      runtime.nightAmbushSpawned = true;
      const day = state.time.day;
      const spawns: Array<{ x: number; y: number; type: 'UNDEAD' | 'LIVING_INFECTED'; name: string }> = [
        { x: 2 * TILE_SIZE, y: (this.mapDef.streetRowStart + 2) * TILE_SIZE, type: 'UNDEAD', name: 'Vampiro Noturno da Avenida' },
        { x: (this.mapDef.cols - 3) * TILE_SIZE, y: (this.mapDef.streetRowStart + 3) * TILE_SIZE, type: 'LIVING_INFECTED', name: 'Infectado da Rua' },
        { x: (this.mapDef.cols - 5) * TILE_SIZE, y: (this.mapDef.streetRowStart + 1) * TILE_SIZE, type: 'UNDEAD', name: 'Perseguidor Noturno' }
      ];
      spawns.forEach((sp, idx) => {
        vampires.push({
          id: `scav-ambush-${this.activeLocationId}-d${day}-${idx}`,
          name: sp.name,
          type: sp.type,
          state: 'STALKING',
          pos: { x: sp.x, y: sp.y },
          homePos: { x: sp.x, y: sp.y },
          hp: sp.type === 'UNDEAD' ? 100 : 65,
          maxHp: sp.type === 'UNDEAD' ? 100 : 65,
          speed: sp.type === 'LIVING_INFECTED' ? 54 : 46,
          targetWindowId: null,
          stunTimer: 0,
          actionCooldown: 0.6,
          tauntCooldown: 0,
          sunExposureTimer: 0,
          isInsideHouse: false,
          isDragged: false,
          lastTaunt: null
        });
      });
      this.opts.eventBus.emit('narrative:log', {
        text: 'Passou das 18:20! Os infectados cercam o quarteirão — entre no Jipe Willys [E] para escapar!',
        severity: 'danger',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
    }

    for (const v of vampires) {
      if (v.state === 'DEAD') continue;

      if (v.isDragged) {
        if (!sunLethal) {
          v.isDragged = false;
          v.sunExposureTimer = 0;
          if (state.survival.draggingVampireId === v.id) {
            state.survival.draggingVampireId = null;
          }
          v.state = 'STALKING';
        } else if (this.player) {
          v.pos.x = Math.max(12, Math.min(this.mapWidthPx - 12, this.player.pos.x + 10));
          v.pos.y = Math.max(12, Math.min(this.mapHeightPx - 12, this.player.pos.y + 6));
          this.applySunBurnTick(state, v, dtSeconds);
        }
        continue;
      }

      if (v.state === 'STUNNED') {
        v.stunTimer -= dtSeconds;
        let diedInSun = false;
        if (sunLethal) {
          diedInSun = this.applySunBurnTick(state, v, dtSeconds);
        }
        if (!diedInSun && v.stunTimer <= 0) {
          v.stunTimer = 0;
          v.state = sunLethal && !isPositionInSunlight(v.pos, true, this.darkZones)
            ? 'COMA_DAY'
            : 'STALKING';
        }
        continue;
      }

      if (sunLethal) {
        if (!isPositionInSunlight(v.pos, true, this.darkZones)) {
          v.state = 'COMA_DAY';
          v.sunExposureTimer = 0;
        } else {
          this.applySunBurnTick(state, v, dtSeconds);
        }
        continue;
      }

      // Night chase & attack
      if (v.state === 'COMA_DAY' || v.state === 'BURNING_IN_SUN') {
        v.state = 'STALKING';
        v.sunExposureTimer = 0;
      }
      v.actionCooldown = Math.max(0, v.actionCooldown - dtSeconds);
      moveWithWallSlide(v.pos, focusPos, v.speed * dtSeconds, this.wallRects);

      // Melee player on foot, or smash parked/slow Jeep if Neville hides inside at night
      if (this.jeep?.isOccupied()) {
        if (
          applyParkedJeepNightAttack(
            state,
            v,
            { x: this.jeep.pos.x, y: this.jeep.pos.y },
            this.jeep.getCurrentSpeed(),
            this.opts.eventBus
          )
        ) {
          checkGameOver(state, this.opts.eventBus);
        }
      } else if (this.player) {
        const dx = this.player.pos.x - v.pos.x;
        const dy = this.player.pos.y - v.pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= VAMPIRE_MELEE_REACH_PX && v.actionCooldown <= 0) {
          v.actionCooldown = VAMPIRE_MELEE_COOLDOWN;
          const dmg = v.type === 'LIVING_INFECTED' ? 12 : 16;
          state.survival.hp = Math.max(0, state.survival.hp - dmg);
          const len = dist > 0.01 ? dist : 1;
          this.opts.eventBus.emit('combat:playerHurt', {
            amount: dmg,
            sourceId: v.id,
            pos: { x: this.player.pos.x, y: this.player.pos.y },
            fromDir: { x: dx / len, y: dy / len }
          });
          this.opts.eventBus.emit('survival:changed', {
            hp: state.survival.hp,
            sanity: state.survival.sanity,
            hunger: state.survival.hunger,
            thirst: state.survival.thirst,
            stamina: state.survival.stamina
          });
          this.opts.eventBus.emit('narrative:log', {
            text: `${v.name} golpeou Neville na escuridão! (-${dmg} Saúde)`,
            severity: 'danger',
            timestamp: formatClock(state.time.timeOfDayMinutes)
          });
          checkGameOver(state, this.opts.eventBus);
        }
      }
    }
  }

  private applySunBurnTick(state: GameState, v: VampireEntityState, dtSeconds: number): boolean {
    if (!isPositionInSunlight(v.pos, state.time.isDaylight, this.darkZones)) {
      v.sunExposureTimer = 0;
      return false;
    }
    v.state = 'BURNING_IN_SUN';
    v.sunExposureTimer += dtSeconds;
    this.opts.eventBus.emit('vampire:sunBurn', { vampireId: v.id, pos: { ...v.pos } });
    if (v.sunExposureTimer >= SUNLIGHT_BURN_DURATION_SECONDS) {
      if (state.survival.draggingVampireId === v.id) {
        state.survival.draggingVampireId = null;
      }
      applyVampireDamage(v, 'SUNLIGHT', v.maxHp, 1, this.opts.eventBus);
      if (state.phase2Hooks.sunDiscovered && !state.phase2Hooks.sunTestCompleted) {
        state.phase2Hooks.sunTestCompleted = true;
        syncCampaignAct(state, this.opts.eventBus);
      }
      this.opts.eventBus.emit('narrative:log', {
        text: `${v.name} se desfez em cinzas sob a luz direta do sol!`,
        severity: 'info',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
      return true;
    }
    return false;
  }

  private handleToggleDrag(): void {
    const state = this.opts.getState();
    if (!this.player || !state.started || !state.survival.alive) return;
    const proxyState: GameState = { ...state, vampires: this.getActiveVampires() };
    startOrStopDraggingVampire(
      proxyState,
      { x: this.player.pos.x, y: this.player.pos.y },
      this.opts.eventBus,
      this.wallRects
    );
  }

  private handleAttack(aimDir: Vec2): void {
    const state = this.opts.getState();
    if (!this.player || !state.started || !state.survival.alive) return;

    const playerPos: Vec2 = { x: this.player.pos.x, y: this.player.pos.y };
    const proxyState: GameState = { ...state, vampires: this.getActiveVampires() };
    const bus = this.opts.eventBus;

    if (state.survival.equippedTool === 'syringe') {
      collectBloodSample(proxyState, playerPos, bus, this.wallRects);
      return;
    }

    tryPlayerAttack(proxyState, playerPos, aimDir, this.darkZones, bus, this.wallRects);
  }

  private computeNearestPrompt(): InteractablePrompt | null {
    if (!this.player) return null;
    const state = this.opts.getState();

    if (this.jeep?.isOccupied()) {
      const onStreet = this.jeep.pos.y >= (this.mapDef.streetRowStart - 1) * TILE_SIZE;
      return {
        id: 'jeep-driving',
        kind: 'jeep',
        keyHint: 'E',
        label: onStreet
          ? '[E] Descer · [Enter] Mapa / Viajar · [Espaço] Buzina'
          : '[E] Descer · [F] Faróis · [Espaço] Buzina'
      };
    }

    if (state.survival.draggingVampireId) {
      return {
        id: 'dragging-scavenge',
        kind: 'corpse_pile',
        keyHint: 'F',
        label: '[F] Soltar Vampiro (Leve até a luz do sol lá fora!)'
      };
    }

    const runtime = this.getOrCreateLocationRuntime(this.activeLocationId, state.time.isDaylight);
    const px = this.player.pos.x;
    const py = this.player.pos.y;

    let best: ScavengeInteractable | null = null;
    let bestDistSq = Infinity;

    for (const node of this.interactables) {
      if (node.kind === 'loot_crate' && runtime.lootedCrates.has(node.id)) continue;
      if (node.kind === 'microscope' && state.phase2Hooks.research.microscopeOwned) continue;
      if (
        (node.kind === 'bookshelf' || node.kind === 'crypt') &&
        runtime.collectedSpecials.has(node.id)
      ) {
        continue;
      }

      const pos = node.kind === 'jeep' && this.jeep ? this.jeep.pos : node.pos;
      const dSq = (pos.x - px) ** 2 + (pos.y - py) ** 2;
      if (dSq <= node.radius * node.radius && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = node;
      }
    }

    if (best) {
      if (
        best.kind === 'jeep' &&
        state.phase2Hooks.jeep.fuel < 100 &&
        state.inventory.gasoline_can > 0
      ) {
        return {
          id: best.id,
          kind: best.kind,
          keyHint: 'E',
          label: `[E] Entrar no Jipe · [Enter] Mapa de LA · [G] Abastecer (+40%)`
        };
      }
      return {
        id: best.id,
        kind: best.kind,
        keyHint: 'E',
        label: best.label
      };
    }

    for (const v of runtime.vampires) {
      if (v.state !== 'COMA_DAY') continue;
      const dSq = (v.pos.x - px) ** 2 + (v.pos.y - py) ** 2;
      if (dSq <= 28 * 28) {
        const syringeHint =
          state.survival.equippedTool === 'syringe'
            ? '[Espaço] Coletar Sangue'
            : '[1/Espaço] Estaca | [4] Seringa';
        return {
          id: `coma-${v.id}`,
          kind: 'corpse_pile',
          keyHint: 'F',
          label: `[F] Arrastar ${v.name} | ${syringeHint}`
        };
      }
    }

    return null;
  }

  private handleSecondaryInteract(): void {
    const state = this.opts.getState();
    const prompt = this.computeNearestPrompt();
    if (!prompt || prompt.kind !== 'jeep') return;
    refuelJeepWithCan(state, this.opts.eventBus);
  }

  private handleInteract(): void {
    if (!this.player) return;
    const state = this.opts.getState();
    const prompt = this.computeNearestPrompt();
    if (!prompt) return;

    if (prompt.kind === 'jeep' && this.jeep) {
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

    if (prompt.kind === 'scavenge_exit') {
      this.opts.onReturnToWorldMap();
      return;
    }

    const runtime = this.getOrCreateLocationRuntime(this.activeLocationId, state.time.isDaylight);
    const node = this.interactables.find((n) => n.id === prompt.id);

    const handled = this.opts.onInteractSpecial(
      this.activeLocationId,
      prompt.kind,
      prompt.id,
      { x: this.player.pos.x, y: this.player.pos.y },
      node?.guaranteedItems
    );

    if (prompt.kind === 'loot_crate' && handled !== false) {
      runtime.lootedCrates.add(prompt.id);
      if (node) {
        node.actor.graphics.opacity = 0.4;
      }
    } else if (
      (prompt.kind === 'bookshelf' || prompt.kind === 'crypt' || prompt.kind === 'microscope') &&
      handled !== false
    ) {
      runtime.collectedSpecials.add(prompt.id);
      if (node) {
        node.actor.graphics.opacity = prompt.kind === 'microscope' ? 0 : 0.45;
        if (prompt.kind === 'microscope') {
          node.actor.graphics.isVisible = false;
        }
      }
    }
  }

  override onPreUpdate(engine: ex.Engine, elapsedMs: number): void {
    const dtSeconds = Math.min(0.1, elapsedMs / 1000);
    const state = this.opts.getState();

    if (this.jeepExitCooldownFrames > 0) {
      this.jeepExitCooldownFrames -= 1;
    }

    // Quick travel shortcut while inside Jeep on the street or standing next to the Jeep (Enter)
    if (state.started && !state.paused && state.survival.alive) {
      if (this.jeep?.isOccupied()) {
        this.player?.pos.setTo(this.jeep.pos.x, this.jeep.pos.y);
        const onStreet = this.jeep.pos.y >= (this.mapDef.streetRowStart - 1) * TILE_SIZE;
        if (onStreet && engine.input.keyboard.wasPressed(ex.Keys.Enter)) {
          this.opts.onReturnToWorldMap();
          return;
        }
      } else if (
        this.jeepExitCooldownFrames <= 0 &&
        engine.input.keyboard.wasPressed(ex.Keys.Enter) &&
        this.computeNearestPrompt()?.kind === 'jeep'
      ) {
        this.opts.onReturnToWorldMap();
        return;
      }
    }

    const focusPos: Vec2 = this.jeep?.isOccupied()
      ? { x: this.jeep.pos.x, y: this.jeep.pos.y }
      : {
          x: this.player?.pos.x ?? this.mapDef.playerSpawn.x,
          y: this.player?.pos.y ?? this.mapDef.playerSpawn.y
        };

    // Update indoor state based on building dark zones
    state.survival.isIndoors = this.darkZones.some((z) => isPointInRect(focusPos, z));

    if (state.started && !state.paused && state.survival.alive) {
      this.opts.onTickSimulation(dtSeconds, focusPos);
      this.updateScavengeVampires(state, dtSeconds);
    }

    this.syncVampires(elapsedMs);

    // Camera shake on hurt
    if (this.hurtShakeTimer > 0) {
      this.hurtShakeTimer = Math.max(0, this.hurtShakeTimer - dtSeconds);
      this.camera.pos.x += (Math.random() - 0.5) * 3.5;
      this.camera.pos.y += (Math.random() - 0.5) * 3.5;
    }

    if (this.jeep?.isOccupied() && this.lastCameraTarget !== 'jeep') {
      this.configureCamera(engine, this.jeep);
      this.lastCameraTarget = 'jeep';
    } else if (!this.jeep?.isOccupied() && this.player && this.lastCameraTarget !== 'player') {
      this.configureCamera(engine, this.player);
      this.lastCameraTarget = 'player';
    }

    // Lighting & dust updates
    const lightSig = `${state.time.phase}:${state.time.weather}:${state.time.isDaylight}:${Math.floor(state.time.timeOfDayMinutes)}:${Math.round(focusPos.x / 2)},${Math.round(focusPos.y / 2)}`;
    if (lightSig !== this.lastLightSig && this.lightingCanvas) {
      this.lastLightSig = lightSig;
      this.lightingCanvas.flagDirty();
    }

    if (this.dustOverlayActor) {
      if (state.time.weather === 'DUST_STORM') {
        this.dustOverlayActor.graphics.isVisible = true;
        this.dustOffsetX = (this.dustOffsetX + dtSeconds * 48) % 32;
        this.dustOffsetY = (this.dustOffsetY + dtSeconds * 16) % 16;
        this.dustOverlayActor.pos.setTo(-this.dustOffsetX, -this.dustOffsetY);
      } else {
        this.dustOverlayActor.graphics.isVisible = false;
      }
    }

    const prompt = this.computeNearestPrompt();
    const pSig = prompt ? `${prompt.id}:${prompt.label}` : 'none';
    if (pSig !== this.lastPromptSig) {
      this.lastPromptSig = pSig;
      this.opts.eventBus.emit('ui:promptChanged', { prompt });
    }
  }
}
