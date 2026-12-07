import * as ex from 'excalibur';
import type { LoadedGameAssets } from '../assets/assetLoader';
import {
  MINUTES_PER_DAY,
  NIGHT_MINUTE,
  TRAVEL_LOCATIONS,
  formatClock
} from '../core/constants';
import type { TypedEventBus } from '../core/eventBus';
import type { GameState, LocationDefinition, LocationId } from '../core/types';
import { canTravelTo, getTravelCost } from '../systems/TravelSystem';

export interface WorldMapSceneOptions {
  getState: () => GameState;
  eventBus: TypedEventBus;
  assets: LoadedGameAssets;
  onSelectLocation: (locationId: LocationId) => void;
  onCancel: () => void;
  onRefuelWithCan?: () => void;
}

const LOGICAL_WIDTH = 640;
const LOGICAL_HEIGHT = 360;

// Map area placed to stay clear of HUD corners (watch top-left, vitals top-right, log bottom-left)
const MAP_AREA = { x: 108, y: 42, w: 424, h: 204 };

const LOCATION_ORDER: readonly LocationId[] = [
  'LIBRARY',
  'CEMETERY',
  'INGLEWOOD_MARKET',
  'SEARS',
  'CIMARRON',
  'GAS_STATION',
  'FIRE_PIT'
];

const SHORT_NAMES: Record<LocationId, string> = {
  CIMARRON: 'Rua Cimarron',
  GAS_STATION: 'Posto Oeste',
  FIRE_PIT: 'Poço de Fogo',
  INGLEWOOD_MARKET: 'Mercado Inglewood',
  SEARS: 'Loja Sears',
  CEMETERY: 'Cemitério (Virgínia)',
  LIBRARY: 'Biblioteca de LA'
};

interface NodeScreenPos {
  id: LocationId;
  x: number;
  y: number;
}

const TRAVEL_BTN_RECT = { x: 458, y: 261, w: 110, h: 23 };
const BACK_BTN_RECT = { x: 458, y: 288, w: 110, h: 22 };
const REFUEL_BTN_RECT = { x: 458, y: 315, w: 110, h: 22 };

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function getScreenPos(def: LocationDefinition): { x: number; y: number } {
  return {
    x: Math.round(MAP_AREA.x + def.mapPos.x * MAP_AREA.w),
    y: Math.round(MAP_AREA.y + def.mapPos.y * MAP_AREA.h)
  };
}

function pointInBox(px: number, py: number, box: { x: number; y: number; w: number; h: number }): boolean {
  return px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
}

export class WorldMapScene extends ex.Scene {
  private readonly opts: WorldMapSceneOptions;
  private readonly nodePositions: NodeScreenPos[] = [];

  private canvas!: ex.Canvas;
  private canvasActor!: ex.Actor;
  private pointerSub: ex.Subscription | null = null;
  private moveSub: ex.Subscription | null = null;

  private selectedId: LocationId = 'GAS_STATION';
  private hoveredId: LocationId | null = null;
  private lastSignature = '';

  constructor(options: WorldMapSceneOptions) {
    super();
    this.opts = options;
    for (const id of LOCATION_ORDER) {
      const pos = getScreenPos(TRAVEL_LOCATIONS[id]);
      this.nodePositions.push({ id, x: pos.x, y: pos.y });
    }
  }

  override onInitialize(engine: ex.Engine): void {
    this.backgroundColor = ex.Color.fromHex('#12100d');

    this.canvas = new ex.Canvas({
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      cache: true,
      smoothing: false,
      draw: (ctx) => this.drawMap(ctx)
    });

    this.canvasActor = new ex.Actor({
      name: 'world-map-canvas',
      pos: ex.vec(0, 0),
      anchor: ex.vec(0, 0),
      z: 1,
      collisionType: ex.CollisionType.PreventCollision
    });
    this.canvasActor.graphics.use(this.canvas);
    this.add(this.canvasActor);

    this.configureCamera(engine);
  }

  private configureCamera(engine: ex.Engine): void {
    this.camera.clearAllStrategies();
    this.camera.pos.setTo(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);
    this.camera.zoom = Math.min(engine.drawWidth / LOGICAL_WIDTH, engine.drawHeight / LOGICAL_HEIGHT) || 1;
  }

