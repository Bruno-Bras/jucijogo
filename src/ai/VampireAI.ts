import {
  applyVampireDamage,
  hasLineOfSight,
  isPointInRect,
  isPositionInSunlight
} from '../combat/CombatSystem';
import {
  BEN_CORTMAN_TAUNTS,
  BEN_PATROL_POS,
  BEN_SHELTER_DARK_RECT,
  DARK_INDOOR_ZONES,
  EAST_NEIGHBOR_DARK_RECT,
  FRONT_DOOR_POS,
  MAP_COLS,
  MAP_HEIGHT,
  MAP_ROWS,
  NEVILLE_GARAGE_RECT,
  NEVILLE_HOUSE_RECT,
  NIGHT_MINUTE,
  SOUNDPROOFING_SANITY_REDUCTION,
  SUNLIGHT_BURN_DURATION_SECONDS,
  TILE_SIZE,
  WEST_NEIGHBOR_DARK_RECT,
  formatClock
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type {
  GameState,
  Rect,
  VampireEntityState,
  Vec2,
  WindowDefense,
  WindowId
} from '../core/types';

export const DRAG_RANGE_PX = 42;
export const GARLIC_STANDOFF_DIST_PX = 68;
export const GARLIC_THROW_MIN_DIST_PX = 52;
export const GARLIC_THROW_MAX_DIST_PX = 130;
export const WINDOW_CLAW_REACH_PX = 36;
export const GENERATOR_SABOTAGE_REACH_PX = 24;
export const PLAYER_CONTACT_REACH_PX = 22;

const ROCK_CHIP_DAMAGE = 4;
const CLAW_WINDOW_DAMAGE = 18;
const GENERATOR_SABOTAGE_DAMAGE = 35;
const BEN_TAUNT_INTERVAL_SECONDS = 8.0;
const BEN_SANITY_DRAIN_PER_TAUNT = 1.6;
const ROCK_THROW_COOLDOWN_SECONDS = 3.2;
const CLAW_COOLDOWN_SECONDS = 1.6;
const CONTACT_ATTACK_COOLDOWN_SECONDS = 1.4;

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function moveToward(pos: Vec2, target: Vec2, maxStep: number): void {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-6 || maxStep <= 0) return;
  if (dist <= maxStep) {
    pos.x = target.x;
    pos.y = target.y;
    return;
  }
  pos.x += (dx / dist) * maxStep;
  pos.y += (dy / dist) * maxStep;
}

function isNightWaveActive(state: GameState): boolean {
  return !state.time.isDaylight || state.time.phase === 'NIGHT';
}

function isSunLethal(state: GameState): boolean {
  return state.time.isDaylight;
}

function isInsideNevilleProperty(pos: Vec2): boolean {
  return isPointInRect(pos, NEVILLE_HOUSE_RECT) || isPointInRect(pos, NEVILLE_GARAGE_RECT);
}

function getWindowOutwardDir(windowId: WindowId): Vec2 {
  switch (windowId) {
    case 'win-front-1':
    case 'win-front-2':
      return { x: 0, y: 1 };
    case 'win-west-1':
    case 'win-west-2':
      return { x: -1, y: 0 };
    case 'win-east-1':
      return { x: 1, y: 0 };
    case 'win-back-1':
      return { x: 0, y: -1 };
  }
}

function createNightStalker(
  day: number,
  slotIndex: number,
  finalSiegeActive = false
): VampireEntityState {
  const isUndead = finalSiegeActive ? false : slotIndex % 2 === 0;
  const spawnXs = [120, 640, 220, 540, 80, 680];
  const spawnX = spawnXs[slotIndex % spawnXs.length];
  const spawnY = MAP_HEIGHT - 24;
  const homeRect = slotIndex % 2 === 0 ? WEST_NEIGHBOR_DARK_RECT : EAST_NEIGHBOR_DARK_RECT;
  const targetWindows: WindowId[] = [
    'win-front-1',
    'win-front-2',
    'win-west-2',
    'win-east-1',
    'win-west-1',
    'win-back-1'
  ];

  return {
    id: `vamp-night-d${day}-${slotIndex}`,
    name: finalSiegeActive
      ? 'Membro da Nova Sociedade'
      : isUndead
        ? 'Morto-Vivo da Rua Cimarron'
        : 'Infectado Noturno',
    type: isUndead ? 'UNDEAD' : 'LIVING_INFECTED',
    state: 'STALKING',
    pos: { x: spawnX, y: spawnY },
    homePos: {
      x: homeRect.x + homeRect.width * 0.5,
      y: homeRect.y + homeRect.height * 0.5
    },
    hp: isUndead ? 100 : 65,
    maxHp: isUndead ? 100 : 65,
    speed: isUndead ? 44 : 54,
    targetWindowId: targetWindows[slotIndex % targetWindows.length],
    stunTimer: 0,
    actionCooldown: 0.8 + (slotIndex % 3) * 0.4,
    tauntCooldown: 0,
    sunExposureTimer: 0,
    isInsideHouse: false,
    isDragged: false,
    lastTaunt: null
  };
}

function getActiveNightId(state: GameState): number {
  return state.time.timeOfDayMinutes >= NIGHT_MINUTE
    ? state.time.day
    : Math.max(1, state.time.day - 1);
}

