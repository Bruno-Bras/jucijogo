import * as ex from 'excalibur';
import type { Direction } from '../core/types';

export type AssetSourceKind = 'itchio' | 'procedural';

export const ASSET_STATUS: Record<string, AssetSourceKind> = {};

const CHAR_BASE =
  '/assets/characters/HollowCreek_SurvivorsZombies_Free/HollowCreek_SurvivorsZombies_Free/characters';
const EXT_BASE =
  '/assets/exteriors/modern-exteriors-lite/modern-exteriors-lite/sprites';
const PROPS_BASE =
  '/assets/icons/HollowCreek_GasStation_Free/HollowCreek_GasStation_Free/props';
const ICONS_BASE =
  '/assets/icons/HollowCreek_GasStation_Free/HollowCreek_GasStation_Free/icons/single';
const INT_BASE =
  '/assets/interiors/Modern House Tileset with a horror twist/PNGs';

export const CHARACTER_ASSET_URLS = {
  survivor_jake: `${CHAR_BASE}/survivor_jake.png`,
  zombie_brute: `${CHAR_BASE}/zombie_brute.png`,
  zombie_civilian: `${CHAR_BASE}/zombie_civilian.png`,
  zombie_jogger: `${CHAR_BASE}/zombie_jogger.png`,
  zombie_construction: `${CHAR_BASE}/zombie_construction.png`
} as const;

export const EXTERIOR_ASSET_URLS = {
  asphalt: `${EXT_BASE}/asphalt.png`,
  sidewalk: `${EXT_BASE}/sidewalk.png`,
  grass: `${EXT_BASE}/grass.png`,
  curb_top: `${EXT_BASE}/curb_top.png`,
  road_line_h: `${EXT_BASE}/road_line_h.png`,
  wall_brick_red: `${EXT_BASE}/wall_brick_red.png`,
  wall_plaster_white: `${EXT_BASE}/wall_plaster_white.png`,
  wall_plaster_yellow: `${EXT_BASE}/wall_plaster_yellow.png`,
  wall_base_stone: `${EXT_BASE}/wall_base_stone.png`,
  door_house: `${EXT_BASE}/door_house.png`,
  window_plain: `${EXT_BASE}/window_plain.png`,
  window_lit: `${EXT_BASE}/window_lit.png`,
  street_lamp: `${EXT_BASE}/street_lamp.png`,
  tree_round: `${EXT_BASE}/tree_round.png`,
  bush: `${EXT_BASE}/bush.png`,
  mailbox: `${EXT_BASE}/mailbox.png`,
  hydrant: `${EXT_BASE}/hydrant.png`,
  trash_bin: `${EXT_BASE}/trash_bin.png`,
  roof_tile_red: `${EXT_BASE}/roof_tile_red.png`,
  roof_tile_blue: `${EXT_BASE}/roof_tile_blue.png`
} as const;

export const PROP_ASSET_URLS = {
  barricade_wood: `${PROPS_BASE}/barricade_wood.png`,
  car_burnt_h: `${PROPS_BASE}/car_burnt_h.png`,
  car_burnt_v: `${PROPS_BASE}/car_burnt_v.png`,
  crate: `${PROPS_BASE}/crate.png`,
  dumpster: `${PROPS_BASE}/dumpster.png`,
  gas_can: `${PROPS_BASE}/gas_can.png`,
  street_lamp_off: `${PROPS_BASE}/street_lamp_off.png`,
  street_lamp_on: `${PROPS_BASE}/street_lamp_on.png`,
  bush_dead: `${PROPS_BASE}/bush_dead.png`,
  fence_chainlink_h: `${PROPS_BASE}/fence_chainlink_h.png`,
  barrel_rusty: `${PROPS_BASE}/barrel_rusty.png`,
  trash_bags: `${PROPS_BASE}/trash_bags.png`
} as const;

export const ICON_ASSET_URLS = {
  pistol: `${ICONS_BASE}/pistol.png`,
  ammo: `${ICONS_BASE}/ammo.png`,
  gasoline: `${ICONS_BASE}/gasoline.png`,
  canned_beans: `${ICONS_BASE}/canned_beans.png`,
  water_bottle: `${ICONS_BASE}/water_bottle.png`,
  bandage: `${ICONS_BASE}/bandage.png`
} as const;

export const INTERIOR_ASSET_URLS = {
  living_room: encodeURI(`${INT_BASE}/Modern House Living Room.png`),
  kitchen: encodeURI(`${INT_BASE}/Modern House Kitchen.png`),
  bedroom: encodeURI(`${INT_BASE}/Modern House Bedroom.png`),
  bathroom: encodeURI(`${INT_BASE}/Modern House Bathroom.png`),
  doors_and_windows: encodeURI(`${INT_BASE}/DoorsandWindows.png`),
  fridge: encodeURI(`${INT_BASE}/Fridge.png`),
  clutter: encodeURI(`${INT_BASE}/Clutter.png`),
  blood_spatter: encodeURI(`${INT_BASE}/Blood spatter.png`)
} as const;

export type CharacterKey = keyof typeof CHARACTER_ASSET_URLS | 'dog' | 'ruth';
export type ExteriorKey = keyof typeof EXTERIOR_ASSET_URLS;
export type PropKey = keyof typeof PROP_ASSET_URLS;
export type IconKey = keyof typeof ICON_ASSET_URLS;
export type InteriorKey = keyof typeof INTERIOR_ASSET_URLS;

export type ProceduralPropKey =
  | 'garlic_fresh'
  | 'garlic_stale'
  | 'window_board_intact'
  | 'window_board_cracked'
  | 'window_board_broken'
  | 'door_bar_locked'
  | 'door_bar_unlocked'
  | 'mirror_intact'
  | 'mirror_broken'
  | 'generator_on'
  | 'generator_off'
  | 'turntable_on'
  | 'turntable_off'
  | 'lathe_workbench'
  | 'whiskey_bar'
  | 'greenhouse_garlic'
  | 'stake_item'
  | 'corpse_bundle'
  | 'floor_wood'
  | 'floor_tile'
  | 'floor_concrete'
  | 'floor_charred'
  | 'floor_soil'
  | 'bed_neville'
  | 'stove_kitchen'
  | 'sink_kitchen'
  | 'bath_meds'
  | 'peephole_eye'
  | 'rock_projectile'
  | 'jeep_willy'
  | 'jeep_headlights'
  | 'microscope'
  | 'milk_bowl'
  | 'icon_syringe'
  | 'icon_book'
  | 'icon_blood_vial'
  | 'icon_milk_bowl'
  | 'muzzle_flash'
  | 'impact_spark'
  | 'impact_blood'
  | 'stake_swing'
  | 'stun_stars';

