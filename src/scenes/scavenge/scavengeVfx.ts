import * as ex from 'excalibur';
import { PISTOL_RANGE_PX } from '../../core/constants';
import type { Vec2 } from '../../core/types';

const TRACER_HALF = Math.ceil(PISTOL_RANGE_PX + 12); // 192px covers full pistol reach in all directions
const TRACER_SIZE = TRACER_HALF * 2; // 384x384 fixed canvas (never resizes _bitmap or stale localBounds)

export class PistolTracerActor extends ex.Actor {
  private life = 0;
  private readonly maxLife = 0.16;
  private readonly canvas: ex.Canvas;
  private dx = 20;
  private dy = 0;
  private hitShot = false;
  public inUse = false;

  constructor(name = 'pistol-tracer') {
    super({
      name,
      pos: ex.vec(0, 0),
      anchor: ex.vec(0.5, 0.5),
      rotation: 0,
      z: 94,
      collisionType: ex.CollisionType.PreventCollision
    });

    this.canvas = new ex.Canvas({
      width: TRACER_SIZE,
      height: TRACER_SIZE,
      cache: true,
      smoothing: false,
      draw: (ctx) => {
        ctx.clearRect(0, 0, TRACER_SIZE, TRACER_SIZE);
        const cx = TRACER_HALF;
        const cy = TRACER_HALF;
        ctx.lineCap = 'round';
        ctx.strokeStyle = this.hitShot
          ? 'rgba(255, 200, 75, 0.88)'
          : 'rgba(255, 234, 155, 0.80)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + this.dx, cy + this.dy);
        ctx.stroke();

        ctx.strokeStyle = this.hitShot ? '#fff0a8' : '#fffbe6';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + this.dx, cy + this.dy);
        ctx.stroke();
      }
    });
    this.graphics.use(this.canvas);
    this.graphics.isVisible = false;
  }

  public activate(from: Vec2, to: Vec2, hit: boolean): void {
    const maxReach = TRACER_HALF - 4;
    const rawDx = to.x - from.x;
    const rawDy = to.y - from.y;
    this.dx = Math.max(-maxReach, Math.min(maxReach, rawDx));
    this.dy = Math.max(-maxReach, Math.min(maxReach, rawDy));
    this.hitShot = hit;

    this.pos.setTo(from.x, from.y);
    this.rotation = 0;
    this.scale.setTo(1, 1);
    this.canvas.flagDirty();

    this.graphics.opacity = 1;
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
    this.graphics.opacity = Math.max(0, this.life / this.maxLife);
  }
}

export { PistolTracerActor as ScavengeTracerActor };

export class ScavengeVfxActor extends ex.Actor {
  private life = 0;
  private maxLife = 0.12;
  private startScale = 1;
  private endScale = 1;
  public inUse = false;

  constructor(z = 95) {
    super({
      name: 'scavenge-vfx',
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
