import type { Creature } from '@fdw-dnd5/character';
import { hasCondition, sumModifiers } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { defineOrders, type IMiddlewareContext } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  COATED,
  Combat,
  applyEffect,
  coat,
  createCombatant,
  curePoison,
  currentSpeed,
  expose,
  harvestPoison,
  poisonTraits,
  shakeAwake,
  takeDamage,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Poison,
} from '../index.js';

/** The engine of the poisons, with some made for the tests. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const poison = (id: string, more: Partial<Poison> = {}): Poison => ({
  id,
  kind: 'injury',
  difficulty: 13,
  ...more,
});
const HOUR = { amount: 1, unit: 'hour' } as const;

const POISONS = {
  venom: poison('venom', { damage: '3d6', half: true }),
  sleep: poison('sleep', {
    poisoned: {
      lasts: HOUR,
      worse: ['unconscious'],
      wakes: ['damage', 'shake'],
    },
  }),
  coma: poison('coma', {
    poisoned: { conditions: ['unconscious'], wakes: ['damage'] },
  }),
  torpor: poison('torpor', {
    poisoned: { lasts: { dice: '4d6', unit: 'hour' }, halvesSpeed: true },
  }),
  grip: poison('grip', {
    poisoned: { lasts: HOUR, conditions: ['paralyzed'], repeatsSave: true },
  }),
  fumes: poison('fumes', {
    kind: 'inhaled',
    damage: '3d6',
    relapse: { on: 'turn-start', damage: '1d6', successes: 2 },
  }),
  decay: poison('decay', {
    kind: 'ingested',
    damage: '1d6',
    unhealable: true,
    poisoned: {},
    relapse: { on: 'dawn', damage: '1d6', successes: 2 },
  }),
  tears: poison('tears', {
    kind: 'ingested',
    damage: '9',
    half: true,
    waits: 'midnight',
  }),
  basic: poison('basic', {
    difficulty: null,
    damage: '1d4',
    keeps: { amount: 1, unit: 'minute' },
    pieces: 3,
  }),
};

const weapon = (id: string, more: Partial<Weapon> = {}): Weapon => ({
  id,
  category: 'simple',
  ranged: false,
  damage: '1d4',
  damageType: 'piercing',
  properties: [],
  ...more,
});
const range = { normal: 80, long: 320 };
const bow = { ranged: true, range, properties: ['ammunition' as const] };
const gear = createGear({
  weapons: [
    weapon('dagger'),
    weapon('club', { damageType: 'bludgeoning' }),
    weapon('bow', { ...bow, ammunition: 'arrow' }),
    weapon('blowgun', bow),
  ],
  training: { armor: [], weapons: ['simple'] },
});

const person = (
  id: string,
  input: Partial<CombatantInput> = {},
  more: Partial<Creature> = {},
): Combatant =>
  createCombatant({
    creature: {
      id,
      abilities: {
        strength: 10,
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
    },
    gear,
    hitPoints: 40,
    wielded: ['dagger'],
    ammunition: { arrow: 5 },
    ...input,
  });

const fighter = (rolls: number[]) =>
  new Combat(loadedRoller(rolls), { traits: poisonTraits(POISONS) });

/** What `fn` does out of a fight, to Ana unless told otherwise. */
async function outside(
  rolls: number[],
  fn: (combat: Combat, ctx: Context) => Promise<void> | void,
  combatants = [person('ana'), person('bo')],
) {
  const combat = fighter(rolls);
  const run = await combat.outside(combatants, async (ctx) => fn(combat, ctx));
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value.combatants[0];
}

const { play } = defineOrders(['play']);

/** Turns in a row; Ana, who starts, plays `turns`, one after the other. */
async function fight(
  rolls: number[],
  turns: ((combat: Combat, ctx: Context) => Promise<void> | void)[],
  combatants = [person('ana'), person('bo')],
) {
  const combat = fighter([20, 1, ...rolls]);
  const left = [...turns];
  combat.turn.actions.use({
    source: 'test',
    order: play,
    middleware: async (ctx) => {
      if (ctx.value.turn.current === 'ana') await left.shift()?.(combat, ctx);
      await ctx.next();
    },
  });
  let { state } = await combat.begin(combatants);
  while (left.length > 0) {
    const run = await combat.turn.run({ ...state, events: [] });
    if (run.status === 'failure') throw new Error(run.reason.code);
    state = run.value;
  }
  return state.combatants;
}

const effectsOf = ({ effects }: Combatant) => effects.map(({ id }) => id);
const at = (combatant: Combatant) => combatant.hitPoints.current;
const strike = (weapon: string, more: Partial<AttackRequest> = {}) => ({
  attacker: 'ana',
  target: 'bo',
  distance: 5,
  weapon,
  ...more,
});