export interface CharacterAnimationSet {
  idle: Record<Direction, ex.Sprite>;
  walk: Record<Direction, ex.Animation>;
}

export interface LoadedGameAssets {
  characters: Record<CharacterKey, ex.SpriteSheet>;
  exteriors: Record<ExteriorKey, ex.Sprite>;
  props: Record<PropKey, ex.Sprite>;
  icons: Record<IconKey, ex.Sprite>;
  interiors: Record<InteriorKey, ex.ImageSource>;
  interiorSheets: {
    livingRoom: ex.SpriteSheet;
    kitchen: ex.SpriteSheet;
    bedroom: ex.SpriteSheet;
    bathroom: ex.SpriteSheet;
    doorsAndWindows: ex.SpriteSheet;
    fridge: ex.SpriteSheet;
    clutter: ex.SpriteSheet;
    bloodSpatter: ex.SpriteSheet;
  };
  procedural: Record<ProceduralPropKey, ex.Canvas>;
}

let cachedAssets: LoadedGameAssets | null = null;
let loadPromise: Promise<LoadedGameAssets> | null = null;

function makeCachedCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): ex.Canvas {
  return new ex.Canvas({
    width,
    height,
    cache: true,
    smoothing: false,
    filtering: ex.ImageFiltering.Pixel,
    draw
  });
}

function makeFallbackImageSource(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): ex.ImageSource {
  const htmlCanvas = document.createElement('canvas');
  htmlCanvas.width = width;
  htmlCanvas.height = height;
  const ctx = htmlCanvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
  }
  return ex.ImageSource.fromHtmlCanvasElement(htmlCanvas, {
    filtering: ex.ImageFiltering.Pixel
  });
}

function drawFallbackCharacterSheet(
  ctx: CanvasRenderingContext2D,
  coatColor: string,
  skinColor: string,
  hairColor: string,
  accentColor: string
): void {
  // 4x4 grid of 16x16 (RPG Maker order: row 0=down, 1=left, 2=right, 3=up)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const ox = col * 16;
      const oy = row * 16;
      const stepOffset = col === 1 ? -1 : col === 3 ? 1 : 0;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(ox + 4, oy + 14, 8, 2);

      // Legs
      ctx.fillStyle = '#262930';
      ctx.fillRect(ox + 5, oy + 11 + (stepOffset > 0 ? 1 : 0), 2, 3);
      ctx.fillRect(ox + 9, oy + 11 + (stepOffset < 0 ? 1 : 0), 2, 3);

      // Torso / Jacket
      ctx.fillStyle = coatColor;
      ctx.fillRect(ox + 4, oy + 6, 8, 6);
      ctx.fillStyle = accentColor;
      ctx.fillRect(ox + 7, oy + 7, 2, 4);

      // Arms
      ctx.fillStyle = coatColor;
      ctx.fillRect(ox + 3, oy + 7 + (col % 2), 1, 4);
      ctx.fillRect(ox + 12, oy + 7 + ((col + 1) % 2), 1, 4);

      // Head
      ctx.fillStyle = skinColor;
      ctx.fillRect(ox + 5, oy + 2, 6, 5);

      // Hair
      ctx.fillStyle = hairColor;
      ctx.fillRect(ox + 5, oy + 1, 6, 2);
      if (row === 3) {
        // Back of head facing up
        ctx.fillRect(ox + 5, oy + 2, 6, 4);
      } else {
        // Eyes
        ctx.fillStyle = '#151515';
        if (row === 0) {
          ctx.fillRect(ox + 6, oy + 4, 1, 1);
          ctx.fillRect(ox + 9, oy + 4, 1, 1);
        } else if (row === 1) {
          ctx.fillRect(ox + 5, oy + 4, 1, 1);
        } else if (row === 2) {
          ctx.fillRect(ox + 10, oy + 4, 1, 1);
        }
      }
    }
  }
}

function drawDogCharacterSheet(ctx: CanvasRenderingContext2D): void {
  // 4x4 grid of 16x16 (row 0=down, 1=left, 2=right, 3=up)
  const fur = '#b5844e';
  const furDark = '#875c32';
  const furLight = '#d6ad78';
  const ear = '#6b4523';
  const nose = '#1c1816';

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const ox = col * 16;
      const oy = row * 16;
      const stride = col === 1 ? -1 : col === 3 ? 1 : 0;
      const tailWag = col === 1 ? -1 : col === 3 ? 1 : 0;

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(ox + 3, oy + 13, 10, 2);

      if (row === 0) {
        // Facing DOWN
        // Tail peeking behind
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 7 + tailWag, oy + 4, 2, 2);
        // Body
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 5, oy + 6, 6, 6);
        ctx.fillStyle = furLight;
        ctx.fillRect(ox + 6, oy + 8, 4, 3);
        // Paws
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 5, oy + 11 + (stride > 0 ? 1 : 0), 2, 2);
        ctx.fillRect(ox + 9, oy + 11 + (stride < 0 ? 1 : 0), 2, 2);
        // Head + floppy ears
        ctx.fillStyle = ear;
        ctx.fillRect(ox + 3, oy + 5, 2, 4);
        ctx.fillRect(ox + 11, oy + 5, 2, 4);
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 5, oy + 4, 6, 5);
        // Eyes + snout
        ctx.fillStyle = nose;
        ctx.fillRect(ox + 6, oy + 6, 1, 1);
        ctx.fillRect(ox + 9, oy + 6, 1, 1);
        ctx.fillStyle = furLight;
        ctx.fillRect(ox + 6, oy + 7, 4, 2);
        ctx.fillStyle = nose;
        ctx.fillRect(ox + 7, oy + 8, 2, 1);
      } else if (row === 1) {
        // Facing LEFT
        // Tail on right
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 12, oy + 5 + tailWag, 2, 3);
        // Body
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 5, oy + 7, 8, 4);
        ctx.fillStyle = furLight;
        ctx.fillRect(ox + 6, oy + 9, 5, 2);
        // Legs
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 5 + stride, oy + 11, 2, 3);
        ctx.fillRect(ox + 10 - stride, oy + 11, 2, 3);
        // Head on left
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 2, oy + 5, 5, 4);
        ctx.fillStyle = ear;
        ctx.fillRect(ox + 5, oy + 5, 2, 3);
        ctx.fillStyle = nose;
        ctx.fillRect(ox + 2, oy + 7, 1, 1);
        ctx.fillRect(ox + 4, oy + 6, 1, 1);
      } else if (row === 2) {
        // Facing RIGHT
        // Tail on left
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 2, oy + 5 + tailWag, 2, 3);
        // Body
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 3, oy + 7, 8, 4);
        ctx.fillStyle = furLight;
        ctx.fillRect(ox + 5, oy + 9, 5, 2);
        // Legs
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 4 + stride, oy + 11, 2, 3);
        ctx.fillRect(ox + 9 - stride, oy + 11, 2, 3);
        // Head on right
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 9, oy + 5, 5, 4);
        ctx.fillStyle = ear;
        ctx.fillRect(ox + 9, oy + 5, 2, 3);
        ctx.fillStyle = nose;
        ctx.fillRect(ox + 13, oy + 7, 1, 1);
        ctx.fillRect(ox + 11, oy + 6, 1, 1);
      } else {
        // Facing UP
        // Head & ears
        ctx.fillStyle = ear;
        ctx.fillRect(ox + 4, oy + 4, 2, 3);
        ctx.fillRect(ox + 10, oy + 4, 2, 3);
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 5, oy + 3, 6, 4);
        // Body
        ctx.fillStyle = fur;
        ctx.fillRect(ox + 5, oy + 6, 6, 6);
        ctx.fillStyle = furDark;
        ctx.fillRect(ox + 6, oy + 7, 4, 3);
        // Paws
        ctx.fillRect(ox + 5, oy + 11 + (stride > 0 ? 1 : 0), 2, 2);
        ctx.fillRect(ox + 9, oy + 11 + (stride < 0 ? 1 : 0), 2, 2);
        // Tail wagging
        ctx.fillStyle = furLight;
        ctx.fillRect(ox + 7 + tailWag, oy + 10, 2, 3);
      }
    }
  }
}

