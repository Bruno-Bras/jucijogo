import {
  DARK_INDOOR_ZONES,
  MELEE_BASE_DAMAGE,
  MUZZLE_FORWARD_OFFSET_PX,
  MUZZLE_HAND_Y_OFFSET_PX,
  PISTOL_BASE_DAMAGE,
  PISTOL_RANGE_PX,
  STAKE_RANGE_PX,
  TILE_SIZE,
  UNDEAD_BULLET_STUN_SECONDS,
  formatClock
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  DamageType,
  EquippedTool,
  GameState,
  Rect,
  VampireEntityState,
  Vec2
} from '../core/types';

export interface VampireDamageResult {
  damageDealt: number;
  killed: boolean;
  immuneToBullet: boolean;
  stunned: boolean;
}

export interface PlayerAttackResult {
  attacked: boolean;
  tool: EquippedTool;
  hit: boolean;
  killed: boolean;
  stunned: boolean;
  targetId: string | null;
}

const POINT_BLANK_RADIUS_PX = 16;
const PISTOL_AIM_MIN_DOT = 0.72;
const PISTOL_AIM_MAX_PERP_PX = 20;

export function isPointInRect(p: Vec2, rect: Rect): boolean {
  return (
    p.x >= rect.x &&
    p.x <= rect.x + rect.width &&
    p.y >= rect.y &&
    p.y <= rect.y + rect.height
  );
}

export function isPositionInSunlight(
  pos: Vec2,
  isDaylight: boolean,
  darkZones: readonly Rect[] = DARK_INDOOR_ZONES
): boolean {
  if (!isDaylight) return false;
  return !darkZones.some((zone) => isPointInRect(pos, zone));
}

function tileRect(c1: number, r1: number, c2: number, r2: number): Rect {
  return {
    x: c1 * TILE_SIZE,
    y: r1 * TILE_SIZE,
    width: (c2 - c1 + 1) * TILE_SIZE,
    height: (r2 - r1 + 1) * TILE_SIZE
  };
}

function segmentIntersectsRect(a: Vec2, b: Vec2, rect: Rect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;

  const checks: Array<[number, number]> = [
    [-dx, a.x - rect.x],
    [dx, rect.x + rect.width - a.x],
    [-dy, a.y - rect.y],
    [dy, rect.y + rect.height - a.y]
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }

  return t0 <= t1;
}