describe('a dose', () => {
  it.each([
    ['fails', 12, 31],
    ['succeeds', 13, 36],
  ])('hurts who %s', async (_, roll, left) => {
    const ana = await outside([roll, 2, 3, 4], async (combat, ctx) => {
      const run = await expose(combat, ctx, 'ana', POISONS.venom);
      expect(run).toMatchObject({ value: { save: { difficulty: 13 } } });
    });
    expect(at(ana)).toBe(left);
    expect(ana.effects).toEqual([]);
  });

  it('does nothing more to who avoids it', async () => {
    const ana = await outside([13, 13], async (combat, ctx) => {
      await expose(combat, ctx, 'ana', POISONS.sleep);
      await expose(combat, ctx, 'ana', POISONS.decay);
    });
    expect(ana).toMatchObject({ effects: [], hitPoints: { current: 40 } });
  });

  it('is better resisted with the situation, and refused for the dead', async () => {
    const dead = takeDamage(person('ana'), 100);
    await outside(
      [2, 15],
      async (combat, ctx) => {
        const run = await expose(combat, ctx, 'bo', POISONS.sleep, {
          by: 'ana',
          situation: { advantage: ['partial dose'] },
        });
        expect(run).toMatchObject({
          value: { save: { result: { success: true } }, damage: null },
        });
        expect(await expose(combat, ctx, 'ana', POISONS.sleep)).toMatchObject({
          reason: { code: 'combat.dead' },
        });
      },
      [dead, person('bo')],
    );
  });

  it('only poisons who can be', async () => {
    const immune = person('ana', { defenses: { conditions: ['poisoned'] } });
    const stone = applyEffect(person('ana'), {
      id: 'stone',
      conditions: ['petrified'],
    });
    for (const ana of [immune, stone]) {
      const after = await outside(
        [1, 5],
        async (combat, ctx) => {
          await expose(combat, ctx, 'ana', POISONS.decay);
        },
        [ana],
      );
      expect(effectsOf(after)).toEqual(effectsOf(ana));
      expect(at(after)).toBeLessThan(40);
    }
  });

  it('leaves nothing on who it kills', async () => {
    const ana = await outside(
      [1, 6],
      async (combat, ctx) => {
        await expose(combat, ctx, 'ana', POISONS.decay);
      },
      [person('ana', { hitPoints: 3 })],
    );
    expect(ana).toMatchObject({ dead: true, effects: [] });
  });

  it('is not worse for who fails without a roll', async () => {
    const ana = await outside([], async (combat, ctx) => {
      const sleep = { ...POISONS.sleep, unhealable: true };
      await expose(combat, ctx, 'ana', sleep, {
        situation: { automatic: 'failure' },
      });
    });
    expect(ana.effects).toMatchObject([
      { conditions: ['poisoned'], modifiers: { wounds: 0 } },
    ]);
  });

  it('cannot be given without a weapon when it needs one', () => {
    const combat = fighter([]);
    expect(() => expose(combat, {} as Context, 'ana', POISONS.basic)).toThrow(
      'only acts with the weapon',
    );
  });
});