function drawRuthCharacterSheet(ctx: CanvasRenderingContext2D): void {
  // 4x4 grid of 16x16: Ruth (1976 pale survivor in weathered olive-rose trench coat, dark shoulder hair)
  drawFallbackCharacterSheet(ctx, '#7a585c', '#e0c6b2', '#261d1c', '#b59a8e');
  // Add longer dark hair framing shoulders on each frame
  ctx.fillStyle = '#261d1c';
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const ox = col * 16;
      const oy = row * 16;
      ctx.fillRect(ox + 4, oy + 2, 1, 5);
      ctx.fillRect(ox + 11, oy + 2, 1, 5);
      if (row === 3) {
        ctx.fillRect(ox + 5, oy + 3, 6, 4);
      }
    }
  }
}

function createProceduralCharacterFallback(key: CharacterKey): ex.ImageSource {
  if (key === 'dog') {
    return makeFallbackImageSource(64, 64, drawDogCharacterSheet);
  }
  if (key === 'ruth') {
    return makeFallbackImageSource(64, 64, drawRuthCharacterSheet);
  }
  if (key === 'survivor_jake') {
    return makeFallbackImageSource(64, 64, (ctx) =>
      drawFallbackCharacterSheet(ctx, '#4b5c49', '#d8b498', '#3c2a21', '#7d8a6e')
    );
  }
  if (key === 'zombie_brute') {
    // Ben Cortman: hulking pale corpse in torn suit
    return makeFallbackImageSource(64, 64, (ctx) =>
      drawFallbackCharacterSheet(ctx, '#383842', '#9aa68f', '#262328', '#6b2226')
    );
  }
  if (key === 'zombie_jogger') {
    return makeFallbackImageSource(64, 64, (ctx) =>
      drawFallbackCharacterSheet(ctx, '#6e3a3a', '#9eb092', '#2e221b', '#a87d63')
    );
  }
  if (key === 'zombie_construction') {
    return makeFallbackImageSource(64, 64, (ctx) =>
      drawFallbackCharacterSheet(ctx, '#7c5d2f', '#8fa189', '#c29e38', '#424242')
    );
  }
  return makeFallbackImageSource(64, 64, (ctx) =>
    drawFallbackCharacterSheet(ctx, '#474f5c', '#97aa91', '#2b2b2b', '#6d3030')
  );
}

function createProceduralTileFallback(key: string, width = 16, height = 16): ex.ImageSource {
  return makeFallbackImageSource(width, height, (ctx) => {
    if (key.includes('asphalt')) {
      ctx.fillStyle = '#2b2d31';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#383b40';
      ctx.fillRect(2, 3, 2, 1);
      ctx.fillRect(10, 11, 2, 1);
    } else if (key.includes('sidewalk') || key.includes('curb')) {
      ctx.fillStyle = '#73706a';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#5a5752';
      ctx.fillRect(0, height - 1, width, 1);
      ctx.fillRect(7, 0, 1, height);
    } else if (key.includes('grass') || key.includes('bush') || key.includes('tree')) {
      ctx.fillStyle = '#3a4a2c';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#4c6139';
      ctx.fillRect(3, 4, 3, 3);
      ctx.fillRect(10, 9, 3, 3);
    } else if (key.includes('wall') || key.includes('roof')) {
      ctx.fillStyle = '#4e3c35';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#382a24';
      ctx.fillRect(0, 7, width, 1);
      ctx.fillRect(7, 0, 1, 7);
      ctx.fillRect(14, 8, 1, 8);
    } else if (key.includes('car')) {
      ctx.fillStyle = '#3a3430';
      ctx.fillRect(2, 2, width - 4, height - 4);
      ctx.fillStyle = '#1f1d1b';
      ctx.fillRect(4, 4, width - 8, height - 8);
    } else {
      ctx.fillStyle = '#5c4d41';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#2d241e';
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
    }
  });
}

async function tryLoadImageSource(
  statusKey: string,
  url: string,
  fallbackFactory: () => ex.ImageSource
): Promise<ex.ImageSource> {
  try {
    const source = new ex.ImageSource(url, {
      filtering: ex.ImageFiltering.Pixel
    });
    await source.load();
    if (!source.isLoaded() || source.width <= 0 || source.height <= 0) {
      throw new Error(`Invalid image dimensions for ${url}`);
    }
    ASSET_STATUS[statusKey] = 'itchio';
    return source;
  } catch {
    ASSET_STATUS[statusKey] = 'procedural';
    return fallbackFactory();
  }
}

