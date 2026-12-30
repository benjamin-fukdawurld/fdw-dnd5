import type { Creature, Spellcasting } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  weaponReach,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
} from '@fdw-dnd5/combat';
import type { Decide } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import {
  Magic,
  readiedOf,
  spellSlots,
  spellSlotsOf,
  type CastRequest,
  type Casting,
} from '@fdw-dnd5/magic';
import { Pipeline, defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller, parseDice, randomRoller } from '@fdw-tgk/dice';
import * as fc from 'fast-check';
import { CLASSES } from './classes.js';
import { SPELLS, SPELL_NAMES, type SpellId } from './spells.js';
import { TRAITS, blinkSteps } from './traits.js';
import { WEAPONS } from './weapons.js';

/** The spells of the catalog, one by one, then in fights at random. */

const IDS = Object.keys(SPELLS) as SpellId[];
const everything: Spellcasting = {
  id: 'mystic',
  ability: 'wisdom',
  cantrips: IDS.filter((id) => SPELLS[id].level === 0),
  prepared: IDS.filter((id) => SPELLS[id].level > 0),
  focus: 'worn',
  level: 5,
};
const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
  id,
  abilities: {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    intelligence: 10,
    wisdom: 16,
    charisma: 10,
  },
  proficiencyBonus: 3,
  saves: [],
  skills: {},
  spellcasting: [everything],
  ...more,
});
const person = (id: string, input: Partial<CombatantInput> = {}) =>
  createCombatant({
    creature: creature(id),
    gear: createGear({ weapons: [WEAPONS.dagger] }),
    wielded: ['dagger'],
    hitPoints: 50,
    deathSaves: true,
    resources: spellSlots([{ progression: 'full', level: 7 }]),
    ...input,
  });

const { step } = defineOrders(['step']);
type Ctx = Context<CombatState>;

async function play(state: CombatState, fn: (ctx: Ctx) => Promise<void>) {
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({ source: 'test', order: step, middleware: fn });
  const run = await pipeline.run(state);
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value;
}

async function scene(rolls: number[], ...combatants: Combatant[]) {
  const reacts: string[] = [];
  const magic = new Magic(
    new Combat(loadedRoller(rolls), {
      traits: TRAITS,
      decide: (kind, question) =>
        (kind === 'choice'
          ? [(question as unknown as { options: string[] }).options[0]]
          : reacts.includes(question.source) || null) as never,
    }),
    SPELLS,
  );
  let { state } = await new Combat(() => 10).begin(combatants);
  return {
    magic,
    /** The spells to cast as reactions, when they are offered. */
    reacts,
    state: () => state,
    act: async (fn: (ctx: Ctx) => Promise<void>) => {
      state = await play(state, fn);
    },
    cast: async (spell: SpellId, request: CastRequest = {}) => {
      let casting!: Casting;
      state = await play(state, async (ctx) => {
        const run = await magic.cast(ctx, 'ana', spell, request);
        if (run.status === 'failure') throw new Error(run.reason.code);
        casting = run.value;
      });
      return casting;
    },
    turn: async () => {
      const run = await magic.combat.turn.run({ ...state, events: [] });
      if (run.status === 'failure') throw new Error(run.reason.code);
      state = run.value;
    },
  };
}
const bo = { id: 'bo', distance: 30 };

describe('the catalog of spells', () => {
  it('has a name in each language for each spell', () => {
    expect(Object.keys(SPELL_NAMES)).toEqual(IDS);
    for (const language of ['en', 'fr'] as const) {
      const names = IDS.map((id) => SPELL_NAMES[id][language]);
      expect(new Set(names).size).toBe(IDS.length);
    }
  });

  it.each(IDS)('%s is coherent', (id) => {
    const spell = SPELLS[id];
    expect(spell.id).toBe(id);
    for (const name of spell.classes) expect(CLASSES).toHaveProperty(name);
    for (const { dice } of spell.damage ?? []) parseDice(dice);
    // What lasts has an effect, and the other way round.
    const lasts = spell.effect !== undefined || spell.lasting !== undefined;
    expect(spell.duration !== undefined).toBe(lasts);
    if (spell.concentration) expect(spell.duration).toBeDefined();
    if (spell.definition) expect(spell.effect).toBeDefined();
  });
});

