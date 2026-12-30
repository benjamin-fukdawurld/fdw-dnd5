import type { Creature, Spellcasting } from '@fdw-dnd5/character';
import {
  Combat,
  addCondition,
  applyEffect,
  concentrate,
  concentrationOf,
  createCombatant,
  endConcentration,
  takeDamage,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
} from '@fdw-dnd5/combat';
import {
  HEROIC_INSPIRATION,
  createResource,
  inspire,
  resourceLeft,
  type EffectInput,
} from '@fdw-dnd5/effects';
import { Pipeline, before, defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Magic,
  SLOT_USED,
  cantripGrowth,
  castOrder,
  slotName,
  spellSlots,
  spellSlotsOf,
  type CastRequest,
  type Casting,
  type Spell,
  type Spells,
} from '../index.js';

/** Spells cast in a fight and out of it. Those here only serve the tests. */

const base = {
  school: 'evocation',
  classes: ['wizard'],
  range: 60,
  components: {},
} as const;
const MINUTE = { amount: 1, unit: 'minute' } as const;
const fire = (dice: string, more?: string) => [
  { dice, more, type: 'fire' as const },
];
const catalog = (spells: Record<string, Omit<Spell, 'id'>>): Spells =>
  Object.fromEntries(
    Object.entries(spells).map(([id, spell]) => [id, { id, ...spell }]),
  );

const SPELLS = catalog({
  // Cantrips.
  bolt: { ...base, level: 0, attack: 'ranged', damage: fire('1d10', '1d10') },
  rays: {
    ...base,
    level: 0,
    attack: 'ranged',
    targets: { more: 1, repeat: true },
    damage: fire('1d10'),
  },
  touch: { ...base, level: 0, range: 'touch', attack: 'melee' },
  spark: {
    ...base,
    level: 0,
    save: { ability: 'dexterity' },
    damage: fire('1d8', '1d8'),
  },
  flare: {
    ...base,
    level: 0,
    save: { ability: 'dexterity', ignoresCover: true },
  },
  // The others.
  darts: {
    ...base,
    level: 1,
    targets: { count: 3, more: 1, repeat: true, seen: true },
    damage: fire('1d4+1'),
  },
  heal: {
    ...base,
    level: 1,
    time: 'bonusAction',
    components: { verbal: true },
    targets: { count: 2 },
    healing: { dice: '1d8', more: '1d8', ability: true },
  },
  mend: { ...base, level: 1, healing: { dice: '1d4' } },
  vigor: {
    ...base,
    level: 1,
    range: 'self',
    temporary: { dice: '1d4+4', more: '5' },
  },
  blast: {
    ...base,
    level: 3,
    area: { shape: 'sphere', size: 20 },
    save: { ability: 'dexterity', half: true },
    damage: fire('2d6', '1d6'),
  },
  cone: {
    ...base,
    level: 1,
    range: 'self',
    area: { shape: 'cone', size: 15 },
    save: { ability: 'dexterity' },
    damage: fire('1d6'),
  },
  hold: {
    ...base,
    level: 2,
    concentration: true,
    duration: MINUTE,
    targets: { more: 1, types: ['humanoid'] },
    save: { ability: 'wisdom', repeat: 'end' },
    effect: { conditions: ['paralyzed'] },
  },
  ward: {
    ...base,
    level: 1,
    concentration: true,
    duration: MINUTE,
    targets: { count: 3 },
    effect: { modifiers: { armorClass: 2 } },
  },
  veil: {
    ...base,
    level: 1,
    duration: { turn: 'start' },
    effect: { conditions: ['invisible'], endsOn: ['attacks', 'casts'] },
  },
  brand: {
    ...base,
    level: 1,
    attack: 'ranged',
    duration: { turn: 'end' },
    effect: { endsOn: ['targeted'] },
    definition: {
      onTargeted: {
        apply: (ctx, { id }) =>
          ctx.update((draft) => {
            draft.advantage.push(id);
          }),
      },
    },
  },
  sear: {
    ...base,
    level: 1,
    concentration: true,
    attack: 'ranged',
    damage: fire('1d4'),
    effect: {},
  },
  curse: { ...base, level: 1, effect: {} },
  fog: { ...base, level: 1, range: 'self', concentration: true },
  sense: {
    ...base,
    level: 1,
    ritual: true,
    range: 'self',
    concentration: true,
    duration: { amount: 10, unit: 'minute' },
    effect: {},
  },
  study: { ...base, level: 1, time: MINUTE, range: 'self' },
  retort: { ...base, level: 1, time: 'reaction', damage: fire('1d4') },
  // Their components.
  word: { ...base, level: 0, components: { verbal: true } },
  gesture: { ...base, level: 0, components: { somatic: true } },
  dust: { ...base, level: 0, components: { material: {} } },
  rite: { ...base, level: 0, components: { somatic: true, material: {} } },
  pearl: { ...base, level: 0, components: { material: { cost: 10_000 } } },
  ash: { ...base, level: 0, components: { material: { consumed: true } } },
});

const ids = Object.keys(SPELLS);
const wizard: Spellcasting = {
  id: 'wizard',
  ability: 'intelligence',
  cantrips: ids.filter((id) => SPELLS[id].level === 0),
  prepared: ids.filter((id) => SPELLS[id].level > 0),
};