function buildProceduralSprites(): Record<ProceduralPropKey, ex.Canvas> {
  return {
    garlic_fresh: makeCachedCanvas(16, 16, (ctx) => {
      // Braided twine
      ctx.fillStyle = '#8b6f47';
      ctx.fillRect(7, 1, 2, 11);
      // Fresh ivory-pink garlic bulbs
      const bulbs: Array<[number, number]> = [
        [4, 4],
        [9, 4],
        [4, 8],
        [9, 8],
        [6, 11]
      ];
      for (const [bx, by] of bulbs) {
        ctx.fillStyle = '#e8dfd5';
        ctx.fillRect(bx, by, 4, 4);
        ctx.fillStyle = '#d4a5a5';
        ctx.fillRect(bx + 1, by + 1, 2, 2);
        ctx.fillStyle = '#f8f5ef';
        ctx.fillRect(bx + 1, by, 1, 1);
      }
    }),

    garlic_stale: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#5c4a32';
      ctx.fillRect(7, 2, 2, 10);
      const bulbs: Array<[number, number]> = [
        [4, 5],
        [9, 5],
        [5, 9],
        [8, 9]
      ];
      for (const [bx, by] of bulbs) {
        ctx.fillStyle = '#6c5a44';
        ctx.fillRect(bx, by, 3, 3);
        ctx.fillStyle = '#4a3d2d';
        ctx.fillRect(bx + 1, by + 1, 1, 1);
      }
    }),

    window_board_intact: makeCachedCanvas(16, 16, (ctx) => {
      // Dark glass behind planks
      ctx.fillStyle = '#1b2230';
      ctx.fillRect(1, 1, 14, 14);
      // 3 sturdy plywood planks + nails
      ctx.fillStyle = '#8c6239';
      ctx.fillRect(0, 2, 16, 3);
      ctx.fillRect(0, 7, 16, 3);
      ctx.fillRect(0, 12, 16, 3);
      ctx.fillStyle = '#6b4726';
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillRect(0, 9, 16, 1);
      ctx.fillStyle = '#c8c8cc';
      ctx.fillRect(2, 3, 1, 1);
      ctx.fillRect(13, 3, 1, 1);
      ctx.fillRect(2, 8, 1, 1);
      ctx.fillRect(13, 8, 1, 1);
      ctx.fillRect(2, 13, 1, 1);
      ctx.fillRect(13, 13, 1, 1);
    }),

    window_board_cracked: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#141924';
      ctx.fillRect(1, 1, 14, 14);
      // Cracked/angled planks
      ctx.fillStyle = '#73502f';
      ctx.fillRect(0, 2, 11, 3);
      ctx.fillRect(4, 7, 12, 3);
      ctx.fillRect(0, 12, 13, 3);
      ctx.fillStyle = '#332012';
      ctx.fillRect(9, 2, 2, 3);
      ctx.fillRect(5, 7, 2, 3);
    }),

    window_board_broken: makeCachedCanvas(16, 16, (ctx) => {
      // Shattered dark opening with jagged frame splinters
      ctx.fillStyle = '#0c0d12';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#634124';
      ctx.fillRect(0, 2, 3, 2);
      ctx.fillRect(13, 4, 3, 2);
      ctx.fillRect(0, 12, 4, 2);
      ctx.fillStyle = '#9db4c4';
      ctx.fillRect(2, 1, 1, 2);
      ctx.fillRect(12, 13, 2, 1);
    }),

    door_bar_locked: makeCachedCanvas(16, 16, (ctx) => {
      // Oak door
      ctx.fillStyle = '#5e3d24';
      ctx.fillRect(1, 0, 14, 16);
      ctx.fillStyle = '#472c18';
      ctx.fillRect(2, 1, 12, 14);
      // Heavy iron bar across brackets
      ctx.fillStyle = '#3b4048';
      ctx.fillRect(0, 6, 16, 4);
      ctx.fillStyle = '#76808f';
      ctx.fillRect(0, 7, 16, 1);
      // Iron brackets + lock glow
      ctx.fillStyle = '#a0aab8';
      ctx.fillRect(2, 5, 2, 6);
      ctx.fillRect(12, 5, 2, 6);
    }),

    door_bar_unlocked: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#5e3d24';
      ctx.fillRect(1, 0, 14, 16);
      ctx.fillStyle = '#472c18';
      ctx.fillRect(2, 1, 12, 14);
      // Iron bar hanging vertically on side
      ctx.fillStyle = '#525861';
      ctx.fillRect(2, 4, 2, 11);
      // Brass knob
      ctx.fillStyle = '#d4aa4f';
      ctx.fillRect(11, 8, 2, 2);
    }),

    mirror_intact: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#5e452a';
      ctx.fillRect(3, 1, 10, 14);
      ctx.fillStyle = '#9fc5d6';
      ctx.fillRect(4, 2, 8, 12);
      ctx.fillStyle = '#d9f0f7';
      ctx.fillRect(5, 3, 2, 5);
      ctx.fillRect(7, 3, 1, 2);
    }),

    mirror_broken: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#5e452a';
      ctx.fillRect(3, 1, 10, 14);
      ctx.fillStyle = '#252930';
      ctx.fillRect(4, 2, 8, 12);
      // Remaining shards
      ctx.fillStyle = '#82a1b0';
      ctx.fillRect(4, 2, 3, 4);
      ctx.fillRect(9, 10, 3, 4);
    }),

    generator_on: makeCachedCanvas(16, 16, (ctx) => {
      // Industrial frame
      ctx.fillStyle = '#3c4248';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#8b3a2b';
      ctx.fillRect(2, 4, 10, 8);
      // Engine vents
      ctx.fillStyle = '#222629';
      ctx.fillRect(4, 6, 5, 4);
      // Glowing green status LED
      ctx.fillStyle = '#4cff7a';
      ctx.fillRect(12, 5, 2, 2);
      // Exhaust pipe
      ctx.fillStyle = '#707780';
      ctx.fillRect(11, 1, 2, 3);
    }),

    generator_off: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#32363b';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#5e2b22';
      ctx.fillRect(2, 4, 10, 8);
      ctx.fillStyle = '#1b1d20';
      ctx.fillRect(4, 6, 5, 4);
      // Red off LED
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(12, 5, 2, 2);
      ctx.fillStyle = '#565c63';
      ctx.fillRect(11, 1, 2, 3);
    }),

    turntable_on: makeCachedCanvas(16, 16, (ctx) => {
      // Wooden hi-fi cabinet
      ctx.fillStyle = '#633c22';
      ctx.fillRect(1, 3, 14, 11);
      ctx.fillStyle = '#8a5836';
      ctx.fillRect(2, 4, 12, 9);
      // Spinning vinyl record
      ctx.fillStyle = '#141518';
      ctx.fillRect(3, 5, 7, 7);
      // Label + tonearm
      ctx.fillStyle = '#d49a35';
      ctx.fillRect(6, 8, 1, 1);
      ctx.fillStyle = '#c4ccd4';
      ctx.fillRect(11, 5, 2, 6);
      // Music note pixel indicator
      ctx.fillStyle = '#f2d06b';
      ctx.fillRect(12, 1, 2, 2);
    }),

    turntable_off: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#54331d';
      ctx.fillRect(1, 3, 14, 11);
      ctx.fillStyle = '#70472b';
      ctx.fillRect(2, 4, 12, 9);
      ctx.fillStyle = '#1a1b1f';
      ctx.fillRect(3, 5, 7, 7);
      ctx.fillStyle = '#993a32';
      ctx.fillRect(6, 8, 1, 1);
      ctx.fillStyle = '#8b939c';
      ctx.fillRect(12, 5, 1, 6);
    }),

    lathe_workbench: makeCachedCanvas(16, 16, (ctx) => {
      // Heavy workshop bench
      ctx.fillStyle = '#6b4728';
      ctx.fillRect(0, 4, 16, 10);
      ctx.fillStyle = '#875c36';
      ctx.fillRect(1, 5, 14, 5);
      // Lathe chuck & wood dowel
      ctx.fillStyle = '#5c6670';
      ctx.fillRect(2, 6, 4, 3);
      ctx.fillRect(11, 6, 3, 3);
      ctx.fillStyle = '#c79e65';
      ctx.fillRect(6, 7, 5, 1);
    }),

    whiskey_bar: makeCachedCanvas(16, 16, (ctx) => {
      // Mahogany counter
      ctx.fillStyle = '#522918';
      ctx.fillRect(0, 3, 16, 12);
      ctx.fillStyle = '#733b24';
      ctx.fillRect(1, 4, 14, 6);
      // Amber whiskey bottle & tumbler
      ctx.fillStyle = '#c97b28';
      ctx.fillRect(4, 3, 3, 5);
      ctx.fillStyle = '#e8c476';
      ctx.fillRect(5, 2, 1, 1);
      ctx.fillStyle = '#b4d2dc';
      ctx.fillRect(10, 6, 2, 2);
    }),

    greenhouse_garlic: makeCachedCanvas(16, 16, (ctx) => {
      // Soil bed + green garlic shoots
      ctx.fillStyle = '#473221';
      ctx.fillRect(1, 4, 14, 10);
      ctx.fillStyle = '#5c8a3d';
      ctx.fillRect(3, 3, 2, 6);
      ctx.fillRect(7, 2, 2, 7);
      ctx.fillRect(11, 3, 2, 6);
      ctx.fillStyle = '#7db553';
      ctx.fillRect(3, 2, 1, 3);
      ctx.fillRect(7, 1, 1, 3);
      ctx.fillRect(11, 2, 1, 3);
    }),

    stake_item: makeCachedCanvas(16, 16, (ctx) => {
      // Pointed ash stake + mallet
      ctx.fillStyle = '#9e7142';
      ctx.fillRect(3, 9, 8, 3);
      ctx.fillStyle = '#c7975e';
      ctx.fillRect(11, 10, 3, 1);
      ctx.fillStyle = '#6e4c2a';
      ctx.fillRect(2, 3, 3, 5);
      ctx.fillStyle = '#525761';
      ctx.fillRect(4, 2, 6, 3);
    }),

    corpse_bundle: makeCachedCanvas(16, 16, (ctx) => {
      // Wrapped body / ash heap on sidewalk
      ctx.fillStyle = '#5c5852';
      ctx.fillRect(2, 5, 12, 7);
      ctx.fillStyle = '#756f66';
      ctx.fillRect(3, 6, 10, 4);
      ctx.fillStyle = '#3b2424';
      ctx.fillRect(5, 7, 4, 2);
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(4, 5, 1, 7);
      ctx.fillRect(10, 5, 1, 7);
    }),

    floor_wood: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#523b2a';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#443022';
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillRect(0, 9, 16, 1);
      ctx.fillRect(0, 14, 16, 1);
      ctx.fillRect(6, 0, 1, 4);
      ctx.fillRect(12, 5, 1, 4);
      ctx.fillRect(3, 10, 1, 4);
    }),

    floor_tile: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#6f6c63';
      ctx.fillRect(0, 0, 8, 8);
      ctx.fillRect(8, 8, 8, 8);
      ctx.fillStyle = '#59564e';
      ctx.fillRect(8, 0, 8, 8);
      ctx.fillRect(0, 8, 8, 8);
    }),

    floor_concrete: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#4d5054';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#414447';
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(15, 0, 1, 16);
      ctx.fillRect(4, 5, 2, 1);
      ctx.fillRect(11, 11, 2, 1);
    }),

    floor_charred: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#24201f';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#332b29';
      ctx.fillRect(2, 2, 6, 3);
      ctx.fillRect(9, 10, 5, 3);
      ctx.fillStyle = '#171414';
      ctx.fillRect(0, 7, 16, 1);
    }),

    floor_soil: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#3f3022';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#523e2c';
      ctx.fillRect(3, 3, 2, 2);
      ctx.fillRect(11, 8, 2, 2);
      ctx.fillRect(6, 12, 2, 1);
    }),

    bed_neville: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#543520';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#c4bfb0';
      ctx.fillRect(3, 2, 10, 4);
      ctx.fillStyle = '#4c5e4d';
      ctx.fillRect(2, 6, 12, 8);
    }),

    stove_kitchen: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#a3a095';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = '#2b2d30';
      ctx.fillRect(3, 3, 4, 4);
      ctx.fillRect(9, 3, 4, 4);
      ctx.fillRect(3, 9, 4, 4);
      ctx.fillRect(9, 9, 4, 4);
    }),

    sink_kitchen: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#756f64';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#4c6573';
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillStyle = '#b4bcc2';
      ctx.fillRect(7, 2, 2, 3);
    }),

    bath_meds: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#b9c2c7';
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#b83232';
      ctx.fillRect(7, 4, 2, 8);
      ctx.fillRect(4, 7, 8, 2);
    }),

    peephole_eye: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#2d2219';
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillStyle = '#d4c89b';
      ctx.fillRect(6, 7, 4, 2);
      ctx.fillStyle = '#1c1d21';
      ctx.fillRect(7, 7, 2, 2);
    }),

    rock_projectile: makeCachedCanvas(8, 8, (ctx) => {
      ctx.fillStyle = '#6b655e';
      ctx.fillRect(2, 1, 4, 6);
      ctx.fillRect(1, 2, 6, 4);
      ctx.fillStyle = '#8c857c';
      ctx.fillRect(2, 2, 2, 2);
    }),

    // Military Willys Jeep (32x48 top-down facing UP/north, rotatable)
    jeep_willy: makeCachedCanvas(32, 48, (ctx) => {
      // Soft ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(2, 3, 28, 44);

      // 4 rugged tires protruding slightly at wheel wells
      ctx.fillStyle = '#181a1c';
      ctx.fillRect(2, 7, 4, 10);
      ctx.fillRect(26, 7, 4, 10);
      ctx.fillRect(2, 31, 4, 10);
      ctx.fillRect(26, 31, 4, 10);
      ctx.fillStyle = '#2e3136';
      ctx.fillRect(3, 9, 2, 2);
      ctx.fillRect(27, 9, 2, 2);
      ctx.fillRect(3, 33, 2, 2);
      ctx.fillRect(27, 33, 2, 2);

      // Front steel bumper
      ctx.fillStyle = '#2d3133';
      ctx.fillRect(5, 2, 22, 3);
      ctx.fillStyle = '#53595c';
      ctx.fillRect(6, 2, 20, 1);

      // Main military olive drab body
      ctx.fillStyle = '#3d472e';
      ctx.fillRect(5, 5, 22, 39);
      ctx.fillStyle = '#4f5c3b';
      ctx.fillRect(6, 6, 20, 37);

      // Front hood & iconic slotted Willys grille
      ctx.fillStyle = '#5e6d47';
      ctx.fillRect(8, 6, 16, 12);
      ctx.fillStyle = '#2a3020';
      for (let gx = 9; gx <= 21; gx += 2) {
        ctx.fillRect(gx, 5, 1, 3);
      }
      // Hood center seam
      ctx.fillStyle = '#3d472e';
      ctx.fillRect(15, 8, 2, 9);

      // Headlights (bright warm lenses)
      ctx.fillStyle = '#ffe999';
      ctx.fillRect(7, 4, 3, 2);
      ctx.fillRect(22, 4, 3, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 4, 1, 1);
      ctx.fillRect(23, 4, 1, 1);

      // Windshield frame & dusty glass
      ctx.fillStyle = '#2f3624';
      ctx.fillRect(6, 18, 20, 5);
      ctx.fillStyle = '#6f8994';
      ctx.fillRect(8, 19, 16, 3);
      ctx.fillStyle = '#9bb5bf';
      ctx.fillRect(9, 19, 5, 1);
      ctx.fillRect(18, 20, 4, 1);

      // Open cockpit interior
      ctx.fillStyle = '#272c1e';
      ctx.fillRect(7, 23, 18, 18);

      // Steering wheel (left side)
      ctx.fillStyle = '#141614';
      ctx.fillRect(9, 24, 4, 2);

      // Front olive-tan canvas seats
      ctx.fillStyle = '#6e5c3e';
      ctx.fillRect(8, 27, 6, 5);
      ctx.fillRect(18, 27, 6, 5);
      ctx.fillStyle = '#54452e';
      ctx.fillRect(8, 31, 6, 1);
      ctx.fillRect(18, 31, 6, 1);

      // Rear cargo / bench
      ctx.fillStyle = '#5e4f35';
      ctx.fillRect(9, 35, 14, 5);

      // Rollbar / frame rails
      ctx.fillStyle = '#333b27';
      ctx.fillRect(6, 23, 2, 20);
      ctx.fillRect(24, 23, 2, 20);
      ctx.fillRect(6, 41, 20, 2);

      // Rear-mounted spare tire + red jerrycan
      ctx.fillStyle = '#1b1d1f';
      ctx.fillRect(11, 43, 8, 4);
      ctx.fillStyle = '#3c4247';
      ctx.fillRect(13, 44, 4, 2);
      ctx.fillStyle = '#8f2d24';
      ctx.fillRect(20, 43, 4, 3);
      ctx.fillStyle = '#c44538';
      ctx.fillRect(21, 43, 2, 1);
    }),

    jeep_headlights: makeCachedCanvas(48, 56, (ctx) => {
      const leftBeam = ctx.createLinearGradient(14, 56, 8, 0);
      leftBeam.addColorStop(0, 'rgba(255, 236, 165, 0.42)');
      leftBeam.addColorStop(1, 'rgba(255, 236, 165, 0)');
      ctx.fillStyle = leftBeam;
      ctx.beginPath();
      ctx.moveTo(12, 56);
      ctx.lineTo(18, 56);
      ctx.lineTo(22, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      const rightBeam = ctx.createLinearGradient(34, 56, 40, 0);
      rightBeam.addColorStop(0, 'rgba(255, 236, 165, 0.42)');
      rightBeam.addColorStop(1, 'rgba(255, 236, 165, 0)');
      ctx.fillStyle = rightBeam;
      ctx.beginPath();
      ctx.moveTo(30, 56);
      ctx.lineTo(36, 56);
      ctx.lineTo(48, 0);
      ctx.lineTo(26, 0);
      ctx.closePath();
      ctx.fill();
    }),

    // 1970s 3-stage laboratory microscope prop on workbench
    microscope: makeCachedCanvas(16, 16, (ctx) => {
      // Base horseshoe stand
      ctx.fillStyle = '#252a30';
      ctx.fillRect(3, 12, 10, 3);
      ctx.fillStyle = '#404852';
      ctx.fillRect(4, 12, 8, 1);
      // Curved arm
      ctx.fillStyle = '#333a42';
      ctx.fillRect(10, 5, 2, 8);
      ctx.fillRect(8, 4, 3, 2);
      // Stage & glass blood slide
      ctx.fillStyle = '#1e2226';
      ctx.fillRect(4, 9, 7, 2);
      ctx.fillStyle = '#a8d1dc';
      ctx.fillRect(5, 8, 5, 1);
      ctx.fillStyle = '#b32d2d';
      ctx.fillRect(7, 8, 1, 1);
      // Brass optical tube & eyepiece
      ctx.fillStyle = '#c4a456';
      ctx.fillRect(6, 2, 2, 5);
      ctx.fillStyle = '#e6c97a';
      ctx.fillRect(6, 1, 2, 1);
      // Objective lens
      ctx.fillStyle = '#8b96a3';
      ctx.fillRect(6, 7, 2, 1);
      // Focus knob
      ctx.fillStyle = '#d4b464';
      ctx.fillRect(12, 7, 2, 2);
    }),

    // Milk/food bowl left out for the stray dog
    milk_bowl: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(3, 11, 10, 2);
      ctx.fillStyle = '#7c8791';
      ctx.fillRect(3, 7, 10, 5);
      ctx.fillStyle = '#9aa6b0';
      ctx.fillRect(4, 7, 8, 1);
      ctx.fillStyle = '#f0ede4';
      ctx.fillRect(4, 8, 8, 2);
      ctx.fillStyle = '#d9d4c7';
      ctx.fillRect(5, 9, 6, 1);
    }),

    // Procedural icons (16x16)
    icon_syringe: makeCachedCanvas(16, 16, (ctx) => {
      // Needle
      ctx.fillStyle = '#c2ccd4';
      ctx.fillRect(12, 2, 2, 1);
      ctx.fillRect(11, 3, 1, 2);
      // Glass barrel
      ctx.fillStyle = '#9bb5c4';
      ctx.fillRect(6, 5, 5, 5);
      ctx.fillStyle = '#d4e8f2';
      ctx.fillRect(7, 6, 3, 3);
      // Crimson blood sample inside barrel
      ctx.fillStyle = '#a82222';
      ctx.fillRect(7, 7, 3, 2);
      // Plunger rod & grip
      ctx.fillStyle = '#6c7680';
      ctx.fillRect(4, 10, 3, 2);
      ctx.fillRect(2, 12, 3, 2);
      ctx.fillStyle = '#e0e6eb';
      ctx.fillRect(5, 9, 2, 1);
    }),

    icon_book: makeCachedCanvas(16, 16, (ctx) => {
      // Hardcover medical/bacteriology tome
      ctx.fillStyle = '#5c2329';
      ctx.fillRect(3, 2, 10, 12);
      ctx.fillStyle = '#783037';
      ctx.fillRect(5, 2, 8, 11);
      // Spine gold bands
      ctx.fillStyle = '#d4b25c';
      ctx.fillRect(3, 4, 2, 1);
      ctx.fillRect(3, 10, 2, 1);
      // Medical cross / title emblem
      ctx.fillStyle = '#e6cf8b';
      ctx.fillRect(8, 5, 2, 4);
      ctx.fillRect(7, 6, 4, 2);
      // Cream page edges
      ctx.fillStyle = '#dfd7c3';
      ctx.fillRect(5, 13, 8, 1);
    }),

    icon_blood_vial: makeCachedCanvas(16, 16, (ctx) => {
      // Cork stopper
      ctx.fillStyle = '#996d42';
      ctx.fillRect(6, 2, 4, 2);
      // Glass rim & tube
      ctx.fillStyle = '#a8c6d4';
      ctx.fillRect(5, 4, 6, 10);
      ctx.fillStyle = '#20262b';
      ctx.fillRect(6, 5, 4, 8);
      // Dark crimson blood
      ctx.fillStyle = '#9e1920';
      ctx.fillRect(6, 7, 4, 6);
      ctx.fillStyle = '#d13038';
      ctx.fillRect(7, 8, 1, 4);
      // Specular glass highlight
      ctx.fillStyle = '#e3f4fa';
      ctx.fillRect(9, 5, 1, 6);
    }),

    icon_milk_bowl: makeCachedCanvas(16, 16, (ctx) => {
      ctx.fillStyle = '#5a636b';
      ctx.fillRect(2, 7, 12, 6);
      ctx.fillStyle = '#8b96a0';
      ctx.fillRect(3, 6, 10, 6);
      ctx.fillStyle = '#f5f2e9';
      ctx.fillRect(3, 7, 10, 2);
      ctx.fillStyle = '#d4c9b2';
      ctx.fillRect(4, 10, 8, 1);
    }),

    // Combat VFX sprites (cached, pooled in scenes)
    muzzle_flash: makeCachedCanvas(14, 14, (ctx) => {
      ctx.fillStyle = '#ff922b';
      ctx.fillRect(6, 1, 2, 12);
      ctx.fillRect(1, 6, 12, 2);
      ctx.fillRect(3, 3, 8, 8);
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(5, 3, 4, 8);
      ctx.fillRect(3, 5, 8, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(5, 5, 4, 4);
    }),

    impact_spark: makeCachedCanvas(10, 10, (ctx) => {
      ctx.fillStyle = '#ffae33';
      ctx.fillRect(4, 1, 2, 8);
      ctx.fillRect(1, 4, 8, 2);
      ctx.fillRect(2, 2, 2, 2);
      ctx.fillRect(6, 6, 2, 2);
      ctx.fillStyle = '#fff3bf';
      ctx.fillRect(4, 4, 2, 2);
    }),

    impact_blood: makeCachedCanvas(10, 10, (ctx) => {
      ctx.fillStyle = '#6b0f14';
      ctx.fillRect(3, 2, 4, 6);
      ctx.fillRect(2, 3, 6, 4);
      ctx.fillRect(1, 1, 2, 2);
      ctx.fillRect(7, 7, 2, 2);
      ctx.fillStyle = '#a61b22';
      ctx.fillRect(4, 3, 2, 4);
      ctx.fillRect(3, 4, 4, 2);
    }),

    stake_swing: makeCachedCanvas(24, 24, (ctx) => {
      // Sweeping crescent arc (points toward +X / right when rotation = 0)
      ctx.fillStyle = 'rgba(235, 212, 165, 0.85)';
      ctx.fillRect(14, 3, 4, 2);
      ctx.fillRect(17, 5, 3, 3);
      ctx.fillRect(19, 8, 3, 8);
      ctx.fillRect(17, 16, 3, 3);
      ctx.fillRect(14, 19, 4, 2);
      ctx.fillStyle = 'rgba(255, 244, 214, 0.95)';
      ctx.fillRect(18, 7, 2, 10);
      ctx.fillRect(16, 5, 2, 2);
      ctx.fillRect(16, 17, 2, 2);
    }),

    stun_stars: makeCachedCanvas(16, 8, (ctx) => {
      // Twin golden pixel stars above stunned undead head
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(2, 2, 3, 1);
      ctx.fillRect(3, 1, 1, 3);
      ctx.fillRect(11, 3, 3, 1);
      ctx.fillRect(12, 2, 1, 3);
      ctx.fillStyle = '#fff9db';
      ctx.fillRect(3, 2, 1, 1);
      ctx.fillRect(12, 3, 1, 1);
    })
  };
}

