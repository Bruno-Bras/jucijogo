import * as ex from 'excalibur';
import {
  buildCharacterAnimations,
  type CharacterAnimationSet,
  type LoadedGameAssets
} from '../assets/assetLoader';
import type { Direction, DogState, Vec2 } from '../core/types';

export interface DogActorOptions {
  assets: LoadedGameAssets;
  streetAnchor?: Vec2;
  houseAnchor?: Vec2;
}

const SICK_TINT = ex.Color.fromRGB(160, 175, 130);
const WARY_TINT = ex.Color.fromRGB(220, 210, 195);

export class DogActor extends ex.Actor {
  private readonly anims: CharacterAnimationSet;
  private readonly streetAnchor: Vec2;
  private readonly houseAnchor: Vec2;
  private readonly trustIndicator: ex.Label;

  private activeGraphic: ex.Graphic | null = null;
  private facing: Direction = 'down';
  private wanderPhase = 0;

  constructor(options: DogActorOptions) {
    const anchor = options.streetAnchor ?? { x: 26.5 * 16, y: 18.2 * 16 };
    super({
      name: 'stray-dog',
      pos: ex.vec(anchor.x, anchor.y),
      z: 18,
      collider: ex.Shape.Box(10, 10),
      collisionType: ex.CollisionType.PreventCollision
    });
    this.streetAnchor = anchor;
    this.houseAnchor = options.houseAnchor ?? { x: 20.5 * 16, y: 12.8 * 16 };
    this.anims = buildCharacterAnimations(options.assets.characters.dog, 170);

    this.trustIndicator = new ex.Label({
      text: '',
      pos: ex.vec(0, -10),
      z: 2,
      font: new ex.Font({
        family: 'monospace',
        size: 6,
        unit: ex.FontUnit.Px,
        bold: true,
        textAlign: ex.TextAlign.Center,
        baseAlign: ex.BaseAlign.Middle,
        color: ex.Color.fromRGB(242, 224, 155),
        strokeColor: ex.Color.fromRGB(16, 12, 14),
        lineWidth: 2,
        filtering: ex.ImageFiltering.Pixel
      })
    });
    this.trustIndicator.graphics.isVisible = false;
    this.addChild(this.trustIndicator);
  }

  private useGraphic(next: ex.Graphic): void {
    if (this.activeGraphic === next) return;
    if (this.activeGraphic) {
      this.activeGraphic.tint = undefined;
    }
    this.activeGraphic = next;
    this.graphics.use(next);
  }

  override onInitialize(): void {
    this.useGraphic(this.anims.idle.down);
  }

  public syncFromState(dog: DogState, isDaylight: boolean, elapsedMs: number): void {
    const dt = elapsedMs / 1000;
    const shouldShow =
      dog.state === 'TRUSTING' ||
      dog.state === 'SICK' ||
      (dog.state === 'WARY' && isDaylight);

    this.graphics.isVisible = shouldShow;
    if (!shouldShow) {
      this.trustIndicator.graphics.isVisible = false;
      return;
    }

    if (dog.state === 'SICK') {
      this.pos.setTo(this.houseAnchor.x, this.houseAnchor.y);
      this.facing = 'down';
      const g = this.anims.idle.down;
      this.useGraphic(g);
      g.tint = SICK_TINT;
      g.rotation = Math.PI * 0.45;
      this.trustIndicator.text = '...';
      this.trustIndicator.graphics.isVisible = true;
      return;
    }

    if (dog.state === 'TRUSTING') {
      // Stays near Neville inside living room or follows porch area gently
      this.wanderPhase += dt * 1.1;
      const targetX = this.houseAnchor.x + Math.sin(this.wanderPhase) * 14;
      const targetY = this.houseAnchor.y + Math.cos(this.wanderPhase * 0.7) * 6;
      const dx = targetX - this.pos.x;
      const dy = targetY - this.pos.y;
      this.pos.setTo(targetX, targetY);
      const moving = Math.hypot(dx, dy) > 0.08;
      if (moving) {
        this.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      }
      const g = moving ? this.anims.walk[this.facing] : this.anims.idle[this.facing];
      this.useGraphic(g);
      g.tint = undefined;
      g.rotation = 0;
      this.trustIndicator.graphics.isVisible = false;
      return;
    }

    // WARY: pacing cautiously along Cimarron street/sidewalk by day
    this.wanderPhase += dt * 0.9;
    const targetX = this.streetAnchor.x + Math.sin(this.wanderPhase) * 28;
    const targetY = this.streetAnchor.y + Math.cos(this.wanderPhase * 1.3) * 4;
    const dx = targetX - this.pos.x;
    this.pos.setTo(targetX, targetY);
    this.facing = dx < -0.02 ? 'left' : dx > 0.02 ? 'right' : 'down';
    const g = Math.abs(dx) > 0.02 ? this.anims.walk[this.facing] : this.anims.idle[this.facing];
    this.useGraphic(g);
    g.tint = WARY_TINT;
    g.rotation = 0;
    this.trustIndicator.text = '?';
    this.trustIndicator.graphics.isVisible = true;
  }
}