const creature = (id: string, more: Partial<Creature> = {}): Creature => ({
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
  ...more,
});
const fighter = (
  id: string,
  {
    sheet,
    ...input
  }: Partial<CombatantInput> & { sheet?: Partial<Creature> } = {},
) =>
  createCombatant({
    creature: creature(id, sheet),
    hitPoints: 40,
    deathSaves: true,
    ...input,
  });
/** A wizard with the slots of level 5: +5 to hit, a difficulty of 13. */
const mage = (
  casting: Partial<Spellcasting> = {},
  input: Partial<CombatantInput> = {},
) =>
  fighter('ana', {
    sheet: { spellcasting: [{ ...wizard, ...casting }] },
    resources: spellSlots([{ progression: 'full', level: 5 }]),
    ...input,
  });
const having = (combatant: Combatant, ...effects: EffectInput[]) =>
  effects.reduce(applyEffect, combatant);

const setUp = (rolls: number[] = [], spells = SPELLS) =>
  new Magic(new Combat(loadedRoller(rolls)), spells);
/** In the order given: every initiative is the same. */
const begin = async (...combatants: Combatant[]) =>
  (await new Combat(() => 10).begin(combatants)).state;

const { step } = defineOrders(['step']);
type Ctx = Context<CombatState>;

async function play(state: CombatState, fn: (ctx: Ctx) => Promise<void>) {
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({ source: 'test', order: step, middleware: fn });
  const run = await pipeline.run(state);
  if (run.status === 'failure') throw new Error(run.reason.code);
  expect(replay(state, run.journal)).toEqual(run.value);
  return run.value;
}

async function cast(
  magic: Magic,
  state: CombatState,
  spell: string,
  request: CastRequest = {},
) {
  let casting!: Casting;
  const after = await play(state, async (ctx) => {
    const run = await magic.cast(ctx, 'ana', spell, request);
    if (run.status === 'failure') throw new Error(run.reason.code);
    casting = run.value;
  });
  expect(after.pending.casting).toBeNull();
  return { casting, state: after };
}

/** The refusal of a casting, which must have changed nothing. */
async function refusal(
  state: CombatState,
  spell: string,
  request: CastRequest = { targets: ['bo'] },
  magic = setUp(),
) {
  let reason!: CombatRefusal;
  await play(state, async (ctx) => {
    const run = await magic.cast(ctx, 'ana', spell, request);
    if (run.status === 'success') throw new Error('Not refused');
    ({ reason } = run);
    expect(ctx.value).toEqual(state);
  });
  return reason;
}

async function turn(magic: Magic, state: CombatState) {
  const run = await magic.combat.turn.run({ ...state, events: [] });
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value;
}

const names = (state: CombatState, id: string) =>
  state.combatants[id].effects.map((effect) => effect.id);
const health = (state: CombatState, id: string) =>
  state.combatants[id].hitPoints.current;
const slotsLeft = ({ combatants }: CombatState) =>
  spellSlotsOf(combatants['ana'].resources).map(({ left }) => left);