describe('the spells', () => {
  it('bless attacks and saves, not checks', async () => {
    const { cast, act, magic, state } = await scene(
      [3, 10, 12],
      person('ana'),
      person('bo'),
    );
    await cast('bless', { targets: ['ana', bo], materials: true });
    await act(async (ctx) => {
      const save = { ability: 'wisdom', difficulty: 10 } as const;
      expect(await magic.combat.save(ctx, 'bo', save)).toMatchObject({
        value: { result: { total: 13 + 0 + 3 } },
      });
      const run = await magic.combat.search(ctx, 'ana', {
        skill: 'perception',
        cost: 'reaction',
      });
      expect(run).toMatchObject({ value: { result: { total: 15 } } });
    });
    expect(concentrationOf(state().combatants['ana'])).toBeDefined();
  });

  it('cure wounds and healing word heal', async () => {
    const hurt = person('bo');
    hurt.hitPoints = { ...hurt.hitPoints, current: 0 };
    const { cast, turn, state } = await scene(
      [4, 3, 1, 2, 3, 4],
      person('ana'),
      hurt,
    );
    await cast('healing-word', { targets: [bo] });
    expect(state().combatants['bo'].hitPoints.current).toBe(10);
    await turn();
    await turn();
    await cast('cure-wounds', { targets: ['bo'], slot: 'spell-slot:2' });
    expect(state().combatants['bo'].hitPoints.current).toBe(23);
  });

  it('eldritch blast has two rays at level 5', async () => {
    const { cast } = await scene([15, 8, 2], person('ana'), person('bo'));
    const { outcomes } = await cast('eldritch-blast', { targets: [bo] });
    expect(outcomes.map(({ affected }) => affected)).toEqual([true, false]);
  });

  it('false life gives temporary hit points', async () => {
    const { cast, state } = await scene([1, 2], person('ana'), person('bo'));
    await cast('false-life', { slot: 'spell-slot:3' });
    expect(state().combatants['ana'].hitPoints.temporary).toBe(17);
  });

  it('guiding bolt helps the next attack on its target', async () => {
    const { cast, act, magic, state } = await scene(
      [15, 1, 2, 3, 4, 5, 6, 5, 6],
      person('ana'),
      person('bo'),
      person('cy'),
    );
    await cast('guiding-bolt', { targets: [bo] });
    expect(state().combatants['bo'].hitPoints.current).toBe(40);
    await act(async (ctx) => {
      for (const advantage of [['guiding-bolt'], []]) {
        const run = await magic.combat.attack(ctx, {
          attacker: 'cy',
          target: 'bo',
          weapon: 'dagger',
          distance: weaponReach(WEAPONS.dagger),
          cost: null,
        });
        expect(run).toMatchObject({ value: { test: { advantage } } });
      }
    });
  });

  it('invisibility ends when its bearer casts a spell', async () => {
    const { cast, turn, state } = await scene(
      [5, 6, 1],
      person('ana'),
      person('bo'),
    );
    await cast('invisibility', { targets: ['ana'] });
    await turn();
    await turn();
    expect(state().combatants['ana'].effects).toHaveLength(2);
    // Two dice at level 5.
    const { outcomes } = await cast('sacred-flame', {
      targets: [{ ...bo, cover: 'three-quarters' }],
    });
    expect(outcomes[0].damage?.result?.total).toBe(11);
    expect(state().combatants['ana'].effects).toEqual([]);
  });

  it('hold person paralyzes, and shield of faith protects', async () => {
    const { cast, turn, state } = await scene(
      [1, 1, 12],
      person('ana'),
      person('bo'),
    );
    await cast('hold-person', { targets: [bo] });
    expect(state().combatants['bo'].effects[0].conditions).toEqual([
      'paralyzed',
    ]);
    await turn();
    await turn();
    await cast('shield-of-faith', { targets: ['ana'] });
    expect(state().combatants['bo'].effects).toEqual([]);
    expect(state().combatants['ana'].effects.at(-1)?.modifiers).toEqual({
      armorClass: 2,
    });
  });

  it('shield stops a hit, and every magic missile', async () => {
    const { cast, turn, reacts, state } = await scene(
      [8, 1, 2, 3],
      person('ana'),
      person('bo'),
    );
    reacts.push('shield');
    // 8 + 6 against 10, then 15.
    const hit = await cast('fire-bolt', { targets: [bo] });
    expect(hit.outcomes[0].test?.difficulty).toBe(15);
    await turn();
    await turn();
    await turn();
    await turn();
    const { outcomes } = await cast('magic-missile', { targets: [bo] });
    expect(outcomes[0].damage?.result?.total).toBe(0);
    expect(state().combatants['bo'].effects.map(({ id }) => id)).toContain(
      'shield',
    );
  });

  it('counterspell stops a fireball, and spares its slot', async () => {
    const { cast, reacts, state } = await scene(
      [3],
      person('ana'),
      person('bo'),
    );
    reacts.push('counterspell');
    const fireball = await cast('fireball', { distance: 30, targets: [bo] });
    expect(fireball.counteredBy).toBe('bo');
    const left = (id: string) =>
      spellSlotsOf(state().combatants[id].resources)[2].left;
    expect([left('ana'), left('bo')]).toEqual([3, 2]);
  });

  it('hellish rebuke burns who hurts', async () => {
    const { cast, reacts, state } = await scene(
      [1, 1, 1, 5, 6, 12],
      person('ana'),
      person('bo'),
    );
    reacts.push('hellish-rebuke');
    await cast('magic-missile', { targets: [bo] });
    expect(state().combatants['bo'].hitPoints.current).toBe(44);
    // 12 against 14.
    expect(state().combatants['ana'].hitPoints.current).toBe(39);
  });

  it('dispel magic ends the spells of a creature', async () => {
    const { cast, act, magic, state } = await scene(
      [],
      person('ana'),
      person('bo'),
    );
    await act(async (ctx) => {
      const mark = { id: 'invisibility', source: 'cy', level: 2 };
      magic.combat.apply(ctx, 'bo', mark);
    });
    const { outcomes } = await cast('dispel-magic', { targets: [bo] });
    expect(outcomes[0].dispelled).toMatchObject([{ ended: true }]);
    expect(state().combatants['bo'].effects).toEqual([]);
  });

  it('let a goliath burn who their attack hits, and blink away', async () => {
    const goliath = person('ana', {
      effects: ['fires-burn', 'boon-of-dimensional-travel'].map((id) => ({
        id,
        source: 'ana',
        until: null,
        endsOn: [],
        save: null,
        potency: 0,
        conditions: [],
        modifiers: {},
        data: {},
      })),
      resources: { 'fires-burn': { current: 2, max: 2, recovers: [] } },
    });
    const { cast, act, magic } = await scene(
      [15, 3, 4, 9],
      goliath,
      person('bo'),
    );
    const { outcomes } = await cast('fire-bolt', { targets: [bo] });
    expect(outcomes[0].damage?.result?.total).toBe(16);
    await act(async (ctx) => {
      const run = await blinkSteps(magic.combat, ctx, 'ana');
      expect(run.status).toBe('success');
    });
  });
});

