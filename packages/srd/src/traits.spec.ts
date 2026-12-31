import type { Sheet } from '@fdw-dnd5/character';
import {
  Combat,
  afterFight,
  combatantOf,
  currentArmorClass,
  currentSpeed,
  endEffect,
  formOf,
  longRest,
  movementCost,
  movementLeft,
  staysAloft,
  swapInitiative,
  valueOf,
  type Attack,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type DamageRequest,
  type Result,
} from '@fdw-dnd5/combat';
import type { Ability } from '@fdw-dnd5/core';
import {
  createEffect,
  hasCondition,
  inspire,
  resourceLeft,
  scriptedDecisions,
  type ScriptedAnswer,
} from '@fdw-dnd5/effects';
import {
  Pipeline,
  defineOrders,
  replay,
  type IMiddlewareContext,
} from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { ARMORS } from './armors.js';
import { FEATS, FEAT_NAMES } from './feats.js';
import { SPECIES, TRAIT_NAMES } from './species.js';
import {
  TRAITS,
  adrenalineRush,
  blinkSteps,
  breathe,
  cloudsJaunt,
  growLarge,
  mergeWithShadows,
  senseStone,
  spreadWings,
} from './traits.js';
import { WEAPONS } from './weapons.js';

/** Each trait and each feat, in a fight with loaded dice. */

type Context = IMiddlewareContext<CombatState, CombatRefusal>;

const sheet = (id: string, more: Partial<Sheet> = {}): Sheet => ({
  id,
  abilities: {
    strength: 16,
    dexterity: 10,
    constitution: 14,
    intelligence: 10,
    wisdom: 10,
    charisma: 10,
  },
  proficiencyBonus: 2,
  saves: [],
  skills: {},
  classes: [{ name: 'fighter', hitDie: 10, level: 3 }],
  species: null,
  background: null,
  alignment: null,
  tools: [],
  languages: [],
  speed: 30,
  resistances: [],
  training: { armor: [], weapons: ['simple', 'martial'] },
  feats: [],
  features: [],
  raised: {},
  spellUses: {},
  items: {},
  money: 0,
  ...more,
});

const weapons = [
  WEAPONS.longsword,
  WEAPONS.greatsword,
  WEAPONS.shortsword,
  WEAPONS.dagger,
  WEAPONS.shortbow,
];

type Extra = NonNullable<Parameters<typeof combatantOf>[1]>;

const having = (
  id: string,
  names: string[],
  more: Partial<Sheet> = {},
  extra: Extra = {},
) => {
  const isFeat = (name: string) => Object.hasOwn(FEATS, name);
  return combatantOf(
    sheet(id, {
      feats: names.filter(isFeat),
      features: names.filter((name) => !isFeat(name)),
      ...more,
    }),
    {
      hitPoints: 40,
      gear: { weapons },
      wielded: ['longsword'],
      ammunition: { arrow: 9 },
      ...extra,
      traits: TRAITS,
    },
  );
};

const yes = (...options: string[]): ScriptedAnswer => ({
  kind: 'choice',
  answer: options,
});
const no: ScriptedAnswer = { kind: 'choice', answer: null };
const react: ScriptedAnswer = { kind: 'reaction', answer: true };

/** What went wrong, under the errors of the pipelines. */
async function reasonOf(run: Promise<unknown>): Promise<string> {
  let error = await run.then(
    () => new Error('Nothing went wrong'),
    (reason: Error) => reason,
  );
  while (error.cause instanceof Error) error = error.cause;
  return error.message;
}

const { step } = defineOrders(['step']);

/** A fight where ana plays first. The answers must all be used. */
async function scene(
  combatants: Combatant[],
  rolls: number[],
  answers: ScriptedAnswer[] = [],
) {
  const order = [20, 15, 10, 5];
  const { state } = await new Combat(loadedRoller(order)).begin(combatants);
  let asked = 0;
  const script = scriptedDecisions(answers);
  const combat = new Combat(loadedRoller(rolls), {
    traits: TRAITS,
    decide: (kind, question, signal) => {
      asked += 1;
      return script(kind, question, signal);
    },
  });
  let current = state;
  return {
    combat,
    get state() {
      return current;
    },
    set state(value) {
      current = value;
    },
    who: (id: string) => current.combatants[id],
    left: (id: string, name: string) =>
      resourceLeft(current.combatants[id].resources, name),
    done: () => expect(asked).toBe(answers.length),
    async play<T>(fn: (ctx: Context) => Promise<T>): Promise<T> {
      let value!: T;
      const pipeline = new Pipeline<CombatState, CombatRefusal>();
      pipeline.use({
        source: 'test',
        order: step,
        middleware: async (ctx) => {
          value = await fn(ctx);
        },
      });
      const result = await pipeline.run(current);
      if (result.status === 'failure') throw new Error(result.reason.code);
      expect(replay(current, result.journal)).toEqual(result.value);
      current = result.value;
      return value;
    },
    attack(request: Partial<AttackRequest> = {}): Promise<Attack> {
      return this.play(async (ctx) =>
        valueOf(
          ctx,
          await combat.attack(ctx, {
            attacker: 'ana',
            target: 'bo',
            weapon: 'longsword',
            distance: 5,
            cost: null,
            ...request,
          }),
        ),
      );
    },
    hurt(request: Omit<DamageRequest, 'target'> & { target?: string }) {
      return this.play(async (ctx) =>
        valueOf(ctx, await combat.damage(ctx, { target: 'ana', ...request })),
      );
    },
    /** The refusal of an action; it must have changed nothing. */
    async refused(fn: (ctx: Context) => Promise<Result<unknown>>) {
      const before = current;
      const run = await this.play(fn);
      expect(current).toEqual(before);
      return run.status === 'failure' ? run.reason.code : null;
    },
    async endTurn() {
      const result = await combat.turn.run({ ...current, events: [] });
      if (result.status === 'failure') throw new Error(result.reason.code);
      current = result.value;
    },
  };
}