describe('the attack of a spell', () => {
  it('uses the ability of the caster, and takes the Magic action', async () => {
    const state = await begin(mage(), fighter('bo'));
    const done = await cast(setUp([12, 7]), state, 'bolt', {
      targets: [{ id: 'bo', distance: 60 }],
    });
    expect(done.casting).toMatchObject({
      way: 'cantrip',
      level: 0,
      resource: null,
      difficulty: 13,
      outcomes: [
        {
          id: 'bo',
          affected: true,
          test: {
            kind: 'attack',
            ability: 'intelligence',
            weapon: null,
            difficulty: 10,
            spell: { id: 'bolt', level: 0 },
            result: { total: 17 },
          },
          damage: { spell: { id: 'bolt', hit: true }, result: { total: 7 } },
        },
      ],
    });
    expect(health(done.state, 'bo')).toBe(33);
    const { budget } = done.state.combatants['ana'];
    expect(budget).toMatchObject({ action: false, followUp: 'magic' });
    expect(slotsLeft(done.state)).toEqual([4, 3, 2]);
  });

  it('misses, or is critical', async () => {
    const state = await begin(mage(), fighter('bo'));
    const far = { targets: [{ id: 'bo', distance: 60 }] };
    const missed = await cast(setUp([2]), state, 'bolt', far);
    expect(missed.casting.outcomes).toMatchObject([
      { affected: false, damage: null },
    ]);
    const critical = await cast(setUp([20, 3, 4]), state, 'bolt', far);
    expect(health(critical.state, 'bo')).toBe(33);
  });

  it('has disadvantage from too close, but not in melee', async () => {
    const state = await begin(mage(), fighter('bo'));
    const close = await cast(setUp([12, 2]), state, 'bolt', {
      targets: ['bo'],
    });
    expect(close.casting.outcomes[0]).toMatchObject({
      affected: false,
      test: { disadvantage: ['enemy too close'] },
    });
    const melee = await cast(setUp([12]), state, 'touch', { targets: ['bo'] });
    expect(melee.casting.outcomes[0]).toMatchObject({
      affected: true,
      test: { disadvantage: [] },
      damage: null,
    });
  });

  it('counts the cover, who sees whom and the situation', async () => {
    const state = await begin(mage(), fighter('bo'));
    const { casting } = await cast(setUp([6, 4]), state, 'bolt', {
      targets: [
        {
          id: 'bo',
          distance: 30,
          cover: 'half',
          unseen: ['attacker'],
          situation: {
            bonuses: [{ label: 'wand', value: 1 }],
            disadvantage: ['wind'],
          },
        },
      ],
    });
    expect(casting.outcomes[0].test).toMatchObject({
      difficulty: 12,
      advantage: ['unseen'],
      disadvantage: ['wind'],
      result: { total: 12, success: true },
    });
  });

  it('grows with the level of the caster, in dice or in rays', async () => {
    const sheet = {
      spellcasting: [wizard],
      classes: [{ name: 'wizard', hitDie: 6, level: 11 }],
    } as Partial<Creature>;
    const state = await begin(
      fighter('ana', { sheet }),
      fighter('bo', { hitPoints: 5, deathSaves: false }),
      fighter('cy'),
    );
    const bo = { id: 'bo', distance: 30 };
    const cy = { id: 'cy', distance: 30 };
    const one = await cast(setUp([15, 1, 2, 3]), state, 'bolt', {
      targets: [cy],
    });
    expect(health(one.state, 'cy')).toBe(34);
    // Shared in turn; the third ray finds nobody left.
    const rays = await cast(setUp([15, 9, 15, 4]), state, 'rays', {
      targets: [bo, cy],
    });
    expect(rays.casting.outcomes.map((ray) => [ray.id, ray.affected])).toEqual([
      ['bo', true],
      ['cy', true],
      ['bo', false],
    ]);
    expect(cantripGrowth(creature('x'), { level: 17 })).toBe(3);
    expect(cantripGrowth(creature('x'))).toBe(0);
  });

  it('ends what an attack ends, once rolled', async () => {
    const hidden = having(mage(), {
      id: 'veil',
      endsOn: ['attacks'],
      conditions: ['invisible'],
    });
    const state = await begin(hidden, fighter('bo'));
    const done = await cast(setUp([3, 12, 1]), state, 'bolt', {
      targets: [{ id: 'bo', distance: 30 }],
    });
    expect(done.casting.outcomes[0].test?.advantage).toEqual(['invisible']);
    expect(names(done.state, 'ana')).toEqual([]);
  });

  it('leaves no effect on who it misses or kills', async () => {
    const weak = fighter('bo', { hitPoints: 1, deathSaves: false });
    const state = await begin(mage(), weak);
    const targets = [{ id: 'bo', distance: 30 }];
    const missed = await cast(setUp([2]), state, 'brand', { targets });
    expect(missed.casting.outcomes[0].affected).toBe(false);
    expect(names(missed.state, 'bo')).toEqual([]);
    const brand: Spell = {
      ...SPELLS['brand'],
      damage: [{ dice: '1d6', type: 'radiant' }],
    };
    const deadly = setUp([12, 3], { brand });
    const killed = await cast(deadly, state, 'brand', { targets });
    expect(killed.state.combatants['bo'].dead).toBe(true);
    expect(names(killed.state, 'bo')).toEqual([]);
  });

  it('leaves an effect that the next attack uses up', async () => {
    const magic = setUp([12, 3, 14]);
    const state = await begin(mage(), fighter('bo'));
    const targets = [{ id: 'bo', distance: 30 }];
    const marked = await cast(magic, state, 'brand', { targets });
    expect(marked.state.combatants['bo'].effects).toMatchObject([
      {
        id: 'brand',
        source: 'ana',
        until: { id: 'ana', round: 2, phase: 'end' },
      },
    ]);
    const next = await turn(magic, marked.state).then((after) =>
      turn(magic, after),
    );
    const hit = await cast(magic, next, 'touch', { targets: ['bo'] });
    expect(hit.casting.outcomes[0].test).toMatchObject({
      advantage: ['brand'],
      rolls: [3, 14],
    });
    expect(names(hit.state, 'bo')).toEqual([]);
  });
});

describe('the saving throw against a spell', () => {
  it('halves the damage of an area, rolled once', async () => {
    const state = await begin(mage(), fighter('bo'), having(fighter('cy')), {
      ...fighter('dead'),
      dead: true,
    });
    const done = await cast(setUp([4, 5, 13, 8]), state, 'blast', {
      slot: slotName(3),
      distance: 60,
      targets: ['bo', { id: 'cy', cover: 'half' }, 'dead'],
    });
    expect(done.casting.outcomes).toMatchObject([
      { id: 'bo', affected: false, test: { result: { total: 13 } } },
      { id: 'cy', affected: true, test: { result: { total: 10 } } },
      { id: 'dead', affected: false, test: null },
    ]);
    // No slot of level 4 to grow with; 2d6 is 9.
    expect([health(done.state, 'bo'), health(done.state, 'cy')]).toEqual([
      36, 31,
    ]);
  });

  it('avoids it all, without a cover that does not count', async () => {
    const state = await begin(mage(), fighter('bo'));
    const spark = await cast(setUp([5, 12]), state, 'spark', {
      targets: [{ id: 'bo', cover: 'half' }],
    });
    expect(spark.casting.outcomes[0]).toMatchObject({
      affected: false,
      test: { spell: { id: 'spark' }, result: { total: 14 } },
      damage: null,
    });
    const flare = await cast(setUp([12]), state, 'flare', {
      targets: [{ id: 'bo', cover: 'half' }],
    });
    expect(flare.casting.outcomes[0]).toMatchObject({
      affected: true,
      test: { result: { total: 12 } },
    });
  });

  it('is made again each turn, and ends the effect and the concentration', async () => {
    const magic = setUp([5, 6, 15]);
    let { state } = await cast(
      magic,
      await begin(mage(), fighter('bo')),
      'hold',
      { targets: ['bo'] },
    );
    expect(state.combatants['bo'].effects).toMatchObject([
      {
        id: 'hold',
        heldBy: 'ana',
        save: { ability: 'wisdom', difficulty: 13, phase: 'end' },
        conditions: ['paralyzed'],
      },
    ]);
    state = await turn(magic, state);
    state = await turn(magic, state);
    expect(names(state, 'bo')).toEqual(['hold']);
    expect(names(state, 'ana')).toEqual(['concentration']);
    state = await turn(magic, await turn(magic, state));
    expect(names(state, 'bo')).toEqual([]);
    expect(names(state, 'ana')).toEqual([]);
  });

  it('does nothing to the wrong kind of creature, but uses the slot', async () => {
    const state = await begin(
      mage(),
      fighter('bo', { sheet: { type: 'undead' } }),
    );
    const done = await cast(setUp(), state, 'hold', { targets: ['bo'] });
    expect(done.casting.outcomes).toMatchObject([
      { id: 'bo', affected: false, test: null },
    ]);
    expect(names(done.state, 'ana')).toEqual([SLOT_USED]);
    expect(slotsLeft(done.state)).toEqual([4, 2, 2]);
  });
});