export function getSolidWallRects(state: GameState, includeChainlinkFence = false): Rect[] {
  const w = state.house.windows;
  const walls: Rect[] = [
    // Neville's House North (row 6, back door col 20, win-back-1 col 23)
    tileRect(15, 6, 19, 6),
    tileRect(21, 6, 22, 6),
    tileRect(24, 6, 28, 6),
    // Neville's House South (row 15, front door col 21, win-front-1 col 17, win-front-2 col 25)
    tileRect(15, 15, 16, 15),
    tileRect(18, 15, 20, 15),
    tileRect(22, 15, 24, 15),
    tileRect(26, 15, 28, 15),
    // Neville's House West (col 15, win-west-1 row 8, win-west-2 row 13)
    tileRect(15, 7, 15, 7),
    tileRect(15, 9, 15, 12),
    tileRect(15, 14, 15, 14),
    // Neville's House East (col 28, win-east-1 row 7, garage doorway rows 12..13 open)
    tileRect(28, 8, 28, 11),
    tileRect(28, 14, 28, 14),
    // Interior dividers
    tileRect(16, 10, 18, 10),
    tileRect(22, 7, 22, 8),
    // Garage perimeter (door col 31)
    tileRect(29, 8, 33, 8),
    tileRect(33, 9, 33, 15),
    tileRect(29, 15, 30, 15),
    tileRect(32, 15, 32, 15),
    // West Neighbor House (doorway cols 6..7 row 14)
    tileRect(3, 7, 10, 7),
    tileRect(3, 8, 3, 14),
    tileRect(10, 8, 10, 14),
    tileRect(4, 14, 5, 14),
    tileRect(8, 14, 9, 14),
    // East Neighbor House (doorway cols 40..41 row 14)
    tileRect(37, 7, 44, 7),
    tileRect(37, 8, 37, 14),
    tileRect(44, 8, 44, 14),
    tileRect(38, 14, 39, 14),
    tileRect(42, 14, 43, 14),
    // Ben's Shelter (doorway col 43 row 26)
    tileRect(41, 26, 41, 29),
    tileRect(45, 26, 45, 29),
    tileRect(42, 29, 44, 29),
    tileRect(42, 26, 42, 26),
    tileRect(44, 26, 44, 26),
    // Burned cars on Cimarron Street
    { x: 10 * TILE_SIZE - 21, y: 21.5 * TILE_SIZE - 11, width: 42, height: 22 },
    { x: 34 * TILE_SIZE - 21, y: 23.5 * TILE_SIZE - 11, width: 42, height: 22 },
    { x: 16 * TILE_SIZE - 11, y: 28 * TILE_SIZE - 20, width: 22, height: 40 }
  ];

  if (state.house.doorBarred && state.house.doorHealth > 0) walls.push(tileRect(21, 15, 21, 15));
  if (state.house.backDoorBarred && state.house.backDoorHealth > 0) walls.push(tileRect(20, 6, 20, 6));
  if (state.house.garageDoorClosed) walls.push(tileRect(31, 15, 31, 15));
  if (!w['win-back-1'].breached) walls.push(tileRect(23, 6, 23, 6));
  if (!w['win-front-1'].breached) walls.push(tileRect(17, 15, 17, 15));
  if (!w['win-front-2'].breached) walls.push(tileRect(25, 15, 25, 15));
  if (!w['win-west-1'].breached) walls.push(tileRect(15, 8, 15, 8));
  if (!w['win-west-2'].breached) walls.push(tileRect(15, 13, 15, 13));
  if (!w['win-east-1'].breached) walls.push(tileRect(28, 7, 28, 7));

  if (includeChainlinkFence) {
    // Greenhouse chainlink fence (north gate col 21 row 2)
    walls.push(
      tileRect(17, 2, 20, 2),
      tileRect(22, 2, 26, 2),
      tileRect(17, 3, 17, 5),
      tileRect(26, 3, 26, 5)
    );
  }

  return walls;
}

export function hasLineOfSight(
  from: Vec2,
  to: Vec2,
  state: GameState,
  includeChainlinkFence = false,
  wallRectsOverride?: readonly Rect[]
): boolean {
  const walls = wallRectsOverride ?? getSolidWallRects(state, includeChainlinkFence);
  return !walls.some((wall) => segmentIntersectsRect(from, to, wall));
}

function emitKilledEvents(
  vampire: VampireEntityState,
  cause: DamageType,
  bus?: TypedEventBus
): void {
  const pos = { ...vampire.pos };
  bus?.emit('vampire:damaged', {
    vampireId: vampire.id,
    type: vampire.type,
    damageType: cause,
    killed: true,
    immuneToBullet: false,
    pos
  });
  bus?.emit('vampire:killed', {
    vampireId: vampire.id,
    type: vampire.type,
    cause,
    pos
  });
}

function killVampire(
  vampire: VampireEntityState,
  cause: DamageType,
  bus?: TypedEventBus
): number {
  const previousHp = vampire.hp;
  vampire.hp = 0;
  vampire.state = 'DEAD';
  vampire.isDragged = false;
  vampire.stunTimer = 0;
  emitKilledEvents(vampire, cause, bus);
  return previousHp;
}

