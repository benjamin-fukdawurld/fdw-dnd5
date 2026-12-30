import type { Creature, Size } from '@fdw-dnd5/character';
import * as fc from 'fast-check';
import {
  COINS,
  COIN_VALUES,
  addCoins,
  addItem,
  ammunitionOf,
  armorBurden,
  barding,
  buy,
  carryingCapacity,
  changeMinutes,
  countOf,
  craft,
  craftingOf,
  createInventory,
  createPurse,
  emptyInventory,
  findItem,
  findStack,
  inventoryLoad,
  inventoryWeight,
  loadOf,
  loadedSpeed,
  moveItem,
  pay,
  priceOf,
  purseValue,
  purseWeight,
  removeItem,
  roomFor,
  saleValue,
  sell,
  settleAmmunition,
  stackWeight,
  stacksIn,
  teamCapacity,
  toCoins,
  transfer,
  unpack,
  weightOf,
  type Armor,
  type Inventory,
  type Item,
  type Items,
} from '../index.js';

const item = (id: string, more: Partial<Item> = {}): Item => ({
  id,
  category: 'gear',
  cost: 100,
  weight: 1,
  ...more,
});
const items: Items = Object.fromEntries(
  [
    item('rope', { weight: 5 }),
    item('gem', { cost: 1001, weight: 0, valuable: true }),
    item('torch', { cost: 1 }),
    item('arrow', { category: 'ammunition', bundle: 20 }),
    item('bolt', { category: 'ammunition', bundle: 20, weight: 1.5 }),
    item('paper', { weight: 0 }),
    item('parchment', { weight: 0 }),
    item('flask', { holds: { pints: 1 } }),
    item('backpack', { cost: 200, weight: 5, holds: { pounds: 30 } }),
    item('pouch', { holds: { pounds: 6 } }),
    item('chest', { weight: 25, holds: { cubicFeet: 12 } }),
    item('quiver', { holds: { only: { arrow: 20 } } }),
    item('case', { holds: { only: { paper: 10, parchment: 5 } } }),
    item('kit', {
      category: 'pack',
      cost: 1000,
      weight: 52,
      contents: { flask: 1, backpack: 1, torch: 26, rope: 4 },
    }),
    item('letters', { category: 'pack', contents: { case: 1, paper: 2 } }),
    item('hammer', { category: 'tool' }),
    item('tongs', { category: 'tool' }),
    item('sword', {
      category: 'weapon',
      cost: 1501,
      crafting: { tools: ['hammer', 'tongs'] },
    }),
    item('potion', { cost: 5000, crafting: { tools: ['hammer'], days: 1 } }),
    item('nail', { cost: 5, bundle: 10, crafting: { tools: ['hammer'] } }),
  ].map((kind) => [kind.id, kind]),
);

const start = (owned: Record<string, number> = {}, money = 0): Inventory =>
  createInventory({ items: owned, money }, items);

describe('the money', () => {
  it('counts and weighs the coins', () => {
    const purse = createPurse({ cp: 5, sp: 4, ep: 3, gp: 2, pp: 1 });
    expect(purseValue(purse)).toBe(5 + 40 + 150 + 200 + 1000);
    expect(purseWeight(createPurse({ gp: 40, cp: 10 }))).toBe(1);
    expect(toCoins(1234)).toEqual(createPurse({ gp: 12, sp: 3, cp: 4 }));
    expect(addCoins(purse, { pp: 1 }).pp).toBe(2);
    expect(() => createPurse({ gp: -1 })).toThrow('Invalid count of gp: -1');
    expect(() => toCoins(1.5)).toThrow('Invalid amount: 1.5');
  });

  it('pays with the small coins first, and gets change', () => {
    const purse = createPurse({ cp: 3, sp: 1, pp: 1 });
    expect(pay(purse, 13)).toEqual(createPurse({ pp: 1 }));
    // 3 cp and 1 sp, then 7 cp on the platinum piece.
    expect(pay(purse, 20)).toEqual(createPurse({ gp: 9, sp: 9, cp: 3 }));
    expect(pay(purse, 0)).toEqual(purse);
    expect(() => pay(purse, 1014)).toThrow('Not enough money: 1013 of 1014 cp');
  });

  it('never loses nor makes a copper piece', async () => {
    const coins = fc.record(
      Object.fromEntries(COINS.map((coin) => [coin, fc.nat(30)])),
    );
    await fc.assert(
      fc.property(coins, fc.nat(1000), (some, share) => {
        const purse = createPurse(some);
        const price = Math.floor((purseValue(purse) * share) / 1000);
        const rest = pay(purse, price);
        expect(purseValue(rest)).toBe(purseValue(purse) - price);
        for (const coin of COINS) expect(rest[coin]).toBeGreaterThanOrEqual(0);
      }),
    );
    expect(COINS.map((coin) => COIN_VALUES[coin])).toEqual([
      1, 10, 50, 100, 1000,
    ]);
  });
});

