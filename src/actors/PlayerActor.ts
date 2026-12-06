import * as ex from 'excalibur';
import { buildCharacterAnimations, type CharacterAnimationSet } from '../assets/assetLoader';
import { MAP_HEIGHT, MAP_WIDTH } from '../core/constants';
import type { Direction, EquippedTool, GameState, Vec2 } from '../core/types';

export interface PlayerActorOptions {
  pos: ex.Vector;
  spriteSheet: ex.SpriteSheet;
  getState: () => GameState;
  onInteract: () => void;
  onToggleDrag: () => void;
  onAttack: (aimDir: Vec2) => void;
  onSelectTool: (tool: EquippedTool) => void;
  onMoveStep?: (dtSeconds: number, sprinting: boolean) => void;
}

const BASE_WALK_SPEED = 78;
const SPRINT_MULTIPLIER = 1.38;
const DRAG_SPEED_MULTIPLIER = 0.72;

export class PlayerActor extends ex.Actor {
  private readonly anims: CharacterAnimationSet;
  private readonly opts: PlayerActorOptions;
  private pointerSub: ex.Subscription | null = null;

  public facing: Direction = 'down';
  private hurtFlashTimer = 0;
  private wobblePhase = 0;
  private lastPointerWorld: ex.Vector | null = null;
  private pointerMoveSub: ex.Subscription | null = null;

  constructor(options: PlayerActorOptions) {
    super({
      name: 'robert-neville',
      pos: options.pos.clone(),
      z: 20,
      collider: ex.Shape.Box(10, 10),
      collisionType: ex.CollisionType.Active
    });
    this.opts = options;
    this.anims = buildCharacterAnimations(options.spriteSheet, 145);
  }

  override onInitialize(engine: ex.Engine): void {
    this.graphics.use(this.anims.idle.down);

    this.pointerMoveSub = engine.input.pointers.primary.on('move', (evt) => {
      this.lastPointerWorld = evt.worldPos;
    });

    this.pointerSub = engine.input.pointers.primary.on('down', (evt) => {
      if (evt.button !== ex.PointerButton.Left) return;
      const target = evt.nativeEvent.target;
      if (target instanceof HTMLElement && target.tagName !== 'CANVAS') {
        return;
      }
      const state = this.opts.getState();
      if (!state.started || state.paused || !state.survival.alive) return;

      this.lastPointerWorld = evt.worldPos;
      const dx = evt.worldPos.x - this.pos.x;
      const dy = evt.worldPos.y - this.pos.y;
      const len = Math.hypot(dx, dy);
      const aimDir: Vec2 =
        len > 2 ? { x: dx / len, y: dy / len } : this.getFacingVector();
      this.faceVector(aimDir.x, aimDir.y);
      this.opts.onAttack(aimDir);
    });
  }

  override onPreKill(): void {
    this.pointerSub?.close();
    this.pointerSub = null;
    this.pointerMoveSub?.close();
    this.pointerMoveSub = null;
  }

  public flashHurt(): void {
    this.hurtFlashTimer = 0.22;
  }

  public getFacingVector(): Vec2 {
    switch (this.facing) {
      case 'up':
        return { x: 0, y: -1 };
      case 'down':
        return { x: 0, y: 1 };
      case 'left':
        return { x: -1, y: 0 };
      case 'right':
        return { x: 1, y: 0 };
    }
  }