const bo = () => having('bo', []);
const fire = (value: number) => ({
  parts: [
    {
      dice: '0',
      type: 'fire' as const,
      bonuses: [{ label: 'fire', value }],
    },
  ],
});

describe('the list of the traits', () => {
  it('only has traits and feats of the SRD', () => {
    const names = [...Object.keys(TRAIT_NAMES), ...Object.keys(FEAT_NAMES)];
    expect(Object.keys(TRAITS).filter((id) => !names.includes(id))).toEqual([]);
  });

  it('leaves out only what the sheet or a spell covers', () => {
    const done = Object.keys(TRAITS);
    const dragons = Object.keys(SPECIES.dragonborn.choices[0].options);
    expect(
      Object.keys(TRAIT_NAMES).filter(
        (id) => ![...done, ...dragons].includes(id),
      ),
    ).toEqual([
      ...['drow', 'high-elf', 'wood-elf'],
      ...['forest-gnome', 'rock-gnome'],
      ...['otherworldly-presence', 'abyssal', 'chthonic', 'infernal'],
    ]);
    expect(Object.keys(FEAT_NAMES).filter((id) => !done.includes(id))).toEqual([
      ...['magic-initiate', 'skilled', 'ability-score-improvement'],
      'boon-of-truesight',
    ]);
  });

  it('gives nothing without the traits, and lets the game replace a use', () => {
    const orc = sheet('orc', { features: ['adrenaline-rush', 'luck'] });
    expect(combatantOf(orc)).toMatchObject({ effects: [], resources: {} });
    const { effects, resources } = combatantOf(orc, {
      traits: TRAITS,
      effects: [createEffect({ id: 'bless' })],
      resources: { 'adrenaline-rush': { current: 0, max: 2, recovers: [] } },
    });
    expect(effects.map(({ id }) => id)).toEqual(['luck', 'bless']);
    expect(resources['adrenaline-rush'].current).toBe(0);
  });
});

describe('the traits that the map reads', () => {
  it('halflings: slip through, and hide behind anyone larger', () => {
    const { effects } = having('ana', [
      'halfling-nimbleness',
      'naturally-stealthy',
    ]);
    expect(effects.map(({ modifiers }) => modifiers)).toEqual([
      { nimble: true },
      { hidesBehind: true },
    ]);
  });
});

describe('the trait that the magic reads', () => {
  it('boon-of-spell-recall: may spare a slot up to level 4', () => {
    const { effects } = having('ana', ['boon-of-spell-recall']);
    expect(effects.map(({ modifiers }) => modifiers)).toEqual([
      { recallsSlots: 4 },
    ]);
  });
});

