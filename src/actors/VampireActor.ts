import * as ex from 'excalibur';
import {
  buildCharacterAnimations,
  type CharacterAnimationSet,
  type LoadedGameAssets
} from '../assets/assetLoader';
import type { Direction, VampireEntityState, Vec2 } from '../core/types';

const HIT_FLASH_TINT = ex.Color.fromRGB(255, 255, 255);
const COMA_TINT = ex.Color.fromRGB(165, 175, 195);
const STUN_TINT = ex.Color.fromRGB(220, 210, 130);
const BURN_TINT_A = ex.Color.fromRGB(255, 110, 45);
const BURN_TINT_B = ex.Color.fromRGB(255, 220, 95);
const GARLIC_TINT = ex.Color.fromRGB(170, 220, 155);
const BEN_BADGE_COLOR = ex.Color.fromRGB(255, 222, 140);
const COMA_TEXT_COLOR = ex.Color.fromRGB(185, 215, 255);
const STROKE_DARK = ex.Color.fromRGB(16, 12, 14);

const HIT_FLASH_DURATION = 0.085; // ~80ms crisp white impact flash
const KNOCKBACK_DECAY_RATE = 36; // px/s recovery
const KNOCKBACK_IMPULSE_PX = 6;

let sharedFlameGraphic: ex.Canvas | null = null;
function getFlameGraphic(): ex.Canvas {
  if (!sharedFlameGraphic) {
    sharedFlameGraphic = new ex.Canvas({
      width: 10,
      height: 10,
      cache: true,
      smoothing: false,
      filtering: ex.ImageFiltering.Pixel,
      draw: (ctx) => {
        ctx.fillStyle = '#ff5412';
        ctx.fillRect(3, 2, 4, 7);
        ctx.fillRect(2, 4, 6, 4);
        ctx.fillStyle = '#ffcf40';
        ctx.fillRect(4, 4, 2, 4);
      }
    });
  }
  return sharedFlameGraphic;
}

function selectSheetForVampire(
  entity: VampireEntityState,
  assets: LoadedGameAssets
): ex.SpriteSheet {
  if (entity.type === 'BEN_CORTMAN') {
    return assets.characters.zombie_brute;
  }
  const pool = [
    assets.characters.zombie_civilian,
    assets.characters.zombie_jogger,
    assets.characters.zombie_construction
  ];
  let hash = 0;
  for (let i = 0; i < entity.id.length; i++) {
    hash = (hash * 31 + entity.id.charCodeAt(i)) | 0;
  }
  return pool[Math.abs(hash) % pool.length];
}

export class VampireActor extends ex.Actor {
  public readonly vampireId: string;
  private readonly anims: CharacterAnimationSet;
  private readonly comaBadge: ex.Label;
  private readonly burnBadge: ex.Actor;
  private readonly stunStarsBadge: ex.Actor;
  private readonly speechLabel: ex.Label;

  private facing: Direction = 'down';
  private activeGraphic: ex.Graphic | null = null;
  private renderedTaunt: string | null = null;
  private tauntTimer = 0;
  private burnFlickerTimer = 0;
  private hitFlashTimer = 0;
  private stunStarsTimer = 0;
  private stunOrbitPhase = 0;
  private knockbackX = 0;
  private knockbackY = 0;
  private lastX: number;
  private lastY: number;

