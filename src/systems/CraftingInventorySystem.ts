import type { TypedEventBus } from '../core/eventBus';
import type { CraftingRecipeId, GameState, InventoryState, ItemId } from '../core/types';
import { clampStat, emitSurvivalChanged, logNarrative } from './systemHelpers';

export type ItemCost = Partial<Record<ItemId, number>>;

export interface RecipeDefinition {
  id: CraftingRecipeId;
  label: string;
  cost: ItemCost;
}

export const CRAFTING_RECIPES: Record<CraftingRecipeId, RecipeDefinition> = {
  craft_stake: {
    id: 'craft_stake',
    label: 'Tornear Estacas (2x)',
    cost: { wood_plank: 1 }
  },
  craft_garlic_necklace: {
    id: 'craft_garlic_necklace',
    label: 'Trançar Colar de Alho',
    cost: { garlic_bulb: 2 }
  },
  craft_soundproofing: {
    id: 'craft_soundproofing',
    label: 'Instalar Isolamento Acústico',
    cost: { wood_plank: 3, cloth_foam: 2 }
  },
  craft_dust_shelter: {
    id: 'craft_dust_shelter',
    label: 'Construir Abrigo contra Poeira',
    cost: { wood_plank: 2, cloth_foam: 2 }
  },
  cook_steak: {
    id: 'cook_steak',
    label: 'Assar Costeleta no Fogão',
    cost: { frozen_steak: 1 }
  }
};

export function hasItems(inventory: InventoryState, cost: ItemCost): boolean {
  for (const [item, qty] of Object.entries(cost) as [ItemId, number | undefined][]) {
    if (qty !== undefined && qty > 0 && (inventory[item] ?? 0) < qty) {
      return false;
    }
  }
  return true;
}

export function addItem(inventory: InventoryState, itemId: ItemId, amount = 1): void {
  if (amount <= 0) return;
  inventory[itemId] = (inventory[itemId] ?? 0) + amount;
}

export function consumeItems(inventory: InventoryState, cost: ItemCost): boolean {
  if (!hasItems(inventory, cost)) return false;

  for (const [item, qty] of Object.entries(cost) as [ItemId, number | undefined][]) {
    if (qty !== undefined && qty > 0) {
      inventory[item] -= qty;
    }
  }
  return true;
}

/**
 * Executes a crafting or cooking recipe on the workbench, sink, or stove.
 */
export function craftRecipe(state: GameState, recipeId: CraftingRecipeId, bus: TypedEventBus): boolean {
  if (!state.survival.alive) return false;

  const recipe = CRAFTING_RECIPES[recipeId];
  if (!recipe) return false;

  if (recipeId === 'craft_soundproofing' && state.house.soundproofingInstalled) {
    logNarrative(state, bus, 'O isolamento acústico já está instalado na casa.', 'info');
    return false;
  }

  if (recipeId === 'craft_dust_shelter' && state.house.dustShelterBuilt) {
    logNarrative(state, bus, 'O abrigo contra poeira da bancada já está construído.', 'info');
    return false;
  }

  if (recipeId === 'cook_steak' && state.house.frozenFoodSpoiled) {
    logNarrative(
      state,
      bus,
      'A carne do freezer estragou após a falta de energia! Não é possível cozinhar.',
      'warning'
    );
    return false;
  }

  if (!consumeItems(state.inventory, recipe.cost)) {
    logNarrative(state, bus, `Materiais insuficientes para: ${recipe.label}.`, 'warning');
    return false;
  }

  switch (recipeId) {
    case 'craft_stake': {
      addItem(state.inventory, 'stake', 2);
      logNarrative(state, bus, 'Você torneou 2 estacas de madeira afiadas no torno.', 'info');
      return true;
    }
    case 'craft_garlic_necklace': {
      addItem(state.inventory, 'garlic_necklace', 1);
      logNarrative(state, bus, 'Você preparou 1 colar de alho fresco na pia.', 'info');
      return true;
    }
    case 'craft_soundproofing': {
      state.house.soundproofingInstalled = true;
      logNarrative(
        state,
        bus,
        'Isolamento acústico instalado! Os gritos de Ben Cortman foram abafados (-75% dreno de sanidade).',
        'info'
      );
      return true;
    }
    case 'craft_dust_shelter': {
      state.house.dustShelterBuilt = true;
      logNarrative(
        state,
        bus,
        'Abrigo contra poeira instalado na bancada! Agora você pode usar o microscópio durante tempestades.',
        'info'
      );
      return true;
    }
    case 'cook_steak': {
      state.survival.hunger = clampStat(state.survival.hunger + 55);
      state.survival.sanity = clampStat(state.survival.sanity + 10);
      state.survival.hp = clampStat(state.survival.hp + 8);
      emitSurvivalChanged(state, bus);
      logNarrative(
        state,
        bus,
        'Você assou uma costeleta no fogão (+55 Fome, +10 Sanidade, +8 Saúde).',
        'info'
      );
      return true;
    }
  }
}
