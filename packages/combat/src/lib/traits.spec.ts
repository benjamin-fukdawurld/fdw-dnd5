import type { Creature, Sheet, Size } from '@fdw-dnd5/character';
import {
  hasCondition,
  isIncapacitated,
  scriptedDecisions,
  type Decide,
} from '@fdw-dnd5/effects';
import { createGear, type Armor, type Weapon } from '@fdw-dnd5/equipment';
import { Pipeline, defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller, rollDice } from '@fdw-tgk/dice';
import {
  Combat,
  combatantOf,
  hitDiceOf,
  createCombatant,
  createDamage,
  currentArmorClass,
  currentSpeed,
  formOf,
  movementCost,
  ownSpeed,
  resolveDamage,
  swapInitiative,
  takeDamage,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
  type Placement,
  type Traits,
} from '../index.js';

/** What the features of a character need from a fight, with made-up ones. */

const claw: Weapon = {
  id: 'claw',
  category: 'simple',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: ['natural'],
};

const creature = (id: string, size?: Size): Creature => ({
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
  ...(size && { size }),
});

const fighter = (
  id: string,
  { size, ...input }: Partial<CombatantInput> & { size?: Size } = {},
) =>
  createCombatant({
    creature: creature(id, size),
    gear: createGear({ weapons: [claw] }),
    hitPoints: 20,
    ...input,
  });

const { step } = defineOrders(['step']);

async function setUp(
  combatants: Combatant[],
  {
    rolls = [],
    decide,
    traits,
  }: { rolls?: number[]; decide?: Decide; traits?: Traits } = {},
) {
  const { state } = await new Combat(() => 10).begin(combatants);
  const combat = new Combat(loadedRoller(rolls), { decide, traits });
  const play = async (
    from: CombatState,
    fn: (ctx: Context<CombatState>) => Promise<void> | void,
  ) => {
    const pipeline = new Pipeline<CombatState, CombatRefusal>();
    pipeline.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        await fn(ctx);
      },
    });
    const run = await pipeline.run(from);
    if (run.status === 'failure') throw new Error(run.reason.code);
    expect(replay(from, run.journal)).toEqual(run.value);
    return run.value;
  };
  return { combat, state, play };
}

const attack = { attacker: 'ana', target: 'bo', weapon: 'claw', distance: 5 };

const sheet: Sheet = {
  ...creature('ana'),
  classes: [{ name: 'fighter', hitDie: 10, level: 1 }],
  species: null,
  background: null,
  alignment: null,
  tools: [],
  languages: [],
  speed: 30,
  resistances: [],
  training: { armor: [], weapons: [] },
  feats: ['lucky', 'unknown'],
  features: ['rage', 'constructor'],
  raised: {},
  spellUses: {},
  items: {},
  money: 0,
};

describe('the traits of a sheet', () => {
  const traits: Traits = {
    rage: {
      resource: ({ proficiencyBonus }) => ({ max: proficiencyBonus }),
    },
    lucky: {
      effect: () => ({ data: { die: '1d4' } }),
      definition: {
        onWitnessed: {
          apply: (ctx, { data }, { roller }, witness) => {
            if (witness.id !== ctx.value.creature) return;
            const { total } = rollDice(data['die'] as string, roller);
            ctx.update((draft) => {
              draft.bonuses.push({ label: 'lucky', value: total });
            });
          },
        },
      },
    },
  };

  it('become effects and resources, those of the catalog only', () => {
    const { effects, resources } = combatantOf(sheet, { traits });
    expect(effects).toMatchObject([
      { id: 'lucky', source: 'ana', until: null, data: { die: '1d4' } },
    ]);
    expect(resources).toEqual({
      rage: { current: 2, max: 2, recovers: [] },
      ...hitDiceOf(sheet.classes),
    });
  });

  it('act in the fight that knows them, until they are forgotten', async () => {
    const { combat, state, play } = await setUp(
      [combatantOf(sheet, { traits }), fighter('bo')],
      { rolls: [9, 4, 9, 9], traits },
    );
    await play(state, async (ctx) => {
      const search = (id: string) =>
        combat.search(ctx, id, { skill: 'perception' });
      const own = await search('ana');
      expect(own).toMatchObject({
        value: {
          bonuses: [{ label: 'wisdom' }, { label: 'lucky', value: 4 }],
          witnesses: [{ id: 'ana', distance: 0 }],
        },
      });
    });
    expect(() => combat.register({ id: 'lucky' })).toThrow('already');
    combat.unregister('lucky');
    await play(state, async (ctx) => {
      const run = await combat.search(ctx, 'ana', { skill: 'perception' });
      expect(run).toMatchObject({ value: { witnesses: [] } });
    });
  });
});