describe('the advantages of a species', () => {
  it.each([
    ['dwarven-resilience', 'constitution', 'poisoned'],
    ['fey-ancestry', 'wisdom', 'charmed'],
    ['brave', 'wisdom', 'frightened'],
  ] as const)(
    '%s: on the saves against a condition',
    async (trait, ability, condition) => {
      // Against another condition: one die. Against this one: two.
      const fight = await scene([having('ana', [trait]), bo()], [9, 3, 15]);
      const put = (name: 'stunned' | typeof condition) =>
        fight.play(async (ctx) => {
          fight.combat.apply(ctx, 'ana', {
            id: `bad:${name}`,
            conditions: [name],
            save: { ability, difficulty: 25, phase: 'end' },
          });
        });
      await put('stunned');
      await fight.endTurn();
      expect(hasCondition(fight.who('ana'), 'stunned')).toBe(true);
      const again = await scene([having('ana', [trait]), bo()], [3, 15]);
      await again.play(async (ctx) => {
        again.combat.apply(ctx, 'ana', {
          id: 'bad',
          conditions: [condition],
          save: { ability, difficulty: 12, phase: 'end' },
        });
      });
      await again.endTurn();
      expect(hasCondition(again.who('ana'), condition)).toBe(false);
    },
  );

  it('gnomish-cunning: on three abilities', async () => {
    const fight = await scene(
      [having('ana', ['gnomish-cunning']), bo()],
      [...[2, 14, 2, 14, 2, 14, 7]],
    );
    const abilities: Ability[] = ['intelligence', 'wisdom', 'charisma'];
    const targets = [{ id: 'ana' }];
    for (const [ability, dice] of [
      ...abilities.map((name) => [name, [2, 14]] as const),
      ['strength', [7]] as const,
    ]) {
      const [{ save, damage }] = await fight.play(async (ctx) =>
        valueOf(
          ctx,
          await fight.combat.blast(ctx, {
            targets,
            save: { ability, difficulty: 14 },
            half: false,
            parts: [{ dice: '0', type: 'psychic' }],
          }),
        ),
      );
      expect(save.rolls).toEqual(dice);
      expect(damage === null).toBe(dice.length === 2);
    }
  });

  it('powerful-build: to escape a grapple, and no other check', async () => {
    const fight = await scene(
      [having('ana', ['powerful-build']), bo()],
      [...[4, 16, 11]],
    );
    await fight.play(async (ctx) => {
      fight.combat.apply(ctx, 'ana', {
        id: 'held',
        source: 'bo',
        conditions: ['grappled'],
      });
      const escape = await fight.combat.escape(ctx, 'ana');
      expect(valueOf(ctx, escape).advantage).toEqual(['powerful-build']);
    });
    expect(hasCondition(fight.who('ana'), 'grappled')).toBe(false);
    await fight.endTurn();
    await fight.endTurn();
    const seen = await fight.play((ctx) =>
      fight.combat.search(ctx, 'ana', { skill: 'perception' }),
    );
    expect(seen).toMatchObject({ value: { rolls: [11] } });
  });

  it('luck: a 1 is rolled again once, before Heroic Inspiration', async () => {
    const ana = having('ana', ['luck'], {}, { resources: inspire({}) });
    const fight = await scene(
      [ana, bo()],
      [1, 12, 5],
      [
        { kind: 'reroll', answer: null },
        // The damage.
        { kind: 'reroll', answer: null },
      ],
    );
    const { test } = await fight.attack();
    expect(test?.rolls).toEqual([12]);
    fight.done();
    // With two dice, only one of them.
    const two = await scene([having('ana', ['luck']), bo()], [1, 1, 18, 5]);
    const second = await two.attack({ situation: { advantage: ['x'] } });
    expect(second.test).toMatchObject({
      rolls: [18, 1],
      result: { natural: 18 },
    });
    // No die, no luck.
    const none = await scene([having('ana', ['luck']), bo()], []);
    await none.attack({ situation: { automatic: 'failure' } });
  });
});

describe('the breath of a dragonborn', () => {
  const dragon = (more: Partial<Sheet> = {}, extra: Extra = {}) =>
    having('ana', ['breath-weapon', 'red-dragon'], more, extra);

  it('burns everyone with one roll, in place of an attack', async () => {
    const fight = await scene(
      [dragon({}, { attacksPerAction: 2 }), bo(), having('cy', [])],
      // The damage, then the saves: 8 + 2 + 2.
      [7, 3, 15, 10, 4],
    );
    const blast = await fight.play(async (ctx) =>
      valueOf(
        ctx,
        await breathe(fight.combat, ctx, 'ana', [
          { id: 'bo' },
          { id: 'cy', situation: { bonuses: [{ label: 'cover', value: 2 }] } },
        ]),
      ),
    );
    expect(blast.map(({ save }) => save.difficulty)).toEqual([12, 12]);
    expect(fight.who('bo').hitPoints.current).toBe(33);
    expect(fight.who('cy').hitPoints.current).toBe(37);
    expect(fight.left('ana', 'breath-weapon')).toBe(1);
    // The other attack is still there.
    expect(fight.who('ana').budget).toMatchObject({
      action: false,
      attacks: 1,
    });
    await fight.attack({ cost: 'action' });
    expect(
      await fight.refused((ctx) => breathe(fight.combat, ctx, 'ana', [])),
    ).toBe('combat.spent');
  });

  it.each([
    [4, '1d10'],
    [5, '2d10'],
    [11, '3d10'],
    [17, '4d10'],
  ])('at level %i: %s', (level, dice) => {
    const classes = [{ name: 'fighter', hitDie: 10 as const, level }];
    expect(dragon({ classes }).effects[0].data).toEqual({
      dice,
      type: 'fire',
      difficulty: 12,
    });
  });

  it('leaves the dead alone, and needs a use and an ancestry', async () => {
    const fight = await scene([dragon(), bo()], [5, 5]);
    await fight.hurt({ ...fire(200), target: 'bo' });
    const none = await fight.play((ctx) =>
      breathe(fight.combat, ctx, 'ana', [{ id: 'bo' }]),
    );
    expect(none).toMatchObject({ value: [] });
    expect(
      await fight.refused((ctx) => breathe(fight.combat, ctx, 'bo', [])),
    ).toBe('combat.no-resource');
    const lost = await scene([having('ana', ['breath-weapon']), bo()], []);
    expect(
      await reasonOf(lost.play((ctx) => breathe(lost.combat, ctx, 'ana', []))),
    ).toContain('no ancestry');
  });
});