  constructor(entity: VampireEntityState, assets: LoadedGameAssets) {
    super({
      name: `vampire-${entity.id}`,
      pos: ex.vec(entity.pos.x, entity.pos.y),
      z: 19,
      collider: ex.Shape.Box(10, 10),
      collisionType: ex.CollisionType.PreventCollision
    });
    this.vampireId = entity.id;
    this.lastX = entity.pos.x;
    this.lastY = entity.pos.y;

    const sheet = selectSheetForVampire(entity, assets);
    this.anims = buildCharacterAnimations(sheet, 180);

    this.comaBadge = new ex.Label({
      text: 'Zzz',
      pos: ex.vec(0, -11),
      z: 2,
      font: new ex.Font({
        family: 'monospace',
        size: 6,
        unit: ex.FontUnit.Px,
        bold: true,
        textAlign: ex.TextAlign.Center,
        baseAlign: ex.BaseAlign.Middle,
        color: COMA_TEXT_COLOR,
        strokeColor: STROKE_DARK,
        lineWidth: 2,
        filtering: ex.ImageFiltering.Pixel
      })
    });
    this.comaBadge.graphics.isVisible = false;
    this.addChild(this.comaBadge);

    this.burnBadge = new ex.Actor({
      pos: ex.vec(0, -10),
      z: 2,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.burnBadge.graphics.use(getFlameGraphic());
    this.burnBadge.graphics.isVisible = false;
    this.addChild(this.burnBadge);

    this.stunStarsBadge = new ex.Actor({
      pos: ex.vec(0, -11),
      z: 3,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.stunStarsBadge.graphics.use(assets.procedural.stun_stars);
    this.stunStarsBadge.graphics.isVisible = false;
    this.addChild(this.stunStarsBadge);

    this.speechLabel = new ex.Label({
      text: '',
      pos: ex.vec(0, -17),
      z: 3,
      maxWidth: 112,
      font: new ex.Font({
        family: 'monospace',
        size: 6,
        unit: ex.FontUnit.Px,
        bold: true,
        textAlign: ex.TextAlign.Center,
        baseAlign: ex.BaseAlign.Bottom,
        color: BEN_BADGE_COLOR,
        strokeColor: STROKE_DARK,
        lineWidth: 2,
        filtering: ex.ImageFiltering.Pixel
      })
    });
    this.speechLabel.graphics.isVisible = false;
    this.addChild(this.speechLabel);
  }

  private useGraphic(next: ex.Graphic): void {
    if (this.activeGraphic === next) return;
    if (this.activeGraphic) {
      this.activeGraphic.tint = undefined;
      this.activeGraphic.rotation = 0;
    }
    this.activeGraphic = next;
    this.graphics.use(next);
  }

  override onInitialize(): void {
    this.useGraphic(this.anims.idle.down);
  }

  public triggerHitFeedback(impulseDir?: Vec2, showStunStars = false): void {
    this.hitFlashTimer = HIT_FLASH_DURATION;
    if (impulseDir) {
      const len = Math.hypot(impulseDir.x, impulseDir.y);
      if (len > 1e-4) {
        this.knockbackX = (impulseDir.x / len) * KNOCKBACK_IMPULSE_PX;
        this.knockbackY = (impulseDir.y / len) * KNOCKBACK_IMPULSE_PX;
      }
    } else {
      this.knockbackY = -KNOCKBACK_IMPULSE_PX * 0.7;
    }
    if (showStunStars) {
      this.stunStarsTimer = Math.max(this.stunStarsTimer, 1.4);
    }
  }

  public syncFromState(entity: VampireEntityState, elapsedMs: number): void {
    const dt = elapsedMs / 1000;
    const dx = entity.pos.x - this.lastX;
    const dy = entity.pos.y - this.lastY;
    this.lastX = entity.pos.x;
    this.lastY = entity.pos.y;

    // Smoothly decay visual hit knockback without fighting simulation pos
    if (this.knockbackX !== 0 || this.knockbackY !== 0) {
      const mag = Math.hypot(this.knockbackX, this.knockbackY);
      const decay = KNOCKBACK_DECAY_RATE * dt;
      if (mag <= decay) {
        this.knockbackX = 0;
        this.knockbackY = 0;
      } else {
        const scale = (mag - decay) / mag;
        this.knockbackX *= scale;
        this.knockbackY *= scale;
      }
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    }
    if (this.stunStarsTimer > 0) {
      this.stunStarsTimer = Math.max(0, this.stunStarsTimer - dt);
    }

    this.pos.setTo(entity.pos.x + this.knockbackX, entity.pos.y + this.knockbackY);

    if (entity.state === 'DEAD') {
      this.graphics.isVisible = false;
      this.comaBadge.graphics.isVisible = false;
      this.burnBadge.graphics.isVisible = false;
      this.stunStarsBadge.graphics.isVisible = false;
      this.speechLabel.graphics.isVisible = false;
      return;
    }

    this.graphics.isVisible = true;

    const movedSq = dx * dx + dy * dy;
    const isMoving = movedSq > 0.04 && !entity.isDragged;
    if (isMoving) {
      if (Math.abs(dx) > Math.abs(dy)) {
        this.facing = dx < 0 ? 'left' : 'right';
      } else {
        this.facing = dy < 0 ? 'up' : 'down';
      }
    }

    const activeGraphic = isMoving
      ? this.anims.walk[this.facing]
      : this.anims.idle[this.facing];
    this.useGraphic(activeGraphic);

    // State-specific badges, rotation & tint (zero allocations)
    const lyingDown = entity.state === 'COMA_DAY' || entity.state === 'STUNNED';
    activeGraphic.rotation = lyingDown ? Math.PI / 2 : 0;

    const isBurning = entity.state === 'BURNING_IN_SUN' || entity.sunExposureTimer > 0;
    this.comaBadge.graphics.isVisible = entity.state === 'COMA_DAY' && !isBurning;
    this.burnBadge.graphics.isVisible = isBurning;

    const showStunStars =
      !isBurning && (entity.state === 'STUNNED' || this.stunStarsTimer > 0);
    this.stunStarsBadge.graphics.isVisible = showStunStars;
    if (showStunStars) {
      this.stunOrbitPhase += dt * 7.5;
      this.stunStarsBadge.pos.setTo(
        Math.cos(this.stunOrbitPhase) * 2.5,
        -11 + Math.sin(this.stunOrbitPhase * 1.5) * 1.2
      );
    }

    if (this.hitFlashTimer > 0) {
      activeGraphic.tint = HIT_FLASH_TINT;
    } else if (isBurning) {
      this.burnFlickerTimer += dt;
      activeGraphic.tint =
        Math.floor(this.burnFlickerTimer * 12) % 2 === 0 ? BURN_TINT_A : BURN_TINT_B;
    } else if (entity.state === 'STUNNED') {
      activeGraphic.tint = STUN_TINT;
    } else if (entity.state === 'COMA_DAY') {
      activeGraphic.tint = COMA_TINT;
    } else if (entity.state === 'REPELLED_BY_GARLIC') {
      activeGraphic.tint = GARLIC_TINT;
    } else {
      activeGraphic.tint = undefined;
    }

    // Update Ben Cortman / vampire speech timer (rendered above night lighting by CimarronScene)
    if (entity.lastTaunt !== this.renderedTaunt) {
      this.renderedTaunt = entity.lastTaunt;
      if (entity.lastTaunt) {
        this.speechLabel.text = entity.lastTaunt;
        this.tauntTimer = 4.8;
      } else {
        this.speechLabel.text = '';
        this.tauntTimer = 0;
      }
    }

    if (this.tauntTimer > 0) {
      this.tauntTimer = Math.max(0, this.tauntTimer - dt);
    }
    this.speechLabel.graphics.isVisible = false;
  }

  public getVisibleTaunt(): string | null {
    if (
      this.tauntTimer > 0 &&
      this.renderedTaunt &&
      this.graphics.isVisible
    ) {
      return this.renderedTaunt;
    }
    return null;
  }
}