describe('the form of a creature', () => {
  it('is that of its sheet, unless an effect changes it', () => {
    const plain = fighter('ana', { speeds: { swim: 20 } });
    expect(formOf(plain)).toBe(plain.creature);
    expect(ownSpeed(plain, 'swim')).toBe(20);
    const changed = {
      ...plain,
      ...createCombatant({
        creature: { ...plain.creature, senses: { darkvision: 120 } },
        hitPoints: 5,
        speeds: { swim: 20 },
        effects: [
          {
            id: 'form',
            source: null,
            until: null,
            endsOn: [],
            save: null,
            potency: 0,
            conditions: [],
            modifiers: {
              senses: { darkvision: 60, blindsight: 10 },
              speeds: { swim: 10, fly: 'walk' },
              speed: 10,
            },
            data: {},
          },
        ],
      }),
    };
    expect(formOf(changed)).toMatchObject({
      senses: { darkvision: 120, blindsight: 10 },
    });
    expect(formOf(changed).size).toBeUndefined();
    expect(currentSpeed(changed, 'swim')).toBe(30);
    expect(currentSpeed(changed, 'fly')).toBe(40);
    expect(currentSpeed(changed, 'climb')).toBe(0);
  });

  it('makes who no longer fits on a mount fall off', async () => {
    const riding = { mount: 'horse', controlled: false };
    const { combat, state, play } = await setUp([
      fighter('ana', { riding }),
      fighter('horse', { size: 'large' }),
    ]);
    const grown = { id: 'grown', modifiers: { size: 'large' as const } };
    const after = await play(state, async (ctx) => {
      // Growing with its rider changes nothing.
      combat.apply(ctx, 'horse', { id: 'x', modifiers: { size: 'huge' } });
      expect(ctx.value.combatants['ana'].riding).toEqual(riding);
      combat.apply(ctx, 'ana', grown);
      expect(ctx.value.combatants['ana'].riding).toEqual(riding);
      combat.apply(ctx, 'horse', { id: 'y', modifiers: { size: 'large' } });
    });
    expect(after.combatants['ana'].riding).toBeNull();
    expect(after.events).toContainEqual({
      name: 'combat.unseated',
      data: { id: 'ana', mount: 'horse' },
    });
  });

  it('asks the map for the room, only when the size changes', async () => {
    const { combat, state, play } = await setUp([fighter('ana')]);
    let asked = 0;
    const placement: Placement<CombatState> = {
      pushed: () => undefined,
      unseated: () => undefined,
      resized: () => {
        asked += 1;
        return false;
      },
    };
    combat.placement = placement;
    const after = await play(state, async (ctx) => {
      const resize = (size?: Size) =>
        combat.resize(ctx, 'ana', { id: 'form', modifiers: { size } });
      expect((await resize()).status).toBe('success');
      expect(asked).toBe(0);
      expect(await resize('large')).toMatchObject({
        reason: { code: 'combat.no-room', detail: { id: 'ana' } },
      });
      placement.resized = () => true;
      expect((await resize('large')).status).toBe('success');
    });
    expect(formOf(after.combatants['ana']).size).toBe('large');
  });

  it('drags for free who is no larger', () => {
    const drags = { id: 'x', modifiers: { dragsFreely: true } };
    const ana = fighter('ana');
    const held = fighter('bo');
    const cost = (size: Size) =>
      movementCost(
        {
          combatants: {
            ana: {
              ...ana,
              effects: [
                {
                  source: null,
                  until: null,
                  endsOn: [],
                  save: null,
                  potency: 0,
                  conditions: [],
                  data: {},
                  ...drags,
                },
              ],
            },
            bo: { ...held, creature: creature('bo', size) },
          },
        },
        'ana',
        10,
        { dragging: 'bo' },
      ).needed;
    expect([cost('small'), cost('medium'), cost('large')]).toEqual([
      10, 10, 20,
    ]);
  });
});