describe('what a trait changes for 10 minutes', () => {
  it('draconic-flight: as fast as on foot, until incapacitated', async () => {
    const fight = await scene([having('ana', ['draconic-flight']), bo()], []);
    await fight.play((ctx) => spreadWings(fight.combat, ctx, 'ana'));
    const ana = fight.who('ana');
    expect(currentSpeed(ana, 'fly')).toBe(30);
    expect(staysAloft(ana)).toBe(true);
    expect(movementCost(fight.state, 'ana', 10, { movement: 'fly' })).toEqual({
      needed: 10,
      speed: 'fly',
    });
    expect(ana.effects[0].until).toEqual({
      id: 'ana',
      round: 101,
      phase: 'start',
    });
    expect(
      await fight.refused((ctx) => spreadWings(fight.combat, ctx, 'ana')),
    ).toBe('combat.no-resource');
    await fight.play(async (ctx) => {
      fight.combat.apply(ctx, 'ana', { id: 'hold', conditions: ['paralyzed'] });
    });
    expect(fight.who('ana').effects.map(({ id }) => id)).toEqual(['hold']);
  });

  it('stonecunning: feels through the stone', async () => {
    const fight = await scene([having('ana', ['stonecunning']), bo()], []);
    await fight.play((ctx) => senseStone(fight.combat, ctx, 'ana'));
    expect(formOf(fight.who('ana')).senses).toEqual({ tremorsense: 60 });
    expect(fight.left('ana', 'stonecunning')).toBe(1);
    // Counted in seconds again after the fight.
    const [ana] = afterFight(fight.state);
    expect(ana.effects[0].until).toEqual({ seconds: 600 });
  });

  it('large-form: larger, faster and stronger, until it stops', async () => {
    const fight = await scene([having('ana', ['large-form']), bo()], [3, 17]);
    await fight.play((ctx) => growLarge(fight.combat, ctx, 'ana'));
    expect(formOf(fight.who('ana')).size).toBe('large');
    expect(currentSpeed(fight.who('ana'))).toBe(40);
    const climb = await fight.play((ctx) =>
      fight.combat.study(ctx, 'ana', {
        skill: 'nature',
        ability: 'strength',
      }),
    );
    expect(climb).toMatchObject({ value: { rolls: [3, 17] } });
    await fight.play(async (ctx) => {
      fight.combat.change(ctx, 'ana', (value) =>
        endEffect(value, 'large-form'),
      );
    });
    expect(formOf(fight.who('ana')).size).toBeUndefined();
  });

  it('takes a bonus action, on its own turn', async () => {
    const all = ['clouds-jaunt', 'stonecunning', 'draconic-flight'];
    const fight = await scene([having('ana', all), having('bo', all)], []);
    await fight.play((ctx) => cloudsJaunt(fight.combat, ctx, 'ana'));
    expect(fight.left('ana', 'clouds-jaunt')).toBe(1);
    expect(fight.who('ana').budget.bonusAction).toBe(false);
    expect(
      await fight.refused((ctx) => senseStone(fight.combat, ctx, 'ana')),
    ).toBe('combat.spent');
    expect(
      await fight.refused((ctx) => cloudsJaunt(fight.combat, ctx, 'bo')),
    ).toBe('combat.not-its-turn');
  });
});