const action = fc.record({
  /** Cast at once, as a ritual over the turns, or held for later. */
  how: fc.constantFrom('cast', 'cast', 'cast', 'ritual', 'ready', 'release'),
  spell: fc.constantFrom(...IDS, 'strike' as const),
  others: fc.array(fc.nat({ max: 2 }), { minLength: 1, maxLength: 3 }),
  slot: fc.option(fc.integer({ min: 1, max: 4 })),
  distance: fc.constantFrom(5, 30, 90),
});

function check({ combatants, pending }: CombatState) {
  expect(Object.values(pending)).toEqual(Array(5).fill(null));
  for (const { effects, resources } of Object.values(combatants)) {
    for (const { left, max } of spellSlotsOf(resources)) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(max);
    }
    // What a creature concentrates on is what holds the effect.
    for (const { id, heldBy } of effects) {
      if (heldBy === undefined) continue;
      expect(concentrationOf(combatants[heldBy])?.data['on']).toBe(id);
    }
  }
  for (const [id, one] of Object.entries(combatants)) {
    const on = concentrationOf(one)?.data['on'];
    if (on === undefined) continue;
    expect(one.hitPoints.current).toBeGreaterThan(0);
    // Under way, or held for later: nothing yet.
    if (concentrationOf(one)?.data['onCreatures'] !== true) {
      expect(one.effects.filter(({ heldBy }) => heldBy === id)).toEqual([]);
      continue;
    }
    // An area, without a map, is up to the game.
    if (SPELLS[on as SpellId].lasting) continue;
    const held = Object.values(combatants).flatMap(({ effects }) =>
      effects.filter(({ heldBy }) => heldBy === id),
    );
    expect(held.length).toBeGreaterThan(0);
  }
}