describe('a spell without a roll', () => {
  it('throws darts, each wound at once', async () => {
    const state = await begin(mage(), fighter('bo'), fighter('cy'));
    const done = await cast(setUp([1, 2, 3, 4]), state, 'darts', {
      slot: slotName(2),
      targets: ['bo', { id: 'cy', distance: 60 }],
    });
    expect(done.casting).toMatchObject({ level: 2, way: 'slot' });
    expect(health(done.state, 'bo')).toBe(35);
    expect(health(done.state, 'cy')).toBe(31);
    expect(done.state.events).toHaveLength(2);
  });

  it('heals, with the ability of the caster or not', async () => {
    const hurt = takeDamage(fighter('bo'), 30);
    const state = await begin(mage(), hurt);
    const heal = await cast(setUp([2, 5, 1, 1]), state, 'heal', {
      slot: slotName(2),
      targets: ['bo', 'ana'],
    });
    expect(health(heal.state, 'bo')).toBe(20);
    expect(heal.casting.outcomes[0].healing?.total).toBe(10);
    expect(heal.state.combatants['ana'].budget).toMatchObject({
      action: true,
      bonusAction: false,
    });
    const mend = await cast(setUp([2]), state, 'mend', { targets: ['bo'] });
    expect(health(mend.state, 'bo')).toBe(12);
  });

  it('gives temporary hit points to its caster', async () => {
    const state = await begin(mage(), fighter('bo'));
    const done = await cast(setUp([3]), state, 'vigor', { slot: slotName(3) });
    expect(done.state.combatants['ana'].hitPoints.temporary).toBe(17);
  });

  it('lasts, and what ends with a casting ends before it', async () => {
    const veiled = having(mage(), {
      id: 'veil',
      source: 'x',
      endsOn: ['casts'],
    });
    const state = await begin(veiled, fighter('bo'));
    const magic = setUp();
    const done = await cast(magic, state, 'veil', { targets: ['ana'] });
    expect(done.state.combatants['ana'].effects).toMatchObject([
      { id: SLOT_USED, until: { id: 'ana', round: 1, phase: 'end' } },
      { id: 'veil', source: 'ana', until: { round: 2, phase: 'start' } },
    ]);
    const after = await turn(magic, await turn(magic, done.state));
    expect(names(after, 'ana')).toEqual(['veil']);
    expect(names(await turn(magic, after), 'ana')).toEqual([]);
  });

  it('answers on the turn of another, with another slot', async () => {
    const magic = setUp([4]);
    const state = await begin(mage(), fighter('bo'));
    const first = await cast(magic, state, 'curse', { targets: ['bo'] });
    const next = await turn(magic, first.state);
    const done = await cast(magic, next, 'retort', { targets: ['bo'] });
    expect(health(done.state, 'bo')).toBe(36);
    expect(done.state.combatants['ana'].budget.reaction).toBe(false);
  });
});