function ensureNightWave(state: GameState): void {
  const hasBen = state.vampires.some((v) => v.id === 'vamp-ben-cortman');
  if (!hasBen) {
    state.vampires.push({
      id: 'vamp-ben-cortman',
      name: 'Ben Cortman',
      type: 'BEN_CORTMAN',
      state: 'STALKING',
      pos: { x: 43.5 * TILE_SIZE, y: 27.5 * TILE_SIZE },
      homePos: { x: 43.5 * TILE_SIZE, y: 27.5 * TILE_SIZE },
      hp: 180,
      maxHp: 180,
      speed: 50,
      targetWindowId: 'win-front-1',
      stunTimer: 0,
      actionCooldown: 1.5,
      tauntCooldown: 0,
      sunExposureTimer: 0,
      isInsideHouse: false,
      isDragged: false,
      lastTaunt: null
    });
  }

  const nightId = getActiveNightId(state);
  const finalSiege = state.phase2Hooks.ruth.finalSiegeActive;
  const desiredStalkers = Math.min(6, 3 + Math.floor((nightId - 1) / 2));
  const nightPrefix = `vamp-night-d${nightId}-`;
  let activeOrSpawnedNonBen = state.vampires.filter(
    (v) =>
      v.type !== 'BEN_CORTMAN' &&
      (v.state !== 'DEAD' || v.id.startsWith(nightPrefix))
  ).length;

  for (let slot = 0; slot < desiredStalkers && activeOrSpawnedNonBen < desiredStalkers; slot++) {
    const id = `${nightPrefix}${slot}`;
    if (state.vampires.some((v) => v.id === id)) continue;
    state.vampires.push(createNightStalker(nightId, slot, finalSiege));
    activeOrSpawnedNonBen += 1;
  }

  if (finalSiege) {
    if (state.phase2Hooks.ruth.siegeStartDay === undefined) {
      state.phase2Hooks.ruth.siegeStartDay = nightId;
    }
    const societyPrefix = `vamp-society-d${nightId}-`;
    for (let slot = 0; slot < 4; slot++) {
      const id = `${societyPrefix}${slot}`;
      if (state.vampires.some((v) => v.id === id)) continue;
      const raider = createNightStalker(nightId, slot, true);
      raider.id = id;
      state.vampires.push(raider);
    }
  }
}

function pruneOldNightCorpses(state: GameState): void {
  const currentPrefix = `vamp-night-d${getActiveNightId(state)}-`;
  state.vampires = state.vampires.filter(
    (v) =>
      !(
        v.state === 'DEAD' &&
        v.id.startsWith('vamp-night-d') &&
        !v.id.startsWith(currentPrefix)
      )
  );
}

function selectTargetWindow(
  vampire: VampireEntityState,
  windows: Record<WindowId, WindowDefense>
): WindowDefense | null {
  if (vampire.targetWindowId) {
    const assigned = windows[vampire.targetWindowId];
    if (assigned && !assigned.breached && assigned.woodHealth > 0) {
      return assigned;
    }
  }

  let nearest: WindowDefense | null = null;
  let nearestDist = Infinity;
  for (const w of Object.values(windows)) {
    if (w.breached || w.woodHealth <= 0) continue;
    const d = distance(vampire.pos, w.worldPos);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = w;
    }
  }

  vampire.targetWindowId = nearest ? nearest.id : null;
  return nearest;
}

function pickGeneratorSaboteurId(state: GameState): string | null {
  if (
    state.house.garageDoorClosed ||
    !state.house.generatorRunning ||
    state.house.generatorHealth <= 0
  ) {
    return null;
  }

  const candidates = state.vampires.filter(
    (v) =>
      v.type !== 'BEN_CORTMAN' &&
      v.state !== 'DEAD' &&
      v.state !== 'STUNNED' &&
      !v.isDragged
  );
  if (candidates.length === 0) return null;

  const existing = candidates.find((v) => v.state === 'SABOTAGE_GENERATOR');
  if (existing) return existing.id;

  const livingInfected = candidates.filter((v) => v.type === 'LIVING_INFECTED');
  const pool = livingInfected.length > 0 ? livingInfected : candidates;

  let best = pool[0];
  let bestDist = distance(best.pos, state.house.generatorWorldPos);
  for (let i = 1; i < pool.length; i++) {
    const d = distance(pool[i].pos, state.house.generatorWorldPos);
    if (d < bestDist) {
      bestDist = d;
      best = pool[i];
    }
  }
  return best.id;
}

function handleSunlightExposure(
  state: GameState,
  vampire: VampireEntityState,
  dtSeconds: number,
  darkZones: readonly Rect[],
  bus?: TypedEventBus
): boolean {
  const inSun = isPositionInSunlight(vampire.pos, state.time.isDaylight, darkZones);
  if (!inSun) {
    vampire.sunExposureTimer = 0;
    return false;
  }

  const justStartedBurning = vampire.sunExposureTimer === 0;
  if (vampire.state !== 'STUNNED' && !vampire.isDragged) {
    vampire.state = 'BURNING_IN_SUN';
  }
  vampire.sunExposureTimer += dtSeconds;
  vampire.actionCooldown = Math.max(0, vampire.actionCooldown - dtSeconds);

  if (justStartedBurning || vampire.actionCooldown <= 0) {
    vampire.actionCooldown = 0.75;
    bus?.emit('vampire:sunBurn', { vampireId: vampire.id, pos: { ...vampire.pos } });
  }

  if (vampire.sunExposureTimer >= SUNLIGHT_BURN_DURATION_SECONDS) {
    applyVampireDamage(vampire, 'SUNLIGHT', vampire.maxHp, 1, bus);
    if (state.survival.draggingVampireId === vampire.id) {
      state.survival.draggingVampireId = null;
    }
    if (state.phase2Hooks.sunDiscovered) {
      state.phase2Hooks.sunTestCompleted = true;
    }
    state.house.corpsesOnSidewalk += 1;
    bus?.emit('narrative:log', {
      text: `${vampire.name} queimou sob a luz do sol!`,
      severity: 'info',
      timestamp: formatClock(state.time.timeOfDayMinutes)
    });
    return true;
  }

  return false;
}