export function applyVampireDamage(
  vampire: VampireEntityState,
  damageType: DamageType,
  baseAmount: number,
  accuracyMultiplier: number,
  bus?: TypedEventBus
): VampireDamageResult {
  if (vampire.state === 'DEAD') {
    return { damageDealt: 0, killed: false, immuneToBullet: false, stunned: false };
  }

  if (damageType === 'SUNLIGHT') {
    const dealt = killVampire(vampire, 'SUNLIGHT', bus);
    return { damageDealt: dealt, killed: true, immuneToBullet: false, stunned: false };
  }

  if (damageType === 'STAKE') {
    if (vampire.type === 'UNDEAD' || vampire.type === 'BEN_CORTMAN') {
      // Book lore: true undead and Ben Cortman can only be staked fatally during daytime coma.
      if (vampire.state === 'COMA_DAY') {
        const dealt = killVampire(vampire, 'STAKE', bus);
        return { damageDealt: dealt, killed: true, immuneToBullet: false, stunned: false };
      }

      vampire.state = 'STUNNED';
      vampire.stunTimer = UNDEAD_BULLET_STUN_SECONDS;
      vampire.isDragged = false;
      bus?.emit('vampire:damaged', {
        vampireId: vampire.id,
        type: vampire.type,
        damageType: 'STAKE',
        killed: false,
        immuneToBullet: false,
        pos: { ...vampire.pos }
      });
      return { damageDealt: 0, killed: false, immuneToBullet: false, stunned: true };
    }

    if (vampire.state === 'COMA_DAY' || vampire.state === 'STUNNED') {
      const dealt = killVampire(vampire, 'STAKE', bus);
      return { damageDealt: dealt, killed: true, immuneToBullet: false, stunned: false };
    }

    const damage = Math.max(0, baseAmount * accuracyMultiplier);
    vampire.hp = Math.max(0, vampire.hp - damage);
    if (vampire.hp <= 0) {
      killVampire(vampire, 'STAKE', bus);
      return { damageDealt: damage, killed: true, immuneToBullet: false, stunned: false };
    }

    bus?.emit('vampire:damaged', {
      vampireId: vampire.id,
      type: vampire.type,
      damageType: 'STAKE',
      killed: false,
      immuneToBullet: false,
      pos: { ...vampire.pos }
    });
    return { damageDealt: damage, killed: false, immuneToBullet: false, stunned: false };
  }

  // BULLET or MELEE
  if (vampire.type === 'UNDEAD' || vampire.type === 'BEN_CORTMAN') {
    // Book lore: true undead & Ben Cortman never die to bullets or blunt melee; they drop briefly.
    vampire.state = 'STUNNED';
    vampire.stunTimer = UNDEAD_BULLET_STUN_SECONDS;
    vampire.isDragged = false;
    bus?.emit('vampire:damaged', {
      vampireId: vampire.id,
      type: vampire.type,
      damageType,
      killed: false,
      immuneToBullet: true,
      pos: { ...vampire.pos }
    });
    return { damageDealt: 0, killed: false, immuneToBullet: true, stunned: true };
  }

  // LIVING_INFECTED take real HP damage scaled by accuracyMultiplier (e.g. hangover penalty).
  const damage = Math.max(0, baseAmount * accuracyMultiplier);
  vampire.hp = Math.max(0, vampire.hp - damage);
  const killed = vampire.hp <= 0;

  if (killed) {
    killVampire(vampire, damageType, bus);
    return { damageDealt: damage, killed: true, immuneToBullet: false, stunned: false };
  }

  bus?.emit('vampire:damaged', {
    vampireId: vampire.id,
    type: vampire.type,
    damageType,
    killed: false,
    immuneToBullet: false,
    pos: { ...vampire.pos }
  });
  return { damageDealt: damage, killed: false, immuneToBullet: false, stunned: false };
}

function normalizeAimDir(aimDir: Vec2): Vec2 {
  const len = Math.hypot(aimDir.x, aimDir.y);
  if (len <= 1e-6) {
    return { x: 0, y: 1 };
  }
  return { x: aimDir.x / len, y: aimDir.y / len };
}

/**
 * Computes the world-space pistol muzzle origin (~7px out along aim direction with a small vertical hand offset).
 * Used as the pistol ray/LOS origin and as `combat:pistolFired.from`.
 */
export function getMuzzleOrigin(playerPos: Vec2, aimDir: Vec2): Vec2 {
  const norm = normalizeAimDir(aimDir);
  return {
    x: playerPos.x + norm.x * MUZZLE_FORWARD_OFFSET_PX,
    y: playerPos.y + MUZZLE_HAND_Y_OFFSET_PX + norm.y * MUZZLE_FORWARD_OFFSET_PX
  };
}