describe('a poison that lasts', () => {
  it('slows down for a time rolled', async () => {
    const ana = await outside([1, 1, 2, 3, 4], async (combat, ctx) => {
      await expose(combat, ctx, 'ana', POISONS.torpor);
    });
    expect(currentSpeed(ana)).toBe(15);
    expect(ana.effects[0].until).toEqual({ seconds: 36_000 });
  });

  it('puts to sleep who fails badly, until a wound', async () => {
    const light = await outside([9], async (combat, ctx) => {
      await expose(combat, ctx, 'ana', POISONS.sleep);
    });
    expect(hasCondition(light, 'poisoned')).toBe(true);
    expect(hasCondition(light, 'unconscious')).toBe(false);

    const hit = {
      target: 'ana',
      parts: [{ dice: '1', type: 'fire' as const }],
    };
    const woken = await outside([8], async (combat, ctx) => {
      await expose(combat, ctx, 'ana', POISONS.sleep);
      expect(hasCondition(ctx.value.combatants['ana'], 'unconscious')).toBe(
        true,
      );
      await combat.damage(ctx, hit);
      await combat.damage(ctx, hit);
    });
    expect(hasCondition(woken, 'unconscious')).toBe(false);
    expect(hasCondition(woken, 'poisoned')).toBe(true);
  });

  it('lets go of who is shaken, but not of every poison', async () => {
    await outside([1, 1], async (combat, ctx) => {
      await expose(combat, ctx, 'ana', POISONS.sleep);
      expect(await shakeAwake(combat, ctx, 'bo', 'ana')).toMatchObject({
        status: 'success',
      });
      const { ana } = ctx.value.combatants;
      expect(hasCondition(ana, 'unconscious')).toBe(false);
      await expose(combat, ctx, 'ana', POISONS.coma);
      expect(await shakeAwake(combat, ctx, 'bo', 'ana')).toMatchObject({
        reason: { code: 'combat.no-effect', detail: { id: 'ana' } },
      });
    });
  });

  it('ends on a save at the end of a turn', async () => {
    const { ana } = await fight(
      [1, 5, 13],
      [
        async (combat, ctx) => {
          await expose(combat, ctx, 'ana', POISONS.grip);
        },
        (_, ctx) => {
          expect(hasCondition(ctx.value.combatants['ana'], 'paralyzed')).toBe(
            true,
          );
        },
      ],
    );
    expect(ana.effects).toEqual([]);
  });

  it('comes back at each turn, until enough successes', async () => {
    const seen: number[] = [];
    const look = (_: Combat, ctx: Context) => {
      seen.push(at(ctx.value.combatants['ana']));
    };
    const { ana } = await fight(
      [1, 1, 1, 1, 13, 5, 4, 13],
      [
        async (combat, ctx) => {
          await expose(combat, ctx, 'ana', POISONS.fumes);
        },
        look,
        look,
        look,
        look,
      ],
    );
    expect(seen).toEqual([37, 33, 33, 33]);
    expect(ana.effects).toEqual([]);
  });

  it('comes back at dawn, and keeps its wounds open', async () => {
    const heal = {
      target: 'ana',
      bonuses: [{ label: 'magic', value: 30 }],
    };
    await outside([1, 4, 1, 3, 13, 13], async (combat, ctx) => {
      const { ana: before } = ctx.value.combatants;
      await expose(combat, ctx, 'ana', POISONS.decay);
      await combat.happen(ctx, 'ana', 'dawn');
      const { ana } = ctx.value.combatants;
      expect(at(ana)).toBe(33);
      expect(sumModifiers(ana.effects, 'wounds')).toBe(7);
      await combat.heal(ctx, heal);
      expect(at(ctx.value.combatants['ana'])).toBe(33);
      await combat.happen(ctx, 'ana', 'dawn');
      expect(effectsOf(ctx.value.combatants['ana'])).toEqual(['decay']);
      await combat.happen(ctx, 'ana', 'dawn');
      expect(ctx.value.combatants['ana'].effects).toEqual([]);
      await combat.heal(ctx, heal);
      expect(at(ctx.value.combatants['ana'])).toBe(at(before));
    });
  });

  it('waits for its hour, unless it is cured before', async () => {
    const ana = await outside([1, 13], async (combat, ctx) => {
      for (const id of ['ana', 'bo']) {
        const run = await expose(combat, ctx, id, POISONS.tears, { by: 'bo' });
        expect(run).toMatchObject({ value: { save: null, damage: null } });
      }
      combat.change(ctx, 'bo', curePoison);
      for (const id of ['ana', 'bo']) {
        await combat.happen(ctx, id, 'dawn');
        await combat.happen(ctx, id, 'midnight');
      }
      expect(at(ctx.value.combatants['ana'])).toBe(31);
      expect(at(ctx.value.combatants['bo'])).toBe(40);
    });
    expect(ana.effects).toEqual([]);
  });

  it('is cured whole, and a condition alone too', () => {
    const healthy = person('ana');
    expect(curePoison(healthy)).toBe(healthy);
    const sick = [
      {
        id: 'grip',
        conditions: ['poisoned', 'paralyzed'],
        data: { venom: true },
      },
      { id: 'fumes', data: { venom: true } },
      { id: 'spell', conditions: ['poisoned', 'blinded'] },
      { id: 'poisoned', conditions: ['poisoned'] },
    ] as const;
    const cured = curePoison(
      sick.reduce(
        (value, { ...effect }) =>
          applyEffect(value, {
            ...effect,
            conditions: 'conditions' in effect ? [...effect.conditions] : [],
          }),
        healthy,
      ),
    );
    expect(effectsOf(cured)).toEqual(['fumes', 'spell']);
    expect(hasCondition(cured, 'paralyzed', 'poisoned')).toBe(false);
  });
});