describe('the slots of a casting', () => {
  it('are the lowest that is enough, one a turn', async () => {
    const resources = {
      ...spellSlots([
        { progression: 'full', level: 3 },
        { progression: 'pact', level: 3 },
      ]),
      [slotName(1)]: createResource({ max: 4, current: 0 }),
    };
    const state = await begin(mage({}, { resources }), fighter('bo'));
    const done = await cast(setUp(), state, 'curse', { targets: ['bo'] });
    expect(done.casting).toMatchObject({ level: 2, resource: 'pact-slot:2' });
    expect(await refusal(done.state, 'heal')).toEqual({
      code: 'combat.slot-used',
      detail: { id: 'ana' },
    });
  });

  it('are refused when too low, used up or absent', async () => {
    const state = await begin(mage(), fighter('bo'));
    const none = {
      code: 'combat.no-slot',
      detail: { spell: 'hold', level: 2 },
    };
    const targets = ['bo'];
    for (const slot of [slotName(1), slotName(9)]) {
      expect(await refusal(state, 'hold', { targets, slot })).toEqual(none);
    }
    const empty = await begin(
      mage(
        {},
        {
          resources: { [slotName(2)]: createResource({ max: 2, current: 0 }) },
        },
      ),
      fighter('bo'),
    );
    expect(await refusal(empty, 'hold')).toEqual(none);
    const slot = slotName(2);
    expect(await refusal(empty, 'hold', { targets, slot })).toEqual(none);
  });

  it('are spared by a free use, which may follow a slot', async () => {
    const caster = mage(
      { prepared: ['heal'], free: { curse: 'gift' } },
      {
        resources: {
          gift: createResource({ max: 1 }),
          ...spellSlots([{ progression: 'full', level: 1 }]),
        },
      },
    );
    const state = await begin(caster, fighter('bo'));
    const first = await cast(setUp([1]), state, 'heal', { targets: ['bo'] });
    const free = { targets: ['bo'], free: true };
    const done = await cast(setUp(), first.state, 'curse', free);
    expect(done.casting).toMatchObject({ way: 'free', level: 1 });
    expect(resourceLeft(done.state.combatants['ana'].resources, 'gift')).toBe(
      0,
    );
    // Not prepared, it cannot use a slot.
    expect(await refusal(state, 'curse')).toMatchObject({
      code: 'combat.not-prepared',
    });
    expect(await refusal(state, 'heal', free)).toMatchObject({
      code: 'combat.not-prepared',
    });
  });

  it('are spared by an effect that stops the casting first', async () => {
    const magic = setUp();
    magic.pipeline.use({
      source: 'test',
      order: before(castOrder.expend),
      middleware: async () => undefined,
    });
    const state = await begin(mage(), fighter('bo'));
    const done = await cast(magic, state, 'curse', { targets: ['bo'] });
    expect(done.casting.outcomes).toEqual([]);
    expect(slotsLeft(done.state)).toEqual([4, 3, 2]);
    expect(done.state.combatants['ana'].budget.action).toBe(false);
  });
});

describe('what a spell asks for', () => {
  const staff = {
    id: 'quarterstaff',
    category: 'simple',
    ranged: false,
    damage: '1d6',
    damageType: 'bludgeoning',
    properties: [],
  } as const;
  const gear = (more: object = {}) => ({
    armor: null,
    shield: null,
    weapons: [{ ...staff, properties: [] }],
    training: { armor: [], weapons: [] },
    unarmored: { base: 10, abilities: [] },
    ...more,
  });
  const shield = { id: 'emblem', bonus: 2 };
  const tries = async (
    caster: Combatant,
    spell: string,
    request: CastRequest = {},
  ) => {
    const state = await begin(caster, fighter('bo'));
    let result = 'cast';
    await play(state, async (ctx) => {
      const run = await setUp().cast(ctx, 'ana', spell, {
        targets: ['bo'],
        ...request,
      });
      if (run.status === 'success') return;
      const { code, detail } = run.reason;
      result = 'component' in detail ? detail.component : code;
    });
    return result;
  };

  it('is a voice', async () => {
    const mute = having(mage(), { id: 'gag', modifiers: { mute: true } });
    expect(await tries(mute, 'word')).toBe('verbal');
    expect(await tries(mute, 'gesture')).toBe('cast');
  });

  it('is a free hand', async () => {
    const full = { gear: gear({ shield }), wielded: ['quarterstaff'] };
    expect(await tries(mage({}, full), 'gesture')).toBe('somatic');
    expect(await tries(mage({}, full), 'word')).toBe('cast');
    // That of the focus, which is the weapon or the shield.
    for (const focus of ['quarterstaff', 'emblem']) {
      const caster = mage({ focus }, full);
      expect(await tries(caster, 'rite')).toBe('cast');
      expect(await tries(caster, 'gesture')).toBe('somatic');
      expect(await tries(caster, 'pearl', { materials: true })).toBe(
        'material',
      );
    }
    expect(await tries(mage({ focus: 'worn' }, full), 'rite')).toBe('somatic');
    expect(await tries(mage({ focus: 'worn' }, full), 'dust')).toBe('cast');
    expect(await tries(mage({ focus: 'pouch' }, full), 'dust')).toBe(
      'material',
    );
    expect(await tries(mage({ focus: 'pouch' }), 'rite')).toBe('cast');
  });

  it('is its materials, or a focus unless they cost something', async () => {
    expect(await tries(mage(), 'dust')).toBe('material');
    expect(await tries(mage(), 'dust', { materials: true })).toBe('cast');
    for (const spell of ['pearl', 'ash']) {
      expect(await tries(mage({ focus: 'pouch' }), spell)).toBe('material');
      expect(await tries(mage(), spell, { materials: true })).toBe('cast');
    }
  });

  it('is the training for the armor', async () => {
    const armor = { id: 'chain-mail', category: 'heavy', base: 16 };
    const worn = mage({}, { gear: gear({ armor }) });
    expect(await tries(worn, 'word')).toBe('combat.armored');
    const training = { armor: ['heavy'], weapons: [] };
    const trained = mage({}, { gear: gear({ armor, training }) });
    expect(await tries(trained, 'word')).toBe('cast');
  });

  it('is a spell that it has, from the source given', async () => {
    const two = fighter('ana', {
      sheet: {
        spellcasting: [
          { ...wizard, cantrips: ['word'] },
          { ...wizard, id: 'cleric', ability: 'wisdom', cantrips: ['flare'] },
        ],
      },
    });
    const flare = await cast(
      setUp([5]),
      await begin(two, fighter('bo')),
      'flare',
      {
        targets: ['bo'],
      },
    );
    expect(flare.casting).toMatchObject({ source: 'cleric', difficulty: 10 });
    expect(await tries(two, 'flare', { source: 'wizard' })).toBe(
      'combat.not-prepared',
    );
    expect(await tries(fighter('ana'), 'word')).toBe('combat.not-prepared');
    expect(await tries(mage({ prepared: [] }), 'curse')).toBe(
      'combat.not-prepared',
    );
  });

  it('is its action', async () => {
    const state = await begin(fighter('bo'), mage());
    expect(await refusal(state, 'word')).toMatchObject({
      code: 'combat.not-its-turn',
    });
  });
});