function findPistolTarget(
  state: GameState,
  playerPos: Vec2,
  normAim: Vec2,
  wallRectsOverride?: readonly Rect[]
): VampireEntityState | null {
  let bestTarget: VampireEntityState | null = null;
  let bestDist = Infinity;

  for (const v of state.vampires) {
    if (v.state === 'DEAD') continue;
    const dx = v.pos.x - playerPos.x;
    const dy = v.pos.y - playerPos.y;
    const dist = Math.hypot(dx, dy);
    if (dist > PISTOL_RANGE_PX) continue;

    if (dist > POINT_BLANK_RADIUS_PX) {
      const dot = (dx / dist) * normAim.x + (dy / dist) * normAim.y;
      const perpDist = Math.abs(dx * -normAim.y + dy * normAim.x);
      const inCone = dot >= PISTOL_AIM_MIN_DOT || (dot > 0 && perpDist <= PISTOL_AIM_MAX_PERP_PX);
      if (!inCone) continue;
    }

    if (!hasLineOfSight(playerPos, v.pos, state, false, wallRectsOverride)) continue;

    if (dist < bestDist) {
      bestDist = dist;
      bestTarget = v;
    }
  }

  return bestTarget;
}

function findStakeTarget(
  state: GameState,
  playerPos: Vec2,
  wallRectsOverride?: readonly Rect[]
): VampireEntityState | null {
  let bestExecutable: VampireEntityState | null = null;
  let bestExecutableDist = Infinity;
  let bestAwake: VampireEntityState | null = null;
  let bestAwakeDist = Infinity;

  for (const v of state.vampires) {
    if (v.state === 'DEAD') continue;
    const dist = Math.hypot(v.pos.x - playerPos.x, v.pos.y - playerPos.y);
    if (dist > STAKE_RANGE_PX) continue;
    if (!hasLineOfSight(playerPos, v.pos, state, true, wallRectsOverride)) continue;

    const canStakeExecute =
      v.state === 'COMA_DAY' ||
      (v.type === 'LIVING_INFECTED' && v.state === 'STUNNED');

    if (canStakeExecute) {
      if (dist < bestExecutableDist) {
        bestExecutableDist = dist;
        bestExecutable = v;
      }
    } else if (dist < bestAwakeDist) {
      bestAwakeDist = dist;
      bestAwake = v;
    }
  }

  return bestExecutable ?? bestAwake;
}

function handleKilledOutdoorsCleanup(
  state: GameState,
  target: VampireEntityState,
  darkZones: readonly Rect[]
): void {
  if (state.survival.draggingVampireId === target.id) {
    state.survival.draggingVampireId = null;
  }
  const insideDarkZone = darkZones.some((zone) => isPointInRect(target.pos, zone));
  if (!insideDarkZone) {
    state.house.corpsesOnSidewalk += 1;
  }
}

