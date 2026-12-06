import * as ex from 'excalibur';
import {
  buildCharacterAnimations,
  type CharacterAnimationSet,
  type LoadedGameAssets
} from '../assets/assetLoader';
import type { Direction, VampireEntityState } from '../core/types';

const COMA_TINT = ex.Color.fromRGB(165, 175, 195);
const STUN_TINT = ex.Color.fromRGB(220, 210, 130);
const BURN_TINT_A = ex.Color.fromRGB(255, 110, 45);
const BURN_TINT_B = ex.Color.fromRGB(255, 220, 95);
const GARLIC_TINT = ex.Color.fromRGB(170, 220, 155);
const BEN_BADGE_COLOR = ex.Color.fromRGB(255, 222, 140);
const COMA_TEXT_COLOR = ex.Color.fromRGB(185, 215, 255);
const STROKE_DARK = ex.Color.fromRGB(16, 12, 14);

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
  private readonly speechLabel: ex.Label;

  private facing: Direction = 'down';
  private renderedTaunt: string | null = null;
  private tauntTimer = 0;
  private burnFlickerTimer = 0;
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

  override onInitialize(): void {
    this.graphics.use(this.anims.idle.down);
  }

  public syncFromState(entity: VampireEntityState, elapsedMs: number): void {
    const dt = elapsedMs / 1000;
    const dx = entity.pos.x - this.lastX;
    const dy = entity.pos.y - this.lastY;
    this.lastX = entity.pos.x;
    this.lastY = entity.pos.y;

    this.pos.setTo(entity.pos.x, entity.pos.y);

    if (entity.state === 'DEAD') {
      this.graphics.isVisible = false;
      this.comaBadge.graphics.isVisible = false;
      this.burnBadge.graphics.isVisible = false;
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
    this.graphics.use(activeGraphic);

    // State-specific badges, rotation & tint (zero allocations)
    const lyingDown = entity.state === 'COMA_DAY' || entity.state === 'STUNNED';
    activeGraphic.rotation = lyingDown ? Math.PI / 2 : 0;

    this.comaBadge.graphics.isVisible = entity.state === 'COMA_DAY';
    this.burnBadge.graphics.isVisible = entity.state === 'BURNING_IN_SUN';

    if (entity.state === 'BURNING_IN_SUN') {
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

    // Update Ben Cortman / vampire speech label ONLY when lastTaunt changes
    if (entity.lastTaunt !== this.renderedTaunt) {
      this.renderedTaunt = entity.lastTaunt;
      if (entity.lastTaunt) {
        this.speechLabel.text = entity.lastTaunt;
        this.tauntTimer = 4.6;
      } else {
        this.speechLabel.text = '';
        this.tauntTimer = 0;
      }
    }

    if (this.tauntTimer > 0) {
      this.tauntTimer = Math.max(0, this.tauntTimer - dt);
    }
    this.speechLabel.graphics.isVisible =
      this.tauntTimer > 0 &&
      entity.state !== 'COMA_DAY' &&
      entity.state !== 'BURNING_IN_SUN' &&
      Boolean(this.renderedTaunt);
  }
}