describe('the targets of a spell', () => {
  it('are within its range, with a clear path', async () => {
    const state = await begin(mage(), fighter('bo'));
    const at = (distance: number) => ({ targets: [{ id: 'bo', distance }] });
    expect(await refusal(state, 'curse', at(65))).toEqual({
      code: 'combat.out-of-range',
      detail: { distance: 65, max: 60 },
    });
    expect(await refusal(state, 'touch', at(10))).toMatchObject({
      detail: { max: 5 },
    });
    expect(await refusal(state, 'blast', { distance: 90 })).toMatchObject({
      code: 'combat.out-of-range',
    });
    // Only the origin of an area counts.
    const cone = await cast(setUp([3, 2]), state, 'cone', at(15));
    expect(health(cone.state, 'bo')).toBe(37);
    expect(
      await refusal(state, 'curse', {
        targets: [{ id: 'bo', cover: 'total' }],
      }),
    ).toEqual({ code: 'combat.covered', detail: { target: 'bo' } });
  });

  it('are alive, seen, and not a charmer to be harmed', async () => {
    const dead = { ...fighter('bo'), dead: true };
    expect(await refusal(await begin(mage(), dead), 'curse')).toMatchObject({
      code: 'combat.dead',
    });
    const hidden = addCondition(fighter('bo'), { condition: 'invisible' });
    const unseen = { code: 'combat.unseen', detail: { id: 'bo' } };
    expect(await refusal(await begin(mage(), hidden), 'darts')).toEqual(unseen);
    expect(
      await refusal(await begin(mage(), fighter('bo')), 'darts', {
        targets: [{ id: 'bo', unseen: ['target'] }],
      }),
    ).toEqual(unseen);
    const charmed = addCondition(mage(), {
      condition: 'charmed',
      source: 'bo',
    });
    const state = await begin(charmed, fighter('bo'));
    for (const spell of ['bolt', 'hold', 'darts']) {
      expect(await refusal(state, spell)).toEqual({
        code: 'combat.charmed',
        detail: { by: 'bo' },
      });
    }
    await cast(setUp(), state, 'curse', { targets: ['bo'] });
  });

  it('are no more than it takes', async () => {
    const state = await begin(mage(), fighter('bo'), fighter('cy'));
    const targets = ['bo', 'cy'];
    expect(await refusal(state, 'hold', { targets })).toEqual({
      code: 'combat.too-many-targets',
      detail: { count: 2, max: 1 },
    });
    const done = await cast(setUp([1, 1]), state, 'hold', {
      targets,
      slot: slotName(3),
    });
    expect(names(done.state, 'cy')).toEqual(['hold']);
  });

  it('make sense', async () => {
    const state = await begin(mage(), fighter('bo'));
    const fails = (spell: string, request: CastRequest = {}) =>
      expect(cast(setUp(), state, spell, request)).rejects.toMatchObject({
        cause: expect.objectContaining({}),
      });
    await fails('curse');
    await fails('vigor', { targets: ['bo'] });
    await fails('ward', { targets: ['bo', 'bo'] });
    await fails('curse', { targets: ['bo'], ritual: true });
    await fails('curse', { targets: [{ id: 'bo', distance: -5 }] });
    await fails('wish');
  });
});