function updateBenCortmanTaunt(
  state: GameState,
  ben: VampireEntityState,
  dtSeconds: number,
  bus?: TypedEventBus
): void {
  ben.tauntCooldown -= dtSeconds;
  if (ben.tauntCooldown > 0) return;

  ben.tauntCooldown = BEN_TAUNT_INTERVAL_SECONDS;
  const prevIdx = ben.lastTaunt ? BEN_CORTMAN_TAUNTS.indexOf(ben.lastTaunt) : -1;
  const nextIdx = (prevIdx + 1) % BEN_CORTMAN_TAUNTS.length;
  const taunt = BEN_CORTMAN_TAUNTS[nextIdx];
  ben.lastTaunt = taunt;

  bus?.emit('vampire:taunt', {
    vampireId: ben.id,
    text: taunt,
    pos: { ...ben.pos }
  });

  const sanityDrain = state.house.soundproofingInstalled
    ? BEN_SANITY_DRAIN_PER_TAUNT * (1 - SOUNDPROOFING_SANITY_REDUCTION)
    : BEN_SANITY_DRAIN_PER_TAUNT;
  state.survival.sanity = Math.max(0, state.survival.sanity - sanityDrain);
  bus?.emit('survival:changed', {
    hp: state.survival.hp,
    sanity: state.survival.sanity,
    hunger: state.survival.hunger,
    thirst: state.survival.thirst,
    stamina: state.survival.stamina
  });

  if (state.survival.sanity <= 0 && state.survival.alive) {
    state.survival.alive = false;
    state.survival.gameOverReason = 'INSANITY';
    bus?.emit('survival:gameOver', {
      reason: 'INSANITY',
      day: state.time.day
    });
  }
}

const GRID_CELL_COUNT = MAP_COLS * MAP_ROWS;
const navWalkable = new Uint8Array(GRID_CELL_COUNT);
const navVisited = new Uint8Array(GRID_CELL_COUNT);
const navParent = new Int16Array(GRID_CELL_COUNT);
const navQueue = new Int16Array(GRID_CELL_COUNT);

function isTileWalkableForVampire(c: number, r: number, state: GameState): boolean {
  if (c < 0 || c >= MAP_COLS || r < 0 || r >= MAP_ROWS) return false;

  // Neville's House Perimeter (cols 15..28, rows 6..15)
  const isHousePerimeter =
    c >= 15 && c <= 28 && r >= 6 && r <= 15 && (c === 15 || c === 28 || r === 6 || r === 15);
  if (isHousePerimeter) {
    if (r === 15 && c === 21) return !state.house.doorBarred || state.house.doorHealth <= 0;
    if (r === 6 && c === 20) return !state.house.backDoorBarred || state.house.backDoorHealth <= 0;
    if (c === 28 && (r === 12 || r === 13)) return true; // House-to-Garage interior doorway
    const w = state.house.windows;
    if (r === 15 && c === 17) return w['win-front-1'].breached;
    if (r === 15 && c === 25) return w['win-front-2'].breached;
    if (c === 15 && r === 8) return w['win-west-1'].breached;
    if (c === 15 && r === 13) return w['win-west-2'].breached;
    if (c === 28 && r === 7) return w['win-east-1'].breached;
    if (r === 6 && c === 23) return w['win-back-1'].breached;
    return false;
  }

  // Interior dividers inside Neville's house
  if ((r === 10 && c >= 16 && c <= 18) || (c === 22 && (r === 7 || r === 8))) {
    return false;
  }

  // Garage perimeter (cols 29..33, rows 8..15)
  const isGaragePerimeter =
    c >= 29 && c <= 33 && r >= 8 && r <= 15 && (c === 33 || r === 8 || r === 15);
  if (isGaragePerimeter) {
    if (r === 15 && c === 31) return !state.house.garageDoorClosed;
    return false;
  }

  // Greenhouse chainlink fence (north/west/east enclosed against house wall, north gate col 21 row 2)
  const isGreenhouseFence =
    c >= 17 &&
    c <= 26 &&
    r >= 2 &&
    r <= 5 &&
    ((r === 2 && c !== 21) || c === 17 || c === 26);
  if (isGreenhouseFence) return false;

  // West charred neighbor house (doorway cols 6..7 row 14)
  if (
    c >= 3 &&
    c <= 10 &&
    r >= 7 &&
    r <= 14 &&
    (c === 3 || c === 10 || r === 7 || (r === 14 && c !== 6 && c !== 7))
  ) {
    return false;
  }

  // East charred neighbor house (doorway cols 40..41 row 14)
  if (
    c >= 37 &&
    c <= 44 &&
    r >= 7 &&
    r <= 14 &&
    (c === 37 || c === 44 || r === 7 || (r === 14 && c !== 40 && c !== 41))
  ) {
    return false;
  }

  // Ben Cortman's shelter (doorway col 43 row 26)
  if (
    c >= 41 &&
    c <= 45 &&
    r >= 26 &&
    r <= 29 &&
    (c === 41 || c === 45 || r === 29 || (r === 26 && c !== 43))
  ) {
    return false;
  }

  // Burned cars on Cimarron Street
  if (
    (c >= 9 && c <= 11 && r >= 21 && r <= 22) ||
    (c >= 33 && c <= 35 && r >= 23 && r <= 24) ||
    (c >= 15 && c <= 16 && r >= 27 && r <= 29)
  ) {
    return false;
  }

  return true;
}