describe('an effect ended by what its bearer does', () => {
  const invisible = {
    id: 'veil',
    endsOn: ['acts', 'attacks'],
    conditions: ['invisible' as const],
  };

  it('ends after an action, and only after the roll of an attack', async () => {
    const { combat, state, play } = await setUp(
      [fighter('ana'), fighter('bo')],
      { rolls: [2, 3] },
    );
    await play(state, async (ctx) => {
      const veiled = () =>
        hasCondition(ctx.value.combatants['ana'], 'invisible');
      combat.apply(ctx, 'ana', invisible);
      const made = await combat.attack(ctx, attack);
      expect(made).toMatchObject({
        value: { test: { advantage: ['invisible'] } },
      });
      expect(veiled()).toBe(false);
      combat.apply(ctx, 'ana', invisible);
      await combat.dash(ctx, 'ana', 'bonusAction');
      expect(veiled()).toBe(false);
      combat.apply(ctx, 'ana', invisible);
      await combat.dash(ctx, 'ana');
      // Refused: it did nothing.
      expect(veiled()).toBe(true);
    });
  });

  it('ends with a reaction, and once it is incapacitated or dead', async () => {
    const { combat, state, play } = await setUp(
      [fighter('ana'), fighter('bo')],
      {
        decide: scriptedDecisions([{ kind: 'reaction', answer: true }]),
      },
    );
    await play(state, async (ctx) => {
      const ids = (id: string) =>
        ctx.value.combatants[id].effects.map((effect) => effect.id);
      combat.apply(ctx, 'bo', invisible);
      expect(await combat.react(ctx, 'bo', 'parry', 'ana')).toBe(true);
      expect(ids('bo')).toEqual([]);
      for (const id of ['ana', 'bo']) {
        combat.apply(ctx, id, { id: 'wings', endsOn: ['incapacitated'] });
      }
      combat.apply(ctx, 'ana', { id: 'hold', conditions: ['stunned'] });
      expect(ids('ana')).toEqual(['hold']);
      combat.change(ctx, 'bo', (value) => takeDamage(value, 99));
      expect(ids('bo')).toEqual([]);
      expect(isIncapacitated(ctx.value.combatants['bo'])).toBe(false);
    });
  });
});

describe('what a creature does once it is hurt', () => {
  const thorns: Traits = {
    thorns: {
      definition: {
        onHurt: {
          apply: async (ctx, _effect, combat) => {
            const { damage } = ctx.value.pending;
            if (!damage?.attacker) return;
            await combat.damage(ctx, {
              target: damage.attacker,
              parts: [{ dice: '1', type: 'piercing' }],
            });
          },
        },
      },
    },
  };

  it('comes after the damage, unless it died or lost nothing', async () => {
    const { combat, state, play } = await setUp(
      [fighter('ana'), fighter('bo')],
      { traits: thorns },
    );
    const after = await play(state, async (ctx) => {
      combat.apply(ctx, 'bo', { id: 'thorns' });
      const hurt = (dice: string) =>
        combat.damage(ctx, {
          target: 'bo',
          attacker: 'ana',
          parts: [{ dice, type: 'cold' }],
        });
      await hurt('0');
      expect(ctx.value.combatants['ana'].hitPoints.current).toBe(20);
      await hurt('5');
      expect(ctx.value.combatants['ana'].hitPoints.current).toBe(19);
      await hurt('50');
      // The dead are left out of a blast too.
      const blast = await combat.blast(ctx, {
        targets: [{ id: 'bo' }],
        save: { ability: 'dexterity', difficulty: 10 },
        parts: [{ dice: '1', type: 'cold' }],
      });
      expect(blast).toMatchObject({ value: [] });
    });
    expect(after.combatants['ana'].hitPoints.current).toBe(19);
    combat.unregister('thorns');
    expect(combat.removeBySource('effect:thorns')).toBe(0);
  });
});

describe('what the map knows, or else the game', () => {
  it('is the distance and the shadows', async () => {
    const { combat, state } = await setUp([
      fighter('ana', { shaded: true }),
      fighter('bo'),
    ]);
    const known = () => [
      combat.distance(state, 'ana', 'bo'),
      combat.isShaded(state, 'ana'),
      combat.isShaded(state, 'bo'),
    ];
    expect(known()).toEqual([null, true, false]);
    combat.placement = {
      pushed: () => undefined,
      unseated: () => undefined,
      distance: () => 25,
      isShaded: (_, id) => id === 'bo',
    };
    expect(known()).toEqual([25, false, true]);
    expect(combat.distance(state, 'bo', 'bo')).toBe(0);
  });

  it('counts a bonus for armor only with one', () => {
    const effects = combatantOf(sheet, {
      traits: {
        constructor: { effect: () => ({ modifiers: { armored: 2 } }) },
      },
    }).effects;
    const armor: Armor = { id: 'mail', category: 'heavy', base: 16 };
    const wearing = (worn: Armor | null) =>
      currentArmorClass({
        creature: sheet,
        gear: createGear({ armor: worn }),
        effects,
      });
    expect([wearing(null), wearing(armor)]).toEqual([10, 18]);
  });
});