describe('the ancestries of a goliath', () => {
  it('fires-burn: burns who is hit, twice the dice on a critical hit', async () => {
    const ana = () => having('ana', ['fires-burn']);
    const fight = await scene([ana(), bo()], [15, 4, 9], [yes('bo')]);
    const { damage } = await fight.attack();
    expect(damage?.result).toEqual({
      types: [
        { type: 'slashing', rolled: 7, taken: 7 },
        { type: 'fire', rolled: 9, taken: 9 },
      ],
      total: 16,
    });
    expect(fight.left('ana', 'fires-burn')).toBe(1);
    const critical = await scene([ana(), bo()], [20, 4, 4, 9, 8], [yes('bo')]);
    await critical.attack();
    expect(critical.who('bo').hitPoints.current).toBe(40 - 11 - 17);
  });

  it('fires-burn: not on a miss, without damage, nor for a fall', async () => {
    const ana = having('ana', ['fires-burn']);
    const immune = having(
      'bo',
      [],
      {},
      {
        defenses: { immunities: ['slashing'] },
      },
    );
    const fight = await scene([ana, immune], [2, 15, 4]);
    await fight.attack();
    await fight.attack();
    await fight.hurt({ ...fire(3), target: 'bo', attacker: 'ana' });
    // Declined: nothing is spent.
    const asked = await scene([ana, bo()], [15, 4], [no]);
    await asked.attack();
    asked.done();
    expect(asked.left('ana', 'fires-burn')).toBe(2);
    // None left.
    const spent = await scene(
      [
        having(
          'ana',
          ['fires-burn'],
          {},
          {
            resources: { 'fires-burn': { current: 0, max: 2, recovers: [] } },
          },
        ),
        bo(),
      ],
      [15, 4],
    );
    await spent.attack();
  });

  it('frosts-chill: slows until its next turn', async () => {
    const fight = await scene(
      [having('ana', ['frosts-chill']), bo()],
      [15, 4, 5, 15, 4],
      [yes('bo'), no],
    );
    await fight.attack();
    expect(fight.who('bo').hitPoints.current).toBe(28);
    expect(currentSpeed(fight.who('bo'))).toBe(20);
    await fight.endTurn();
    expect(currentSpeed(fight.who('bo'))).toBe(20);
    await fight.endTurn();
    expect(fight.state.turn.current).toBe('ana');
    await fight.combat.turn.start.run(fight.state).then((run) => {
      if (run.status === 'success') fight.state = run.value;
    });
    expect(currentSpeed(fight.who('bo'))).toBe(30);
    await fight.attack();
    expect(currentSpeed(fight.who('bo'))).toBe(30);
  });

  it('hills-tumble: knocks down, but nothing too large or already down', async () => {
    const ana = having('ana', ['hills-tumble']);
    const huge = having('cy', [], { size: 'huge' });
    const fight = await scene(
      [ana, bo(), huge],
      [15, 1, 15, 1, 15, 15, 1, 15, 1],
      [no, yes('bo')],
    );
    await fight.attack();
    expect(hasCondition(fight.who('bo'), 'prone')).toBe(false);
    await fight.play(async (ctx) => {
      valueOf(
        ctx,
        await fight.combat.attack(ctx, {
          attacker: 'ana',
          target: 'bo',
          weapon: 'longsword',
          distance: 5,
          cost: null,
        }),
      );
    });
    expect(hasCondition(fight.who('bo'), 'prone')).toBe(true);
    await fight.attack();
    await fight.attack({ target: 'cy' });
    expect(hasCondition(fight.who('cy'), 'prone')).toBe(false);
    expect(fight.left('ana', 'hills-tumble')).toBe(1);
    fight.done();
  });

  it('stones-endurance: takes some of the damage off', async () => {
    const ana = having(
      'ana',
      ['stones-endurance'],
      {},
      {
        defenses: { resistances: ['fire'] },
      },
    );
    const fight = await scene([ana, bo()], [6], [react]);
    const { reductions, result } = await fight.hurt(fire(20));
    expect(reductions).toEqual([{ label: 'stones-endurance', value: 8 }]);
    // Before the resistance.
    expect(result?.total).toBe(6);
    expect(fight.who('ana').budget.reaction).toBe(false);
    await fight.hurt(fire(10));
    expect(fight.who('ana').hitPoints.current).toBe(29);
    fight.done();
  });

  it('stones-endurance: not asked for nothing', async () => {
    const fight = await scene(
      [having('ana', ['stones-endurance']), bo()],
      [],
      [{ kind: 'reaction', answer: null }],
    );
    await fight.hurt(fire(0));
    await fight.hurt(fire(4));
    expect(fight.who('ana').hitPoints.current).toBe(36);
    expect(fight.left('ana', 'stones-endurance')).toBe(2);
  });

  it('storms-thunder: answers who hurts it, within 60 feet', async () => {
    const ana = having('ana', ['storms-thunder']);
    const fight = await scene([ana, bo()], [15, 3, 8], [react]);
    await fight.attack({ attacker: 'bo', target: 'ana' });
    expect(fight.who('bo').hitPoints.current).toBe(32);
    expect(fight.left('ana', 'storms-thunder')).toBe(1);
    fight.done();
  });

  it('storms-thunder: not for a trap, itself, the dead or an archer far away', async () => {
    const ana = having('ana', ['storms-thunder']);
    const archer = having('bo', [], {}, { wielded: ['shortbow'] });
    const fight = await scene([ana, archer, having('cy', [])], [15, 3]);
    await fight.attack({
      attacker: 'bo',
      target: 'ana',
      weapon: 'shortbow',
      distance: 65,
    });
    await fight.hurt(fire(1));
    await fight.hurt({ ...fire(1), attacker: 'ana' });
    await fight.hurt({ ...fire(1), attacker: 'a ghost' });
    await fight.hurt({ ...fire(200), target: 'cy' });
    await fight.hurt({ ...fire(1), attacker: 'cy' });
    // Killed at once, it answers nothing.
    await fight.hurt({ ...fire(200), attacker: 'bo' });
    expect(fight.who('ana').dead).toBe(true);
    // Out of uses, or declined; what is no attack is close enough.
    const more = await scene(
      [
        ana,
        bo(),
        having(
          'cy',
          ['storms-thunder'],
          {},
          {
            resources: {
              'storms-thunder': { current: 0, max: 2, recovers: [] },
            },
          },
        ),
      ],
      [],
      [{ kind: 'reaction', answer: null }],
    );
    await more.hurt({ ...fire(1), attacker: 'bo' });
    await more.hurt({ ...fire(1), attacker: 'bo', target: 'cy' });
    more.done();
  });
});

describe('the traits of an orc', () => {
  it('adrenaline-rush: a Dash and temporary hit points', async () => {
    const fight = await scene([having('ana', ['adrenaline-rush']), bo()], []);
    await fight.play((ctx) => adrenalineRush(fight.combat, ctx, 'ana'));
    const ana = fight.who('ana');
    expect(ana.hitPoints.temporary).toBe(2);
    expect(movementLeft(ana)).toBe(60);
    expect(ana.budget).toMatchObject({ action: true, bonusAction: false });
    expect(
      await fight.refused((ctx) => adrenalineRush(fight.combat, ctx, 'ana')),
    ).toBe('combat.spent');
    // Back with a short rest.
    await fight.play(async (ctx) => {
      fight.combat.recover(ctx, 'ana', 'short-rest');
    });
    expect(fight.left('ana', 'adrenaline-rush')).toBe(2);
  });

  it('relentless-endurance: stands at 1 hit point, once', async () => {
    const orc = having('ana', ['relentless-endurance']);
    const fight = await scene([orc, bo()], [], [yes('ana')]);
    await fight.hurt(fire(39));
    await fight.hurt(fire(10));
    expect(fight.who('ana')).toMatchObject({
      hitPoints: { current: 1 },
      wielded: ['longsword'],
    });
    expect(fight.who('ana').effects.map(({ id }) => id)).toEqual([
      'relentless-endurance',
    ]);
    await fight.hurt(fire(10));
    expect(hasCondition(fight.who('ana'), 'unconscious')).toBe(true);
    await fight.hurt(fire(1));
    fight.done();
  });

  it('relentless-endurance: declined, or killed outright', async () => {
    const orc = having('ana', ['relentless-endurance']);
    const fight = await scene([orc, bo()], [], [no]);
    await fight.hurt(fire(40));
    expect(fight.who('ana').hitPoints.current).toBe(0);
    const other = await scene([orc, bo()], []);
    await other.hurt(fire(80));
    expect(other.who('ana').dead).toBe(true);
  });
});