  private faceVector(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) {
      this.facing = dx < 0 ? 'left' : 'right';
    } else if (Math.abs(dy) > 0.01) {
      this.facing = dy < 0 ? 'up' : 'down';
    }
  }

  override onPreUpdate(engine: ex.Engine, elapsed: number): void {
    const dt = elapsed / 1000;
    const state = this.opts.getState();

    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    }

    if (!state.started || state.paused || !state.survival.alive) {
      this.vel.setTo(0, 0);
      this.graphics.use(this.anims.idle[this.facing]);
      return;
    }

    const kb = engine.input.keyboard;

    // Tool switching (1 / 2 / 3)
    if (kb.wasPressed(ex.Keys.Digit1) || kb.wasPressed(ex.Keys.Num1)) {
      this.opts.onSelectTool('stake_hammer');
    } else if (kb.wasPressed(ex.Keys.Digit2) || kb.wasPressed(ex.Keys.Num2)) {
      this.opts.onSelectTool('pistol');
    } else if (kb.wasPressed(ex.Keys.Digit3) || kb.wasPressed(ex.Keys.Num3)) {
      this.opts.onSelectTool('repair_hammer');
    }

    // Contextual interact (E) & Drag/drop (F)
    if (kb.wasPressed(ex.Keys.E)) {
      this.opts.onInteract();
    }
    if (kb.wasPressed(ex.Keys.F)) {
      this.opts.onToggleDrag();
    }

    // Space attack (aims toward facing or last pointer if close)
    if (kb.wasPressed(ex.Keys.Space)) {
      let aimDir = this.getFacingVector();
      if (state.survival.equippedTool === 'pistol' && this.lastPointerWorld) {
        const pdx = this.lastPointerWorld.x - this.pos.x;
        const pdy = this.lastPointerWorld.y - this.pos.y;
        const plen = Math.hypot(pdx, pdy);
        if (plen > 4) {
          aimDir = { x: pdx / plen, y: pdy / plen };
          this.faceVector(aimDir.x, aimDir.y);
        }
      }
      this.opts.onAttack(aimDir);
    }

    // Movement vector (WASD + Arrows)
    let moveX = 0;
    let moveY = 0;
    if (kb.isHeld(ex.Keys.A) || kb.isHeld(ex.Keys.Left)) moveX -= 1;
    if (kb.isHeld(ex.Keys.D) || kb.isHeld(ex.Keys.Right)) moveX += 1;
    if (kb.isHeld(ex.Keys.W) || kb.isHeld(ex.Keys.Up)) moveY -= 1;
    if (kb.isHeld(ex.Keys.S) || kb.isHeld(ex.Keys.Down)) moveY += 1;

    const moving = moveX !== 0 || moveY !== 0;
    const holdingSprint =
      (kb.isHeld(ex.Keys.ShiftLeft) || kb.isHeld(ex.Keys.ShiftRight)) &&
      state.survival.stamina > 8 &&
      !state.survival.draggingVampireId;

    if (moving) {
      const len = Math.hypot(moveX, moveY);
      let nx = moveX / len;
      let ny = moveY / len;

      this.faceVector(nx, ny);

      // Hangover wobble (Ch. 4/5 morning-after unsteadiness)
      if (state.survival.hangoverActive) {
        this.wobblePhase += dt * 7.5;
        const sway = Math.sin(this.wobblePhase) * 0.24;
        const perpX = -ny;
        const perpY = nx;
        nx += perpX * sway;
        ny += perpY * sway;
        const nLen = Math.hypot(nx, ny) || 1;
        nx /= nLen;
        ny /= nLen;
      }

      const dragMult = state.survival.draggingVampireId ? DRAG_SPEED_MULTIPLIER : 1;
      const sprintMult = holdingSprint ? SPRINT_MULTIPLIER : 1;
      const speed =
        BASE_WALK_SPEED *
        state.survival.moveSpeedMultiplier *
        dragMult *
        sprintMult;

      this.vel.setTo(nx * speed, ny * speed);
      const anim = this.anims.walk[this.facing];
      anim.speed = holdingSprint ? 1.35 : state.survival.moveSpeedMultiplier;
      this.graphics.use(anim);
      this.opts.onMoveStep?.(dt, holdingSprint);
    } else {
      this.vel.setTo(0, 0);
      this.graphics.use(this.anims.idle[this.facing]);
    }

    // Clamp to playable world bounds
    this.pos.x = Math.max(8, Math.min(MAP_WIDTH - 8, this.pos.x));
    this.pos.y = Math.max(8, Math.min(MAP_HEIGHT - 8, this.pos.y));

    // Visual hurt flash without per-frame Color allocation
    const currentGraphic = this.graphics.current;
    if (currentGraphic) {
      currentGraphic.tint = this.hurtFlashTimer > 0 ? HURT_TINT : undefined;
    }
  }
}

const HURT_TINT = ex.Color.fromRGB(255, 110, 110);