function rebuildNavGrid(state: GameState): void {
  for (let r = 0; r < MAP_ROWS; r++) {
    for (let c = 0; c < MAP_COLS; c++) {
      navWalkable[r * MAP_COLS + c] = isTileWalkableForVampire(c, r, state) ? 1 : 0;
    }
  }
}

function clampTileCol(x: number): number {
  return Math.max(0, Math.min(MAP_COLS - 1, Math.floor(x / TILE_SIZE)));
}

function clampTileRow(y: number): number {
  return Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(y / TILE_SIZE)));
}

function findNearestWalkableTile(gc: number, gr: number, fromPos: Vec2): number {
  const goalIdx = gr * MAP_COLS + gc;
  if (navWalkable[goalIdx]) return goalIdx;

  let bestIdx = -1;
  let bestScore = Infinity;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const nc = gc + dc;
      const nr = gr + dr;
      if (nc < 0 || nc >= MAP_COLS || nr < 0 || nr >= MAP_ROWS) continue;
      const idx = nr * MAP_COLS + nc;
      if (!navWalkable[idx]) continue;
      const tileDist = Math.abs(dc) + Math.abs(dr);
      const cx = (nc + 0.5) * TILE_SIZE;
      const cy = (nr + 0.5) * TILE_SIZE;
      const score = tileDist * 32 + Math.hypot(cx - fromPos.x, cy - fromPos.y) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
  }
  return bestIdx;
}

const DIRS_8: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1]
];

function moveAlongNavGrid(
  pos: Vec2,
  target: Vec2,
  maxStep: number
): boolean {
  const sc = clampTileCol(pos.x);
  const sr = clampTileRow(pos.y);
  const startIdx = sr * MAP_COLS + sc;

  const gc = clampTileCol(target.x);
  const gr = clampTileRow(target.y);
  const goalIdx = findNearestWalkableTile(gc, gr, pos);
  if (goalIdx < 0) return false;

  const targetTileWalkable = Boolean(navWalkable[gr * MAP_COLS + gc]);
  const goalCol = goalIdx % MAP_COLS;
  const goalRow = Math.floor(goalIdx / MAP_COLS);

  if (startIdx === goalIdx) {
    const dest = targetTileWalkable
      ? target
      : { x: (goalCol + 0.5) * TILE_SIZE, y: (goalRow + 0.5) * TILE_SIZE };
    moveToward(pos, dest, maxStep);
    return true;
  }

  navVisited.fill(0);
  navParent.fill(-1);

  let head = 0;
  let tail = 0;
  navQueue[tail++] = startIdx;
  navVisited[startIdx] = 1;

  let found = false;
  while (head < tail) {
    const cur = navQueue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }

    const cc = cur % MAP_COLS;
    const cr = Math.floor(cur / MAP_COLS);

    for (const [dc, dr] of DIRS_8) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= MAP_COLS || nr < 0 || nr >= MAP_ROWS) continue;
      const nIdx = nr * MAP_COLS + nc;
      if (navVisited[nIdx] || !navWalkable[nIdx]) continue;
      // Prevent diagonal corner clipping through adjacent blocked tiles
      if (dc !== 0 && dr !== 0) {
        if (!navWalkable[cr * MAP_COLS + nc] || !navWalkable[nr * MAP_COLS + cc]) {
          continue;
        }
      }
      navVisited[nIdx] = 1;
      navParent[nIdx] = cur;
      navQueue[tail++] = nIdx;
    }
  }

  if (!found) return false;

  let stepIdx = goalIdx;
  while (navParent[stepIdx] !== -1 && navParent[stepIdx] !== startIdx) {
    stepIdx = navParent[stepIdx];
  }

  const nextCol = stepIdx % MAP_COLS;
  const nextRow = Math.floor(stepIdx / MAP_COLS);
  const nextPoint: Vec2 =
    stepIdx === goalIdx && targetTileWalkable
      ? target
      : { x: (nextCol + 0.5) * TILE_SIZE, y: (nextRow + 0.5) * TILE_SIZE };

  moveToward(pos, nextPoint, maxStep);
  return true;
}

/**
 * Pure BFS reachability check over the exact vampire navigation grid.
 * Returns true iff a vampire can walk from `fromPos` to `toPos` without crossing blocked walls/doors.
 */
