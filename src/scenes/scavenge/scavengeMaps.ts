import { TILE_SIZE } from '../../core/constants';
import type { ItemId, LocationId, Rect, VampireEntityState, VampireType, Vec2 } from '../../core/types';

export type ScavengeLocationId = Exclude<LocationId, 'CIMARRON'>;

export interface ScavengeBuildingDef {
  c1: number;
  r1: number;
  c2: number;
  r2: number;
  wallStyle: 'brick' | 'yellow' | 'stone';
  floorStyle: 'wood' | 'tile' | 'concrete' | 'charred';
  doorways: Array<{ c: number; r: number }>;
  windows?: Array<{ c: number; r: number }>;
}

export interface ScavengeCrateDef {
  id: string;
  pos: Vec2;
  label: string;
  guaranteedItems?: Partial<Record<ItemId, number>>;
}

export interface ScavengeSpecialDef {
  id: string;
  kind: 'gas_pump' | 'fire_pit' | 'crypt' | 'bookshelf' | 'microscope';
  pos: Vec2;
  label: string;
  radius: number;
}

export interface ScavengeVampireSpawn {
  id: string;
  name: string;
  type: VampireType;
  pos: Vec2;
  hp: number;
}

export interface ScavengeMapDef {
  locationId: ScavengeLocationId;
  cols: number;
  rows: number;
  outdoorGround: 'grass' | 'soil' | 'asphalt';
  streetRowStart: number;
  jeepSpawn: Vec2;
  playerSpawn: Vec2;
  exitPos: Vec2;
  buildings: ScavengeBuildingDef[];
  crates: ScavengeCrateDef[];
  specials: ScavengeSpecialDef[];
  vampireSpawns: ScavengeVampireSpawn[];
  burntCars: Array<{ pos: Vec2; vertical?: boolean }>;
  trees: Vec2[];
}

function tileCenter(c: number, r: number): Vec2 {
  return { x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE };
}

export function buildingToRect(b: ScavengeBuildingDef): Rect {
  return {
    x: b.c1 * TILE_SIZE,
    y: b.r1 * TILE_SIZE,
    width: (b.c2 - b.c1 + 1) * TILE_SIZE,
    height: (b.r2 - b.r1 + 1) * TILE_SIZE
  };
}

export function buildWallRectsForMap(def: ScavengeMapDef): Rect[] {
  const rects: Rect[] = [];
  for (const b of def.buildings) {
    const doorwaySet = new Set(b.doorways.map((d) => `${d.c},${d.r}`));
    for (let r = b.r1; r <= b.r2; r++) {
      for (let c = b.c1; c <= b.c2; c++) {
        const isPerimeter = c === b.c1 || c === b.c2 || r === b.r1 || r === b.r2;
        if (!isPerimeter) continue;
        if (doorwaySet.has(`${c},${r}`)) continue;
        rects.push({
          x: c * TILE_SIZE,
          y: r * TILE_SIZE,
          width: TILE_SIZE,
          height: TILE_SIZE
        });
      }
    }
  }
  for (const car of def.burntCars) {
    const w = car.vertical ? 22 : 42;
    const h = car.vertical ? 40 : 22;
    rects.push({
      x: car.pos.x - w / 2,
      y: car.pos.y - h / 2,
      width: w,
      height: h
    });
  }
  return rects;
}

export function createScavengeVampiresForMap(def: ScavengeMapDef, isDaylight: boolean): VampireEntityState[] {
  return def.vampireSpawns.map((sp) => ({
    id: sp.id,
    name: sp.name,
    type: sp.type,
    state: isDaylight ? 'COMA_DAY' : 'STALKING',
    pos: { ...sp.pos },
    homePos: { ...sp.pos },
    hp: sp.hp,
    maxHp: sp.hp,
    speed: sp.type === 'LIVING_INFECTED' ? 52 : 42,
    targetWindowId: null,
    stunTimer: 0,
    actionCooldown: 0.8,
    tauntCooldown: 0,
    sunExposureTimer: 0,
    isInsideHouse: true,
    isDragged: false,
    lastTaunt: null,
    sampleCollected: false
  }));
}