export async function loadGameAssets(): Promise<LoadedGameAssets> {
  if (cachedAssets) return cachedAssets;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const charEntries = await Promise.all(
      (Object.entries(CHARACTER_ASSET_URLS) as Array<[CharacterKey, string]>).map(
        async ([key, url]) => {
          const img = await tryLoadImageSource(`char:${key}`, url, () =>
            createProceduralCharacterFallback(key)
          );
          const sheet = ex.SpriteSheet.fromImageSource({
            image: img,
            grid: {
              rows: 4,
              columns: 4,
              spriteWidth: 16,
              spriteHeight: 16
            }
          });
          return [key, sheet] as const;
        }
      )
    );

    const makeProceduralCharSheet = async (key: 'dog' | 'ruth'): Promise<readonly [CharacterKey, ex.SpriteSheet]> => {
      const img = createProceduralCharacterFallback(key);
      await img.load();
      ASSET_STATUS[`char:${key}`] = 'procedural';
      const sheet = ex.SpriteSheet.fromImageSource({
        image: img,
        grid: {
          rows: 4,
          columns: 4,
          spriteWidth: 16,
          spriteHeight: 16
        }
      });
      return [key, sheet] as const;
    };

    const proceduralCharEntries = await Promise.all([
      makeProceduralCharSheet('dog'),
      makeProceduralCharSheet('ruth')
    ]);
    const allCharEntries = [...charEntries, ...proceduralCharEntries];

    const extEntries = await Promise.all(
      (Object.entries(EXTERIOR_ASSET_URLS) as Array<[ExteriorKey, string]>).map(
        async ([key, url]) => {
          const img = await tryLoadImageSource(`ext:${key}`, url, () =>
            createProceduralTileFallback(key, 16, 16)
          );
          return [key, img.toSprite()] as const;
        }
      )
    );

    const propEntries = await Promise.all(
      (Object.entries(PROP_ASSET_URLS) as Array<[PropKey, string]>).map(
        async ([key, url]) => {
          const img = await tryLoadImageSource(`prop:${key}`, url, () =>
            createProceduralTileFallback(key, 16, 16)
          );
          return [key, img.toSprite()] as const;
        }
      )
    );

    const iconEntries = await Promise.all(
      (Object.entries(ICON_ASSET_URLS) as Array<[IconKey, string]>).map(
        async ([key, url]) => {
          const img = await tryLoadImageSource(`icon:${key}`, url, () =>
            createProceduralTileFallback(key, 16, 16)
          );
          return [key, img.toSprite()] as const;
        }
      )
    );

    const intEntries = await Promise.all(
      (Object.entries(INTERIOR_ASSET_URLS) as Array<[InteriorKey, string]>).map(
        async ([key, url]) => {
          const img = await tryLoadImageSource(`int:${key}`, url, () =>
            createProceduralTileFallback(key, 48, 48)
          );
          return [key, img] as const;
        }
      )
    );

    const interiors = Object.fromEntries(intEntries) as Record<InteriorKey, ex.ImageSource>;

    const sliceSheet = (img: ex.ImageSource): ex.SpriteSheet => {
      const cols = Math.max(1, Math.floor(img.width / 16));
      const rows = Math.max(1, Math.floor(img.height / 16));
      return ex.SpriteSheet.fromImageSource({
        image: img,
        grid: {
          rows,
          columns: cols,
          spriteWidth: 16,
          spriteHeight: 16
        }
      });
    };

    cachedAssets = {
      characters: Object.fromEntries(allCharEntries) as Record<CharacterKey, ex.SpriteSheet>,
      exteriors: Object.fromEntries(extEntries) as Record<ExteriorKey, ex.Sprite>,
      props: Object.fromEntries(propEntries) as Record<PropKey, ex.Sprite>,
      icons: Object.fromEntries(iconEntries) as Record<IconKey, ex.Sprite>,
      interiors,
      interiorSheets: {
        livingRoom: sliceSheet(interiors.living_room),
        kitchen: sliceSheet(interiors.kitchen),
        bedroom: sliceSheet(interiors.bedroom),
        bathroom: sliceSheet(interiors.bathroom),
        doorsAndWindows: sliceSheet(interiors.doors_and_windows),
        fridge: sliceSheet(interiors.fridge),
        clutter: sliceSheet(interiors.clutter),
        bloodSpatter: sliceSheet(interiors.blood_spatter)
      },
      procedural: buildProceduralSprites()
    };

    return cachedAssets;
  })();

  return loadPromise;
}

export function getLoadedAssetsSync(): LoadedGameAssets | null {
  return cachedAssets;
}

const DIRECTION_ROW: Record<Direction, number> = {
  down: 0,
  left: 1,
  right: 2,
  up: 3
};

/**
 * Extracts 4-direction idle sprites and walk animations from an RPG-Maker-ordered
 * 4-column SpriteSheet (rows 0..3 = down, left, right, up).
 */
export function buildCharacterAnimations(
  sheet: ex.SpriteSheet,
  frameDurationMs = 155
): CharacterAnimationSet {
  const dirs: Direction[] = ['down', 'left', 'right', 'up'];
  const idle = {} as Record<Direction, ex.Sprite>;
  const walk = {} as Record<Direction, ex.Animation>;

  for (const dir of dirs) {
    const row = DIRECTION_ROW[dir];
    idle[dir] = sheet.getSprite(1, row).clone();
    walk[dir] = ex.Animation.fromSpriteSheet(
      sheet,
      [row * 4 + 0, row * 4 + 1, row * 4 + 2, row * 4 + 1],
      frameDurationMs,
      ex.AnimationStrategy.Loop
    );
  }

  return { idle, walk };
}