export function canVampireReach(state: GameState, fromPos: Vec2, toPos: Vec2): boolean {
  rebuildNavGrid(state);
  const sc = clampTileCol(fromPos.x);
  const sr = clampTileRow(fromPos.y);
  const startIdx = sr * MAP_COLS + sc;
  const gc = clampTileCol(toPos.x);
  const gr = clampTileRow(toPos.y);
  const goalIdx = gr * MAP_COLS + gc;

  if (!navWalkable[startIdx] || !navWalkable[goalIdx]) return false;
  if (startIdx === goalIdx) return true;

  navVisited.fill(0);
  let head = 0;
  let tail = 0;
  navQueue[tail++] = startIdx;
  navVisited[startIdx] = 1;

  while (head < tail) {
    const cur = navQueue[head++];
    if (cur === goalIdx) return true;
    const cc = cur % MAP_COLS;
    const cr = Math.floor(cur / MAP_COLS);

    for (const [dc, dr] of DIRS_8) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= MAP_COLS || nr < 0 || nr >= MAP_ROWS) continue;
      const nIdx = nr * MAP_COLS + nc;
      if (navVisited[nIdx] || !navWalkable[nIdx]) continue;
      if (dc !== 0 && dr !== 0) {
        if (!navWalkable[cr * MAP_COLS + nc] || !navWalkable[nr * MAP_COLS + cc]) {
          continue;
        }
      }
      navVisited[nIdx] = 1;
      navQueue[tail++] = nIdx;
    }
  }
  return false;
}

export interface VampireUpdateOptions {
  /** Current speed (px/s) when Neville is occupying the Willys Jeep on Cimarron Street. */
  inJeepSpeed?: number;
}

const PARKED_JEEP_VULN_SPEED = 35;
const PARKED_JEEP_ATTACK_REACH_PX = 34;

/**
 * Applies night-time melee/ramming damage when Neville sits inside a parked or slow Jeep
 * (`speed < 35 px/s`). Returns true if an attack landed this tick.
 */
export function applyParkedJeepNightAttack(
  state: GameState,
  vampire: VampireEntityState,
  jeepPos: Vec2,
  jeepSpeed: number,
  bus?: TypedEventBus
): boolean {
  if (
    jeepSpeed >= PARKED_JEEP_VULN_SPEED ||
    vampire.state === 'DEAD' ||
    vampire.state === 'COMA_DAY' ||
    vampire.state === 'STUNNED' ||
    vampire.actionCooldown > 0
  ) {
    return false;
  }

  const dx = jeepPos.x - vampire.pos.x;
  const dy = jeepPos.y - vampire.pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist > PARKED_JEEP_ATTACK_REACH_PX) {
    return false;
  }

  vampire.actionCooldown = CONTACT_ATTACK_COOLDOWN_SECONDS;
  state.phase2Hooks.jeep.condition = Math.max(0, state.phase2Hooks.jeep.condition - 4);
  const dmg = vampire.type === 'LIVING_INFECTED' ? 7 : 10;
  state.survival.hp = Math.max(0, state.survival.hp - dmg);

  const len = dist > 1e-6 ? dist : 1;
  bus?.emit('combat:playerHurt', {
    amount: dmg,
    sourceId: vampire.id,
    pos: { ...jeepPos },
    fromDir: { x: dx / len, y: dy / len }
  });
  bus?.emit('survival:changed', {
    hp: state.survival.hp,
    sanity: state.survival.sanity,
    hunger: state.survival.hunger,
    thirst: state.survival.thirst,
    stamina: state.survival.stamina
  });
  bus?.emit('narrative:log', {
    text: `${vampire.name} golpeou o jipe parado na escuridão! (-${dmg} Saúde, Lataria ${Math.round(state.phase2Hooks.jeep.condition)}%)`,
    severity: 'danger',
    timestamp: formatClock(state.time.timeOfDayMinutes)
  });

  if (state.survival.hp <= 0 && state.survival.alive) {
    state.survival.alive = false;
    state.survival.gameOverReason = 'DIED';
    bus?.emit('survival:gameOver', {
      reason: 'DIED',
      day: state.time.day
    });
  }
  return true;
}

