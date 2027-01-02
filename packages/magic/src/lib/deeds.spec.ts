import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  exhaust,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type CombatantInput,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import { hasCondition, type EffectInput } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import {
  Magic,
  spellSlots,
  type AgainRequest,
  type CastRequest,
  type ProduceRequest,
  type Spell,
  type Spells,
} from '../index.js';

/**
 * What a spell may do besides hurting and healing, what is done with it later,
 * and what follows a hit. The spells here only serve the tests.
 */

const base = {
  school: 'evocation',
  classes: ['wizard'],
  range: 60,
  components: {},
  level: 1,
} as const;
const MINUTE = { amount: 1, unit: 'minute' } as const;
const lasting = { ...base, concentration: true, duration: MINUTE };
const cold = (dice: string, more?: string) => [
  { dice, more, type: 'cold' as const },
];
const strike = {
  ...base,
  time: 'bonusAction',
  range: 'self',
  trigger: { on: 'strike' },
} as const;

/** What the veils of `wards` have seen. */
const hurtVeils: string[] = [];

const SPELLS: Spells = Object.fromEntries(
  Object.entries<Omit<Spell, 'id'>>({
    // What is chosen, and what changes with the level.
    prism: {
      ...base,
      attack: 'ranged',
      options: {
        red: { damage: [{ dice: '4', type: 'fire' }] },
        blue: { damage: cold('4') },
      },
      from: { 2: { range: 120 }, 3: { range: 240 } },
    },
    glow: {
      ...base,
      level: 0,
      range: 5,
      healing: { dice: '1' },
      from: { 5: { range: 30 } },
    },
    // Attacks.
    arrow: { ...base, attack: 'ranged', splash: true, damage: cold('8') },
    orb: { ...base, attack: 'ranged', chain: 30, damage: cold('2d8') },
    burst: {
      ...base,
      attack: 'ranged',
      damage: [{ dice: '1d8', type: 'cold', bursts: true }],
    },
    siphon: { ...base, attack: 'melee', drains: true, damage: cold('6') },
    lance: {
      ...base,
      attack: 'ranged',
      damage: [{ dice: '2', type: 'cold', ability: true }],
    },
    guide: {
      ...base,
      level: 0,
      range: 'self',
      weapons: 'any',
      weapon: {},
      options: { plain: {}, icy: { weapon: { type: 'cold' } } },
      damage: cold('0', '1d6'),
    },
    // What comes over the targets.
    shove: {
      ...base,
      save: { ability: 'strength' },
      ...{ prone: true, push: 10, disarms: true, distracts: true },
    },
    rush: { ...base, range: 'self', hurries: true },
    raise: { ...base, revives: 3 },
    steady: { ...base, stabilizes: true },
    cleanse: { ...base, cures: ['poisoned', 'blinded'], lifts: true },
    curse: {
      ...base,
      save: { ability: 'wisdom' },
      duration: 'dispelled',
      effect: { data: { curse: true } },
    },
    weaken: {
      ...lasting,
      save: { ability: 'constitution' },
      effect: { modifiers: { armorClass: -2 } },
      resisted: { modifiers: { armorClass: -1 } },
    },
    golem: {
      ...base,
      save: {
        ability: 'wisdom',
        mode: ({ creature }) =>
          creature.type === 'construct' ? 'disadvantage' : null,
      },
      immune: ({ creature }) => creature.type === 'undead',
      damage: cold('5'),
    },
    knife: {
      ...base,
      attack: 'ranged',
      damage: cold('1'),
      then: {
        around: 5,
        save: { ability: 'dexterity' },
        damage: cold('3', '1'),
      },
    },
    brand: {
      ...lasting,
      damage: cold('1'),
      then: {
        save: { ability: 'wisdom' },
        effect: { lasts: { turn: 'start' } },
      },
    },
    grow: {
      ...lasting,
      save: { ability: 'constitution' },
      effect: { modifiers: { grows: 1 } },
    },
    thing: { ...base, targets: { object: true } },
    crowd: {
      ...base,
      area: { shape: 'cube', size: 40, chosen: 2 },
      save: { ability: 'wisdom' },
    },
    daze: {
      ...base,
      duration: { turn: 'end', of: 'target' },
      effect: { conditions: ['incapacitated'] },
    },
    choke: {
      ...base,
      effect: { conditions: ['poisoned'], lasts: { turn: 'this' } },
    },
    // What stays, and is used again.
    storm: {
      ...lasting,
      save: { ability: 'dexterity' },
      damage: cold('4'),
      again: { cost: 'action' },
    },
    blade: {
      ...lasting,
      range: 'self',
      effect: {},
      again: {
        cost: 'bonusAction',
        range: 'touch',
        effect: undefined,
        attack: 'melee',
        damage: cold('3'),
      },
    },
    breath: {
      ...lasting,
      range: 'touch',
      effect: {},
      options: { ice: {}, fire: {} },
      again: {
        cost: 'action',
        by: 'bearer',
        range: 30,
        effect: undefined,
        save: { ability: 'dexterity' },
        options: {
          ice: { damage: cold('2') },
          fire: { damage: [{ dice: '7', type: 'fire' }] },
        },
      },
    },
    phantasm: {
      ...lasting,
      save: { ability: 'intelligence' },
      effect: {},
      undone: { skill: 'investigation', by: 'bearer' },
      again: {
        ...{ cost: null, same: true, save: undefined, effect: undefined },
        damage: cold('2'),
      },
    },
    ember: {
      ...base,
      range: 'self',
      duration: MINUTE,
      effect: {},
      again: {
        ...{ cost: null, by: 'bearer', range: 30, effect: undefined },
        damage: cold('1'),
      },
    },
    mark: {
      ...lasting,
      effect: {},
      again: { cost: 'bonusAction', moves: true },
    },
    shape: {
      ...lasting,
      range: 'self',
      options: {
        fish: { effect: { modifiers: { speeds: { swim: 'walk' } } } },
        bird: { effect: { modifiers: { speeds: { fly: 60 } } } },
      },
      again: { cost: 'action' },
    },
    snare: {
      ...lasting,
      save: { ability: 'strength' },
      effect: { conditions: ['restrained'] },
      undone: { skill: 'athletics', by: 'anyone' },
    },
    trance: {
      ...base,
      duration: MINUTE,
      effect: { conditions: ['incapacitated'] },
      undone: { by: 'anyone' },
    },
    keen: {
      ...base,
      once: true,
      weapons: ['sword'],
      duration: MINUTE,
      effect: {},
    },
    // What follows a hit, or a fall.
    smite: {
      ...strike,
      trigger: { on: 'strike', melee: true },
      damage: [
        { dice: '2', more: '1', type: 'radiant' },
        { dice: '5', type: 'radiant', types: ['fiend'] },
      ],
    },
    thorns: {
      ...strike,
      duration: MINUTE,
      save: { ability: 'strength' },
      effect: { conditions: ['restrained'] },
    },
    feather: {
      ...base,
      time: 'reaction',
      trigger: { on: 'fall' },
      duration: MINUTE,
      effect: { modifiers: { floats: true } },
    },
    gesture: { ...base, components: { somatic: true }, healing: { dice: '1' } },
    // Those that end, weaken or kill for good.
    refresh: { ...base, ends: ['curse'], refreshes: 1 },
    dust: {
      ...base,
      save: { ability: 'dexterity' },
      ...{ damage: cold('40'), slays: true },
    },
    wilt: {
      ...base,
      save: { ability: 'constitution', half: true },
      ...{ damage: cold('10'), withers: true },
    },
    gust: { ...base, push: { feet: 5, ability: 5 } },
    feast: { ...base, duration: MINUTE, effect: {}, bolsters: { dice: '7' } },
    fury: {
      ...lasting,
      endures: true,
      damage: cold('1'),
      onCaster: { modifiers: { armorClass: 2 } },
    },
    stun: {
      ...base,
      save: { ability: 'constitution', difficulty: 5 },
      effect: { conditions: ['stunned'], lasts: { turn: 'end' } },
      resisted: {
        modifiers: { armorClass: -1 },
        lasts: { amount: 1, unit: 'hour' },
      },
    },
    verdict: {
      ...base,
      save: {
        ability: 'wisdom',
        mode: ({ creature }) =>
          creature.type === 'undead' ? 'failure' : 'success',
      },
      damage: cold('5'),
    },
    leap: { ...base, targets: { count: 3, within: 30 }, damage: cold('2') },
    grip: {
      ...lasting,
      save: { ability: 'strength' },
      effect: { conditions: ['restrained'] },
      again: { cost: 'action', switches: true },
    },
    fuse: {
      ...lasting,
      range: 'self',
      effect: {},
      again: {
        ...{ cost: 'action', last: true, range: 60, effect: undefined },
        damage: cold('6'),
      },
    },
    gaze: {
      ...lasting,
      range: 'self',
      effect: {},
      again: {
        ...{ cost: 'action', range: 60 },
        duration: { turn: 'end', of: 'target' },
        effect: { conditions: ['frightened'] },
      },
    },
    maze: {
      ...lasting,
      effect: { conditions: ['restrained'] },
      options: { thick: {}, thin: {} },
      undone: { save: 'strength', by: 'anyone', option: 'thin' },
    },
    seal: { ...base, duration: MINUTE, effect: {}, undispellable: true },
    ward: { ...base, duration: MINUTE, effect: {} },
    unravel: { ...base, level: 3, dispels: true },
    // What the mightiest ones do.
    mend: { ...base, restores: 30, targets: { count: 3 } },
    restore: { ...base, revives: 'all' },
    doom: {
      ...base,
      save: { ability: 'constitution' },
      damage: cold('1'),
      kills: true,
    },
    order: {
      ...base,
      facing: ({ creature: { id }, effects }, { level }, roller) => {
        if (effects.length > 0) return { damage: cold(`${level}`) };
        return id === 'cy' ? null : { damage: cold(`${roller(8)}`) };
      },
      immune: ({ creature }) => creature.type === 'undead',
      targets: { count: 3 },
    },
    boon: {
      ...base,
      save: { ability: 'wisdom' },
      targets: { count: 3 },
      damage: cold('5'),
      favors: { raises: true, healing: { dice: '3' } },
    },
    wards: {
      ...base,
      targets: { count: 3 },
      duration: MINUTE,
      effect: { as: 'wards:veil' },
      definitions: {
        'wards:veil': {
          onHurt: {
            apply: (ctx) => {
              hurtVeils.push(ctx.value.pending.damage?.target as string);
            },
          },
        },
      },
    },
    vow: { ...base, duration: MINUTE, effect: {}, undispellable: 4 },
    pact: { ...base, duration: MINUTE, effect: {}, undispellable: 3 },
    bond: {
      ...base,
      duration: MINUTE,
      save: { ability: 'wisdom' },
      effect: {},
      undone: {
        ...{ skill: 'athletics', by: 'bearer' },
        ...{ cost: null, difficulty: 20 },
      },
    },
    still: {
      ...base,
      range: 'self',
      duration: MINUTE,
      effect: { endsOn: ['affects'] },
      from: { 2: { range: 'touch', targets: { count: 2 } } },
    },
  }).map(([id, spell]) => [id, { id, ...spell }]),
);
const IDS = Object.keys(SPELLS);

