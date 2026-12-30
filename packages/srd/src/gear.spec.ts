import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  applyEffect,
  createCombatant,
  currentSpeed,
  poisonTraits,
  expose,
  takeDamage,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import {
  createEffect,
  hasCondition,
  resourceLeft,
  type Condition,
} from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import { defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  GEAR,
  HEALERS_KIT,
  LIGHTS,
  TORCH,
  bind,
  crossSpill,
  drinkAntitoxin,
  drinkPotion,
  escapeBond,
  healersKits,
  springTrap,
  throwFlask,
  throwNet,
  useHealersKit,
  type BondId,
  type Flask,
} from './gear.js';
import { ITEMS } from './items.js';
import { POISONS } from './poisons.js';

/** What each piece of gear does, with loaded dice. */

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
        dexterity: 14,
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
    gear: createGear({
      weapons: [TORCH],
      training: { armor: [], weapons: ['simple'] },
    }),
    hitPoints: 30,
    deathSaves: true,
    ...input,
  });

const { play } = defineOrders(['play']);
type Play = (combat: Combat, ctx: Context<CombatState>) => Promise<void>;

/** The turns of Ana, one after the other; Bo only waits. */
async function fight(
  rolls: number[],
  turns: Play | Play[],
  combatants = [person('ana'), person('bo')],
) {
  const initiatives = combatants.flatMap((combatant, index) => {
    const roll = 20 - index * 9;
    // With advantage or disadvantage, two dice.
    const isUneven = hasCondition(
      combatant,
      ...(['incapacitated', 'invisible', 'stunned', 'unconscious'] as const),
    );
    return isUneven ? [roll, roll] : [roll];
  });
  const combat = new Combat(loadedRoller([...initiatives, ...rolls]), {
    traits: { ...GEAR, ...poisonTraits(POISONS) },
  });
  const left = [turns].flat();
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

/** The code of a refusal, which has changed nothing. */
async function refusal(
  ctx: Context<CombatState>,
  fn: () => Promise<Result<unknown>>,
): Promise<CombatRefusal['code'] | null> {
  const before = ctx.value;
  const run = await fn();
  if (run.status === 'success') return null;
  expect(ctx.value).toEqual(before);
  return run.reason.code;
}

const at = (combatant: Combatant) => combatant.hitPoints.current;
const effectsOf = ({ effects }: Combatant) => effects.map(({ id }) => id);
const having = (id: string, condition: Condition, source = 'bo') =>
  applyEffect(person(id), { id: condition, source, conditions: [condition] });
const fail = 1;
const pass = 19;

describe('what one drinks', () => {
  it('heals, oneself or someone else', async () => {
    const hurt = (id: string) => takeDamage(person(id), 20);
    const { ana, bo } = await fight(
      [2, 3, 1, 1],
      async (combat, ctx) => {
        expect((await drinkPotion(combat, ctx, 'ana')).status).toBe('success');
        const give = { to: 'bo', cost: 'action' } as const;
        await drinkPotion(combat, ctx, 'ana', give);
      },
      [hurt('ana'), hurt('bo')],
    );
    expect([at(ana), at(bo)]).toEqual([17, 14]);
    expect(ana.budget).toMatchObject({ bonusAction: false, action: false });
  });

  it('is of no use from afar, nor to the dead', async () => {
    const dead = takeDamage(person('bo'), 100);
    await fight(
      [],
      async (combat, ctx) => {
        const give = (distance?: number) =>
          refusal(ctx, () =>
            drinkPotion(combat, ctx, 'ana', { to: 'bo', distance }),
          );
        expect(await give(10)).toBe('combat.out-of-range');
        expect(await give()).toBe('combat.dead');
        combat.placement = {
          pushed: () => undefined,
          unseated: () => undefined,
          distance: () => 15,
        };
        expect(await give()).toBe('combat.out-of-range');
      },
      [person('ana'), dead],
    );
  });

  it('helps against a poison, and nothing else', async () => {
    const { ana } = await fight([1, 15, 1, 4], async (combat, ctx) => {
      await drinkAntitoxin(combat, ctx, 'ana');
      const run = await expose(combat, ctx, 'ana', POISONS.malice);
      expect(run).toMatchObject({
        value: { save: { advantage: ['antitoxin'] } },
      });
      const venom = await expose(combat, ctx, 'ana', {
        ...POISONS['serpent-venom'],
        damage: '1d6',
      });
      expect(venom).toMatchObject({ value: { save: { advantage: [] } } });
    });
    expect(effectsOf(ana)).toEqual(['antitoxin']);
  });
});

describe("a healer's kit", () => {
  const healer = person('ana', { resources: { [HEALERS_KIT]: healersKits() } });

  it('stabilizes without a check', async () => {
    const { ana, bo } = await fight(
      [],
      async (combat, ctx) => {
        await useHealersKit(combat, ctx, 'ana', 'bo');
      },
      [healer, takeDamage(person('bo'), 30)],
    );
    expect(bo.deathSaves?.stable).toBe(true);
    expect(resourceLeft(ana.resources, HEALERS_KIT)).toBe(9);
    expect(healersKits(2).max).toBe(20);
  });

  it('is not wasted on who is not dying', async () => {
    await fight(
      [],
      async (combat, ctx) => {
        const heal = (target: string, distance = 5) =>
          refusal(ctx, () =>
            useHealersKit(combat, ctx, 'ana', target, { distance }),
          );
        expect(await heal('bo')).toBe('combat.no-effect');
        expect(await heal('bo', 10)).toBe('combat.out-of-range');
      },
      [healer, person('bo')],
    );
    await fight([], async (combat, ctx) => {
      expect(
        await refusal(ctx, () => useHealersKit(combat, ctx, 'ana', 'bo')),
      ).toBe('combat.no-resource');
    });
  });
});

describe('a flask', () => {
  const throwing =
    (flask: Flask, options = {}): Play =>
    async (combat, ctx) => {
      await throwFlask(combat, ctx, 'ana', 'bo', flask, options);
    };

  it('of acid hurts who does not dodge it', async () => {
    const hit = await fight([fail, 5, 6], throwing('acid'));
    expect(at(hit['bo'])).toBe(19);
    expect(hit['ana'].budget.action).toBe(false);
    // 8, the dexterity and the proficiency: 10 is enough, with 2.
    expect(at((await fight([10], throwing('acid')))['bo'])).toBe(30);
    const missed = await fight([9, 5, 6], throwing('acid'));
    expect(at(missed['bo'])).toBe(19);
    const situation = { bonuses: [{ label: 'luck', value: 1 }] };
    const lucky = throwing('acid', { situation });
    expect(at((await fight([9], lucky))['bo'])).toBe(30);
    const covered = throwing('acid', { cover: 'half' });
    expect(at((await fight([8], covered))['bo'])).toBe(30);
  });

  it("of alchemist's fire sets on fire", async () => {
    const { bo } = await fight(
      [fail, 3, 4],
      [throwing('alchemists-fire'), async () => undefined],
    );
    expect(at(bo)).toBe(23);
    expect(effectsOf(bo)).toEqual(['burning']);
  });

  it('of holy water only hurts fiends and undead', async () => {
    const { bo } = await fight([fail], throwing('holy-water'));
    expect(at(bo)).toBe(30);
    const { bo: ghoul } = await fight([fail, 8, 8], throwing('holy-water'), [
      person('ana'),
      person('bo', {}, { type: 'undead' }),
    ]);
    expect(at(ghoul)).toBe(14);
  });

  it('of oil burns with the next fire, once', async () => {
    const { bo } = await fight([fail, 12, 4, 12, 2], async (combat, ctx) => {
      await throwFlask(combat, ctx, 'ana', 'bo', 'oil');
      const blast = (type: 'cold' | 'fire') =>
        combat.damage(ctx, {
          target: 'bo',
          halved: ['save'],
          parts: [{ dice: '4', type }],
        });
      await blast('cold');
      expect(effectsOf(ctx.value.combatants['bo'])).toEqual(['oiled']);
      await blast('fire');
      expect(at(ctx.value.combatants['bo'])).toBe(30 - 2 - 7);
      await blast('fire');
    });
    expect(at(bo)).toBe(19);
    expect(bo.effects).toEqual([]);
  });

  it('of oil does nothing to who does not feel the fire', async () => {
    const { bo } = await fight(
      [fail],
      async (combat, ctx) => {
        await throwFlask(combat, ctx, 'ana', 'bo', 'oil', { unseen: true });
        await combat.damage(ctx, {
          target: 'bo',
          parts: [
            { dice: '4', type: 'fire' },
            { dice: '1', type: 'cold' },
          ],
        });
      },
      [person('ana'), person('bo', { defenses: { immunities: ['fire'] } })],
    );
    expect(at(bo)).toBe(29);
    expect(effectsOf(bo)).toEqual(['oiled']);
  });

  it('needs a target in range and in sight', async () => {
    const code = async (options: object, target = person('bo'), by = 'ana') => {
      let found: string | null = null;
      const ana = by === 'ana' ? person('ana') : having('ana', 'charmed');
      await fight(
        [],
        async (combat, ctx) => {
          found = await refusal(ctx, () =>
            throwFlask(combat, ctx, 'ana', 'bo', 'acid', options),
          );
        },
        [ana, target],
      );
      return found;
    };
    expect(await code({ distance: 25 })).toBe('combat.out-of-range');
    expect(await code({ cover: 'total' })).toBe('combat.covered');
    expect(await code({ unseen: true })).toBe('combat.unseen');
    expect(await code({}, having('bo', 'invisible'))).toBe('combat.unseen');
    expect(await code({}, takeDamage(person('bo'), 99))).toBe('combat.dead');
    expect(await code({}, person('bo'), 'charmed')).toBe('combat.charmed');
  });
});

describe('a net', () => {
  it('holds until someone frees the creature', async () => {
    await fight([fail, 9, 10], async (combat, ctx) => {
      await throwNet(combat, ctx, 'ana', 'bo');
      expect(hasCondition(ctx.value.combatants['bo'], 'restrained')).toBe(true);
      const free = (cost: 'bonusAction' | 'reaction') =>
        escapeBond(combat, ctx, 'ana', { of: 'bo', cost });
      await free('bonusAction');
      expect(effectsOf(ctx.value.combatants['bo'])).toEqual(['net']);
      await free('reaction');
      expect(effectsOf(ctx.value.combatants['bo'])).toEqual([]);
    });
  });

  it('slides off who avoids it, or is huge', async () => {
    const throwing: Play = async (combat, ctx) => {
      const run = await throwNet(combat, ctx, 'ana', 'bo', { distance: 15 });
      expect(run.status).toBe('success');
    };
    expect((await fight([pass], throwing))['bo'].effects).toEqual([]);
    for (const size of ['huge', 'gargantuan'] as const) {
      const giant = person('bo', {}, { size });
      const { bo } = await fight([], throwing, [person('ana'), giant]);
      expect(bo.effects).toEqual([]);
    }
  });
});

describe('bonds', () => {
  const held = () => having('bo', 'grappled', 'ana');

  it.each([
    ['rope', 8, 13, 20],
    ['chain', 13, 16, 20],
    ['manacles', 11, 18, 25],
  ] as const)(
    'of %s are tied, then escaped',
    async (bond, tie, flee, burst) => {
      const tied = async (roll: number) =>
        (
          await fight(
            [roll],
            async (combat, ctx) => {
              await bind(combat, ctx, 'ana', 'bo', bond, { fixed: true });
            },
            [person('ana'), held()],
          )
        )['bo'];
      expect(effectsOf(await tied(tie - 1))).toEqual(['grappled']);
      const bo = await tied(tie);
      expect(hasCondition(bo, 'restrained')).toBe(true);

      const ana = applyEffect(person('ana'), createEffect({ id: bond }));
      const escaped = async (roll: number, options = {}) =>
        (
          await fight(
            [roll],
            async (combat, ctx) => {
              await escapeBond(combat, ctx, 'ana', { bond, ...options });
            },
            [ana, person('bo')],
          )
        )['ana'].effects.length === 0;
      expect(await escaped(flee - 1)).toBe(false);
      expect(await escaped(flee)).toBe(true);
      const strong = {
        burst: true,
        situation: { bonuses: [{ label: 'giant', value: 10 }] },
      };
      expect(await escaped(burst - 11, strong)).toBe(false);
      expect(await escaped(burst - 10, strong)).toBe(true);
    },
  );

  it('hinder less when they hold less', async () => {
    const { ana, bo } = await fight(
      [pass, pass, 15, 12],
      [
        async (combat, ctx) => {
          await bind(combat, ctx, 'ana', 'bo', 'rope', { legs: false });
          const cost = 'bonusAction';
          await bind(combat, ctx, 'ana', 'bo', 'manacles', { cost });
          const run = await combat.attack(ctx, {
            attacker: 'bo',
            target: 'ana',
            weapon: 'unarmed-strike',
            distance: 5,
            cost: 'reaction',
          });
          expect(run).toMatchObject({
            value: { test: { disadvantage: ['manacles'] } },
          });
        },
      ],
      [person('ana'), held()],
    );
    expect(at(ana)).toBe(29);
    expect(hasCondition(bo, 'restrained')).toBe(false);
    expect(effectsOf(bo)).toEqual(['grappled', 'rope', 'manacles']);
  });

  it('take someone who cannot resist, of the right size', async () => {
    const code = async (bo: Combatant, bond: 'rope' | 'manacles') => {
      let found: string | null = null;
      await fight(
        [pass],
        async (combat, ctx) => {
          found = await refusal(ctx, () =>
            bind(combat, ctx, 'ana', 'bo', bond),
          );
        },
        [person('ana'), bo],
      );
      return found;
    };
    const large = applyEffect(person('bo', {}, { size: 'large' }), {
      id: 'stunned',
      conditions: ['stunned'],
    });
    const small = applyEffect(person('bo', {}, { size: 'small' }), {
      id: 'stunned',
      conditions: ['stunned'],
    });
    expect(await code(person('bo'), 'rope')).toBe('combat.not-held');
    expect(await code(large, 'manacles')).toBe('combat.no-effect');
    expect(await code(large, 'rope')).toBeNull();
    expect(await code(small, 'manacles')).toBeNull();
  });

  it('cannot be escaped when there are none, or not that way', async () => {
    const tie = (...bonds: BondId[]) =>
      bonds.reduce(
        (value, id) => applyEffect(value, createEffect({ id })),
        person('bo'),
      );
    await fight(
      [],
      async (combat, ctx) => {
        const code = (options: object) =>
          refusal(ctx, () => escapeBond(combat, ctx, 'ana', options));
        expect(await code({})).toBe('combat.no-effect');
        expect(await code({ of: 'bo' })).toBe('combat.no-effect');
        expect(await code({ of: 'bo', bond: 'net', burst: true })).toBe(
          'combat.no-effect',
        );
        expect(await code({ of: 'bo', distance: 10 })).toBe(
          'combat.out-of-range',
        );
      },
      [person('ana'), tie('rope', 'net')],
    );
  });
});

describe('a hunting trap', () => {
  it('closes on a leg, and hurts who fails to open it', async () => {
    const { ana } = await fight([fail, 3, 12, 13], async (combat, ctx) => {
      await springTrap(combat, ctx, 'ana');
      expect(currentSpeed(ctx.value.combatants['ana'])).toBe(0);
      await escapeBond(combat, ctx, 'ana');
      await escapeBond(combat, ctx, 'ana', { cost: 'bonusAction' });
    });
    expect(at(ana)).toBe(26);
    expect(currentSpeed(ana)).toBe(30);
  });

  it('may be avoided', async () => {
    const { ana } = await fight([11], async (combat, ctx) => {
      await springTrap(combat, ctx, 'ana');
    });
    expect(ana).toMatchObject({ effects: [], hitPoints: { current: 30 } });
  });
});

describe('what covers the ground', () => {
  it('stops who walks on caltrops, until the next turn', async () => {
    await fight(
      [12],
      [
        async (combat, ctx) => {
          const run = await crossSpill(combat, ctx, 'ana', 'caltrops');
          expect(run).toMatchObject({
            value: { damage: { result: { total: 1 } } },
          });
          expect(currentSpeed(ctx.value.combatants['ana'])).toBe(0);
          // Only once per turn.
          const again = await crossSpill(combat, ctx, 'ana', 'caltrops');
          expect(again).toMatchObject({ status: 'success', value: null });
        },
        async (_, ctx) => {
          expect(ctx.value.combatants['ana'].effects).toEqual([]);
        },
      ],
    );
  });

  it('makes who walks on ball bearings fall', async () => {
    const { ana, bo } = await fight([7, 8], async (combat, ctx) => {
      await crossSpill(combat, ctx, 'ana', 'ball-bearings');
      await crossSpill(combat, ctx, 'bo', 'ball-bearings');
    });
    expect(hasCondition(ana, 'prone')).toBe(true);
    expect(hasCondition(bo, 'prone')).toBe(false);
  });

  it('burns without a save, for each area', async () => {
    const { ana, bo } = await fight(
      [],
      async (combat, ctx) => {
        await crossSpill(combat, ctx, 'ana', 'burning-oil');
        await crossSpill(combat, ctx, 'ana', 'burning-oil', { area: 'door' });
        await crossSpill(combat, ctx, 'bo', 'burning-oil');
      },
      [person('ana'), takeDamage(person('bo'), 99)],
    );
    expect(at(ana)).toBe(20);
    expect(bo.dead).toBe(true);
  });

  it('slows down for a round out of a fight', async () => {
    const combat = new Combat(loadedRoller([fail, fail]));
    const run = await combat.outside([person('ana')], async (ctx) => {
      await crossSpill(combat, ctx, 'ana', 'caltrops');
      await crossSpill(combat, ctx, 'ana', 'caltrops');
    });
    expect(run).toMatchObject({
      value: {
        combatants: [
          {
            hitPoints: { current: 28 },
            effects: [{ id: 'caltrops', until: { seconds: 6 } }],
          },
        ],
      },
    });
  });
});

describe('a light', () => {
  it('is an item, like what it burns', () => {
    for (const [id, light] of Object.entries(LIGHTS)) {
      const item = id.replace('-lowered', '');
      expect(Object.keys(ITEMS)).toContain(item);
      if ('fuel' in light) expect(Object.keys(ITEMS)).toContain(light.fuel);
      expect(light.seconds).toBeGreaterThan(0);
    }
    expect(Object.keys(ITEMS)).toContain(TORCH.id);
  });

  it('is a weapon too, for a torch', async () => {
    const { bo } = await fight(
      [15],
      async (combat, ctx) => {
        const run = await combat.attack(ctx, {
          attacker: 'ana',
          target: 'bo',
          weapon: 'torch',
          distance: 5,
        });
        expect(run).toMatchObject({
          value: { damage: { result: { types: [{ type: 'fire' }] } } },
        });
      },
      [person('ana', { wielded: ['torch'] }), person('bo')],
    );
    expect(at(bo)).toBe(29);
  });
});