describe('a coated weapon', () => {
  const two = { attacksPerAction: 3, ammunition: { arrow: 2, blowgun: 1 } };
  const ana = (wielded: string[]) => person('ana', { ...two, wielded });

  it('delivers its venom with the first wound', async () => {
    const { ana: after, bo } = await fight(
      // A miss, a hit and its save, then a hit without the venom.
      [2, ...[15, 3, 1, 1, 1, 1], ...[15, 4]],
      [
        async (combat, ctx) => {
          const run = await coat(combat, ctx, 'ana', 'dagger', POISONS.venom);
          expect(run.status).toBe('success');
          for (let count = 0; count < 3; count += 1) {
            await combat.attack(ctx, strike('dagger'));
          }
        },
      ],
      [ana(['dagger']), person('bo')],
    );
    expect(at(bo)).toBe(40 - 3 - 3 - 4);
    expect(after.effects).toEqual([]);
    expect(after.budget.bonusAction).toBe(false);
  });

  it('adds the basic poison to the hit, twice for a critical one', async () => {
    const { bo } = await fight(
      [20, 1, 2, 3, 4],
      [
        async (combat, ctx) => {
          await coat(combat, ctx, 'ana', 'dagger', POISONS.basic);
          const run = await combat.attack(ctx, strike('dagger'));
          expect(run).toMatchObject({
            value: { damage: { parts: [{}, { source: 'basic' }] } },
          });
        },
      ],
    );
    expect(at(bo)).toBe(30);
  });

  it('needs a wound, by this weapon', async () => {
    const { ana: after, bo } = await fight(
      [15, 2, 15, 3],
      [
        async (combat, ctx) => {
          await coat(combat, ctx, 'ana', 'club', POISONS.basic);
          await combat.attack(ctx, strike('club'));
          combat.change(ctx, 'bo', (value) => ({
            ...value,
            defenses: { ...value.defenses, immunities: ['piercing'] },
          }));
          await combat.attack(ctx, strike('dagger'));
          await combat.damage(ctx, {
            attacker: 'ana',
            target: 'bo',
            parts: [{ dice: '1', type: 'piercing' }],
          });
        },
      ],
      [ana(['dagger', 'club']), person('bo')],
    );
    expect(at(bo)).toBe(38);
    expect(effectsOf(after)).toEqual([COATED]);
  });

  it('spares who the blow has killed', async () => {
    const { bo } = await fight(
      [15, 4],
      [
        async (combat, ctx) => {
          await coat(combat, ctx, 'ana', 'dagger', POISONS.venom);
          await combat.attack(ctx, strike('dagger'));
        },
      ],
      [person('ana'), person('bo', { hitPoints: 2 })],
    );
    expect(bo.dead).toBe(true);
  });

  it('counts the arrows, hit or miss', async () => {
    const shot = strike('bow', { distance: 30 });
    const { ana: after, bo } = await fight(
      [2, ...[15, 1, 1]],
      [
        async (combat, ctx) => {
          await coat(combat, ctx, 'ana', 'bow', POISONS.basic);
          const { effects } = ctx.value.combatants['ana'];
          expect(effects[0]).toMatchObject({
            source: 'arrow',
            data: { pieces: 2 },
          });
          await combat.attack(ctx, shot);
          await combat.attack(ctx, shot);
        },
      ],
      [ana(['bow']), person('bo')],
    );
    expect(at(bo)).toBe(38);
    expect(after.effects).toEqual([]);
  });

  it('takes ammunition, and names what has no name', async () => {
    await fight(
      [],
      [
        async (combat, ctx) => {
          await coat(combat, ctx, 'ana', 'blowgun', POISONS.venom);
          const { effects } = ctx.value.combatants['ana'];
          expect(effects[0].source).toBe('blowgun');
          const spent = { cost: 'action' } as const;
          expect(
            await coat(combat, ctx, 'bo', 'blowgun', POISONS.venom, spent),
          ).toMatchObject({ reason: { code: 'combat.no-ammunition' } });
        },
      ],
      [ana(['blowgun']), person('bo')],
    );
  });

  it('refuses what does not go on a weapon', () => {
    const combat = fighter([]);
    const none = {} as Context;
    expect(() => coat(combat, none, 'ana', 'dagger', POISONS.fumes)).toThrow(
      'does not act by injury',
    );
    const empty = { ...POISONS.basic, pieces: 0 };
    expect(() => coat(combat, none, 'ana', 'dagger', empty)).toThrow('pieces');
  });

  it('says when its poison was never given to the fight', async () => {
    const unknown = poison('unknown');
    await expect(
      fight(
        [15, 3],
        [
          async (combat, ctx) => {
            await coat(combat, ctx, 'ana', 'dagger', unknown);
            await combat.attack(ctx, strike('dagger'));
          },
        ],
      ),
    ).rejects.toMatchObject({
      cause: { message: 'Unknown poison "unknown"' },
    });
  });
});

describe('harvesting', () => {
  it.each([
    ['gives a dose', 20, [], 40],
    ['fails', 16, [], 40],
    ['turns against the harvester', 15, [1, 1, 1, 1], 37],
  ])('%s', async (_, roll, rolls, left) => {
    const ana = await outside([roll, ...rolls], async (combat, ctx) => {
      const run = await harvestPoison(combat, ctx, 'ana', POISONS.venom);
      expect(run).toMatchObject({
        value: { tool: 'poisoners-kit', skill: 'nature' },
      });
    });
    expect(at(ana)).toBe(left);
  });
});