const sword: Weapon = {
  id: 'sword',
  category: 'martial',
  damage: '1d8',
  type: 'slashing',
  properties: [],
  mastery: 'sap',
} as never;
const bow: Weapon = {
  ...sword,
  id: 'bow',
  ranged: true,
  range: { normal: 80, long: 320 },
} as never;

type Ctx = Context<CombatState>;
type Input = Partial<CombatantInput> & { is?: Partial<Creature> };
const { step } = defineOrders(['step']);

const person = (id: string, { is, ...input }: Input = {}) =>
  createCombatant({
    creature: {
      id,
      abilities: {
        strength: 10,
        dexterity: 10,
        constitution: 10,
        intelligence: 16,
        wisdom: 10,
        charisma: 10,
      },
      proficiencyBonus: 2,
      saves: [],
      skills: {},
      spellcasting: [
        {
          id: 'wizard',
          ability: 'intelligence',
          cantrips: IDS.filter((one) => SPELLS[one].level === 0),
          prepared: IDS.filter((one) => SPELLS[one].level > 0),
          level: 5,
        },
      ],
      ...is,
    },
    gear: createGear({ weapons: [sword, bow] }),
    wielded: ['sword', 'bow'],
    hitPoints: 40,
    deathSaves: true,
    resources: spellSlots([{ progression: 'full', level: 5 }]),
    ...input,
  });