export function tryPlayerAttack(
  state: GameState,
  playerPos: Vec2,
  aimDir: Vec2,
  darkZones: readonly Rect[] = DARK_INDOOR_ZONES,
  bus?: TypedEventBus,
  wallRectsOverride?: readonly Rect[]
): PlayerAttackResult {
  const tool = state.survival.equippedTool;
  if (!state.survival.alive) {
    return { attacked: false, tool, hit: false, killed: false, stunned: false, targetId: null };
  }

  if (tool === 'pistol') {
    if (state.inventory.pistol_ammo <= 0) {
      bus?.emit('narrative:log', {
        text: 'Sem munição de pistola!',
        severity: 'warning',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
      return { attacked: false, tool, hit: false, killed: false, stunned: false, targetId: null };
    }

    state.inventory.pistol_ammo -= 1;
    const normAim = normalizeAimDir(aimDir);
    const muzzlePos = getMuzzleOrigin(playerPos, normAim);
    const muzzleClear = hasLineOfSight(playerPos, muzzlePos, state, false, wallRectsOverride);
    const target = muzzleClear ? findPistolTarget(state, muzzlePos, normAim, wallRectsOverride) : null;

    const endPos: Vec2 = target
      ? { ...target.pos }
      : muzzleClear
        ? {
            x: muzzlePos.x + normAim.x * PISTOL_RANGE_PX,
            y: muzzlePos.y + normAim.y * PISTOL_RANGE_PX
          }
        : { ...muzzlePos };

    bus?.emit('combat:pistolFired', {
      from: { ...muzzlePos },
      to: endPos,
      hit: Boolean(target)
    });

    if (!target) {
      return { attacked: true, tool, hit: false, killed: false, stunned: false, targetId: null };
    }

    const res = applyVampireDamage(
      target,
      'BULLET',
      PISTOL_BASE_DAMAGE,
      state.survival.accuracyMultiplier,
      bus
    );
    bus?.emit('combat:hit', {
      pos: { ...target.pos },
      targetId: target.id,
      damageType: 'BULLET',
      dir: { ...normAim },
      immune: res.immuneToBullet,
      killed: res.killed
    });
    if (!target.isDragged && state.survival.draggingVampireId === target.id) {
      state.survival.draggingVampireId = null;
    }
    if (res.killed) {
      handleKilledOutdoorsCleanup(state, target, darkZones);
    }

    return {
      attacked: true,
      tool,
      hit: true,
      killed: res.killed,
      stunned: res.stunned,
      targetId: target.id
    };
  }

  if (tool === 'stake_hammer') {
    const normAim = normalizeAimDir(aimDir);
    const target = findStakeTarget(state, playerPos, wallRectsOverride);
    if (!target) {
      bus?.emit('combat:stakeSwing', {
        pos: { ...playerPos },
        dir: { ...normAim },
        hit: false
      });
      return { attacked: true, tool, hit: false, killed: false, stunned: false, targetId: null };
    }

    const canExecuteWithStake =
      target.state === 'COMA_DAY' ||
      (target.type === 'LIVING_INFECTED' && target.state === 'STUNNED');

    if (canExecuteWithStake) {
      if (state.inventory.stake <= 0) {
        bus?.emit('narrative:log', {
          text: 'Sem estacas de madeira! Fabrique na bancada.',
          severity: 'warning',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
        return {
          attacked: false,
          tool,
          hit: false,
          killed: false,
          stunned: false,
          targetId: target.id
        };
      }

      state.inventory.stake -= 1;
      bus?.emit('combat:stakeSwing', {
        pos: { ...playerPos },
        dir: { ...normAim },
        hit: true
      });
      bus?.emit('combat:stakeDriven', {
        pos: { ...target.pos },
        targetId: target.id
      });

      const res = applyVampireDamage(
        target,
        'STAKE',
        target.maxHp,
        state.survival.accuracyMultiplier,
        bus
      );
      bus?.emit('combat:hit', {
        pos: { ...target.pos },
        targetId: target.id,
        damageType: 'STAKE',
        dir: { ...normAim },
        immune: res.immuneToBullet,
        killed: res.killed
      });
      if (res.killed) {
        handleKilledOutdoorsCleanup(state, target, darkZones);
        bus?.emit('narrative:log', {
          text: `${target.name} foi executado com uma estaca.`,
          severity: 'info',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
      }

      return {
        attacked: true,
        tool,
        hit: true,
        killed: res.killed,
        stunned: res.stunned,
        targetId: target.id
      };
    }

    // Awake target within melee range: hammer strike without wasting a wooden stake.
    bus?.emit('combat:stakeSwing', {
      pos: { ...playerPos },
      dir: { ...normAim },
      hit: true
    });
    const res = applyVampireDamage(
      target,
      'MELEE',
      MELEE_BASE_DAMAGE,
      state.survival.accuracyMultiplier,
      bus
    );
    bus?.emit('combat:hit', {
      pos: { ...target.pos },
      targetId: target.id,
      damageType: 'MELEE',
      dir: { ...normAim },
      immune: res.immuneToBullet,
      killed: res.killed
    });
    if (!target.isDragged && state.survival.draggingVampireId === target.id) {
      state.survival.draggingVampireId = null;
    }
    if (res.killed) {
      handleKilledOutdoorsCleanup(state, target, darkZones);
    }
    return {
      attacked: true,
      tool,
      hit: true,
      killed: res.killed,
      stunned: res.stunned,
      targetId: target.id
    };
  }

  return { attacked: false, tool, hit: false, killed: false, stunned: false, targetId: null };
}