describe('the concentration', () => {
  const ward = async (magic: Magic, caster = mage()) =>
    (
      await cast(
        magic,
        await begin(caster, fighter('bo'), fighter('cy')),
        'ward',
        { targets: ['bo', 'cy'] },
      )
    ).state;
  const hurt = (magic: Magic, state: CombatState, amount: number) =>
    play(state, async (ctx) => {
      const parts = [{ dice: `${amount}`, type: 'cold' as const }];
      await magic.combat.damage(ctx, { target: 'ana', parts });
    });

  it('holds the effects of one spell at a time', async () => {
    const magic = setUp();
    let state = await ward(magic);
    expect(names(state, 'bo')).toEqual(['ward']);
    expect(concentrationOf(state.combatants['ana'])).toMatchObject({
      data: { on: 'ward' },
      until: { id: 'ana', round: 11 },
    });
    state = await turn(magic, state);
    state = await turn(magic, await turn(magic, state));
    ({ state } = await cast(magic, state, 'fog'));
    expect([names(state, 'bo'), names(state, 'cy')]).toEqual([[], []]);
    expect(concentrationOf(state.combatants['ana'])?.data['on']).toBe('fog');
  });

  it.each([
    [10, 10, 10, true],
    [10, 9, 10, false],
    [31, 15, 15, true],
    [31, 14, 15, false],
  ])(
    'after %i damage, a roll of %i against %i',
    async (amount, roll, difficulty, kept) => {
      const magic = setUp([roll]);
      const state = await ward(magic);
      const seen: unknown[] = [];
      magic.combat.pipelines.test.use({
        source: 'test',
        order: step,
        middleware: async (ctx) => {
          seen.push([ctx.value.purpose, ctx.value.difficulty]);
          await ctx.next();
        },
      });
      const after = await hurt(magic, state, amount);
      expect(seen).toEqual([['concentration', difficulty]]);
      expect(names(after, 'cy')).toEqual(kept ? ['ward'] : []);
      expect(names(after, 'ana')).toHaveLength(kept ? 2 : 1);
    },
  );

  it('asks for 30 at most', async () => {
    const magic = setUp([20]);
    const state = await ward(magic, mage({}, { hitPoints: 100 }));
    expect(names(await hurt(magic, state, 80), 'bo')).toEqual([]);
    const tough = mage({}, { hitPoints: 100 });
    tough.creature.abilities.constitution = 30;
    const again = setUp([20]);
    const strong = await ward(again, tough);
    expect(names(await hurt(again, strong, 80), 'bo')).toEqual(['ward']);
  });

  it('ends without a save for who falls or can act no more', async () => {
    const magic = setUp();
    const state = await ward(magic);
    const fallen = await hurt(magic, state, 40);
    expect(names(fallen, 'bo')).toEqual([]);
    const stunned = await play(state, async (ctx) =>
      magic.combat.change(ctx, 'ana', (value) =>
        addCondition(value, { condition: 'stunned' }),
      ),
    );
    expect(names(stunned, 'cy')).toEqual([]);
  });

  it('ends with the time, and with the last creature it is on', async () => {
    const magic = setUp();
    let state = await ward(magic);
    for (let index = 0; index < 30; index += 1) {
      expect(names(state, 'cy')).toEqual(['ward']);
      state = await turn(magic, state);
    }
    state = await turn(magic, state);
    expect([...names(state, 'ana'), ...names(state, 'cy')]).toEqual([]);

    const held = await ward(magic);
    const drop = (from: CombatState, id: string) =>
      play(from, async (ctx) =>
        magic.combat.change(ctx, id, (value) => ({ ...value, effects: [] })),
      );
    const one = await drop(held, 'bo');
    expect(names(one, 'ana')).toContain('concentration');
    const both = await drop(one, 'cy');
    expect(names(both, 'ana')).not.toContain('concentration');
  });

  it('may be ended at will, by the caster', async () => {
    const magic = setUp();
    const state = await ward(magic);
    const dismiss = async (from: CombatState, spell: string) => {
      let status = '';
      const after = await play(from, async (ctx) => {
        ({ status } = await magic.dismiss(ctx, 'ana', spell));
      });
      return { status, after };
    };
    const other = await dismiss(state, 'curse');
    expect(names(other.after, 'bo')).toEqual(['ward']);
    const { after } = await dismiss(state, 'ward');
    expect([...names(after, 'bo'), ...names(after, 'cy')]).toEqual([]);
    expect(names(after, 'ana')).toEqual([SLOT_USED]);

    const cursed = await cast(
      magic,
      await begin(mage(), fighter('bo')),
      'curse',
      {
        targets: ['bo'],
      },
    );
    expect(names((await dismiss(cursed.state, 'curse')).after, 'bo')).toEqual(
      [],
    );
    const out = await play(cursed.state, async (ctx) =>
      magic.combat.change(ctx, 'ana', (value) =>
        addCondition(value, { condition: 'stunned' }),
      ),
    );
    expect((await dismiss(out, 'curse')).status).toBe('failure');
  });

  it('is lost with what interrupts the casting', async () => {
    // Its target answers the wound, before the spell takes hold.
    const magic = setUp([12, 3]);
    magic.combat.pipelines.hurt.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        endConcentration(magic.combat, ctx, 'ana');
        await ctx.next();
      },
    });
    const state = await begin(mage(), fighter('bo'));
    const done = await cast(magic, state, 'sear', {
      targets: [{ id: 'bo', distance: 30 }],
    });
    expect(done.casting.outcomes[0].affected).toBe(true);
    expect(names(done.state, 'bo')).toEqual([]);
  });

  it('is lost by who paralyzes itself, whatever the order', async () => {
    const state = await begin(mage(), fighter('bo'));
    const done = await cast(setUp([1, 1]), state, 'hold', {
      targets: ['ana', 'bo'],
      slot: slotName(3),
    });
    expect(names(done.state, 'bo')).toEqual([]);
    expect(names(done.state, 'ana')).toEqual([SLOT_USED]);
  });

  it('also serves what is not a spell', async () => {
    const { combat } = setUp();
    const state = await play(
      await begin(fighter('ana'), fighter('bo')),
      async (ctx) => concentrate(combat, ctx, 'ana', { on: 'dance' }),
    );
    expect(concentrationOf(state.combatants['ana'])).toMatchObject({
      until: null,
      data: { on: 'dance', onCreatures: false },
    });
  });
});