/** Ana, bo and cy, in that order. The other dice give 10, or their highest. */
async function world(inputs: Record<string, Input> = {}) {
  const dice: number[] = [];
  const answers: Record<string, string> = {};
  const asked: string[] = [];
  const magic = new Magic(
    new Combat((faces) => dice.shift() ?? Math.min(faces, 10), {
      decide: (kind, { source }) => {
        asked.push(source);
        const answer = answers[source];
        if (answer === undefined) return null;
        return (kind === 'choice' ? [answer] : true) as never;
      },
    }),
    SPELLS,
  );
  const { combat } = magic;
  let { state } = await new Combat(() => 10).begin(
    ['ana', 'bo', 'cy'].map((id) => person(id, inputs[id])),
  );
  async function run<T>(
    fn: (ctx: Ctx) => Promise<Result<T>>,
    ...rolls: number[]
  ) {
    dice.splice(0, dice.length, ...rolls);
    let result!: Result<T>;
    const pipeline = new Pipeline<CombatState, CombatRefusal>();
    pipeline.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        result = await fn(ctx);
      },
    });
    const done = await pipeline.run(state).catch((reason: Error) => {
      // What the pipelines wrap.
      let error = reason;
      while (error.cause instanceof Error) error = error.cause;
      throw error;
    });
    if (result.status === 'failure') throw new Error(result.reason.code);
    if (done.status === 'failure') throw new Error(done.reason.code);
    state = done.value;
    expect(dice).toEqual([]);
    return result.value;
  }
  const me = () => state.turn.current as string;
  return {
    combat,
    magic,
    answers,
    asked,
    run,
    of: (id: string) => state.combatants[id],
    hp: (id: string) => state.combatants[id].hitPoints.current,
    has: (id: string, spell: string) =>
      state.combatants[id].effects.some((one) => one.id === spell),
    cast: (spell: string, request: CastRequest = {}, ...rolls: number[]) =>
      run((ctx) => magic.cast(ctx, me(), spell, request), ...rolls),
    again: (spell: string, request?: AgainRequest, ...rolls: number[]) =>
      run((ctx) => magic.again(ctx, me(), spell, request), ...rolls),
    undo: (spell: string, target?: string, ...rolls: number[]) =>
      run(
        (ctx) => magic.undo(ctx, me(), spell, target ? { target } : undefined),
        ...rolls,
      ),
    attack: (
      attacker: string,
      target: string,
      rolls: number[],
      more: Partial<AttackRequest> = {},
    ) =>
      run(
        (ctx) =>
          combat.attack(ctx, {
            ...{ attacker, target, weapon: 'sword', distance: 5, cost: null },
            ...more,
          }),
        ...rolls,
      ),
    apply: (id: string, effect: EffectInput) =>
      run((ctx) => {
        combat.apply(ctx, id, effect);
        return combat.heal(ctx, { target: id, dice: '1' });
      }),
    hurt: (target: string, amount: number) =>
      run((ctx) =>
        combat.damage(ctx, {
          target,
          parts: [{ dice: `${amount}`, type: 'force' }],
        }),
      ),
    /** Plays the turns up to that of someone, which has not started yet. */
    to: async (id: string) => {
      do {
        const next = await combat.turn.run({ ...state, events: [] });
        if (next.status === 'failure') throw new Error(next.reason.code);
        state = next.value;
      } while (me() !== id);
    },
  };
}
const bo = { targets: ['bo'] };
const far = (id: string, distance = 30) => ({ targets: [{ id, distance }] });

describe('a catalog that makes no sense', () => {
  const build = (spell: Partial<Spell>) => () =>
    new Magic(new Combat(() => 1), {
      odd: { id: 'odd', ...base, ...spell },
    });

  it.each<[string, Partial<Spell>]>([
    ['is no bonusAction', { trigger: { on: 'strike' } }],
    ['is no reaction', { trigger: { on: 'fall' }, time: 'bonusAction' }],
    ['no area to last', { options: { a: { lasting: {} } } }],
    ['Invalid targets', { from: { 2: { targets: { count: 0 } } } }],
    ['Invalid targets', { again: { cost: null, targets: { count: 0 } } }],
    [
      'Invalid targets',
      { again: { cost: null, options: { a: { targets: { count: 0.5 } } } } },
    ],
    ['Invalid targets', { then: { targets: { count: -1 } } }],
    [
      'several areas to last',
      { area: { shape: 'sphere', size: 5, count: 2 }, lasting: {} },
    ],
  ])('%s', (message, spell) => {
    expect(build(spell)).toThrow(message);
  });
});

describe('what the caster chooses', () => {
  it('an option, the first one by default', async () => {
    const { cast, to } = await world();
    const type = async (option?: string) => {
      const { outcomes } = await cast('prism', { ...far('bo'), option }, 15);
      return outcomes[0].damage?.result?.types[0].type;
    };
    expect(await type()).toBe('fire');
    await to('ana');
    expect(await type('blue')).toBe('cold');
    await to('ana');
    await expect(type('green')).rejects.toThrow('no option "green"');
    await expect(cast('arrow', { ...bo, option: 'any' })).rejects.toThrow(
      'no option',
    );
  });

  it('a slot, which may change what the spell does', async () => {
    const { cast } = await world();
    const at = (level: number, distance: number) =>
      cast('prism', { ...far('bo', distance), slot: `spell-slot:${level}` }, 5);
    await expect(at(1, 65)).rejects.toThrow('out-of-range');
    await expect(at(2, 125)).rejects.toThrow('out-of-range');
    await at(3, 200);
  });

  it('a cantrip changes with the level of who casts it', async () => {
    const { cast, magic, of, run } = await world();
    await cast('glow', far('bo'));
    const plan = await run(async (ctx) => {
      const { left, ...rest } = magic.plan(ctx, 'ana', 'glow');
      expect(left).toBe(0);
      return { status: 'success', value: rest } as never;
    });
    expect(plan).toMatchObject({ level: 0 });
    expect(of('ana').budget.action).toBe(false);
  });

  it('a weapon', async () => {
    const { cast, of } = await world();
    await expect(cast('guide', bo)).rejects.toThrow('needs a weapon');
    const { outcomes } = await cast(
      'guide',
      { ...bo, weapon: 'sword', option: 'icy' },
      12,
      4,
      6,
    );
    expect(outcomes[0]).toMatchObject({
      affected: true,
      test: { ability: 'intelligence' },
      damage: { result: { types: [{ type: 'cold', taken: 13 }] } },
    });
    expect(of('ana').budget.action).toBe(false);
  });

  it('only one of the weapons it is for, in hand', async () => {
    const { cast } = await world({ bo: { wielded: [] } });
    await expect(cast('keen', { ...bo, weapon: 'bow' })).rejects.toThrow(
      'not-wielded',
    );
    await cast('keen', { ...bo, weapon: 'sword' });
    const other = await world({ ana: { wielded: [] } });
    const sheathed = other.cast('keen', { ...bo, weapon: 'sword' });
    await expect(sheathed).rejects.toThrow('not-wielded');
  });

  it('ends the one before when there is only one', async () => {
    const { cast, has, to } = await world();
    await cast('keen', { ...bo, weapon: 'sword' });
    await to('ana');
    await cast('keen', { targets: ['cy'], weapon: 'sword' });
    expect([has('bo', 'keen'), has('cy', 'keen')]).toEqual([false, true]);
  });
});