describe('an item', () => {
  it('has a weight and a price for a bundle', () => {
    const { arrow, gem, sword } = items;
    expect(weightOf(arrow, 3)).toBe(0.15);
    expect(priceOf(arrow)).toBe(100);
    expect(priceOf(arrow, 40)).toBe(200);
    expect(() => priceOf(arrow, 30)).toThrow('"arrow" is sold by 20, not 30');
    expect(() => priceOf(sword, 0)).toThrow('Invalid count of sword: 0');
    expect(saleValue(sword)).toBe(750);
    expect(saleValue(arrow, 5)).toBe(12);
    expect(saleValue(gem)).toBe(1001);
    expect(() => findItem(items, 'toString')).toThrow('Unknown item');
  });

  it('makes a barding of an armor', () => {
    const mail = item('mail', { category: 'armor', cost: 7500, weight: 55 });
    expect(barding(mail)).toEqual({
      ...mail,
      id: 'mail-barding',
      cost: 30_000,
      weight: 110,
    });
  });
});

const creature = (
  strength: number,
  more: Partial<Creature> = {},
): Creature => ({
  id: 'mira',
  abilities: {
    strength,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  ...more,
});

describe('the load', () => {
  it('depends on the size and the strength', () => {
    const carry = (size: Size, carrySizes?: number) =>
      carryingCapacity(creature(10, { size, carrySizes })).carry;
    expect(
      (['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const).map(
        (size) => carry(size),
      ),
    ).toEqual([75, 150, 150, 300, 600, 1200]);
    expect(carry('medium', 1)).toBe(300);
    expect(carry('tiny', 1)).toBe(150);
    expect(carry('gargantuan', 1)).toBe(1200);
    expect(carryingCapacity(creature(15))).toEqual({ carry: 225, drag: 450 });
  });

  it('slows down past what one carries, then stops', () => {
    const capacity = { carry: 100, drag: 200 };
    expect([100, 100.5, 200, 201].map((lb) => loadOf(lb, capacity))).toEqual([
      'free',
      'overloaded',
      'overloaded',
      'stuck',
    ]);
    expect(loadedSpeed(30, 'free')).toBe(30);
    expect(loadedSpeed(30, 'overloaded')).toBe(5);
    expect(loadedSpeed(0, 'overloaded')).toBe(0);
    expect(loadedSpeed(30, 'stuck')).toBe(0);
    // 15 pounds of capacity, then 30 to drag.
    const weak = creature(1);
    expect(inventoryLoad(weak, start({ rope: 3 }), items)).toBe('free');
    expect(inventoryLoad(weak, start({ rope: 3 }, 100), items)).toBe(
      'overloaded',
    );
    expect(inventoryLoad(weak, start({ rope: 7 }), items)).toBe('stuck');
  });

  it('is five times more for a team that pulls', () => {
    expect(teamCapacity(540, 540)).toBe(5400);
    expect(teamCapacity()).toBe(0);
  });
});

describe('an armor', () => {
  const plate: Armor = {
    id: 'plate',
    category: 'heavy',
    base: 18,
    strength: 15,
  };
  const leather: Armor = { id: 'leather', category: 'light', base: 11 };

  it('is a burden without the strength for it', () => {
    expect(armorBurden(creature(14), { armor: plate })).toBe(10);
    expect(armorBurden(creature(15), { armor: plate })).toBe(0);
    expect(armorBurden(creature(1), { armor: leather })).toBe(0);
    expect(armorBurden(creature(1), { armor: null })).toBe(0);
  });

  it('takes minutes to change', () => {
    expect(changeMinutes(null, plate)).toBe(10);
    expect(changeMinutes(plate, leather)).toBe(6);
    expect(changeMinutes({ ...leather, category: 'medium' }, null)).toBe(1);
    expect(changeMinutes(null, null)).toBe(0);
  });
});

describe('an inventory', () => {
  it('piles up the same items, and keeps the containers apart', () => {
    let all = start({ torch: 2, backpack: 2 });
    all = addItem(all, items, 'torch', 3);
    all = addItem(all, items, 'torch', 4, 'backpack-2');
    expect(all.stacks).toEqual([
      { key: 'torch', item: 'torch', count: 5, in: null },
      { key: 'backpack', item: 'backpack', count: 1, in: null },
      { key: 'backpack-2', item: 'backpack', count: 1, in: null },
      { key: 'torch-2', item: 'torch', count: 4, in: 'backpack-2' },
    ]);
    expect(countOf(all, 'torch')).toBe(9);
    expect(stacksIn(all, 'backpack-2').map(({ key }) => key)).toEqual([
      'torch-2',
    ]);
    expect(stackWeight(all, items, 'backpack-2')).toBe(9);
    // Fifty coins weigh a pound.
    const rich = { ...all, purse: createPurse({ gp: 25 }) };
    expect(inventoryWeight(rich, items)).toBe(19.5);
    expect(createInventory()).toEqual(emptyInventory());
    expect(createInventory({ money: 150, purse: { pp: 1 } }).purse).toEqual(
      createPurse({ gp: 1, sp: 5, pp: 1 }),
    );
  });

  it('knows what a container still takes', () => {
    const all = addItem(start({ backpack: 1 }), items, 'rope', 5, 'backpack');
    expect(roomFor(all, items, 'torch', 'backpack')).toBe(5);
    expect(roomFor(all, items, 'rope', 'backpack')).toBe(1);
    expect(roomFor(all, items, 'chest', 'backpack')).toBe(0);
    expect(roomFor(all, items, 'gem', 'backpack')).toBe(Infinity);
    expect(roomFor(all, items, 'rope', null)).toBe(Infinity);
    expect(() => addItem(all, items, 'torch', 6, 'backpack')).toThrow(
      'No room for 6 "torch" in backpack',
    );
    expect(() => addItem(all, items, 'torch', 1, 'sack')).toThrow('No "sack"');
    expect(() => addItem(all, items, 'torch', 0)).toThrow('Invalid count');
  });

  it('only lets in what a case is made for', () => {
    const all = start({ quiver: 1, case: 1, flask: 1, torch: 1, chest: 1 });
    expect(roomFor(all, items, 'arrow', 'quiver')).toBe(20);
    expect(roomFor(all, items, 'bolt', 'quiver')).toBe(0);
    // A flask is for liquids, and a torch is no container.
    expect(roomFor(all, items, 'torch', 'flask')).toBe(0);
    expect(roomFor(all, items, 'arrow', 'torch')).toBe(0);
    expect(roomFor(all, items, 'rope', 'chest')).toBe(Infinity);
    const half = addItem(all, items, 'paper', 5, 'case');
    expect(roomFor(half, items, 'paper', 'case')).toBe(5);
    expect(roomFor(half, items, 'parchment', 'case')).toBe(2);
  });

  it('counts a bag in a bag', () => {
    let all = start({ backpack: 1, pouch: 1, rope: 4 });
    all = addItem(all, items, 'torch', 6, 'pouch');
    all = moveItem(all, items, 'pouch', 'backpack');
    // 7 pounds in there, and 20 of rope: 3 left, but the pouch is full.
    all = moveItem(all, items, 'rope', 'backpack');
    expect(roomFor(all, items, 'torch', 'backpack')).toBe(3);
    expect(roomFor(all, items, 'torch', 'pouch')).toBe(0);
    const { key } = findStack(all, 'torch');
    all = removeItem(all, key, 6);
    all = addItem(all, items, 'torch', 8, 'backpack');
    // The pouch has room for 6, the backpack around it for 1.
    expect(roomFor(all, items, 'torch', 'pouch')).toBe(1);
    expect(() => moveItem(all, items, 'backpack', 'pouch')).toThrow(
      '"backpack" cannot go in itself',
    );
    expect(() => moveItem(all, items, 'backpack', 'backpack')).toThrow(
      '"backpack" cannot go in itself',
    );
  });

  it('moves some of a stack, and refuses what does not fit', () => {
    let all = start({ backpack: 1, torch: 40 });
    expect(moveItem(all, items, 'torch', null)).toBe(all);
    expect(() => moveItem(all, items, 'torch', 'backpack')).toThrow('No room');
    all = moveItem(all, items, 'torch', 'backpack', 30);
    expect(all.stacks.slice(1)).toEqual([
      { key: 'torch', item: 'torch', count: 10, in: null },
      { key: 'torch-2', item: 'torch', count: 30, in: 'backpack' },
    ]);
    all = moveItem(all, items, 'torch-2', null);
    expect(findStack(all, 'torch').count).toBe(40);
    expect(() => moveItem(all, items, 'torch', 'backpack', 41)).toThrow(
      'Not enough of "torch": 40 of 41',
    );
  });

  it('removes, but not a bag with things in it', () => {
    let all = addItem(start({ pouch: 1 }), items, 'gem', 2, 'pouch');
    expect(() => removeItem(all, 'pouch')).toThrow('"pouch" is not empty');
    all = removeItem(all, 'gem');
    expect(countOf(all, 'gem')).toBe(1);
    all = removeItem(removeItem(all, 'gem'), 'pouch');
    expect(all.stacks).toEqual([]);
    expect(() => removeItem(all, 'gem')).toThrow('No "gem" in the inventory');
  });

  it('gives to another, a bag with all that it holds', () => {
    let mira = start({ backpack: 1, pouch: 1, torch: 3 });
    mira = addItem(mira, items, 'gem', 2, 'pouch');
    mira = moveItem(mira, items, 'pouch', 'backpack');
    const mule = start({ backpack: 1, chest: 1 });

    const some = transfer(mira, mule, items, 'torch', { count: 2 });
    expect(countOf(some.from, 'torch')).toBe(1);
    expect(countOf(some.to, 'torch')).toBe(2);

    const { from, to } = transfer(mira, mule, items, 'backpack', {
      container: 'chest',
    });
    expect(from.stacks.map(({ key }) => key)).toEqual(['torch']);
    expect(to.stacks.slice(2)).toEqual([
      { key: 'backpack-2', item: 'backpack', count: 1, in: 'chest' },
      { key: 'pouch', item: 'pouch', count: 1, in: 'backpack-2' },
      { key: 'gem', item: 'gem', count: 2, in: 'pouch' },
    ]);
    const small = start({ pouch: 1 });
    expect(() =>
      transfer(
        mira,
        addItem(small, items, 'torch', 1, 'pouch'),
        items,
        'backpack',
        { container: 'pouch' },
      ),
    ).toThrow('No room');
    const loose = transfer(mira, small, items, 'pouch').to;
    expect(loose.stacks.map(({ in: place }) => place)).toEqual([
      null,
      null,
      'pouch-2',
    ]);
  });

  it('opens a pack in its own bag, as far as it fits', () => {
    // 26 pounds of torches, then no room for a rope.
    const all = start({ kit: 1 });
    const places = all.stacks.map(({ item: id, count, in: place }) => [
      id,
      count,
      place,
    ]);
    expect(places).toEqual([
      ['backpack', 1, null],
      ['flask', 1, 'backpack'],
      ['torch', 26, 'backpack'],
      ['rope', 4, null],
    ]);
    expect(inventoryWeight(all, items)).toBe(items['kit'].weight);
    // A case is no bag.
    expect(start({ letters: 2 }).stacks).toHaveLength(3);
    expect(() => unpack(all, items, 'rope')).toThrow('"rope" is not a pack');
  });

  it('stays closed when bought, and opens where it is', () => {
    let all = buy(start({ chest: 1 }, 1000), items, 'kit', 1, 'chest');
    expect(all.purse).toEqual(createPurse());
    expect(countOf(all, 'torch')).toBe(0);
    all = unpack(all, items, 'kit');
    expect(stacksIn(all, 'chest').map(({ item: id }) => id)).toEqual([
      'backpack',
      'rope',
    ]);
  });

  it('buys and sells', () => {
    let all = buy(start({}, 300), items, 'arrow');
    all = buy(all, items, 'torch');
    expect(countOf(all, 'arrow')).toBe(20);
    expect(purseValue(all.purse)).toBe(199);
    expect(() => buy(all, items, 'sword')).toThrow('Not enough money');
    all = sell(all, items, 'arrow', 10);
    expect(purseValue(all.purse)).toBe(224);
    expect(countOf(all, 'arrow')).toBe(10);
  });

  it('gives its ammunition to a fight, and takes back half', () => {
    let all = start({ quiver: 1, arrow: 5, bolt: 4, torch: 1 });
    all = addItem(all, items, 'arrow', 20, 'quiver');
    expect(ammunitionOf(all, items)).toEqual({ arrow: 25, bolt: 4 });
    // 11 shot: 6 lost with a minute to look for them, or all of them.
    const left = { arrow: 14 };
    const found = settleAmmunition(all, items, left, { recover: true });
    expect(ammunitionOf(found, items)).toEqual({ arrow: 19, bolt: 4 });
    expect(stacksIn(found, 'quiver')[0].count).toBe(19);
    const lost = settleAmmunition(all, items, left);
    expect(ammunitionOf(lost, items)).toEqual({ arrow: 14, bolt: 4 });
    expect(settleAmmunition(all, items, {})).toBe(all);
    expect(() => settleAmmunition(all, items, { bolt: 5 })).toThrow(
      'Invalid bolt shot: -1',
    );
  });

  it('holds whatever is done to it', async () => {
    const ids = ['rope', 'torch', 'arrow', 'backpack', 'pouch', 'quiver'];
    const action = fc.tuple(
      fc.constantFrom('add', 'move', 'remove', 'give'),
      fc.constantFrom(...ids),
      fc.nat(20),
      fc.integer({ min: 1, max: 12 }),
    );
    await fc.assert(
      fc.property(fc.array(action, { maxLength: 25 }), (actions) => {
        let mine = start({ backpack: 1 });
        let theirs = start({ pouch: 1 });
        for (const [kind, id, at, count] of actions) {
          const before = structuredClone([mine, theirs]);
          const total = mine.stacks.length + theirs.stacks.length;
          const key = mine.stacks[at % (mine.stacks.length || 1)]?.key ?? 'no';
          const place = [null, ...mine.stacks.map((stack) => stack.key)];
          const container = place[(at * 7) % place.length];
          const weight = () =>
            inventoryWeight(mine, items) + inventoryWeight(theirs, items);
          const old = weight();
          try {
            if (kind === 'add')
              mine = addItem(mine, items, id, count, container);
            if (kind === 'remove') mine = removeItem(mine, key);
            if (kind === 'move') mine = moveItem(mine, items, key, container);
            if (kind === 'give') {
              ({ from: mine, to: theirs } = transfer(mine, theirs, items, key));
            }
          } catch {
            expect([mine, theirs]).toEqual(before);
          }
          if (kind === 'move' || kind === 'give') {
            expect(weight()).toBeCloseTo(old);
            expect(
              mine.stacks.length + theirs.stacks.length,
            ).toBeLessThanOrEqual(total);
          }
          for (const inventory of [mine, theirs]) {
            const keys = inventory.stacks.map((stack) => stack.key);
            expect(new Set(keys).size).toBe(keys.length);
            for (const {
              key: own,
              item: what,
              in: outer,
            } of inventory.stacks) {
              if (outer !== null) expect(keys).toContain(outer);
              const { holds, weight: empty } = items[what];
              const inside = stackWeight(inventory, items, own) - empty;
              if (holds?.pounds) {
                expect(inside).toBeLessThanOrEqual(holds.pounds + 0.001);
              }
            }
          }
        }
      }),
    );
  });
});

describe('the crafting', () => {
  const smith = { id: 'mira', tools: ['tongs', 'hammer'] };

  it('takes half the price, and a day for 10 gold pieces', () => {
    expect(craftingOf(items['sword'])).toEqual({
      tools: ['hammer', 'tongs'],
      materials: 750,
      hours: 16,
    });
    expect(craftingOf(items['sword'], 2)?.hours).toBe(8);
    expect(craftingOf(items['potion'])).toMatchObject({
      materials: 2500,
      hours: 8,
    });
    expect(craftingOf(items['rope'])).toBeNull();
    expect(() => craftingOf(items['sword'], 0)).toThrow('Invalid number');
  });

  it('makes an item with a tool that everyone knows', () => {
    const forge = start({ hammer: 1 }, 800);
    const made = craft(forge, items, 'sword', [smith]);
    expect(made.hours).toBe(16);
    expect(countOf(made.inventory, 'sword')).toBe(1);
    expect(purseValue(made.inventory.purse)).toBe(50);
    const nails = craft(forge, items, 'nail', [smith, smith]);
    expect(nails.hours).toBe(4);
    expect(countOf(nails.inventory, 'nail')).toBe(10);
  });

  it('refuses without a way, a tool, the skill or the money', () => {
    const forge = start({ hammer: 1 }, 100);
    const make =
      (from: Inventory, id: string, ...who: Partial<Creature>[]) =>
      () =>
        craft(from, items, id, who as Creature[]);
    expect(make(forge, 'rope', smith)).toThrow('"rope" cannot be made');
    expect(make(start({}, 800), 'sword', smith)).toThrow('No tool to make');
    expect(make(forge, 'sword', smith, { id: 'bo' })).toThrow('Not everyone');
    // Its own tool is the one missing.
    expect(make(forge, 'sword', { tools: ['tongs'] })).toThrow('Not everyone');
    expect(make(forge, 'sword', smith)).toThrow('Not enough money');
  });
});