describe('the origin and general feats', () => {
  it('alert: adds the proficiency bonus, then exchanges its place', async () => {
    const combat = new Combat(loadedRoller([10, 14, 11]), { traits: TRAITS });
    const { state, initiative } = await combat.begin([
      having('ana', ['alert']),
      bo(),
      having('cy', []),
    ]);
    const order = ({ turn }: CombatState) =>
      turn.order.map(({ id, initiative: count }) => `${id} ${count}`);
    expect(order(state)).toEqual(['bo 14', 'ana 12', 'cy 11']);
    expect(initiative[1].bonuses).toContainEqual({ label: 'alert', value: 2 });
    const swapped = swapInitiative(state, 'ana', 'bo');
    expect(order(swapped)).toEqual(['ana 14', 'bo 12', 'cy 11']);
    expect(swapped.turn.current).toBe('ana');
  });

  it('savage-attacker: the best of two rolls, once per turn', async () => {
    const fight = await scene(
      [having('ana', ['savage-attacker']), bo()],
      [15, 2, 7, 15, 3, 15, 5, 4],
      [yes('bo'), yes('bo')],
    );
    expect((await fight.attack()).damage?.parts[0].rolls).toEqual([7]);
    expect((await fight.attack()).damage?.parts[0].rolls).toEqual([3]);
    // On the turn of someone else, it is there again.
    await fight.endTurn();
    const run = await fight.combat.turn.start.run(fight.state);
    if (run.status === 'success') fight.state = run.value;
    expect(fight.left('ana', 'savage-attacker')).toBe(1);
    expect((await fight.attack()).damage?.parts[0].rolls).toEqual([5]);
    fight.done();
  });

  it('savage-attacker: with a weapon only', async () => {
    const fight = await scene([having('ana', ['savage-attacker']), bo()], [15]);
    await fight.attack({ weapon: 'unarmed-strike' });
    await fight.hurt({ ...fire(1), target: 'bo', attacker: 'ana' });
    const asked = await scene(
      [having('ana', ['savage-attacker']), bo()],
      [15, 2],
      [no],
    );
    await asked.attack();
    expect(asked.left('ana', 'savage-attacker')).toBe(1);
  });

  it('grappler: strikes and grabs, then holds on', async () => {
    const fight = await scene(
      [having('ana', ['grappler'], {}, { attacksPerAction: 3 }), bo()],
      // The attack, the save; then two attacks with advantage.
      [15, 4, 3, 16, 5, 17],
      [yes('bo')],
    );
    await fight.attack({ weapon: 'unarmed-strike', cost: 'action' });
    expect(hasCondition(fight.who('bo'), 'grappled')).toBe(true);
    expect(fight.who('bo').hitPoints.current).toBe(36);
    const next = await fight.attack({
      weapon: 'unarmed-strike',
      cost: 'action',
    });
    expect(next.test?.advantage).toEqual(['grappler']);
    // Of its own size: it drags it for free.
    expect(movementCost(fight.state, 'ana', 10, { dragging: 'bo' })).toEqual({
      needed: 10,
      speed: 'walk',
    });
    fight.done();
  });

  it('grappler: not when it cannot, and as the player wishes', async () => {
    const ana = (extra: Extra = {}) => having('ana', ['grappler'], {}, extra);
    const punch = { weapon: 'unarmed-strike', cost: 'action' } as const;
    // Missed, for free, no hand left, or too large.
    const fight = await scene([ana(), bo()], [2, 15]);
    await fight.attack(punch);
    await fight.attack({ ...punch, cost: null });
    const busy = await scene(
      [ana({ wielded: ['longsword', 'dagger'] }), bo()],
      [15],
    );
    await busy.attack(punch);
    const huge = having('bo', [], { size: 'huge' });
    const small = await scene([ana(), huge], [15]);
    await small.attack(punch);
    expect(
      movementCost(small.state, 'ana', 10, { dragging: 'bo' }).needed,
    ).toBe(20);
    const asked = await scene([ana(), bo()], [15], [no]);
    await asked.attack(punch);
    expect(hasCondition(asked.who('bo'), 'grappled')).toBe(false);
  });
});