describe('the attacks of a spell', () => {
  it('splashes when it misses', async () => {
    const { cast, hp } = await world();
    const { outcomes } = await cast('arrow', far('bo'), 2);
    expect([outcomes[0].affected, hp('bo')]).toEqual([false, 36]);
  });

  it('leaps from one to another, once for each level', async () => {
    const { cast, hp, to, combat } = await world();
    const targets = ['bo', 'cy'].map((id) => ({ id, distance: 60 }));
    await cast('orb', { targets }, 15, 4, 4, 15, 1, 2);
    expect([hp('bo'), hp('cy')]).toEqual([32, 37]);
    await to('ana');
    await cast('orb', { targets }, 15, 4, 5);
    expect(hp('cy')).toBe(37);
    await to('ana');
    // Too far from each other.
    combat.placement = { distance: () => 35 } as never;
    await cast('orb', { targets }, 15, 4, 4);
    expect(hp('cy')).toBe(37);
    await to('ana');
    // A miss does not leap.
    await cast('orb', { targets, slot: 'spell-slot:2' }, 2);
    const other = await world();
    const three = {
      targets: [...targets, { id: 'ana', distance: 0 }],
      slot: 'spell-slot:1',
    };
    await expect(other.cast('orb', three)).rejects.toThrow('too-many-targets');
  });

  it('bursts, up to the modifier', async () => {
    const { cast, hp, to } = await world();
    await cast('burst', far('bo'), 15, 8, 8, 2);
    expect(hp('bo')).toBe(22);
    await to('ana');
    await cast('burst', far('cy'), 15, 8, 8, 8, 8);
    expect(hp('cy')).toBe(8);
  });

  it('drains, and adds the ability', async () => {
    const { cast, hp, hurt, to } = await world();
    await hurt('ana', 10);
    await cast('siphon', bo, 15);
    expect([hp('ana'), hp('bo')]).toEqual([33, 34]);
    await to('ana');
    await cast('siphon', bo, 2);
    expect(hp('ana')).toBe(33);
    await to('ana');
    await cast('lance', far('bo'), 15);
    expect(hp('bo')).toBe(29);
  });

  it('bursts on its target alone when nobody is said to be near', async () => {
    const { cast } = await world();
    const { outcomes } = await cast('knife', far('bo'), 2, 18);
    expect(outcomes.map(({ id }) => id)).toEqual(['bo', 'bo']);
  });

  it('then bursts around its target, hit or not', async () => {
    const { cast, hp } = await world();
    const request = { ...far('bo'), near: ['cy'], slot: 'spell-slot:2' };
    const { outcomes } = await cast('knife', request, 2, 5, 18);
    expect(outcomes.map(({ id, affected }) => [id, affected])).toEqual([
      ['bo', false],
      ['bo', true],
      ['cy', false],
    ]);
    expect([hp('bo'), hp('cy')]).toEqual([36, 40]);
  });
});