it('a fight between casters, at random, follows the rules', async () => {
  const cast = new Set<string>();
  const refused = new Set<string>();
  const offered = new Set<string>();
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.array(action, { maxLength: 4 }), {
        minLength: 1,
        maxLength: 12,
      }),
      fc.array(fc.nat({ max: 999 }), { minLength: 5, maxLength: 60 }),
      async (turns, draws) => {
        let index = 0;
        const roller = randomRoller(() => draws[index++ % draws.length] / 1000);
        // Half of the time, when it may.
        const decide: Decide = (kind, { source }) => {
          if (kind !== 'reaction' || roller(2) === 1) return null;
          offered.add(source);
          return true as never;
        };
        const magic = new Magic(new Combat(roller, { decide }), SPELLS);
        const { combat } = magic;
        let left: (typeof turns)[number] = [];
        combat.turn.actions.use({
          source: 'game',
          order: step,
          middleware: async (ctx) => {
            for (const { how, spell, others, slot, distance } of left) {
              const before = ctx.value;
              const id = before.turn.current as string;
              const ids = Object.keys(before.combatants);
              const targets = [...new Set(others)].map((rank) => ({
                id: ids[rank % ids.length],
                distance,
              }));
              const held = readiedOf(before.combatants[targets[0].id]);
              const isSelf =
                held && SPELLS[held.spell as SpellId].range === 'self';
              const run =
                how === 'release'
                  ? await magic.release(ctx, targets[0].id, {
                      ...(!isSelf && { targets: [{ id, distance }] }),
                    })
                  : how === 'ready' && spell !== 'strike'
                    ? await magic.ready(ctx, id, spell, {
                        trigger: 'any',
                        materials: true,
                      })
                    : how === 'ritual'
                      ? await magic.cast(ctx, id, 'detect-magic', {
                          ritual: true,
                        })
                      : spell === 'strike'
                        ? await combat.attack(ctx, {
                            attacker: id,
                            target: targets[0].id,
                            weapon: 'dagger',
                            distance: 5,
                          })
                        : await magic.cast(ctx, id, spell, {
                            ...(SPELLS[spell].range !== 'self' && { targets }),
                            ...(slot && { slot: `spell-slot:${slot}` }),
                            materials: true,
                          });
              if (run.status === 'success') {
                cast.add(how === 'cast' ? spell : how);
                if (how === 'release' && run.value) cast.add('released');
                const { counteredBy } = (run.value ?? {}) as Partial<Casting>;
                if (counteredBy) cast.add('countered');
              } else {
                refused.add(run.reason.code);
                expect(ctx.value).toEqual(before);
              }
              check(ctx.value);
            }
            await ctx.next();
          },
        });
        let { state } = await combat.begin(
          ['ana', 'bo', 'cy'].map((id) => person(id, { hitPoints: 25 })),
        );
        for (left of turns) {
          if (state.turn.current === null) break;
          const run = await combat.turn.run(state);
          if (run.status === 'failure') throw new Error(run.reason.code);
          expect(replay(state, run.journal)).toEqual(run.value);
          // Saved, then loaded again.
          state = JSON.parse(JSON.stringify({ ...run.value, events: [] }));
          check(state);
        }
      },
    ),
    { numRuns: 300 },
  );
  expect([...cast].sort()).toEqual(
    [
      ...IDS,
      ...['strike', 'ritual', 'ready', 'release', 'released', 'countered'],
    ].sort(),
  );
  // Hellish rebuke, shield and counterspell.
  expect([...offered]).toEqual(
    expect.arrayContaining(
      IDS.filter((id) => SPELLS[id].trigger !== undefined),
    ),
  );
  expect(refused).toContain('combat.slot-used');
  expect(refused).toContain('combat.no-slot');
}, 60_000);
