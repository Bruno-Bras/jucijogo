import * as ex from 'excalibur';
import type { LoadedGameAssets } from '../assets/assetLoader';
import { applyVampireDamage } from '../combat/CombatSystem';
import { MAP_HEIGHT, MAP_WIDTH, formatClock } from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, VampireEntityState, Vec2 } from '../core/types';

export interface JeepActorOptions {
  pos: ex.Vector;
  assets: LoadedGameAssets;
  getState: () => GameState;
  eventBus: TypedEventBus;
  getVampires?: () => VampireEntityState[];
  bounds?: { width: number; height: number };
  onExitJeep?: (jeepPos: Vec2, exitPos: Vec2) => void;
  onDriveStep?: (dtSeconds: number, speed: number, fuelBurned: number) => void;
  onHornLure?: (jeepPos: Vec2) => void;
}

const JEEP_MAX_SPEED = 148;
const JEEP_ACCEL = 240;
const JEEP_DECEL = 290;
const JEEP_FUEL_PER_SECOND = 0.65;
const JEEP_RAM_MIN_SPEED = 45;
const JEEP_RAM_RADIUS_PX = 25;
const JEEP_RAM_COOLDOWN_SEC = 0.85;
const JEEP_HORN_COOLDOWN_SEC = 2.4;

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class JeepActor extends ex.Actor {
  private readonly opts: JeepActorOptions;
  private readonly headlightsActor: ex.Actor;
  private readonly ramCooldowns = new Map<string, number>();

  private occupied = false;
  private justEntered = false;
  private speed = 0;
  private headingAngle = 0; // 0 = facing UP (matches jeep_willy procedural sprite)
  private hornCooldown = 0;
  private emptyFuelWarned = false;
  private manualHeadlights = false;

  constructor(options: JeepActorOptions) {
    super({
      name: 'willys-jeep',
      pos: options.pos.clone(),
      z: 18,
      collider: ex.Shape.Box(24, 24),
      collisionType: ex.CollisionType.Fixed
    });
    this.opts = options;
    this.graphics.use(options.assets.procedural.jeep_willy);

    this.headlightsActor = new ex.Actor({
      name: 'jeep-headlights',
      pos: ex.vec(0, -21),
      anchor: ex.vec(0.5, 1),
      z: 88,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.headlightsActor.graphics.use(options.assets.procedural.jeep_headlights);
    this.headlightsActor.graphics.isVisible = false;
    this.addChild(this.headlightsActor);
  }

  public isOccupied(): boolean {
    return this.occupied;
  }

  public getCurrentSpeed(): number {
    return this.speed;
  }

  public enterJeep(): void {
    this.occupied = true;
    this.justEntered = true;
    this.body.collisionType = ex.CollisionType.Active;
    this.emptyFuelWarned = false;
  }

  public exitJeep(): void {
    if (!this.occupied) return;
    this.occupied = false;
    this.speed = 0;
    this.vel.setTo(0, 0);
    this.body.collisionType = ex.CollisionType.Fixed;
    this.headlightsActor.graphics.isVisible = false;

    const bounds = this.opts.bounds ?? { width: MAP_WIDTH, height: MAP_HEIGHT };
    // Place Neville safely to the driver side (left relative to jeep heading)
    const sideAngle = this.headingAngle - Math.PI;
    const rawExitX = this.pos.x + Math.cos(sideAngle) * 24;
    const rawExitY = this.pos.y + Math.sin(sideAngle) * 24;
    const exitPos: Vec2 = {
      x: Math.max(16, Math.min(bounds.width - 16, rawExitX)),
      y: Math.max(16, Math.min(bounds.height - 16, rawExitY))
    };
    this.opts.onExitJeep?.({ x: this.pos.x, y: this.pos.y }, exitPos);
  }

  public getForwardVector(): Vec2 {
    // headingAngle 0 => UP (0, -1)
    return {
      x: Math.sin(this.headingAngle),
      y: -Math.cos(this.headingAngle)
    };
  }

  private updateHeadlights(state: GameState): void {
    const hasFuel = state.phase2Hooks.jeep.fuel > 0;
    const needsLights =
      !state.time.isDaylight ||
      state.time.phase === 'DUSK' ||
      state.time.weather === 'DUST_STORM' ||
      this.manualHeadlights;
    this.headlightsActor.graphics.isVisible = this.occupied && hasFuel && needsLights;
  }

  private handleRamming(state: GameState): void {
    if (this.speed < JEEP_RAM_MIN_SPEED) return;

    const vampires = this.opts.getVampires ? this.opts.getVampires() : state.vampires;
    const bounds = this.opts.bounds ?? { width: MAP_WIDTH, height: MAP_HEIGHT };
    const forward = this.getForwardVector();

    for (const v of vampires) {
      if (v.state === 'DEAD' || v.state === 'COMA_DAY') continue;
      const cd = this.ramCooldowns.get(v.id) ?? 0;
      if (cd > 0) continue;

      const dx = v.pos.x - this.pos.x;
      const dy = v.pos.y - this.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > JEEP_RAM_RADIUS_PX) continue;

      this.ramCooldowns.set(v.id, JEEP_RAM_COOLDOWN_SEC);

      const res = applyVampireDamage(v, 'MELEE', 52, 1, this.opts.eventBus);
      const pushDirX = dist > 1 ? dx / dist : forward.x;
      const pushDirY = dist > 1 ? dy / dist : forward.y;

      v.pos.x = Math.max(16, Math.min(bounds.width - 16, v.pos.x + pushDirX * 26));
      v.pos.y = Math.max(16, Math.min(bounds.height - 16, v.pos.y + pushDirY * 26));

      this.opts.eventBus.emit('combat:hit', {
        pos: { ...v.pos },
        targetId: v.id,
        damageType: 'MELEE',
        dir: { x: pushDirX, y: pushDirY },
        immune: res.immuneToBullet,
        killed: res.killed
      });

      state.phase2Hooks.jeep.condition = Math.max(15, state.phase2Hooks.jeep.condition - 1);
      this.speed *= 0.68;
      this.scene?.camera.shake(2.5, 2.5, 130);

      this.opts.eventBus.emit('narrative:log', {
        text: res.killed
          ? `O Jipe Willys atropelou ${v.name}!`
          : `Você arremessou ${v.name} com o para-choque do jipe!`,
        severity: 'info',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
    }
  }

  private triggerHornLure(state: GameState): void {
    if (this.hornCooldown > 0) return;
    this.hornCooldown = JEEP_HORN_COOLDOWN_SEC;

    const vampires = this.opts.getVampires ? this.opts.getVampires() : state.vampires;
    let luredCount = 0;
    for (const v of vampires) {
      if (v.state === 'DEAD' || v.state === 'COMA_DAY') continue;
      const dist = Math.hypot(v.pos.x - this.pos.x, v.pos.y - this.pos.y);
      if (dist <= 260) {
        v.state = 'STALKING';
        const step = Math.min(dist * 0.25, 22);
        if (dist > 32) {
          v.pos.x += ((this.pos.x - v.pos.x) / dist) * step;
          v.pos.y += ((this.pos.y - v.pos.y) / dist) * step;
        }
        luredCount += 1;
      }
    }

    this.opts.onHornLure?.({ x: this.pos.x, y: this.pos.y });
    this.opts.eventBus.emit('narrative:log', {
      text:
        luredCount > 0
          ? state.time.isDaylight
            ? `Buzina do jipe! ${luredCount} infectado(s) atraído(s).`
            : `Buzina e faróis! ${luredCount} infectado(s) atraído(s) para longe da casa.`
          : state.time.isDaylight
            ? 'Você tocou a buzina do Jipe Willys; o som ecoou pela rua deserta.'
            : 'Você tocou a buzina do Jipe Willys na escuridão.',
      severity: 'info',
      timestamp: formatClock(state.time.timeOfDayMinutes)
    });
  }

  override onPreUpdate(engine: ex.Engine, elapsedMs: number): void {
    const dt = Math.min(0.1, elapsedMs / 1000);
    const state = this.opts.getState();

    // Tick cooldowns
    if (this.hornCooldown > 0) {
      this.hornCooldown = Math.max(0, this.hornCooldown - dt);
    }
    for (const [id, cd] of this.ramCooldowns.entries()) {
      const next = cd - dt;
      if (next <= 0) {
        this.ramCooldowns.delete(id);
      } else {
        this.ramCooldowns.set(id, next);
      }
    }

    if (!this.occupied || !state.started || state.paused || !state.survival.alive) {
      this.speed = 0;
      this.vel.setTo(0, 0);
      this.headlightsActor.graphics.isVisible = false;
      return;
    }

    if (this.justEntered) {
      this.justEntered = false;
      return;
    }

    const kb = engine.input.keyboard;

    if (kb.wasPressed(ex.Keys.E)) {
      this.exitJeep();
      return;
    }
    if (kb.wasPressed(ex.Keys.F)) {
      this.manualHeadlights = !this.manualHeadlights;
    }
    if (kb.wasPressed(ex.Keys.Space)) {
      this.triggerHornLure(state);
    }

    let ix = 0;
    let iy = 0;
    if (kb.isHeld(ex.Keys.A) || kb.isHeld(ex.Keys.Left)) ix -= 1;
    if (kb.isHeld(ex.Keys.D) || kb.isHeld(ex.Keys.Right)) ix += 1;
    if (kb.isHeld(ex.Keys.W) || kb.isHeld(ex.Keys.Up)) iy -= 1;
    if (kb.isHeld(ex.Keys.S) || kb.isHeld(ex.Keys.Down)) iy += 1;

    const hasInput = ix !== 0 || iy !== 0;
    const fuel = state.phase2Hooks.jeep.fuel;

    if (hasInput && fuel <= 0) {
      if (!this.emptyFuelWarned) {
        this.emptyFuelWarned = true;
        this.opts.eventBus.emit('narrative:log', {
          text: 'O Jipe Willys engasgou — tanque vazio! Saia com [E] e abasteça com um galão.',
          severity: 'warning',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
      }
      this.speed = Math.max(0, this.speed - JEEP_DECEL * dt);
    } else if (hasInput) {
      this.emptyFuelWarned = false;
      const targetAngle = Math.atan2(iy, ix) + Math.PI / 2;
      const diff = normalizeAngleDiff(targetAngle, this.headingAngle);
      const turnRate = 7.5 * dt;
      this.headingAngle += Math.abs(diff) <= turnRate ? diff : Math.sign(diff) * turnRate;
      this.rotation = this.headingAngle;

      this.speed = Math.min(JEEP_MAX_SPEED, this.speed + JEEP_ACCEL * dt);

      const burned = JEEP_FUEL_PER_SECOND * dt;
      const nextFuel = Math.max(0, state.phase2Hooks.jeep.fuel - burned);
      state.phase2Hooks.jeep.fuel = nextFuel;
      state.phase2Hooks.jeepFuel = nextFuel;
      this.opts.onDriveStep?.(dt, this.speed, burned);
    } else {
      this.speed = Math.max(0, this.speed - JEEP_DECEL * dt);
    }

    const forward = this.getForwardVector();
    this.vel.setTo(forward.x * this.speed, forward.y * this.speed);

    const bounds = this.opts.bounds ?? { width: MAP_WIDTH, height: MAP_HEIGHT };
    this.pos.x = Math.max(20, Math.min(bounds.width - 20, this.pos.x));
    this.pos.y = Math.max(24, Math.min(bounds.height - 24, this.pos.y));

    this.updateHeadlights(state);
    this.handleRamming(state);
  }
}