export const SCAVENGE_MAPS: Record<ScavengeLocationId, ScavengeMapDef> = {
  GAS_STATION: {
    locationId: 'GAS_STATION',
    cols: 40,
    rows: 24,
    outdoorGround: 'asphalt',
    streetRowStart: 17,
    jeepSpawn: tileCenter(20, 19),
    playerSpawn: tileCenter(18, 19),
    exitPos: tileCenter(20, 21),
    buildings: [
      {
        c1: 8,
        r1: 4,
        c2: 19,
        r2: 11,
        wallStyle: 'stone',
        floorStyle: 'tile',
        doorways: [
          { c: 13, r: 11 },
          { c: 14, r: 11 }
        ]
      },
      {
        c1: 23,
        r1: 4,
        c2: 32,
        r2: 11,
        wallStyle: 'brick',
        floorStyle: 'concrete',
        doorways: [
          { c: 27, r: 11 },
          { c: 28, r: 11 }
        ]
      }
    ],
    crates: [
      {
        id: 'gas-store-crate',
        pos: tileCenter(10, 6),
        label: 'Balcão da Loja de Conveniência',
        guaranteedItems: { water_bottle: 1, canned_food: 1 }
      },
      {
        id: 'gas-bay-crate',
        pos: tileCenter(30, 6),
        label: 'Caixa de Ferramentas da Oficina',
        guaranteedItems: { gasoline_can: 1, battery: 1 }
      }
    ],
    specials: [
      {
        id: 'gas-pump-1',
        kind: 'gas_pump',
        pos: tileCenter(17, 14),
        label: 'Bomba de Gasolina (Abastecer Jipe & Galões)',
        radius: 28
      }
    ],
    vampireSpawns: [
      {
        id: 'scav-gas-1',
        name: 'Frentista em Coma',
        type: 'UNDEAD',
        pos: tileCenter(16, 7),
        hp: 100
      },
      {
        id: 'scav-gas-2',
        name: 'Mecânico Infectado',
        type: 'LIVING_INFECTED',
        pos: tileCenter(26, 7),
        hp: 65
      }
    ],
    burntCars: [{ pos: tileCenter(7, 19) }],
    trees: [tileCenter(3, 4), tileCenter(36, 5)]
  },

  INGLEWOOD_MARKET: {
    locationId: 'INGLEWOOD_MARKET',
    cols: 40,
    rows: 24,
    outdoorGround: 'grass',
    streetRowStart: 17,
    jeepSpawn: tileCenter(20, 19),
    playerSpawn: tileCenter(18, 19),
    exitPos: tileCenter(20, 21),
    buildings: [
      {
        c1: 8,
        r1: 3,
        c2: 31,
        r2: 13,
        wallStyle: 'yellow',
        floorStyle: 'tile',
        doorways: [
          { c: 19, r: 13 },
          { c: 20, r: 13 }
        ]
      }
    ],
    crates: [
      {
        id: 'market-aisle-west',
        pos: tileCenter(11, 6),
        label: 'Prateleira de Enlatados',
        guaranteedItems: { canned_food: 2, water_bottle: 2 }
      },
      {
        id: 'market-aisle-north',
        pos: tileCenter(20, 5),
        label: 'Depósito de Laticínios & Alho',
        guaranteedItems: { milk_can: 2, garlic_bulb: 2 }
      },
      {
        id: 'market-aisle-east',
        pos: tileCenter(28, 8),
        label: 'Armário de Bebidas & Primeiros Socorros',
        guaranteedItems: { whiskey: 1, bandage: 1 }
      }
    ],
    specials: [],
    vampireSpawns: [
      {
        id: 'scav-mkt-1',
        name: 'Infectado nos Corredores',
        type: 'LIVING_INFECTED',
        pos: tileCenter(14, 9),
        hp: 65
      },
      {
        id: 'scav-mkt-2',
        name: 'Vampiro no Estoque',
        type: 'UNDEAD',
        pos: tileCenter(25, 6),
        hp: 100
      }
    ],
    burntCars: [{ pos: tileCenter(32, 19) }],
    trees: [tileCenter(3, 5), tileCenter(36, 6), tileCenter(4, 12)]
  },

  SEARS: {
    locationId: 'SEARS',
    cols: 40,
    rows: 24,
    outdoorGround: 'asphalt',
    streetRowStart: 17,
    jeepSpawn: tileCenter(20, 19),
    playerSpawn: tileCenter(18, 19),
    exitPos: tileCenter(20, 21),
    buildings: [
      {
        c1: 7,
        r1: 3,
        c2: 32,
        r2: 13,
        wallStyle: 'brick',
        floorStyle: 'concrete',
        doorways: [
          { c: 19, r: 13 },
          { c: 20, r: 13 }
        ]
      }
    ],
    crates: [
      {
        id: 'sears-lumber',
        pos: tileCenter(10, 6),
        label: 'Setor de Madeireira',
        guaranteedItems: { wood_plank: 4, cloth_foam: 2 }
      },
      {
        id: 'sears-hardware',
        pos: tileCenter(29, 6),
        label: 'Balcão de Ferramentas & Baterias',
        guaranteedItems: { battery: 1, pistol_ammo: 4, syringe: 1 }
      },
      {
        id: 'sears-pharmacy',
        pos: tileCenter(28, 10),
        label: 'Armário de Instrumentos',
        guaranteedItems: { syringe: 1, bandage: 1 }
      }
    ],
    specials: [
      {
        id: 'sears-microscope-pickup',
        kind: 'microscope',
        pos: tileCenter(19, 5),
        label: 'Microscópio Óptico de 3 Estágios',
        radius: 26
      }
    ],
    vampireSpawns: [
      {
        id: 'scav-sears-1',
        name: 'Vigia Morto-Vivo (Sears)',
        type: 'UNDEAD',
        pos: tileCenter(13, 9),
        hp: 100
      },
      {
        id: 'scav-sears-2',
        name: 'Funcionário Infectado (Sears)',
        type: 'LIVING_INFECTED',
        pos: tileCenter(25, 8),
        hp: 65
      }
    ],
    burntCars: [{ pos: tileCenter(9, 19) }, { pos: tileCenter(33, 20) }],
    trees: [tileCenter(3, 5), tileCenter(36, 5)]
  },

  LIBRARY: {
    locationId: 'LIBRARY',
    cols: 40,
    rows: 24,
    outdoorGround: 'grass',
    streetRowStart: 17,
    jeepSpawn: tileCenter(20, 19),
    playerSpawn: tileCenter(18, 19),
    exitPos: tileCenter(20, 21),
    buildings: [
      {
        c1: 8,
        r1: 3,
        c2: 31,
        r2: 13,
        wallStyle: 'stone',
        floorStyle: 'wood',
        doorways: [
          { c: 19, r: 13 },
          { c: 20, r: 13 }
        ]
      }
    ],
    crates: [
      {
        id: 'library-archive-crate',
        pos: tileCenter(10, 10),
        label: 'Mesa de Pesquisa',
        guaranteedItems: { syringe: 1, water_bottle: 1 }
      },
      {
        id: 'library-east-crate',
        pos: tileCenter(29, 10),
        label: 'Armário de Suprimentos',
        guaranteedItems: { cloth_foam: 1, bandage: 1 }
      }
    ],
    specials: [
      {
        id: 'library-bookshelf-1',
        kind: 'bookshelf',
        pos: tileCenter(12, 5),
        label: 'Estante: Fisiologia & Anatomia',
        radius: 26
      },
      {
        id: 'library-bookshelf-2',
        kind: 'bookshelf',
        pos: tileCenter(27, 5),
        label: 'Estante: Tratado de Bacteriologia',
        radius: 26
      },
      {
        id: 'library-microscope-pickup',
        kind: 'microscope',
        pos: tileCenter(20, 5),
        label: 'Microscópio de Laboratório (3 Estágios)',
        radius: 26
      }
    ],
    vampireSpawns: [
      {
        id: 'scav-lib-1',
        name: 'Leitor em Coma (Morto-Vivo)',
        type: 'UNDEAD',
        pos: tileCenter(15, 7),
        hp: 100
      },
      {
        id: 'scav-lib-2',
        name: 'Pesquisador Infectado',
        type: 'LIVING_INFECTED',
        pos: tileCenter(24, 8),
        hp: 65
      }
    ],
    burntCars: [{ pos: tileCenter(8, 19) }],
    trees: [tileCenter(4, 5), tileCenter(35, 5), tileCenter(4, 12), tileCenter(35, 12)]
  },

  CEMETERY: {
    locationId: 'CEMETERY',
    cols: 40,
    rows: 24,
    outdoorGround: 'soil',
    streetRowStart: 18,
    jeepSpawn: tileCenter(20, 20),
    playerSpawn: tileCenter(18, 20),
    exitPos: tileCenter(20, 22),
    buildings: [
      {
        c1: 15,
        r1: 4,
        c2: 24,
        r2: 10,
        wallStyle: 'stone',
        floorStyle: 'concrete',
        doorways: [
          { c: 19, r: 10 },
          { c: 20, r: 10 }
        ]
      },
      {
        c1: 5,
        r1: 7,
        c2: 11,
        r2: 12,
        wallStyle: 'stone',
        floorStyle: 'charred',
        doorways: [{ c: 8, r: 12 }]
      }
    ],
    crates: [
      {
        id: 'cemetery-caretaker-crate',
        pos: tileCenter(7, 9),
        label: 'Baú do Coveiro',
        guaranteedItems: { wood_plank: 2, bandage: 1 }
      }
    ],
    specials: [
      {
        id: 'virginia-crypt',
        kind: 'crypt',
        pos: tileCenter(20, 6),
        label: 'Cripta de Virgínia Neville',
        radius: 30
      }
    ],
    vampireSpawns: [
      {
        id: 'scav-cem-1',
        name: 'Vampiro no Mausoléu Oeste',
        type: 'UNDEAD',
        pos: tileCenter(9, 9),
        hp: 100
      }
    ],
    burntCars: [],
    trees: [
      tileCenter(4, 4),
      tileCenter(13, 5),
      tileCenter(27, 5),
      tileCenter(34, 4),
      tileCenter(31, 12),
      tileCenter(13, 13)
    ]
  },

  FIRE_PIT: {
    locationId: 'FIRE_PIT',
    cols: 40,
    rows: 24,
    outdoorGround: 'soil',
    streetRowStart: 18,
    jeepSpawn: tileCenter(20, 20),
    playerSpawn: tileCenter(18, 20),
    exitPos: tileCenter(20, 22),
    buildings: [
      {
        c1: 5,
        r1: 5,
        c2: 11,
        r2: 10,
        wallStyle: 'stone',
        floorStyle: 'charred',
        doorways: [{ c: 8, r: 10 }]
      }
    ],
    crates: [
      {
        id: 'firepit-supply-crate',
        pos: tileCenter(8, 7),
        label: 'Tambores Abandonados',
        guaranteedItems: { gasoline_can: 1, wood_plank: 1 }
      }
    ],
    specials: [
      {
        id: 'compton-fire-pit',
        kind: 'fire_pit',
        pos: tileCenter(21, 9),
        label: 'Poço de Fogo de Compton (Descartar Corpos)',
        radius: 36
      }
    ],
    vampireSpawns: [
      {
        id: 'scav-pit-1',
        name: 'Vampiro na Cabana Próxima',
        type: 'UNDEAD',
        pos: tileCenter(7, 8),
        hp: 100
      }
    ],
    burntCars: [{ pos: tileCenter(31, 14) }],
    trees: [tileCenter(33, 6), tileCenter(35, 11), tileCenter(3, 13)]
  }
};