  override onActivate(): void {
    if (this.engine) {
      this.configureCamera(this.engine);
      this.pointerSub?.close();
      this.moveSub?.close();

      this.pointerSub = this.engine.input.pointers.primary.on('down', (evt) => {
        if (evt.button !== ex.PointerButton.Left) return;
        const target = evt.nativeEvent.target;
        if (target instanceof HTMLElement && target.tagName !== 'CANVAS') return;
        this.handleCanvasClick(evt.worldPos.x, evt.worldPos.y);
      });

      this.moveSub = this.engine.input.pointers.primary.on('move', (evt) => {
        this.handleCanvasHover(evt.worldPos.x, evt.worldPos.y);
      });
    }

    const state = this.opts.getState();
    const cur = state.phase2Hooks.currentLocation;
    if (cur === 'CIMARRON') {
      // Pre-select a useful destination according to current Act
      if (state.phase2Hooks.currentAct === 2 && !state.phase2Hooks.sunDiscovered) {
        this.selectedId = 'CEMETERY';
      } else if (state.phase2Hooks.currentAct === 3 && state.phase2Hooks.research.medicalBooks < 2) {
        this.selectedId = 'LIBRARY';
      } else if (state.house.corpsesOnSidewalk > 0) {
        this.selectedId = 'FIRE_PIT';
      } else {
        this.selectedId = 'GAS_STATION';
      }
    } else {
      this.selectedId = 'CIMARRON';
    }

    this.lastSignature = '';
    this.opts.eventBus.emit('ui:promptChanged', { prompt: null });
    this.canvas.flagDirty();
  }

  override onDeactivate(): void {
    this.pointerSub?.close();
    this.pointerSub = null;
    this.moveSub?.close();
    this.moveSub = null;
  }

  private handleCanvasHover(wx: number, wy: number): void {
    const state = this.opts.getState();
    if (!state.started || state.paused || !state.survival.alive) return;

    let found: LocationId | null = null;
    for (const node of this.nodePositions) {
      const dist = Math.hypot(wx - node.x, wy - node.y);
      if (dist <= 20) {
        found = node.id;
        break;
      }
    }
    if (found !== this.hoveredId) {
      this.hoveredId = found;
      this.canvas.flagDirty();
    }
  }

  private handleCanvasClick(wx: number, wy: number): void {
    const state = this.opts.getState();
    if (!state.started || state.paused || !state.survival.alive) return;

    if (pointInBox(wx, wy, BACK_BTN_RECT)) {
      this.opts.onCancel();
      return;
    }
    if (
      pointInBox(wx, wy, REFUEL_BTN_RECT) &&
      state.inventory.gasoline_can > 0 &&
      state.phase2Hooks.jeep.fuel < 100
    ) {
      this.opts.onRefuelWithCan?.();
      this.canvas.flagDirty();
      return;
    }
    if (pointInBox(wx, wy, TRAVEL_BTN_RECT)) {
      this.confirmSelection();
      return;
    }
    for (const node of this.nodePositions) {
      if (Math.hypot(wx - node.x, wy - node.y) <= 22) {
        if (this.selectedId === node.id) {
          this.confirmSelection();
        } else {
          this.selectedId = node.id;
          this.canvas.flagDirty();
        }
        return;
      }
    }
  }

  private moveSelectionByDir(dx: number, dy: number): void {
    const current = this.nodePositions.find((n) => n.id === this.selectedId);
    if (!current) return;

    let bestId: LocationId | null = null;
    let bestScore = Infinity;

    for (const candidate of this.nodePositions) {
      if (candidate.id === current.id) continue;
      const vx = candidate.x - current.x;
      const vy = candidate.y - current.y;
      const dot = vx * dx + vy * dy;
      if (dot <= 4) continue;
      const dist = Math.hypot(vx, vy);
      const alignPenalty = Math.abs(vx * -dy + vy * dx) * 0.9;
      const score = dist + alignPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestId = candidate.id;
      }
    }