describe('damage on several creatures', () => {
  it('is rolled once, and halved by a save or avoided', async () => {
    const { combat, state, play } = await setUp(
      [fighter('ana'), fighter('bo'), fighter('cy')],
      { rolls: [5, 6, 9, 15, 4, 15] },
    );
    const save = { ability: 'dexterity', difficulty: 12 } as const;
    await play(state, async (ctx) => {
      const burst = await combat.blast(ctx, {
        attacker: 'ana',
        targets: [{ id: 'bo' }, { id: 'cy' }],
        save,
        parts: [{ dice: '2d6', type: 'fire' }],
      });
      expect(burst).toMatchObject({
        value: [
          { id: 'bo', damage: { attacker: 'ana', result: { total: 11 } } },
          { id: 'cy', damage: { halved: ['save'], result: { total: 5 } } },
        ],
      });
      const spray = await combat.blast(ctx, {
        targets: [{ id: 'cy' }],
        save,
        half: false,
        parts: [{ dice: { count: 1, faces: 4, modifier: 0 }, type: 'acid' }],
      });
      expect(spray).toMatchObject({
        value: [{ damage: null, save: { result: { success: true } } }],
      });
    });
  });

  it('may take the place of an attack', async () => {
    const { combat, state, play } = await setUp(
      [fighter('ana', { attacksPerAction: 2 }), fighter('bo')],
      { rolls: [2] },
    );
    await play(state, async (ctx) => {
      expect((await combat.spendAttack(ctx, 'ana')).status).toBe('success');
      expect(ctx.value.combatants['ana'].budget).toMatchObject({
        attacks: 1,
        followUp: 'attack',
      });
      expect((await combat.attack(ctx, attack)).status).toBe('success');
      expect(await combat.spendAttack(ctx, 'ana')).toMatchObject({
        reason: { code: 'combat.spent' },
      });
    });
  });
});

describe('what an effect does to damage', () => {
  const base = () =>
    createDamage(fighter('bo', { defenses: { resistances: ['fire'] } }), {
      parts: [
        { dice: '2d6', type: 'fire', rolls: [1, 5] },
        { dice: '1d6', type: 'cold', rolls: [2] },
      ],
    });

  it('raises the low dice, takes some off, ignores a resistance', () => {
    expect(resolveDamage(base()).total).toBe(3 + 2);
    expect(resolveDamage({ ...base(), minimum: 3 }).total).toBe(4 + 3);
    expect(resolveDamage({ ...base(), pierced: ['fire'] }).total).toBe(8);
    const less = (value: number) =>
      resolveDamage({ ...base(), reductions: [{ label: 'x', value }] }).total;
    // From the fire first, before its resistance.
    expect([less(2), less(7), less(99), less(-5)]).toEqual([4, 1, 0, 5]);
  });

  it('throws the dice several times for the best', async () => {
    const { combat } = await setUp([fighter('ana')], {
      rolls: [2, 3, 1, 6, 1, 1],
    });
    const damage = createDamage(fighter('bo'), {
      parts: [{ dice: '2d6', type: 'fire' }],
    });
    damage.parts[0].attempts = 3;
    const run = await combat.pipelines.damage.run(damage);
    expect(run).toMatchObject({
      value: { parts: [{ rolls: [1, 6] }], result: { total: 7 } },
    });
  });

  it('keeps a creature up, unless it was down or dies at once', () => {
    const survive = (hitPoints: number, amount: number) =>
      takeDamage(fighter('bo', { hitPoints, deathSaves: true }), amount, {
        survive: true,
      });
    expect(survive(10, 15)).toMatchObject({
      dead: false,
      effects: [],
      hitPoints: { current: 1 },
    });
    expect(survive(10, 3).hitPoints.current).toBe(7);
    expect(survive(10, 20).dead).toBe(true);
    const down = takeDamage(fighter('bo', { deathSaves: true }), 20);
    expect(takeDamage(down, 1, { survive: true })).toMatchObject({
      hitPoints: { current: 0 },
      deathSaves: { failures: 1 },
    });
  });
});

describe('swapInitiative', () => {
  const start = async (...combatants: Combatant[]) =>
    (await new Combat(loadedRoller([18, 12, 6])).begin(combatants)).state;

  it('brings the mount of a rider along', async () => {
    const riding = { mount: 'horse', controlled: true };
    const state = await start(
      fighter('ana'),
      fighter('bo', { riding }),
      fighter('horse', { size: 'large' }),
    );
    expect(swapInitiative(state, 'bo', 'ana').turn).toMatchObject({
      current: 'horse',
      order: [
        { id: 'horse', initiative: 18 },
        { id: 'bo', initiative: 18 },
        { id: 'ana', initiative: 12 },
      ],
    });
  });

  it('starts empty without anyone', async () => {
    expect((await start()).turn.current).toBeNull();
  });

  it('refuses an incapacitated creature, and a fight already started', async () => {
    const stunned = await start(fighter('ana'), fighter('bo'), {
      ...fighter('cy'),
      dead: true,
    });
    expect(() => swapInitiative(stunned, 'ana', 'cy')).toThrow('incapacitated');
    const { turn } = stunned;
    for (const later of [
      { ...turn, round: 2 },
      { ...turn, current: 'bo' },
    ]) {
      expect(() =>
        swapInitiative({ ...stunned, turn: later }, 'ana', 'bo'),
      ).toThrow('already started');
    }
  });
});