describe('the fighting styles', () => {
  it('archery: with a ranged weapon only', async () => {
    const ana = having(
      'ana',
      ['archery'],
      {},
      {
        wielded: ['shortbow'],
      },
    );
    const fight = await scene([ana, bo()], [2, 2]);
    const { test } = await fight.attack({ weapon: 'shortbow', distance: 30 });
    expect(test?.bonuses).toContainEqual({ label: 'archery', value: 2 });
    const { test: fist } = await fight.attack({ weapon: 'unarmed-strike' });
    expect(fist?.bonuses.map(({ label }) => label)).not.toContain('archery');
  });

  it('defense: only in armor', () => {
    const ana = having('ana', ['defense']);
    expect(currentArmorClass(ana)).toBe(10);
    const armor = ARMORS['chain-mail'];
    expect(currentArmorClass({ ...ana, gear: { ...ana.gear, armor } })).toBe(
      17,
    );
  });

  it('great-weapon-fighting: a 1 or a 2 counts for 3, with two hands', async () => {
    const ana = (wielded: string[]) =>
      having('ana', ['great-weapon-fighting'], {}, { wielded });
    const fight = await scene([ana(['greatsword']), bo()], [15, 1, 5]);
    const { damage } = await fight.attack({ weapon: 'greatsword' });
    expect(damage).toMatchObject({
      parts: [{ rolls: [1, 5] }],
      result: { total: 3 + 5 + 3 },
    });
    const sword = await scene([ana(['longsword']), bo()], [15, 1, 15, 1]);
    const one = await sword.attack();
    expect(one.damage?.result?.total).toBe(4);
    const both = await sword.attack({ twoHands: true });
    expect(both.damage?.result?.total).toBe(6);
    const bow = await scene([ana(['shortbow']), bo()], [15, 1]);
    const shot = await bow.attack({ weapon: 'shortbow', distance: 30 });
    expect(shot.damage?.result?.total).toBe(1);
  });

  it('two-weapon-fighting: the ability counts for the second weapon', async () => {
    const ana = (names: string[], strength = 16) =>
      having(
        'ana',
        names,
        { abilities: { ...sheet('ana').abilities, strength } },
        { wielded: ['shortsword', 'dagger'] },
      );
    const total = async (fighter: Combatant) => {
      const fight = await scene([fighter, bo()], [19, 4, 19, 2]);
      await fight.attack({ weapon: 'shortsword', cost: 'action' });
      const { damage } = await fight.attack({
        weapon: 'dagger',
        extra: 'light',
        cost: undefined,
      });
      return damage?.result?.total;
    };
    expect(await total(ana([]))).toBe(2);
    expect(await total(ana(['two-weapon-fighting']))).toBe(5);
    expect(await total(ana(['two-weapon-fighting'], 10))).toBe(2);
  });
});