describe('what a spell does to its targets', () => {
  it('shoves, throws down, disarms and distracts', async () => {
    const { cast, of, run, magic } = await world();

    await run((ctx) => {
      const { combat } = magic;
      combat.apply(ctx, 'bo', {
        id: 'concentration',
        source: 'bo',
        data: { on: 'storm', onCreatures: false },
      });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('shove', bo, 5);
    expect(hasCondition(of('bo'), 'prone')).toBe(true);
    expect(of('bo').wielded).toEqual([]);
    expect(concentrationOf(of('bo'))).toBeUndefined();
  });

  it('gives speed at once', async () => {
    const { cast, of } = await world();
    await cast('rush');
    expect(of('ana').budget.dashes).toBe(1);
  });

  it('raises the dead, and only them', async () => {
    const { cast, hurt, of, hp, to } = await world({
      bo: { deathSaves: false },
    });
    await cast('raise', { targets: ['cy'] });
    await hurt('bo', 40);
    expect(of('bo').dead).toBe(true);
    await to('ana');
    await cast('raise', bo);
    expect([of('bo').dead, hp('bo')]).toEqual([false, 3]);
    await hurt('bo', 40);
    await to('ana');
    await expect(cast('steady', bo)).rejects.toThrow('dead');
  });

  it('steadies who is dying', async () => {
    const { cast, hurt, of } = await world();
    await hurt('bo', 40);
    await cast('steady', bo);
    expect(of('bo').deathSaves).toMatchObject({ stable: true });
  });

  it('cures, and lifts the curses', async () => {
    const { cast, apply, has, of, to } = await world();
    await apply('bo', { id: 'venom', conditions: ['poisoned'] });
    await cast('curse', bo, 5);
    expect(of('bo').effects.at(-1)).toMatchObject({ id: 'curse', until: null });
    await to('ana');
    await cast('cleanse', bo);
    expect(hasCondition(of('bo'), 'poisoned')).toBe(false);
    expect(has('bo', 'curse')).toBe(false);
  });

  it('leaves something on who resists', async () => {
    const { cast, of, has, to } = await world();
    await cast('weaken', bo, 18);
    expect(of('bo').effects[0]).toMatchObject({
      modifiers: { armorClass: -1 },
      data: { resisted: true },
    });
    await to('bo');
    await to('bo');
    expect(has('bo', 'weaken')).toBe(false);
    expect(concentrationOf(of('ana'))).toBeUndefined();
  });

  it('is harder to resist, or useless, for some', async () => {
    const { cast, to } = await world({
      bo: { is: { type: 'construct' } },
      cy: { is: { type: 'undead' } },
    });
    const { outcomes } = await cast('golem', bo, 18, 3);
    expect(outcomes[0]).toMatchObject({
      affected: true,
      test: { disadvantage: ['golem'] },
    });
    await to('ana');
    const none = await cast('golem', { targets: ['cy'] });
    expect(none.outcomes[0].affected).toBe(false);
  });

  it('is not resisted by who wants it, nor by the caster', async () => {
    const { cast, has, to } = await world();
    await cast('grow', { targets: [{ id: 'bo', willing: true }] });
    expect(has('bo', 'grow')).toBe(true);
    await to('ana');
    await cast('grow', { targets: ['ana'] });
    expect(has('ana', 'grow')).toBe(true);
  });

  it('goes on in a second part', async () => {
    const { cast, has, of, to } = await world();
    await cast('brand', bo, 5);
    expect(has('bo', 'brand')).toBe(true);
    await to('ana');
    await to('bo');
    expect(has('bo', 'brand')).toBe(false);
    expect(concentrationOf(of('ana'))).toBeDefined();
  });

  it('lasts until the end of a turn', async () => {
    const { cast, has, to } = await world();
    await cast('daze', bo);
    await to('bo');
    expect(has('bo', 'daze')).toBe(true);
    await to('cy');
    expect(has('bo', 'daze')).toBe(false);
    await to('ana');
    await cast('choke', bo);
    expect(has('bo', 'choke')).toBe(true);
    await to('bo');
    expect(has('bo', 'choke')).toBe(false);
  });

  it('aims at a thing, or at those that the caster chooses', async () => {
    const { cast, to } = await world();
    const thing = await cast('thing', { distance: 60 });
    expect(thing.outcomes).toEqual([]);
    await to('ana');
    await expect(cast('thing', { distance: 65 })).rejects.toThrow(
      'out-of-range',
    );
    const all = { targets: ['ana', 'bo', 'cy'], distance: 0 };
    await expect(cast('crowd', all)).rejects.toThrow('too-many-targets');
    await cast('crowd', { ...all, targets: ['bo', 'cy'] });
  });
});

describe('what keeps from casting', () => {
  it('a form that cannot, and another plane', async () => {
    const { cast, apply } = await world();
    await apply('bo', { id: 'blink', modifiers: { away: true } });
    await expect(cast('lance', far('bo'))).rejects.toThrow('away');
    await apply('ana', { id: 'cloud', modifiers: { denies: ['cast'] } });
    await expect(cast('glow', { targets: ['cy'] })).rejects.toThrow(
      'prevented',
    );
  });

  it('slow gestures may fail, for a slot', async () => {
    const { cast, apply, of, hp, hurt, to } = await world({
      ana: { wielded: [] },
    });
    await hurt('bo', 10);
    await apply('ana', { id: 'slow', modifiers: { fumbles: 25 } });
    const failed = await cast('gesture', bo, 25);
    expect(failed).toMatchObject({ fumbled: true, outcomes: [] });
    expect(of('ana').resources['spell-slot:1'].current).toBe(3);
    await to('ana');
    await cast('gesture', bo, 26);
    expect(hp('bo')).toBe(31);
  });

  it('a slot may be spared', async () => {
    const { cast, apply, of, to } = await world({ ana: { wielded: [] } });
    await apply('ana', { id: 'boon', modifiers: { recallsSlots: 2 } });
    const left = (level: number) =>
      of('ana').resources[`spell-slot:${level}`].current;
    await cast('gesture', bo, 1);
    expect(left(1)).toBe(4);
    await to('ana');
    await cast('gesture', bo, 3);
    expect(left(1)).toBe(3);
    await to('ana');
    // Too high for it: no die.
    await cast('gesture', { ...bo, slot: 'spell-slot:3' });
    expect(left(3)).toBe(1);
  });

  it('a ward stops a spell aimed at someone', async () => {
    const { magic, run, hp } = await world();
    magic.combat.register({
      id: 'refuge',
      onAimed: {
        apply: (ctx) => {
          ctx.update(({ pending }) => {
            (pending.aim as { lost: boolean }).lost = true;
          });
        },
      },
    });
    await run((ctx) => {
      magic.combat.apply(ctx, 'bo', { id: 'refuge' });
      return magic.cast(ctx, 'ana', 'brand', bo);
    });
    expect(hp('bo')).toBe(40);
  });
});

describe('a spell used again', () => {
  it('for an action, as long as it lasts', async () => {
    const { cast, again, hp, of, to, magic, run } = await world();
    await expect(again('storm', bo)).rejects.toThrow('no-follow-up');
    await expect(again('arrow', bo)).rejects.toThrow('not used again');
    await cast('storm', bo, 5);
    await to('bo');
    const early = run((ctx) => magic.again(ctx, 'ana', 'storm', bo));
    await expect(early).rejects.toThrow('not-its-turn');
    await to('ana');
    const { outcomes } = await again('storm', { targets: ['cy'] }, 5);
    expect(outcomes[0].affected).toBe(true);
    expect([hp('bo'), hp('cy')]).toEqual([36, 36]);
    expect(of('ana').budget.action).toBe(false);
    expect(of('ana').resources['spell-slot:1'].current).toBe(3);
  });

  it('not one that is only readied', async () => {
    const { again, run, magic } = await world();
    await run((ctx) => magic.ready(ctx, 'ana', 'storm', { trigger: 'rain' }));
    await expect(again('storm', bo)).rejects.toThrow('no-follow-up');
  });

  it('in another way than it was cast', async () => {
    const { cast, again, hp, has, of } = await world();
    await cast('blade');
    await again('blade', bo, 15);
    expect([hp('bo'), has('ana', 'blade')]).toEqual([37, true]);
    expect(of('ana').budget.bonusAction).toBe(false);
  });

  it('by who has it, with the option of the casting', async () => {
    const { cast, again, hp, to } = await world();
    await cast('breath', { ...bo, option: 'fire' });
    await expect(again('breath', bo)).rejects.toThrow('no-follow-up');
    await to('bo');
    // 8 + 2 + 3.
    await again('breath', far('cy'), 12);
    expect(hp('cy')).toBe(33);
  });

  it('on the same targets, once a turn', async () => {
    const { cast, again, undo, hp, has, to, run, magic } = await world();
    await cast('phantasm', bo, 5);
    await again('phantasm');
    await expect(again('phantasm')).rejects.toThrow('no-follow-up');
    expect(hp('bo')).toBe(38);
    await to('bo');
    const other = run((ctx) =>
      magic.undo(ctx, 'cy', 'phantasm', { target: 'bo' }),
    );
    await expect(other).rejects.toThrow('not undone that way');
    await undo('phantasm', undefined, 5);
    expect(has('bo', 'phantasm')).toBe(true);
  });

  it('for free, by who has it', async () => {
    const { cast, again, hp } = await world();
    await cast('ember');
    await again('ember', far('bo'));
    await expect(again('ember', far('bo'))).rejects.toThrow('no-follow-up');
    expect(hp('bo')).toBe(39);
  });

  it('on another target, once the first one has fallen', async () => {
    const { cast, again, hurt, has, to } = await world();
    await cast('mark', bo);
    await to('ana');
    await expect(again('mark', { targets: ['cy'] })).rejects.toThrow(
      'no-follow-up',
    );
    await hurt('bo', 40);
    await again('mark', { targets: ['cy'] });
    expect([has('bo', 'mark'), has('cy', 'mark')]).toEqual([false, true]);
  });

  it('with another option', async () => {
    const { cast, again, of, to } = await world();
    await cast('shape');
    await to('ana');
    await expect(again('shape', { option: 'cat' })).rejects.toThrow(
      'no option "cat"',
    );
    await again('shape', { option: 'bird' });
    const forms = of('ana').effects.filter(({ id }) => id === 'shape');
    expect(forms).toMatchObject([{ modifiers: { speeds: { fly: 60 } } }]);
  });

  it('out of a fight', async () => {
    const { magic, of } = await world();
    const all = [of('ana'), of('bo')];
    const run = await magic.combat.outside(all, async (ctx) => {
      expect((await magic.cast(ctx, 'ana', 'storm', bo)).status).toBe(
        'success',
      );
      expect((await magic.again(ctx, 'ana', 'storm', bo)).status).toBe(
        'success',
      );
    });
    expect(run).toBeDefined();
  });
});

describe('an effect that an action ends', () => {
  it('with a check, by anyone close', async () => {
    const { cast, undo, has, to, combat } = await world();
    await cast('snare', bo, 5);
    await to('cy');
    await expect(undo('storm', 'bo')).rejects.toThrow('not undone that way');
    await expect(undo('snare')).rejects.toThrow('no-effect');
    combat.placement = { distance: () => 10 } as never;
    await expect(undo('snare', 'bo')).rejects.toThrow('out-of-range');
    combat.placement = null as never;
    const test = await undo('snare', 'bo', 18);
    expect(test?.skill).toBe('athletics');
    expect(has('bo', 'snare')).toBe(false);
  });

  it('or without', async () => {
    const { cast, undo, has, to } = await world();
    await cast('trance', bo);
    await to('cy');
    expect(await undo('trance', 'bo')).toBeNull();
    expect(has('bo', 'trance')).toBe(false);
  });
});

describe('a spell that follows a hit', () => {
  it('adds its damage to that of the attack', async () => {
    const { attack, answers, of } = await world({
      bo: { is: { type: 'fiend' } },
    });
    answers['smite'] = 'spell-slot:2';
    const { damage } = await attack('ana', 'bo', [15, 4]);
    expect(damage?.result?.total).toBe(12);
    expect(of('ana').budget).toMatchObject({
      bonusAction: false,
      action: true,
    });
  });

  it('is not for everyone, nor for every weapon', async () => {
    const { attack, asked, answers } = await world();
    answers['smite'] = 'spell-slot:1';
    await attack('ana', 'bo', [2]);
    // Its turn is not there yet.
    await attack('bo', 'ana', [15, 4]);
    expect(asked).toEqual([]);
    const shot = { weapon: 'bow', distance: 60 };
    await attack('ana', 'bo', [15, 4], shot);
    expect(asked).not.toContain('smite');
    const { damage } = await attack('ana', 'bo', [15, 4]);
    expect(damage?.result?.total).toBe(6);
    // The bonus action is spent.
    asked.length = 0;
    await attack('ana', 'bo', [15, 4]);
    expect(asked).toEqual([]);
  });

  it('may only leave an effect', async () => {
    const { attack, answers, has } = await world();
    answers['thorns'] = 'spell-slot:1';
    await attack('ana', 'bo', [15, 5, 4]);
    expect(has('bo', 'thorns')).toBe(true);
  });

  it('needs a slot, and that hit', async () => {
    const { attack, asked } = await world({ ana: { resources: {} } });
    await attack('ana', 'bo', [15, 4]);
    expect(asked).toEqual([]);
    const other = await world();
    await expect(other.cast('smite', bo)).rejects.toThrow('no-follow-up');
  });

  it('also out of a fight', async () => {
    const { magic, of, answers } = await world();
    answers['smite'] = 'spell-slot:1';
    await magic.combat.outside([of('ana'), of('bo')], async (ctx) => {
      const run = await magic.combat.attack(ctx, {
        ...{ attacker: 'ana', target: 'bo', weapon: 'sword' },
        ...{ distance: 5, cost: null },
      });
      expect(run).toMatchObject({
        value: { damage: { result: { total: 10 } } },
      });
    });
  });
});

describe('what the higher levels do', () => {
  it('ends the effects it names, and some exhaustion', async () => {
    const { cast, run, of, has, to, magic } = await world();
    await cast('curse', bo);
    await run((ctx) => {
      magic.combat.change(ctx, 'bo', (value) => exhaust(value, 2));
      return magic.combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    expect([has('bo', 'curse'), of('bo').exhaustion]).toEqual([true, 2]);
    await to('ana');
    await cast('refresh', bo);
    expect([has('bo', 'curse'), of('bo').exhaustion]).toEqual([false, 1]);
  });

  it('kills who has no hit points left', async () => {
    const { cast, of, to } = await world({ cy: { hitPoints: 41 } });
    await cast('dust', bo);
    expect(of('bo').dead).toBe(true);
    await to('ana');
    await cast('dust', { targets: ['cy'] });
    expect([of('cy').dead, of('cy').hitPoints.current]).toEqual([false, 1]);
  });

  it('lowers the maximum of hit points, unless it is resisted', async () => {
    const { cast, of, hp } = await world();
    const maximum = (id: string) => of(id).hitPoints.max;
    await cast('wilt', bo);
    expect([hp('bo'), maximum('bo')]).toEqual([30, 30]);
    const other = await world();
    await other.cast('wilt', bo, 20);
    expect(other.hp('bo')).toBe(35);
    expect(other.of('bo').hitPoints.max).toBe(40);
  });

  it('pushes further with the ability of its caster', async () => {
    const { magic, run } = await world();
    const push = vi.spyOn(magic.combat, 'push');
    await run((ctx) => magic.cast(ctx, 'ana', 'gust', bo));
    expect(push).toHaveBeenCalledWith(expect.anything(), 'bo', 'ana', 20);
  });

  it('raises the maximum of hit points', async () => {
    const { cast, of } = await world();
    await cast('feast', bo);
    expect(of('bo').hitPoints.max).toBe(47);
  });

  it('gives something to its caster, even with nobody to hold', async () => {
    const { cast, has, of } = await world();
    await cast('fury', bo);
    expect([has('ana', 'fury'), has('bo', 'fury')]).toEqual([true, false]);
    expect(concentrationOf(of('ana'))?.data['on']).toBe('fury');
  });

  it('has its own difficulty, and its own time when resisted', async () => {
    const { cast, has, to } = await world();
    const { outcomes } = await cast('stun', bo, 6);
    expect(outcomes[0].test?.difficulty).toBe(5);
    await to('bo');
    await to('ana');
    expect(has('bo', 'stun')).toBe(true);
  });

  it('settles the save by what the target is', async () => {
    const { cast, hp, to } = await world({ cy: { is: { type: 'undead' } } });
    await cast('verdict', bo);
    await to('ana');
    await cast('verdict', { targets: ['cy'] });
    expect([hp('bo'), hp('cy')]).toEqual([40, 35]);
  });

  it('leaps to those who are close to the first one', async () => {
    const { cast, magic, hp, to } = await world();
    const targets = [
      { id: 'bo', distance: 60 },
      { id: 'cy', distance: 90 },
    ];
    await cast('leap', { targets });
    expect([hp('bo'), hp('cy')]).toEqual([38, 38]);
    await to('ana');
    vi.spyOn(magic.combat, 'distance').mockReturnValue(35);
    await expect(cast('leap', { targets })).rejects.toThrow('out-of-range');
  });

  it('lets go of the one it held when it is used at another', async () => {
    const { cast, again, has, to } = await world();
    await cast('grip', bo);
    await to('ana');
    await again('grip', { targets: ['cy'] });
    expect([has('bo', 'grip'), has('cy', 'grip')]).toEqual([false, true]);
    await to('ana');
    await again('grip', { targets: ['cy'] });
    expect(has('cy', 'grip')).toBe(true);
  });

  it('is over once it is used', async () => {
    const { cast, again, hp, has, to } = await world();
    await cast('fuse');
    await to('ana');
    await again('fuse', bo);
    expect([hp('bo'), has('ana', 'fuse')]).toEqual([34, false]);
  });

  it('may last less each time it is used', async () => {
    const { cast, again, of, has, to } = await world();
    await cast('gaze');
    await to('ana');
    await again('gaze', bo);
    expect(hasCondition(of('bo'), 'frightened')).toBe(true);
    await to('cy');
    expect([has('bo', 'gaze'), has('ana', 'gaze')]).toEqual([false, true]);
  });

  it('is undone with a save, for one of its options', async () => {
    const { cast, undo, has, to } = await world();
    await cast('maze', { ...bo, option: 'thick' });
    await to('bo');
    await expect(undo('maze')).rejects.toThrow('no-effect');
    await to('ana');
    await cast('maze', { ...bo, option: 'thin' });
    await to('bo');
    expect((await undo('maze', undefined, 5))?.result?.success).toBe(false);
    await to('cy');
    await undo('maze', 'bo', 15);
    expect(has('bo', 'maze')).toBe(false);
  });

  it('may not be dispelled', async () => {
    const { cast, has, to } = await world();
    await cast('seal', bo);
    await to('ana');
    await cast('ward', bo);
    await to('ana');
    const { outcomes } = await cast('unravel', bo);
    expect(outcomes[0].dispelled).toHaveLength(1);
    expect([has('bo', 'seal'), has('bo', 'ward')]).toEqual([true, false]);
  });

  it('breaks no more than what it names', async () => {
    const { cast } = await world();
    await expect(cast('arrow', { aimedAt: 'wall' })).rejects.toThrow(
      'ends no spell',
    );
  });
});

it('a spell catches who falls', async () => {
  const { run, combat, hp, answers, of } = await world();
  answers['feather'] = 'spell-slot:1';
  await run((ctx) => combat.fall(ctx, 'bo', 30));
  expect(hp('bo')).toBe(40);
  // Only one of them does.
  expect(of('ana').budget.reaction).toBe(false);
  expect(of('bo').budget.reaction).toBe(true);
  // Nobody wants to any more.
  delete answers['feather'];
  await run((ctx) => combat.fall(ctx, 'bo', 10));
  expect(hp('bo')).toBeLessThan(40);
});

describe('what the mightiest spells do', () => {
  it('divides the hit points that it gives', async () => {
    const { cast, hp, hurt, to } = await world();
    for (const id of ['ana', 'bo', 'cy']) await hurt(id, 20);
    const all = (...shares: (number | undefined)[]) => ({
      targets: ['ana', 'bo', 'cy'].map((id, index) => ({
        ...{ id, distance: 30, share: shares[index] },
      })),
    });
    await cast('mend', all(5, 15));
    expect([hp('ana'), hp('bo'), hp('cy')]).toEqual([25, 35, 30]);
    await to('ana');
    await cast('mend', all());
    expect([hp('ana'), hp('bo'), hp('cy')]).toEqual([40, 40, 40]);
    await to('ana');
    expect((await cast('mend', all())).outcomes[0].healing).toBeNull();
  });

  it('brings back with all the hit points', async () => {
    const { cast, hp, hurt } = await world();
    await hurt('bo', 90);
    await cast('restore', bo);
    expect(hp('bo')).toBe(40);
  });

  it('kills, unless the saving throw says no', async () => {
    const { cast, of, to } = await world();
    await cast('doom', bo, 15);
    expect(of('bo').dead).toBe(false);
    await to('ana');
    await cast('doom', bo, 5);
    expect(of('bo').dead).toBe(true);
  });

  it('does to each one what it is', async () => {
    const { apply, cast, hp, to } = await world({
      cy: { is: { type: 'undead' } },
    });
    const all = { targets: ['bo', 'cy', { id: 'ana', distance: 0 }] };
    await apply('ana', { id: 'seal', source: 'ana' });
    const { outcomes } = await cast('order', all, 7);
    expect([hp('ana'), hp('bo'), hp('cy')]).toEqual([39, 33, 40]);
    expect(outcomes.map(({ affected }) => affected)).toEqual([
      ...[true, false, true],
    ]);
    const other = await world();
    await other.cast('order', { targets: [{ id: 'cy', distance: 30 }] });
    expect(other.hp('cy')).toBe(40);
    await to('ana');
  });

  it('spares those that the caster favors', async () => {
    const { cast, hp, hurt, of, run, combat, to, answers, asked } =
      await world();
    const all = { targets: ['bo', { id: 'cy', distance: 30 }] };
    await hurt('bo', 10);
    await run(async (ctx) => {
      await combat.knockProne(ctx, 'bo');
      return combat.heal(ctx, { target: 'bo', dice: '0' });
    });
    await cast('boon', { ...all, favored: ['bo'] }, 5);
    expect([hp('bo'), hp('cy')]).toEqual([33, 35]);
    expect([hasCondition(of('bo'), 'prone'), asked]).toEqual([true, ['boon']]);
    await to('ana');
    answers['boon'] = 'yes';
    await cast('boon', { ...bo, favored: ['bo'] });
    expect(hasCondition(of('bo'), 'prone')).toBe(false);
    expect(of('bo').budget.reaction).toBe(false);
    await to('ana');
    // Nobody by default.
    await cast('boon', bo, 5);
    expect(hp('bo')).toBe(31);
    await expect(cast('arrow', { ...bo, favored: ['bo'] })).rejects.toThrow(
      'favors nobody',
    );
  });

  it('leaves effects of its own, and some only yield to a high level', async () => {
    const { cast, has, hurt, to } = await world();
    await cast('wards', bo);
    expect(has('bo', 'wards:veil')).toBe(true);
    await hurt('bo', 1);
    expect(hurtVeils).toEqual(['bo']);
    await to('ana');
    await cast('vow', bo);
    await to('ana');
    await cast('pact', bo);
    await to('ana');
    await cast('unravel', bo);
    expect(
      ['wards:veil', 'vow', 'pact'].map((spell) => has('bo', spell)),
    ).toEqual([false, true, false]);
  });

  it('gives its own difficulty to undo it, for nothing', async () => {
    const { cast, has, of, to, undo } = await world();
    await cast('bond', bo, 5);
    await to('bo');
    await undo('bond', undefined, 19);
    expect([has('bo', 'bond'), of('bo').budget.action]).toEqual([true, true]);
    await undo('bond', undefined, 20);
    expect(has('bo', 'bond')).toBe(false);
  });

  it('comes back to the caster, unless it reaches others', async () => {
    const { cast, has, to } = await world();
    await cast('still', { slot: 'spell-slot:2' });
    expect(has('ana', 'still')).toBe(true);
    await to('ana');
    await cast('still', { ...bo, slot: 'spell-slot:2' });
    // It has done something to someone else.
    expect([has('ana', 'still'), has('bo', 'still')]).toEqual([false, true]);
  });

  it('keeps from using a spell again', async () => {
    const { again, apply, cast, to } = await world();
    await cast('storm', bo, 15);
    await apply('ana', { id: 'hush', modifiers: { denies: ['magic'] } });
    await to('ana');
    await expect(again('storm', bo)).rejects.toThrow('combat.prevented');
  });
});

describe('a spell that nobody casts', () => {
  it('takes effect without a slot nor an action', async () => {
    const { hp, magic, of, run } = await world();
    const before = of('ana');
    const produce = (spell: string, request?: ProduceRequest) =>
      run((ctx) => magic.produce(ctx, 'ana', spell, request));
    await produce('doom', { ...bo, source: 'wizard' });
    expect(hp('bo')).toBe(0);
    expect(of('ana').budget).toEqual(before.budget);
    expect(of('ana').resources).toEqual(before.resources);
    await expect(produce('mend')).rejects.toThrow();
    await expect(produce('mend', { source: 'bard' })).rejects.toThrow(
      'nothing to cast with',
    );
    await expect(produce('unravel', { level: 2 })).rejects.toThrow('level 2');
    await expect(produce('odd')).rejects.toThrow();
  });

  it('ends the concentration only when it asks for it', async () => {
    const { cast, magic, of, run } = await world();
    await cast('brand', bo);
    await run((ctx) => magic.produce(ctx, 'ana', 'restore', bo));
    expect(concentrationOf(of('ana'))).not.toBeNull();
    const level = 4;
    await run((ctx) => magic.produce(ctx, 'ana', 'weaken', { ...bo, level }));
    expect(concentrationOf(of('ana'))?.data).toMatchObject({ on: 'weaken' });
  });

  it('needs something to cast with', async () => {
    const { magic, run } = await world({
      ana: { is: { spellcasting: undefined } },
    });
    await expect(
      run((ctx) => magic.produce(ctx, 'ana', 'restore', bo)),
    ).rejects.toThrow('nothing to cast with');
  });
});