    if (bestId) {
      this.selectedId = bestId;
      this.canvas.flagDirty();
    }
  }

  private confirmSelection(): void {
    const state = this.opts.getState();
    const current = state.phase2Hooks.currentLocation;
    if (this.selectedId === current) {
      if (current === 'CIMARRON') {
        this.opts.onCancel();
      } else {
        this.opts.onSelectLocation(this.selectedId);
      }
      return;
    }
    this.opts.onSelectLocation(this.selectedId);
  }

  override onPreUpdate(engine: ex.Engine): void {
    const state = this.opts.getState();
    const kb = engine.input.keyboard;

    if (!state.started || state.paused || !state.survival.alive) {
      return;
    }

    if (kb.wasPressed(ex.Keys.Escape) || kb.wasPressed(ex.Keys.Backspace)) {
      this.opts.onCancel();
      return;
    }
    if (kb.wasPressed(ex.Keys.G)) {
      this.opts.onRefuelWithCan?.();
      this.canvas.flagDirty();
      return;
    }
    if (kb.wasPressed(ex.Keys.Enter) || kb.wasPressed(ex.Keys.E) || kb.wasPressed(ex.Keys.Space)) {
      this.confirmSelection();
      return;
    }

    if (kb.wasPressed(ex.Keys.Left) || kb.wasPressed(ex.Keys.A)) {
      this.moveSelectionByDir(-1, 0);
    } else if (kb.wasPressed(ex.Keys.Right) || kb.wasPressed(ex.Keys.D)) {
      this.moveSelectionByDir(1, 0);
    } else if (kb.wasPressed(ex.Keys.Up) || kb.wasPressed(ex.Keys.W)) {
      this.moveSelectionByDir(0, -1);
    } else if (kb.wasPressed(ex.Keys.Down) || kb.wasPressed(ex.Keys.S)) {
      this.moveSelectionByDir(0, 1);
    }

    const digitKeys: Array<[ex.Keys, number]> = [
      [ex.Keys.Digit1, 0],
      [ex.Keys.Digit2, 1],
      [ex.Keys.Digit3, 2],
      [ex.Keys.Digit4, 3],
      [ex.Keys.Digit5, 4],
      [ex.Keys.Digit6, 5],
      [ex.Keys.Digit7, 6]
    ];
    for (const [key, idx] of digitKeys) {
      if (kb.wasPressed(key) && LOCATION_ORDER[idx]) {
        this.selectedId = LOCATION_ORDER[idx];
        this.canvas.flagDirty();
      }
    }

    const sig = `${this.selectedId}:${this.hoveredId ?? ''}:${Math.floor(state.time.watchDisplayMinutes)}:${state.time.weather}:${state.time.watchStopped}:${Math.round(state.phase2Hooks.jeep.fuel)}:${state.inventory.gasoline_can}:${state.phase2Hooks.currentLocation}:${state.phase2Hooks.currentAct}:${state.house.corpsesOnSidewalk}`;
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.canvas.flagDirty();
    }
  }

  private drawMap(ctx: CanvasRenderingContext2D): void {
    const state = this.opts.getState();
    const currentLoc = state.phase2Hooks.currentLocation;
    const jeepFuel = state.phase2Hooks.jeep.fuel;
    const watchNowMin = state.time.watchDisplayMinutes;
    const isOvercast = state.time.weather === 'OVERCAST';
    const selectedDef = TRAVEL_LOCATIONS[this.selectedId];
    const isSameLoc = this.selectedId === currentLoc;

    // 1. Dark desk background
    ctx.fillStyle = '#13110e';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 2. Vintage 1976 Thomas-Guide Los Angeles parchment map frame
    ctx.fillStyle = '#241f18';
    ctx.fillRect(MAP_AREA.x - 6, MAP_AREA.y - 6, MAP_AREA.w + 12, MAP_AREA.h + 12);
    ctx.fillStyle = '#d4c59e';
    ctx.fillRect(MAP_AREA.x, MAP_AREA.y, MAP_AREA.w, MAP_AREA.h);
    ctx.strokeStyle = '#5c4b32';
    ctx.lineWidth = 2;
    ctx.strokeRect(MAP_AREA.x, MAP_AREA.y, MAP_AREA.w, MAP_AREA.h);

    // Subtle vintage grid & LA arterials
    ctx.strokeStyle = 'rgba(110, 92, 62, 0.22)';
    ctx.lineWidth = 1;
    for (let gx = MAP_AREA.x + 32; gx < MAP_AREA.x + MAP_AREA.w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, MAP_AREA.y);
      ctx.lineTo(gx, MAP_AREA.y + MAP_AREA.h);
      ctx.stroke();
    }
    for (let gy = MAP_AREA.y + 32; gy < MAP_AREA.y + MAP_AREA.h; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(MAP_AREA.x, gy);
      ctx.lineTo(MAP_AREA.x + MAP_AREA.w, gy);
      ctx.stroke();
    }

    // Major LA highways (Harbor Fwy, Compton Blvd, Century Blvd, Alameda)
    ctx.strokeStyle = '#9c8359';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(MAP_AREA.x + 12, MAP_AREA.y + 114);
    ctx.lineTo(MAP_AREA.x + MAP_AREA.w - 12, MAP_AREA.y + 114);
    ctx.moveTo(MAP_AREA.x + 204, MAP_AREA.y + 10);
    ctx.lineTo(MAP_AREA.x + 204, MAP_AREA.y + MAP_AREA.h - 10);
    ctx.moveTo(MAP_AREA.x + 40, MAP_AREA.y + 58);
    ctx.lineTo(MAP_AREA.x + MAP_AREA.w - 30, MAP_AREA.y + 165);
    ctx.stroke();

    // Street watermark labels
    ctx.fillStyle = 'rgba(85, 68, 44, 0.55)';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('COMPTON BLVD', MAP_AREA.x + 16, MAP_AREA.y + 110);
    ctx.fillText('HARBOR FWY (110)', MAP_AREA.x + 210, MAP_AREA.y + 22);
    ctx.fillText('INGLEWOOD / SOUTH LA', MAP_AREA.x + 16, MAP_AREA.y + 196);

    // Compass rose (top-right of parchment)
    const cx = MAP_AREA.x + MAP_AREA.w - 26;
    const cy = MAP_AREA.y + 24;
    ctx.strokeStyle = '#5c4b32';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7c2b22';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - 14);

    // Title header (center-top)
    ctx.fillStyle = '#e8dcc0';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LOS ANGELES · 1976 — MAPA DE EXPEDIÇÃO', LOGICAL_WIDTH / 2, 22);
    ctx.fillStyle = '#a89a7a';
    ctx.font = '9px monospace';
    ctx.fillText(
      isOvercast
        ? `Jipe Willys · Tanque: ${Math.round(jeepFuel)}% · Céu nublado (sem pista solar)`
        : `Jipe Willys · Tanque: ${Math.round(jeepFuel)}% · Pôr do sol às ${formatClock(NIGHT_MINUTE)}`,
      LOGICAL_WIDTH / 2,
      34
    );

    // Draw dashed route lines from current location to every other node
    const originNode = this.nodePositions.find((n) => n.id === currentLoc) ?? this.nodePositions[4];
    for (const node of this.nodePositions) {
      if (node.id === originNode.id) continue;
      const isSelected = node.id === this.selectedId;
      ctx.save();
      ctx.setLineDash(isSelected ? [6, 3] : [3, 4]);
      ctx.strokeStyle = isSelected ? '#9b2c23' : 'rgba(72, 58, 38, 0.45)';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(originNode.x, originNode.y);
      ctx.lineTo(node.x, node.y);
      ctx.stroke();
      ctx.restore();
    }

    // Draw location pins
    for (let i = 0; i < this.nodePositions.length; i++) {
      const node = this.nodePositions[i];
      const def = TRAVEL_LOCATIONS[node.id];
      const isCurrent = node.id === currentLoc;
      const isSelected = node.id === this.selectedId;
      const isHovered = node.id === this.hoveredId;
      const isLootedToday = state.phase2Hooks.lootedLocationsToday.includes(node.id);
      const isActRecommended =
        def.recommendedAct === state.phase2Hooks.currentAct && node.id !== 'CIMARRON';

      // Selection halo
      if (isSelected) {
        ctx.fillStyle = 'rgba(181, 46, 36, 0.25)';
        ctx.beginPath();
        ctx.arc(node.x, node.y, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9b2c23';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 12, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isHovered) {
        ctx.strokeStyle = '#6b5333';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 11, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pin body
      ctx.fillStyle = isCurrent
        ? '#2f6e3b'
        : isActRecommended
          ? '#a85a1c'
          : '#3b3328';
      ctx.beginPath();
      ctx.arc(node.x, node.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2ead4';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Index number inside pin
      ctx.fillStyle = '#f5efe0';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}`, node.x, node.y + 3);

      // Small checkmark badge if looted today
      if (isLootedToday) {
        ctx.fillStyle = '#3d6941';
        ctx.fillRect(node.x + 6, node.y - 9, 8, 8);
        ctx.fillStyle = '#e7f5e8';
        ctx.font = 'bold 7px monospace';
        ctx.fillText('✓', node.x + 10, node.y - 2);
      }

      // Label plate
      const label = SHORT_NAMES[node.id];
      const plateW = label.length * 5.2 + 8;
      ctx.fillStyle = isSelected ? 'rgba(32, 22, 16, 0.92)' : 'rgba(244, 236, 212, 0.88)';
      ctx.fillRect(node.x - plateW / 2, node.y + 10, plateW, 11);
      ctx.fillStyle = isSelected ? '#f7e6bd' : '#261e14';
      ctx.font = isSelected ? 'bold 8px monospace' : '8px monospace';
      ctx.fillText(label, node.x, node.y + 18);
    }

    // 3. Bottom-Right / Center Travel Details Card (clear of bottom-left narrative & bottom-right tool pill)
    const card = { x: 164, y: 252, w: 412, h: 102 };
    const textMaxWidth = TRAVEL_BTN_RECT.x - (card.x + 10) - 8;
    ctx.fillStyle = '#1b1813';
    ctx.fillRect(card.x, card.y, card.w, card.h);
    ctx.strokeStyle = '#6c5a3e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(card.x, card.y, card.w, card.h);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f0e3c4';
    ctx.font = 'bold 10.5px monospace';
    ctx.fillText(selectedDef.name, card.x + 10, card.y + 14);

    ctx.fillStyle = '#b4a586';
    ctx.font = '8.5px monospace';
    ctx.fillText(selectedDef.subtitle, card.x + 10, card.y + 25);

    // Word-wrap full description cleanly across 2–3 lines without truncation
    ctx.font = '8.5px monospace';
    ctx.fillStyle = '#9a8e76';
    const descLines = wrapCanvasLines(ctx, selectedDef.description, textMaxWidth).slice(0, 3);
    for (let i = 0; i < descLines.length; i++) {
      ctx.fillText(descLines[i], card.x + 10, card.y + 37 + i * 10);
    }

    // Travel costs & ETA from ACTUAL current location using wrist watch display (no real-clock leak on overcast)
    const travelCheck = isSameLoc ? null : canTravelTo(state, this.selectedId);
    const tripCost = travelCheck?.cost ?? getTravelCost(currentLoc, this.selectedId);
    const returnCost = getTravelCost(this.selectedId, 'CIMARRON');

    const etaMinutes = (watchNowMin + tripCost.minutes) % MINUTES_PER_DAY;
    const roundTripMinutes = (watchNowMin + tripCost.minutes + returnCost.minutes) % MINUTES_PER_DAY;
    const watchNightAtEta = etaMinutes >= NIGHT_MINUTE || etaMinutes < 330;
    const watchNightAtReturn =
      this.selectedId !== 'CIMARRON' &&
      (roundTripMinutes >= NIGHT_MINUTE || roundTripMinutes < 330);
    const arrivesAtNight = isOvercast
      ? watchNightAtEta
      : !state.time.isDaylight || watchNightAtEta;
    const returnAfterSunset = watchNightAtReturn;
    const lowFuel = Boolean(travelCheck && !travelCheck.ok && travelCheck.code === 'LOW_FUEL');
    const emergencyOnFoot = Boolean(travelCheck?.emergencyOnFoot);

    const infoOffsetY = descLines.length > 2 ? 68 : 62;
    ctx.fillStyle = '#dfd0ad';
    ctx.font = 'bold 8.5px monospace';
    ctx.fillText(
      isSameLoc
        ? 'Local atual — escolha outro destino ou volte.'
        : emergencyOnFoot
          ? `A pé: +${tripCost.minutes} min (Chegada ${formatClock(etaMinutes)}) · Sem gasolina`
          : `Viagem: +${tripCost.minutes} min (Chegada ${formatClock(etaMinutes)}) · Tanque: -${tripCost.fuel}%`,
      card.x + 10,
      card.y + infoOffsetY
    );

    // Sunset / fuel warning line
    let warningText = isOvercast
      ? 'Nublado: sem pista solar — confie apenas no relógio de pulso.'
      : 'Luz do sol favorável para expedição e retorno seguro.';
    let warningColor = isOvercast ? '#c7b88d' : '#8cb87e';
    if (emergencyOnFoot) {
      warningText = '⚠ Sem gasolina: retorno de emergência a pé (+tempo, -energia).';
      warningColor = '#e3b254';
    } else if (lowFuel) {
      warningText =
        state.inventory.gasoline_can > 0
          ? '⚠ Combustível insuficiente p/ ida e volta! Use [G] (galão).'
          : '⚠ Combustível insuficiente p/ ida e volta! Abasteça no Posto.';
      warningColor = '#e66c5c';
    } else if (arrivesAtNight) {
      warningText = isOvercast
        ? '⚠ Pelo relógio de pulso, chegada após 18:20!'
        : '⚠ PÔR DO SOL: Chegada após 18:20! Alto risco!';
      warningColor = '#e66c5c';
    } else if (returnAfterSunset) {
      warningText = '⚠ AVISO: Retorno deve passar das 18:20 (fuga de jipe).';
      warningColor = '#e3b254';
    } else if (this.selectedId === 'FIRE_PIT' && state.house.corpsesOnSidewalk > 0) {
      warningText = `${state.house.corpsesOnSidewalk} corpo(s) da calçada prontos para descarte.`;
      warningColor = '#d8c28a';
    }

    ctx.fillStyle = warningColor;
    ctx.font = 'bold 8px monospace';
    ctx.fillText(warningText, card.x + 10, card.y + infoOffsetY + 14);

    // Controls hint
    ctx.fillStyle = '#7f745e';
    ctx.font = '8px monospace';
    ctx.fillText(
      '[WASD/1-7] Escolher · [E/Enter] Viajar · [Esc] Voltar',
      card.x + 10,
      card.y + 94
    );

    // Action Buttons
    const canConfirm = isSameLoc || Boolean(travelCheck?.ok);
    ctx.fillStyle = canConfirm ? '#7a2c22' : '#3a2d2b';
    ctx.fillRect(TRAVEL_BTN_RECT.x, TRAVEL_BTN_RECT.y, TRAVEL_BTN_RECT.w, TRAVEL_BTN_RECT.h);
    ctx.strokeStyle = canConfirm ? '#d6896b' : '#5e4f4c';
    ctx.strokeRect(TRAVEL_BTN_RECT.x, TRAVEL_BTN_RECT.y, TRAVEL_BTN_RECT.w, TRAVEL_BTN_RECT.h);
    ctx.fillStyle = canConfirm ? '#f7eed7' : '#8a7e78';
    ctx.font = 'bold 9.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      isSameLoc && currentLoc === 'CIMARRON'
        ? '[E] FECHAR MAPA'
        : emergencyOnFoot
          ? '[E] VOLTAR A PÉ'
          : this.selectedId === 'CIMARRON'
            ? '[E] VOLTAR P/ CASA'
            : '[E] DIRIGIR ATÉ LÁ',
      TRAVEL_BTN_RECT.x + TRAVEL_BTN_RECT.w / 2,
      TRAVEL_BTN_RECT.y + 15
    );

    ctx.fillStyle = '#2d2820';
    ctx.fillRect(BACK_BTN_RECT.x, BACK_BTN_RECT.y, BACK_BTN_RECT.w, BACK_BTN_RECT.h);
    ctx.strokeStyle = '#6c5a3e';
    ctx.strokeRect(BACK_BTN_RECT.x, BACK_BTN_RECT.y, BACK_BTN_RECT.w, BACK_BTN_RECT.h);
    ctx.fillStyle = '#cfc2a5';
    ctx.font = '9px monospace';
    ctx.fillText('[ESC] CANCELAR', BACK_BTN_RECT.x + BACK_BTN_RECT.w / 2, BACK_BTN_RECT.y + 14);

    if (state.inventory.gasoline_can > 0 && jeepFuel < 100) {
      ctx.fillStyle = '#2d4429';
      ctx.fillRect(REFUEL_BTN_RECT.x, REFUEL_BTN_RECT.y, REFUEL_BTN_RECT.w, REFUEL_BTN_RECT.h);
      ctx.strokeStyle = '#6f9c67';
      ctx.strokeRect(REFUEL_BTN_RECT.x, REFUEL_BTN_RECT.y, REFUEL_BTN_RECT.w, REFUEL_BTN_RECT.h);
      ctx.fillStyle = '#e2f2de';
      ctx.font = 'bold 8.5px monospace';
      ctx.fillText(
        `[G] GALÃO (${state.inventory.gasoline_can})`,
        REFUEL_BTN_RECT.x + REFUEL_BTN_RECT.w / 2,
        REFUEL_BTN_RECT.y + 14
      );
    }
  }
}