describe('the epic boons', () => {
  it('combat-prowess: hits instead of missing, once per round', async () => {
    const ana = having('ana', ['boon-of-combat-prowess']);
    const fight = await scene([ana, bo()], [1, 4, 2, 2], [yes('bo')]);
    const { test, damage } = await fight.attack();
    expect(test?.result).toMatchObject({ success: true, critical: false });
    expect(damage?.result?.total).toBe(7);
    expect((await fight.attack()).damage).toBeNull();
    fight.done();
    const declined = await scene([ana, bo()], [1], [no]);
    expect((await declined.attack()).damage).toBeNull();
  });

  it('dimensional-travel: only right after the Attack action', async () => {
    const ana = having(
      'ana',
      ['boon-of-dimensional-travel'],
      {},
      {
        attacksPerAction: 2,
      },
    );
    const fight = await scene([ana, bo()], [2]);
    const blink = (ctx: Context) => blinkSteps(fight.combat, ctx, 'ana');
    expect(await fight.refused(blink)).toBe('combat.no-follow-up');
    await fight.attack({ cost: 'action' });
    expect((await fight.play(blink)).status).toBe('success');
    expect(fight.who('ana').budget).toMatchObject({
      followUp: null,
      attacks: 0,
    });
    expect(await fight.refused(blink)).toBe('combat.no-follow-up');
    expect(
      await reasonOf(fight.play((ctx) => blinkSteps(fight.combat, ctx, 'bo'))),
    ).toContain('does not have');
  });

  it('fate: turns the test of anyone, if it can', async () => {
    const cy = having('cy', ['boon-of-fate']);
    // 10 + 5 against 10: a penalty of 6 makes it miss.
    const fight = await scene(
      [having('ana', []), bo(), cy],
      [10, 3, 3, 10, 1],
      [yes('penalty')],
    );
    const { test } = await fight.attack();
    expect(test).toMatchObject({
      result: { success: false, total: 9 },
    });
    expect(test?.bonuses).toContainEqual({ label: 'boon-of-fate', value: -6 });
    expect(fight.left('cy', 'boon-of-fate')).toBe(0);
    // Used up until it rolls initiative.
    expect((await fight.attack()).test?.result?.success).toBe(true);
    const [again] = afterFight(fight.state).filter(
      ({ creature }) => creature.id === 'cy',
    );
    const { state } = await new Combat(() => 10).begin([again, bo()]);
    expect(resourceLeft(state.combatants['cy'].resources, 'boon-of-fate')).toBe(
      1,
    );
  });

  it('fate: a bonus for a failure, its own included', async () => {
    const ana = having('ana', ['boon-of-fate']);
    const fight = await scene([ana, bo()], [3, 1, 1, 1], [yes('bonus')]);
    const { test } = await fight.attack();
    // 3 + 5 + 2 against 10.
    expect(test?.result?.success).toBe(true);
    // A 20 always hits, a 1 never does; one too far to change is not asked.
    const useless = await scene([ana, bo()], [20, 1, 1, 1, 19, 1]);
    await useless.attack();
    await useless.attack();
    await useless.attack();
    const declined = await scene([ana, bo()], [3], [no]);
    expect((await declined.attack()).test?.result?.success).toBe(false);
  });

  it('irresistible-offense: ignores a resistance, and hits hard on a 20', async () => {
    const ana = having('ana', ['boon-of-irresistible-offense'], {
      raised: { 'boon-of-irresistible-offense': ['strength'] },
    });
    const tough = having(
      'bo',
      [],
      {},
      {
        defenses: { resistances: ['slashing', 'fire'] },
      },
    );
    const fight = await scene([ana, tough], [15, 5, 20, 2, 2]);
    expect((await fight.attack()).damage?.result?.total).toBe(8);
    const { total } = (await fight.attack()).damage?.result ?? {};
    expect(total).toBe(2 + 2 + 3 + 16);
    const burnt = await fight.hurt({
      ...fire(4),
      target: 'bo',
      attacker: 'ana',
    });
    expect(burnt.result?.total).toBe(2);
    // The choice of the ability is still to make.
    const [{ data }] = having('ana', ['boon-of-irresistible-offense']).effects;
    expect(data).toEqual({ amount: 0 });
  });

  it('night-spirit: resists in the shadows, and merges with them', async () => {
    const ana = (shaded: boolean) =>
      having('ana', ['boon-of-the-night-spirit'], {}, { shaded });
    const lit = await scene([ana(false), bo()], []);
    expect((await lit.hurt(fire(10))).result?.total).toBe(10);
    expect(
      await lit.refused((ctx) => mergeWithShadows(lit.combat, ctx, 'ana')),
    ).toBe('combat.lit');

    const dark = await scene([ana(true), bo()], [5, 12, 4]);
    expect((await dark.hurt(fire(10))).result?.total).toBe(5);
    const [part] = fire(10).parts;
    const radiant = { parts: [{ ...part, type: 'radiant' as const }] };
    expect((await dark.hurt(radiant)).result?.total).toBe(10);
    await dark.play((ctx) => mergeWithShadows(dark.combat, ctx, 'ana'));
    expect(hasCondition(dark.who('ana'), 'invisible')).toBe(true);
    // The attack still has its advantage, then it is over.
    const { test } = await dark.attack({ cost: 'action' });
    expect(test?.advantage).toEqual(['invisible']);
    expect(hasCondition(dark.who('ana'), 'invisible')).toBe(false);
  });

  it('night-spirit: any other action ends it too', async () => {
    const ana = having(
      'ana',
      ['boon-of-the-night-spirit'],
      {},
      {
        shaded: true,
      },
    );
    const fight = await scene([ana, bo()], []);
    await fight.play((ctx) => mergeWithShadows(fight.combat, ctx, 'ana'));
    await fight.play((ctx) => fight.combat.move(ctx, 'ana', 5));
    expect(hasCondition(fight.who('ana'), 'invisible')).toBe(true);
    await fight.play((ctx) => fight.combat.dash(ctx, 'ana'));
    expect(hasCondition(fight.who('ana'), 'invisible')).toBe(false);
  });
});

describe('the rests', () => {
  const rested = async (
    combatants: Combatant[],
    answers: ScriptedAnswer[] = [],
  ) => {
    const combat = new Combat(loadedRoller([]), {
      traits: TRAITS,
      decide: scriptedDecisions(answers),
    });
    const run = await combat.outside(combatants, (ctx) =>
      longRest(combat, ctx, 'ana'),
    );
    if (run.status === 'failure') throw new Error(run.reason.code);
    const inspired = run.value.combatants
      .filter(({ resources }) => resourceLeft(resources, 'heroic-inspiration'))
      .map(({ creature }) => creature.id);
    return { inspired, rest: run.value.value };
  };
  const already = (combatant: Combatant): Combatant => ({
    ...combatant,
    resources: inspire(combatant.resources),
  });
  const human = having('ana', ['resourceful']);

  it('trance: is over after 4 hours', async () => {
    const { rest } = await rested([having('ana', ['trance'])]);
    expect(rest).toMatchObject({ value: { hours: 4, finished: true } });
  });

  it('resourceful: inspires, itself or someone who lacks it', async () => {
    const friend = having('bo', []);
    expect((await rested([human, friend])).inspired).toEqual(['ana']);
    const give = { kind: 'choice' as const, answer: ['bo'] };
    expect((await rested([already(human), friend], [give])).inspired).toEqual([
      'ana',
      'bo',
    ]);
    const keep = { kind: 'choice' as const, answer: null };
    expect((await rested([already(human), friend], [keep])).inspired).toEqual([
      'ana',
    ]);
    // Nobody lacks it: nothing is asked.
    await rested([already(human), already(friend)]);
  });
});
