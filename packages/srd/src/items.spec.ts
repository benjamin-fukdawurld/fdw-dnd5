import {
  createInventory,
  createPurse,
  craftingOf,
  inventoryWeight,
  isContainer,
  pay,
  teamCapacity,
  weightOf,
  type Item,
  type Weapon,
} from '@fdw-dnd5/equipment';
import { ARMORS, SHIELDS } from './armors.js';
import { ITEMS, ITEM_NAMES, type ItemId } from './items.js';
import { LAND_VEHICLES, MOUNTS, MOUNT_NAMES, SHIPS } from './mounts.js';
import { POISONS } from './poisons.js';
import { TOOLS, TOOL_USE_NAMES } from './tools.js';
import { WEAPONS } from './weapons.js';

const all = Object.entries<Item>(ITEMS);
const idsOf = (category: string) =>
  all.filter(([, item]) => item.category === category).map(([id]) => id);

describe('the items', () => {
  it('have all of the weapons, the armors, the tools and the poisons', () => {
    expect(Object.keys(ITEMS)).toEqual(
      expect.arrayContaining(Object.keys(POISONS)),
    );
    expect(idsOf('weapon')).toEqual(Object.keys(WEAPONS));
    expect(idsOf('armor')).toEqual(Object.keys(ARMORS));
    expect(idsOf('shield')).toEqual(Object.keys(SHIELDS));
    expect(idsOf('tool')).toEqual(Object.keys(TOOLS));
    expect(
      ['ammunition', 'focus', 'pack', 'gear'].map((id) => idsOf(id).length),
    ).toEqual([5, 11, 7, 90]);
  });

  it.each(all)('%s is coherent', (id, item) => {
    expect(item.id).toBe(id);
    expect(Number.isInteger(item.cost) && item.cost > 0).toBe(true);
    expect(item.weight).toBeGreaterThanOrEqual(0);
    const { holds, contents = {}, crafting, usableAs } = item;
    for (const other of [
      ...Object.keys(holds?.only ?? {}),
      ...Object.keys(contents),
    ]) {
      expect(Object.keys(ITEMS)).toContain(other);
    }
    for (const tool of crafting?.tools ?? []) {
      expect(Object.keys(TOOLS)).toContain(tool);
    }
    if (usableAs) expect(Object.keys(WEAPONS)).toContain(usableAs);
  });

  it.each(idsOf('pack'))('%s weighs what it contains', (id) => {
    const { weight, contents = {} } = ITEMS[id as ItemId];
    const total = Object.entries(contents).reduce(
      (sum, [other, count]) => sum + weightOf(ITEMS[other as ItemId], count),
      0,
    );
    expect(total).toBeCloseTo(weight);
    const open = createInventory({ items: { [id]: 1 } }, ITEMS);
    expect(inventoryWeight(open, ITEMS)).toBeCloseTo(weight);
    const [bag] = open.stacks;
    expect(isContainer(ITEMS[bag.item as ItemId])).toBe(true);
    expect(open.stacks.some((stack) => stack.in === bag.key)).toBe(true);
  });

  it('have what every weapon shoots', () => {
    for (const { properties, ammunition } of Object.values<Weapon>(WEAPONS)) {
      expect(ammunition !== undefined).toBe(properties.includes('ammunition'));
      if (ammunition) expect(idsOf('ammunition')).toContain(ammunition);
    }
  });

  it('have the numbers of the SRD', () => {
    expect(ITEMS['chain-mail']).toMatchObject({ cost: 7500, weight: 55 });
    expect(ARMORS['chain-mail'].strength).toBe(13);
    expect(ARMORS['plate-armor'].strength).toBe(15);
    expect(ARMORS['ring-mail']).not.toHaveProperty('strength');
    // The two examples of the crafting rules.
    expect(craftingOf(ITEMS['plate-armor'])?.materials).toBe(75_000);
    expect(craftingOf(ITEMS['heavy-crossbow'])?.hours).toBe(5 * 8);
    expect(craftingOf(ITEMS['potion-of-healing'])).toEqual({
      tools: ['herbalism-kit'],
      materials: 2500,
      hours: 8,
    });
  });

  it('are made as the tools say', () => {
    const madeWith = (tool: string) =>
      all
        .filter(([, { crafting }]) => crafting?.tools.includes(tool))
        .map(([id]) => id);
    const smith = madeWith('smiths-tools');
    for (const [id, { ranged }] of Object.entries<Weapon>(WEAPONS)) {
      const carved = ['club', 'greatclub', 'quarterstaff'].includes(id);
      expect(smith.includes(id)).toBe(!ranged && !carved && id !== 'whip');
      const wood = ranged && !['pistol', 'musket', 'sling'].includes(id);
      expect(madeWith('woodcarvers-tools').includes(id)).toBe(carved || wood);
    }
    for (const [id, { category }] of Object.entries(ARMORS)) {
      expect(smith.includes(id)).toBe(
        category === 'heavy' || (category === 'medium' && id !== 'hide-armor'),
      );
    }
    expect(madeWith('herbalism-kit')).toEqual([
      'antitoxin',
      'candle',
      'healers-kit',
      'potion-of-healing',
    ]);
  });
});

describe('the mounts and the vehicles', () => {
  it('are all there, under their id', () => {
    const kinds = [MOUNTS, LAND_VEHICLES, SHIPS];
    expect(kinds.map((kind) => Object.keys(kind).length)).toEqual([8, 5, 7]);
    for (const [id, one] of kinds.flatMap((kind) =>
      Object.entries<{ id: string; cost: number }>(kind),
    )) {
      expect(one.id).toBe(id);
      expect(one.cost).toBeGreaterThan(0);
    }
    expect(Object.keys(MOUNT_NAMES)).toEqual(
      kinds.flatMap((kind) => Object.keys(kind)),
    );
  });

  it('are bought, then pull', () => {
    const { mule } = MOUNTS;
    expect(pay(createPurse({ gp: 10 }), mule.cost).gp).toBe(2);
    const load = teamCapacity(mule.carry) - LAND_VEHICLES.cart.weight;
    expect(load).toBe(1900);
  });
});

describe('the names', () => {
  it('exist in both languages, without a double', () => {
    expect(Object.keys(ITEM_NAMES)).toEqual(Object.keys(ITEMS));
    const uses = Object.values(TOOLS).flatMap((tool) => Object.keys(tool.uses));
    expect(new Set(Object.keys(TOOL_USE_NAMES))).toEqual(new Set(uses));
    for (const names of [ITEM_NAMES, MOUNT_NAMES, TOOL_USE_NAMES]) {
      for (const language of ['en', 'fr'] as const) {
        const list = Object.values(names).map((name) => name[language]);
        expect(list.every((name) => name.length > 0)).toBe(true);
        expect(list.filter((name, at) => list.indexOf(name) !== at)).toEqual(
          [],
        );
      }
    }
  });
});