describe('out of a fight', () => {
  const outside = async (
    combatants: Combatant[],
    fn: (ctx: Ctx, magic: Magic) => Promise<unknown>,
  ) => {
    const magic = setUp([1, 1]);
    const run = await magic.combat.outside(combatants, (ctx) => fn(ctx, magic));
    if (run.status === 'failure') throw new Error(run.reason.code);
    return run.value.combatants;
  };

  it('casts rituals, which take their time and no slot', async () => {
    const [ana] = await outside(
      [having(mage(), { id: 'glow', until: { seconds: 60 } })],
      async (ctx, magic) => {
        const run = await magic.cast(ctx, 'ana', 'sense', { ritual: true });
        expect(run).toMatchObject({ value: { way: 'ritual', level: 1 } });
      },
    );
    expect(ana.effects).toMatchObject([
      { id: 'concentration', until: { seconds: 600 } },
      { id: 'sense', heldBy: 'ana', until: { seconds: 600 } },
    ]);
    expect(spellSlotsOf(ana.resources)[0].left).toBe(4);
  });

  it('reads them in a book, when they are not prepared', async () => {
    const caster = mage({ prepared: [], book: ['sense'] });
    await outside([caster], async (ctx, magic) => {
      const way = async (ritual: boolean) =>
        (await magic.cast(ctx, 'ana', 'sense', { ritual })).status;
      expect(await way(true)).toBe('success');
      expect(await way(false)).toBe('failure');
    });
  });

  it('casts for a minute, and several slots in a row', async () => {
    const [ana, bo] = await outside(
      [mage(), fighter('bo')],
      async (ctx, magic) => {
        await magic.cast(ctx, 'ana', 'ward', { targets: ['bo'] });
        const veil = await magic.cast(ctx, 'ana', 'veil', { targets: ['bo'] });
        expect(veil.status).toBe('success');
        expect(names(ctx.value, 'bo')).toEqual(['ward', 'veil']);
        // It asks for concentration while it is cast.
        const study = await magic.cast(ctx, 'ana', 'study');
        expect(study.status).toBe('success');
      },
    );
    expect(spellSlotsOf(ana.resources)[0].left).toBe(1);
    expect(bo.effects).toMatchObject([{ id: 'veil', until: { seconds: 6 } }]);
  });

  it('has no time for them in a fight', async () => {
    const state = await begin(mage(), fighter('bo'));
    for (const [spell, ritual] of [
      ['study', false],
      ['sense', true],
    ] as const) {
      expect(await refusal(state, spell, { ritual })).toEqual({
        code: 'combat.too-long',
        detail: { spell },
      });
    }
  });
});

describe('a catalog', () => {
  it.each([
    [{ ...base, level: 10 }, 'Invalid level of "odd": 10'],
    [{ ...base, level: 1, targets: { count: 0 } }, 'Invalid targets of "odd"'],
    [{ ...base, level: 1, damage: fire('1d6', '1d4') }, 'does not add to'],
    [{ ...base, level: 1, healing: { dice: 'x' } }, 'Invalid dice'],
  ])('refuses %j', (spell, message) => {
    expect(() => setUp([], catalog({ odd: spell }))).toThrow(message);
  });

  it('adds dice to a fixed amount', async () => {
    const magic = setUp(
      [2, 3],
      catalog({ zap: { ...base, level: 1, damage: fire('1', '1d4') } }),
    );
    const caster = mage({ prepared: ['zap'] });
    const done = await cast(magic, await begin(caster, fighter('bo')), 'zap', {
      targets: ['bo'],
      slot: slotName(3),
    });
    expect(health(done.state, 'bo')).toBe(34);
  });

  it('leaves the inspiration to the attack of a spell', async () => {
    const caster = mage();
    const ready = { ...caster, resources: inspire(caster.resources) };
    const magic = new Magic(
      new Combat(loadedRoller([2, 15, 6]), {
        decide: (kind) => (kind === 'reroll' ? 0 : null) as never,
      }),
      SPELLS,
    );
    const { casting, state } = await cast(
      magic,
      await begin(ready, fighter('bo')),
      'bolt',
      { targets: [{ id: 'bo', distance: 30 }] },
    );
    expect(casting.outcomes[0].affected).toBe(true);
    const { resources } = state.combatants['ana'];
    expect(resourceLeft(resources, HEROIC_INSPIRATION)).toBe(0);
  });
});

it('leaves an area that lasts to the game, without a map', async () => {
  const area = { shape: 'sphere', size: 20 } as const;
  const save = { ability: 'dexterity' } as const;
  const both = { ...base, level: 1, area, save, damage: fire('1d6') };
  const magic = setUp(
    [4, 5, 3, 6],
    catalog({
      storm: { ...both, lasting: {} },
      ring: { ...both, lasting: { on: ['enter'] } },
    }),
  );
  const prepared = ['storm', 'ring'];
  const state = await begin(mage({ prepared }), fighter('bo'));
  const bo = { targets: ['bo'] };
  // Nobody there, so no dice either.
  expect((await cast(magic, state, 'storm')).casting.outcomes).toEqual([]);
  const storm = await cast(magic, state, 'storm', bo);
  expect(storm.casting.outcomes[0].damage?.result?.total).toBe(4);
  // It waits for someone to come in.
  const { casting } = await cast(magic, state, 'ring', bo);
  expect(casting.outcomes).toMatchObject([{ id: 'bo', affected: false }]);
  await play(state, async (ctx) => {
    const plan = magic.plan(ctx, 'ana', 'ring');
    const run = await magic.affect(ctx, plan, [{ id: 'bo', distance: 5 }]);
    expect(run).toMatchObject({
      value: [{ affected: true, damage: { result: { total: 3 } } }],
    });
  });
});