function runBreachPursue(
  state: GameState,
  vampire: VampireEntityState,
  playerPos: Vec2,
  dtSeconds: number,
  breachEntry: string | null,
  bus?: TypedEventBus,
  suppressPlayerDamage = false,
  inJeepSpeed?: number
): void {
  vampire.state = 'BREACH_PURSUE';

  if (isInsideNevilleProperty(vampire.pos) && !vampire.isInsideHouse) {
    vampire.isInsideHouse = true;
    if (breachEntry) {
      bus?.emit('vampire:invaded', { vampireId: vampire.id, entry: breachEntry });
      if (suppressPlayerDamage) {
        bus?.emit('narrative:log', {
          text: `Alerta: ${vampire.name} invadiu a casa na Rua Cimarron na sua ausência!`,
          severity: 'danger',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
      }
    }
  }

  const moved = moveAlongNavGrid(vampire.pos, playerPos, vampire.speed * dtSeconds);
  const nowInside = isInsideNevilleProperty(vampire.pos);
  if (nowInside && !vampire.isInsideHouse && breachEntry) {
    bus?.emit('vampire:invaded', { vampireId: vampire.id, entry: breachEntry });
    if (suppressPlayerDamage) {
      bus?.emit('narrative:log', {
        text: `Alerta: ${vampire.name} invadiu a casa na Rua Cimarron na sua ausência!`,
        severity: 'danger',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
    }
  }
  vampire.isInsideHouse = nowInside;

  if (suppressPlayerDamage) {
    return;
  }

  if (inJeepSpeed !== undefined) {
    applyParkedJeepNightAttack(state, vampire, playerPos, inJeepSpeed, bus);
    return;
  }

  if (!moved) {
    return;
  }

  if (
    distance(vampire.pos, playerPos) <= PLAYER_CONTACT_REACH_PX &&
    vampire.actionCooldown <= 0 &&
    hasLineOfSight(vampire.pos, playerPos, state, true)
  ) {
    vampire.actionCooldown = CONTACT_ATTACK_COOLDOWN_SECONDS;
    const damage =
      vampire.type === 'BEN_CORTMAN' ? 18 : vampire.type === 'UNDEAD' ? 14 : 10;
    state.survival.hp = Math.max(0, state.survival.hp - damage);
    const dx = playerPos.x - vampire.pos.x;
    const dy = playerPos.y - vampire.pos.y;
    const dLen = Math.hypot(dx, dy);
    const fromDir: Vec2 = dLen > 1e-6 ? { x: dx / dLen, y: dy / dLen } : { x: 0, y: 1 };
    bus?.emit('combat:playerHurt', {
      amount: damage,
      sourceId: vampire.id,
      pos: { ...playerPos },
      fromDir
    });
    bus?.emit('survival:changed', {
      hp: state.survival.hp,
      sanity: state.survival.sanity,
      hunger: state.survival.hunger,
      thirst: state.survival.thirst,
      stamina: state.survival.stamina
    });

    if (state.survival.hp <= 0 && state.survival.alive) {
      state.survival.alive = false;
      state.survival.gameOverReason = 'DIED';
      bus?.emit('survival:gameOver', {
        reason: 'DIED',
        day: state.time.day
      });
    }
  }
}

function routeOutOfNeighborShelter(
  vampire: VampireEntityState,
  playerPos: Vec2,
  dtSeconds: number
): boolean {
  if (
    isPointInRect(vampire.pos, WEST_NEIGHBOR_DARK_RECT) &&
    !isPointInRect(playerPos, WEST_NEIGHBOR_DARK_RECT)
  ) {
    moveAlongNavGrid(vampire.pos, { x: 6.5 * TILE_SIZE, y: 15.2 * TILE_SIZE }, vampire.speed * dtSeconds);
    return true;
  }
  if (
    isPointInRect(vampire.pos, EAST_NEIGHBOR_DARK_RECT) &&
    !isPointInRect(playerPos, EAST_NEIGHBOR_DARK_RECT)
  ) {
    moveAlongNavGrid(vampire.pos, { x: 40.5 * TILE_SIZE, y: 15.2 * TILE_SIZE }, vampire.speed * dtSeconds);
    return true;
  }
  if (isPointInRect(vampire.pos, BEN_SHELTER_DARK_RECT) && !isPointInRect(playerPos, BEN_SHELTER_DARK_RECT)) {
    moveAlongNavGrid(vampire.pos, { x: 43.5 * TILE_SIZE, y: 25.2 * TILE_SIZE }, vampire.speed * dtSeconds);
    return true;
  }
  return false;
}

function runWindowSiege(
  state: GameState,
  vampire: VampireEntityState,
  dtSeconds: number,
  bus?: TypedEventBus
): void {
  const win = selectTargetWindow(vampire, state.house.windows);
  if (!win) {
    vampire.state = 'STALKING';
    return;
  }

  const outward = getWindowOutwardDir(win.id);
  const standoffPos: Vec2 = {
    x: win.worldPos.x + outward.x * GARLIC_STANDOFF_DIST_PX,
    y: win.worldPos.y + outward.y * GARLIC_STANDOFF_DIST_PX
  };
  const clawPos: Vec2 = {
    x: win.worldPos.x + outward.x * 14,
    y: win.worldPos.y + outward.y * 14
  };
  const distToWin = distance(vampire.pos, win.worldPos);

  if (win.garlicFreshnessDays > 0) {
    if (distToWin < GARLIC_THROW_MIN_DIST_PX) {
      vampire.state = 'REPELLED_BY_GARLIC';
      moveAlongNavGrid(vampire.pos, standoffPos, vampire.speed * 1.2 * dtSeconds);
      return;
    }

    if (distToWin > GARLIC_THROW_MAX_DIST_PX) {
      vampire.state = 'REPELLED_BY_GARLIC';
      moveAlongNavGrid(vampire.pos, standoffPos, vampire.speed * dtSeconds);
      return;
    }

    vampire.state = 'SIEGE_THROW_ROCK';
    if (distance(vampire.pos, standoffPos) > 12) {
      moveAlongNavGrid(vampire.pos, standoffPos, vampire.speed * 0.75 * dtSeconds);
    }

    if (vampire.actionCooldown <= 0) {
      vampire.actionCooldown = ROCK_THROW_COOLDOWN_SECONDS;
      bus?.emit('vampire:rockThrown', {
        from: { ...vampire.pos },
        to: { ...win.worldPos },
        windowId: win.id
      });

      win.woodHealth = Math.max(0, win.woodHealth - ROCK_CHIP_DAMAGE);
      bus?.emit('house:windowDamaged', {
        windowId: win.id,
        woodHealth: win.woodHealth,
        source: 'rock'
      });

      if (win.woodHealth <= 0 && !win.breached) {
        win.breached = true;
        bus?.emit('house:windowBreached', { windowId: win.id });
      }
    }
    return;
  }

  // Garlic expired or absent: close in and claw plywood directly.
  vampire.state = 'ATTACK_WINDOW';
  moveAlongNavGrid(vampire.pos, clawPos, vampire.speed * dtSeconds);

  if (distance(vampire.pos, win.worldPos) <= WINDOW_CLAW_REACH_PX && vampire.actionCooldown <= 0) {
    vampire.actionCooldown = CLAW_COOLDOWN_SECONDS;
    win.woodHealth = Math.max(0, win.woodHealth - CLAW_WINDOW_DAMAGE);
    bus?.emit('house:windowDamaged', {
      windowId: win.id,
      woodHealth: win.woodHealth,
      source: 'claw'
    });

    if ((win.id === 'win-front-1' || win.id === 'win-front-2') && state.house.mirrorIntact) {
      state.house.mirrorIntact = false;
      bus?.emit('house:mirrorBroken', {});
      bus?.emit('narrative:log', {
        text: 'O espelho rachado da porta da frente estilhaçou com os golpes!',
        severity: 'warning',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
    }

    if (win.woodHealth <= 0 && !win.breached) {
      win.breached = true;
      bus?.emit('house:windowBreached', { windowId: win.id });
      bus?.emit('narrative:log', {
        text: `${win.label} foi arrombada!`,
        severity: 'danger',
        timestamp: formatClock(state.time.timeOfDayMinutes)
      });
    }
  }
}

export function updateVampires(
  state: GameState,
  dtSeconds: number,
  darkZones: readonly Rect[] = DARK_INDOOR_ZONES,
  playerPos: Vec2 = { x: FRONT_DOOR_POS.x, y: FRONT_DOOR_POS.y - 32 },
  bus?: TypedEventBus,
  options?: VampireUpdateOptions
): void {
  if (dtSeconds <= 0) return;

  const nightActive = isNightWaveActive(state);
  const sunLethal = isSunLethal(state);
  const playerAway = state.phase2Hooks.currentLocation !== 'CIMARRON';

  if (nightActive) {
    ensureNightWave(state);
    rebuildNavGrid(state);
  } else {
    pruneOldNightCorpses(state);
  }

  const breachedWindow = Object.values(state.house.windows).find(
    (w) => w.breached || w.woodHealth <= 0
  );
  const doorOpen = !state.house.doorBarred || state.house.doorHealth <= 0;
  const backDoorOpen = !state.house.backDoorBarred || state.house.backDoorHealth <= 0;
  const houseBreached = doorOpen || backDoorOpen || Boolean(breachedWindow);
  const breachEntry = doorOpen
    ? 'front_door'
    : backDoorOpen
      ? 'back_door'
      : breachedWindow
        ? breachedWindow.id
        : null;
  const playerOutside = !playerAway && !isInsideNevilleProperty(playerPos);
  const saboteurId = !sunLethal ? pickGeneratorSaboteurId(state) : null;

  for (const v of state.vampires) {
    if (v.state === 'DEAD') continue;

    // Clear residual sunburn accumulation once sunlight ends at dusk/nightfall.
    if (!sunLethal && v.sunExposureTimer > 0) {
      v.sunExposureTimer = 0;
    }

    // Dragged comatose vampire follows Neville and burns if dragged into lethal sunlight; wakes up at nightfall.
    if (v.isDragged) {
      if (!sunLethal) {
        v.isDragged = false;
        v.sunExposureTimer = 0;
        if (state.survival.draggingVampireId === v.id) {
          state.survival.draggingVampireId = null;
        }
        v.state = 'STALKING';
        bus?.emit('narrative:log', {
          text: `${v.name} despertou com a chegada da noite e se soltou!`,
          severity: 'danger',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
      } else {
        v.pos.x = playerPos.x + 10;
        v.pos.y = playerPos.y + 6;
        handleSunlightExposure(state, v, dtSeconds, darkZones, bus);
        continue;
      }
    }

    // Stunned vampires stay down until stunTimer expires (and still burn if stunned in sunlight).
    if (v.state === 'STUNNED') {
      v.stunTimer -= dtSeconds;
      if (sunLethal) {
        const diedInSun = handleSunlightExposure(state, v, dtSeconds, darkZones, bus);
        if (diedInSun) continue;
      }
      if (v.stunTimer <= 0) {
        v.stunTimer = 0;
        if (sunLethal) {
          v.state = isPositionInSunlight(v.pos, state.time.isDaylight, darkZones)
            ? 'BURNING_IN_SUN'
            : 'COMA_DAY';
        } else {
          v.state = 'STALKING';
        }
      }
      continue;
    }

    // Daytime / Dawn logic
    if (sunLethal) {
      if (v.type === 'BEN_CORTMAN') {
        if (v.state === 'COMA_DAY' && distance(v.pos, v.homePos) <= 16) {
          v.sunExposureTimer = 0;
          v.isInsideHouse = false;
          continue;
        }
        if (state.time.phase === 'DAWN' && v.state !== 'BURNING_IN_SUN') {
          moveToward(v.pos, v.homePos, v.speed * 2.8 * dtSeconds);
          v.isInsideHouse = false;
          if (distance(v.pos, v.homePos) <= 12) {
            v.state = 'COMA_DAY';
            v.sunExposureTimer = 0;
          }
          continue;
        }
      }

      if (!isPositionInSunlight(v.pos, state.time.isDaylight, darkZones)) {
        v.state = 'COMA_DAY';
        v.sunExposureTimer = 0;
        v.isInsideHouse = isInsideNevilleProperty(v.pos);
      } else {
        handleSunlightExposure(state, v, dtSeconds, darkZones, bus);
      }
      continue;
    }

    // Night / Late-Dusk logic
    if (v.state === 'COMA_DAY' || v.state === 'BURNING_IN_SUN') {
      v.state = 'STALKING';
      v.sunExposureTimer = 0;
      if (v.type === 'BEN_CORTMAN' && v.lastTaunt === null) {
        v.tauntCooldown = 0;
      }
    }

    v.actionCooldown = Math.max(0, v.actionCooldown - dtSeconds);

    if (v.type === 'BEN_CORTMAN' && !playerAway) {
      updateBenCortmanTaunt(state, v, dtSeconds, bus);
    }

    if (routeOutOfNeighborShelter(v, playerPos, dtSeconds)) {
      v.state = 'STALKING';
      v.isInsideHouse = false;
      continue;
    }

    if (v.id === saboteurId) {
      v.state = 'SABOTAGE_GENERATOR';
      moveAlongNavGrid(v.pos, state.house.generatorWorldPos, v.speed * dtSeconds);
      v.isInsideHouse = isInsideNevilleProperty(v.pos);

      if (
        distance(v.pos, state.house.generatorWorldPos) <= GENERATOR_SABOTAGE_REACH_PX &&
        v.actionCooldown <= 0
      ) {
        v.actionCooldown = 2.0;
        state.house.generatorHealth = Math.max(
          0,
          state.house.generatorHealth - GENERATOR_SABOTAGE_DAMAGE
        );
        state.house.generatorRunning = false;
        state.house.freezerPowered = false;
        if (state.house.turntablePlaying) {
          state.house.turntablePlaying = false;
          bus?.emit('house:turntableToggled', { playing: false });
        }
        bus?.emit('house:generatorStateChanged', {
          running: false,
          fuel: state.house.generatorFuel,
          health: state.house.generatorHealth
        });
        bus?.emit('narrative:log', {
          text: 'Um infectado invadiu a garagem aberta e sabotou o gerador!',
          severity: 'danger',
          timestamp: formatClock(state.time.timeOfDayMinutes)
        });
      }
      continue;
    }

    if (v.type === 'BEN_CORTMAN') {
      if (houseBreached || playerOutside) {
        runBreachPursue(
          state,
          v,
          playerPos,
          dtSeconds,
          breachEntry,
          bus,
          playerAway,
          options?.inJeepSpeed
        );
      } else {
        v.state = 'STALKING';
        v.isInsideHouse = false;
        const patrolTarget: Vec2 = {
          x: FRONT_DOOR_POS.x + Math.sin(state.time.timeOfDayMinutes * 0.25) * 52,
          y: BEN_PATROL_POS.y
        };
        moveToward(v.pos, patrolTarget, v.speed * 0.85 * dtSeconds);
      }
      continue;
    }

    if (houseBreached || playerOutside) {
      runBreachPursue(
        state,
        v,
        playerPos,
        dtSeconds,
        breachEntry,
        bus,
        playerAway,
        options?.inJeepSpeed
      );
      continue;
    }

    runWindowSiege(state, v, dtSeconds, bus);
    v.isInsideHouse = isInsideNevilleProperty(v.pos);
  }
}

export function startOrStopDraggingVampire(
  state: GameState,
  playerPos: Vec2,
  bus?: TypedEventBus,
  wallRectsOverride?: readonly Rect[]
): boolean {
  if (state.survival.draggingVampireId !== null) {
    const dragged = state.vampires.find((v) => v.id === state.survival.draggingVampireId);
    if (dragged) {
      dragged.isDragged = false;
    }
    state.survival.draggingVampireId = null;
    bus?.emit('narrative:log', {
      text: 'Você soltou o corpo.',
      severity: 'info',
      timestamp: formatClock(state.time.timeOfDayMinutes)
    });
    return true;
  }

  if (!state.phase2Hooks.sunDiscovered) {
    bus?.emit('narrative:log', {
      text: 'Você ainda não sabe o que a luz solar faz aos corpos. Visite a Cripta de Virgínia no Cemitério primeiro.',
      severity: 'info',
      timestamp: formatClock(state.time.timeOfDayMinutes)
    });
    return false;
  }

  let closest: VampireEntityState | null = null;
  let closestDist = Infinity;

  for (const v of state.vampires) {
    if (v.state !== 'COMA_DAY') continue;
    const d = distance(v.pos, playerPos);
    if (
      d <= DRAG_RANGE_PX &&
      d < closestDist &&
      hasLineOfSight(playerPos, v.pos, state, false, wallRectsOverride)
    ) {
      closestDist = d;
      closest = v;
    }
  }

  if (!closest) {
    return false;
  }

  closest.isDragged = true;
  state.survival.draggingVampireId = closest.id;
  bus?.emit('narrative:log', {
    text: `Arrastando ${closest.name}. Leve-o para a luz do sol!`,
    severity: 'info',
    timestamp: formatClock(state.time.timeOfDayMinutes)
  });
  return true;
}
