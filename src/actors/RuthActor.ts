import * as ex from 'excalibur';
import {
  buildCharacterAnimations,
  type CharacterAnimationSet,
  type LoadedGameAssets
} from '../assets/assetLoader';
import type { Direction, RuthState, Vec2 } from '../core/types';

export interface RuthActorOptions {
  assets: LoadedGameAssets;
  streetAnchor?: Vec2;
  houseAnchor?: Vec2;
}

const REVEALED_TINT = ex.Color.fromRGB(220, 200, 210);

export class RuthActor extends ex.Actor {
  private readonly anims: CharacterAnimationSet;
  private readonly streetAnchor: Vec2;
  private readonly houseAnchor: Vec2;

  private activeGraphic: ex.Graphic | null = null;
  private facing: Direction = 'down';
  private pacePhase = 0;

  constructor(options: RuthActorOptions) {
    const streetPos = options.streetAnchor ?? { x: 13.5 * 16, y: 18.5 * 16 };
    super({
      name: 'ruth-survivor',
      pos: ex.vec(streetPos.x, streetPos.y),
      z: 19,
      collider: ex.Shape.Box(10, 10),
      collisionType: ex.CollisionType.PreventCollision
    });
    this.streetAnchor = streetPos;
    this.houseAnchor = options.houseAnchor ?? { x: 23.5 * 16, y: 12.2 * 16 };
    this.anims = buildCharacterAnimations(options.assets.characters.ruth, 175);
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

  public syncFromState(ruth: RuthState, isDaylight: boolean, elapsedMs: number): void {
    const dt = elapsedMs / 1000;
    const shouldShow =
      (ruth.state === 'MET' && isDaylight) ||
      ruth.state === 'IN_HOUSE' ||
      ruth.state === 'REVEALED';

    this.graphics.isVisible = shouldShow;
    if (!shouldShow) return;

    if (ruth.state === 'MET') {
      // Found outside in daylight on Cimarron Street
      this.pacePhase += dt * 0.7;
      const targetX = this.streetAnchor.x + Math.sin(this.pacePhase) * 10;
      const dx = targetX - this.pos.x;
      this.pos.setTo(targetX, this.streetAnchor.y);
      this.facing = Math.abs(dx) > 0.02 ? (dx < 0 ? 'left' : 'right') : 'down';
      const g = Math.abs(dx) > 0.02 ? this.anims.walk[this.facing] : this.anims.idle[this.facing];
      this.useGraphic(g);
      g.tint = undefined;
      return;
    }

    // IN_HOUSE or REVEALED inside Neville's living room
    this.pos.setTo(this.houseAnchor.x, this.houseAnchor.y);
    this.facing = 'left';
    const g = this.anims.idle.left;
    this.useGraphic(g);
    g.tint = ruth.state === 'REVEALED' ? REVEALED_TINT : undefined;
  }
}
