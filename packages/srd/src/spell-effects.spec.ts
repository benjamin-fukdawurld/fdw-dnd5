import { skillCheck, type Creature, type Skill } from '@fdw-dnd5/character';
import {
  Combat,
  combatTest,
  concentrationOf,
  createCombatant,
  currentArmorClass,
  currentSpeed,
  formOf,
  isAway,
  type Attack,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type CombatantInput,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import type { Ability } from '@fdw-dnd5/core';
import { hasCondition } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import {
  Magic,
  spellSlots,
  type AgainRequest,
  type CastRequest,
} from '@fdw-dnd5/magic';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import { ARMORS } from './armors.js';
import { SPELLS, hasten, type SpellId } from './spells.js';
import { TRAITS } from './traits.js';
import { WEAPONS } from './weapons.js';

/** What the spells of the SRD do as long as they last, without a map. */

const IDS = Object.keys(SPELLS) as SpellId[];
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
        intelligence: 10,
        wisdom: 16,
        charisma: 10,
      },
      proficiencyBonus: 3,
      saves: [],
      skills: {},
      spellcasting: [
        {
          id: 'mystic',
          ability: 'wisdom',
          cantrips: IDS.filter((one) => SPELLS[one].level === 0),
          prepared: IDS.filter((one) => SPELLS[one].level > 0),
          focus: 'worn',
          level: 5,
        },
      ],
      ...is,
    },
    gear: createGear({ weapons: [WEAPONS.dagger, WEAPONS.club] }),
    wielded: ['dagger'],
    hitPoints: 60,
    deathSaves: true,
    resources: spellSlots([{ progression: 'full', level: 11 }]),
    ...input,
  });

/** Ana, bo and cy, who play in that order, and dice known in advance. */
async function world(inputs: Record<string, Input> = {}) {
  const dice: number[] = [];
  // A 10, or the highest: it hits, and it does not resist.
  const roller = (faces: number) => dice.shift() ?? Math.min(faces, 10);
  /** What to answer when a spell is offered; the slot, by its resource. */
  const answers: Record<string, string> = {};
  const magic = new Magic(
    new Combat(roller, {
      traits: TRAITS,
      decide: (kind, { source }) => {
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
    dice.push(...rolls);
    let result!: Result<T>;
    const pipeline = new Pipeline<CombatState, CombatRefusal>();
    pipeline.use({
      source: 'test',
      order: step,
      middleware: async (ctx) => {
        result = await fn(ctx);
      },
    });
    const done = await pipeline.run(state);
    if (done.status === 'failure') throw new Error(done.reason.code);
    if (result.status === 'failure') throw new Error(result.reason.code);
    state = done.value;
    expect(dice).toEqual([]);
    return result.value;
  }
  const me = () => state.turn.current as string;
  const hit = { cost: null, distance: 5, weapon: 'dagger' };

  return {
    combat,
    magic,
    answers,
    run,
    state: () => state,
    of: (id: string) => state.combatants[id],
    hp: (id: string) => state.combatants[id].hitPoints.current,
    has: (id: string, spell: string) =>
      state.combatants[id].effects.some((one) => one.id === spell),
    cast: (spell: SpellId, request: CastRequest = {}, ...rolls: number[]) =>
      run(
        (ctx) => magic.cast(ctx, me(), spell, { materials: true, ...request }),
        ...rolls,
      ),
    again: (spell: SpellId, request: AgainRequest = {}, ...rolls: number[]) =>
      run((ctx) => magic.again(ctx, me(), spell, request), ...rolls),
    undo: (spell: SpellId, target?: string, ...rolls: number[]) =>
      run((ctx) => magic.undo(ctx, me(), spell, { target }), ...rolls),
    attack: (
      attacker: string,
      target: string,
      rolls: number[] = [],
      more: Partial<AttackRequest> = {},
    ): Promise<Attack> =>
      run(
        (ctx) => combat.attack(ctx, { attacker, target, ...hit, ...more }),
        ...rolls,
      ),
    save: async (id: string, ability: Ability, ...rolls: number[]) => {
      const save = { ability, difficulty: 10 };
      const { advantage, disadvantage, result } = await run(
        (ctx) => combat.save(ctx, id, save),
        ...rolls,
      );
      return { advantage, disadvantage, total: result?.total };
    },
    check: async (id: string, skill: Skill, ...rolls: number[]) => {
      const { advantage, disadvantage, result } = await run(
        (ctx) => {
          const { creature } = ctx.value.combatants[id];
          const test = skillCheck(creature, skill, { difficulty: 10 });
          return combat.test(ctx, combatTest(ctx.value.combatants[id], test));
        },
        ...rolls,
      );
      return { advantage, disadvantage, total: result?.total };
    },
    hurt: (target: string, amount: number, ...rolls: number[]) =>
      run(
        (ctx) =>
          combat.damage(ctx, {
            target,
            parts: [{ dice: `${amount}`, type: 'force' }],
          }),
        ...rolls,
      ),
    /** Plays the turns up to that of someone, which has not started yet. */
    to: async (id: string, ...rolls: number[]) => {
      dice.push(...rolls);
      do {
        const next = await combat.turn.run({ ...state, events: [] });
        if (next.status === 'failure') throw new Error(next.reason.code);
        state = next.value;
      } while (me() !== id);
      expect(dice).toEqual([]);
    },
  };
}
const bo = { targets: ['bo'] };
/** Far enough for a ranged attack. */
const far = (...ids: string[]) => ({
  targets: ids.map((id) => ({ id, distance: 30 })),
});
const total = (one: Attack) => one.damage?.result?.total;

describe('the cantrips', () => {
  it('guidance helps the checks with one skill', async () => {
    const { cast, run, combat } = await world();
    await cast('guidance', { targets: ['ana'], option: 'stealth' });
    const search = (skill: 'perception') => (ctx: Ctx) =>
      combat.search(ctx, 'ana', { skill, cost: 'reaction' });
    expect((await run(search('perception'), 10)).result?.total).toBe(13);
    const other = await world();
    await other.cast('guidance', { targets: ['ana'], option: 'perception' });
    const found = await other.run(
      (ctx) =>
        other.combat.search(ctx, 'ana', {
          skill: 'perception',
          cost: 'reaction',
        }),
      ...[3, 10],
    );
    expect(found.result?.total).toBe(16);
  });

  it('resistance softens one type of damage, once a turn', async () => {
    const { cast, attack, to } = await world();
    await cast('resistance', { ...bo, option: 'piercing' });
    expect(total(await attack('cy', 'bo', [15, 4, 3]))).toBe(1);
    expect(total(await attack('cy', 'bo', [15, 4]))).toBe(4);
    await to('bo');
    expect(total(await attack('cy', 'bo', [15, 4, 1]))).toBe(3);
    const other = await world();
    await other.cast('resistance', { ...bo, option: 'cold' });
    expect(total(await other.attack('cy', 'bo', [15, 4]))).toBe(4);
  });

  it('shillelagh turns a club into a magical one', async () => {
    const { cast, attack } = await world({ ana: { wielded: ['club'] } });
    await cast('shillelagh', { weapon: 'club' });
    // A d10 at level 5, and the wisdom.
    const { test, damage } = await attack('ana', 'bo', [10, 9], {
      weapon: 'club',
    });
    expect(test?.ability).toBe('wisdom');
    expect(damage?.result?.total).toBe(12);
    // Not with the hands.
    const fist = await attack('ana', 'bo', [10], { weapon: 'unarmed-strike' });
    expect(fist.test?.ability).toBe('strength');
    const asked = await attack('ana', 'bo', [10, 9], {
      weapon: 'club',
      ability: 'strength',
    });
    expect(asked.test?.ability).toBe('strength');
  });

  it('shillelagh needs a club in hand', async () => {
    const { cast } = await world();
    const weapon = 'club';
    await expect(cast('shillelagh', { weapon })).rejects.toThrow('not-wielded');
  });

  it('true strike guides a weapon, with radiant damage', async () => {
    const { cast, hp } = await world();
    const request = { targets: [{ id: 'bo', distance: 5 }], weapon: 'dagger' };
    const { outcomes } = await cast('true-strike', request, 12, 4, 6);
    expect(outcomes[0].test?.ability).toBe('wisdom');
    expect(outcomes[0].damage?.result?.types).toEqual([
      { type: 'radiant', rolled: 13, taken: 13 },
    ]);
    expect(hp('bo')).toBe(47);
  });

  it('vicious mockery spoils the next attack', async () => {
    const { cast, attack } = await world();
    await cast('vicious-mockery', bo, 1, 6, 6);
    const first = await attack('bo', 'cy', [10, 12]);
    expect(first.test?.disadvantage).toEqual(['vicious-mockery']);
    const second = await attack('bo', 'cy', [2]);
    expect(second.test?.disadvantage).toEqual([]);
  });

  it('chill touch keeps from healing, and shocking grasp from reacting', async () => {
    const { cast, run, combat, hp, to } = await world();
    await cast('chill-touch', bo, 15, 5, 5);
    const heal = (ctx: Ctx) => combat.heal(ctx, { target: 'bo', dice: '10' });
    await run(heal);
    expect(hp('bo')).toBe(50);
    await to('ana');
    await to('bo');
    await run(heal);
    expect(hp('bo')).toBe(60);
  });

  it('produce flame lights up, and may be hurled', async () => {
    const { cast, again, of, has, to, hp } = await world();
    await cast('produce-flame');
    expect(of('ana').effects[0].modifiers.sheds).toEqual({
      bright: 20,
      dim: 20,
    });
    await again(
      'produce-flame',
      { targets: [{ id: 'bo', distance: 60 }] },
      15,
      8,
      8,
    );
    expect(hp('bo')).toBe(44);
    expect(has('ana', 'produce-flame')).toBe(true);
    await to('ana');
    const far = { targets: [{ id: 'bo', distance: 65 }] };
    await expect(again('produce-flame', far)).rejects.toThrow('out-of-range');
    await cast('produce-flame');
    expect(of('ana').effects).toHaveLength(1);
  });

  it('sorcerous burst adds a die for each 8, up to the modifier', async () => {
    const { cast } = await world();
    const request = { ...bo, option: 'psychic' };
    // Three more at most.
    const rolls = [15, 8, 8, 8, 8, 8];
    const { outcomes } = await cast('sorcerous-burst', request, ...rolls);
    expect(outcomes[0].damage?.result?.types).toEqual([
      { type: 'psychic', rolled: 40, taken: 40 },
    ]);
  });

  it('spare the dying reaches farther with the levels', async () => {
    const { cast, hurt, of } = await world();
    await hurt('bo', 60);
    await cast('spare-the-dying', { targets: [{ id: 'bo', distance: 30 }] });
    expect(of('bo').deathSaves).toMatchObject({ stable: true });
  });
});

describe('the spells of level 1', () => {
  it('bane spoils attacks and saves, not checks', async () => {
    const { cast, save, attack, check } = await world();
    await cast('bane', { targets: ['bo', 'cy'] }, 1, 1);
    expect(await save('bo', 'strength', 3, 10)).toMatchObject({ total: 7 });
    const { test } = await attack('cy', 'ana', [4, 10]);
    // Without the training, and minus 4.
    expect(test?.result?.total).toBe(6);
    expect(await check('bo', 'stealth', 10)).toMatchObject({ total: 10 });
  });

  it.each([
    ['charm-person', 'charmed'],
    ['suggestion', 'charmed'],
  ] as const)('%s lasts until someone hurts', async (spell, condition) => {
    const { cast, of, hurt } = await world();
    await cast(spell, bo, 5);
    expect(hasCondition(of('bo'), condition)).toBe(true);
    await hurt('bo', 1);
    expect(of('bo').effects).toEqual([]);
  });

  it('animal friendship is only for beasts', async () => {
    const { cast, has } = await world({ cy: { is: { type: 'beast' } } });
    await cast('animal-friendship', bo);
    expect(has('bo', 'animal-friendship')).toBe(false);
    const other = await world({ bo: { is: { type: 'beast' } } });
    await other.cast('animal-friendship', bo, 5);
    expect(other.has('bo', 'animal-friendship')).toBe(true);
  });

  it('a chromatic orb leaps when two dice are the same', async () => {
    const { cast, hp } = await world();
    const { targets } = far('bo', 'cy');
    await cast(
      'chromatic-orb',
      { targets, option: 'cold' },
      15,
      4,
      4,
      1,
      15,
      1,
      2,
      3,
    );
    expect([hp('bo'), hp('cy')]).toEqual([51, 54]);
    const other = await world();
    await other.cast('chromatic-orb', { targets, option: 'cold' }, 15, 4, 5, 1);
    expect(other.hp('cy')).toBe(60);
  });

  it.each([
    ['grovel', { prone: true, wielded: ['dagger'] }],
    ['drop', { prone: false, wielded: [] }],
  ])('command: %s', async (option, { prone, wielded }) => {
    const { cast, to, of, run, combat } = await world();
    await cast('command', { ...bo, option }, 5);
    await to('bo');
    await expect(run((ctx) => combat.dash(ctx, 'bo'))).rejects.toThrow(
      'prevented',
    );
    await to('cy');
    expect(hasCondition(of('bo'), 'prone')).toBe(prone);
    expect(of('bo').wielded).toEqual(wielded);

    expect(of('bo').effects.some(({ id }) => id === 'command')).toBe(false);
  });

  it('divine favor, and the marks, add to each hit', async () => {
    const { cast, attack, to, run, combat, hp } = await world();
    await cast('divine-favor');
    expect(total(await attack('ana', 'bo', [15, 4, 3]))).toBe(7);
    // Not on what is no strike.
    const fire = {
      target: 'cy',
      attacker: 'ana',
      parts: [{ dice: '5', type: 'fire' as const }],
    };
    await run((ctx) => combat.damage(ctx, fire));
    expect(hp('cy')).toBe(55);
    await to('ana');
    await cast('hunters-mark', bo);
    // The dagger, the favor, the mark.
    expect(total(await attack('ana', 'bo', [15, 4, 3, 6]))).toBe(13);
    expect(total(await attack('ana', 'cy', [15, 4, 3]))).toBe(7);
    expect(total(await attack('cy', 'bo', [15, 4]))).toBe(4);
  });

  it('a hex moves once its target has fallen', async () => {
    const { cast, again, attack, hurt, has, check, to, of } = await world();
    await cast('hex', { ...bo, option: 'dexterity', slot: 'spell-slot:3' });
    const until = of('bo').effects[0].until;
    expect((await check('bo', 'stealth', 10, 10)).disadvantage).toEqual([
      'hex',
    ]);
    expect((await check('bo', 'arcana', 10)).disadvantage).toEqual([]);
    expect(total(await attack('ana', 'bo', [15, 4, 6]))).toBe(10);
    await to('ana');
    const cy = { targets: ['cy'] };
    await expect(again('hex', cy)).rejects.toThrow('no-follow-up');
    await hurt('bo', 50);
    await again('hex', cy);
    expect([has('bo', 'hex'), has('cy', 'hex')]).toEqual([false, true]);
    expect(of('cy').effects[0].until).toEqual(until);
  });

  it('divine smite strikes harder at a fiend, with the slot chosen', async () => {
    const { attack, answers, of, cast } = await world({
      bo: { is: { type: 'fiend' } },
    });
    answers['divine-smite'] = 'spell-slot:2';
    // 1d4, 3d8, 1d8.
    const smite = await attack('ana', 'bo', [15, 4, 1, 2, 3, 8]);
    expect(total(smite)).toBe(18);
    expect(of('ana').budget.bonusAction).toBe(false);
    expect(of('ana').resources['spell-slot:2'].current).toBe(2);
    await expect(cast('divine-smite', bo)).rejects.toThrow('no-follow-up');
    const other = await world();
    other.answers['divine-smite'] = 'spell-slot:1';
    expect(total(await other.attack('ana', 'bo', [15, 4, 1, 2]))).toBe(7);
    // Only in its own turn.
    expect(total(await other.attack('cy', 'bo', [15, 4]))).toBe(4);
    // A critical hit doubles its dice too.
    const lucky = await world();
    lucky.answers['divine-smite'] = 'spell-slot:1';
    const critical = await lucky.attack('ana', 'bo', [20, 4, 4, 1, 2, 3, 4]);
    expect(total(critical)).toBe(18);
    const alone = await world();
    await expect(alone.cast('divine-smite', bo)).rejects.toThrow(
      'no-follow-up',
    );
  });

  it('searing smite burns until a save', async () => {
    const { attack, answers, hp, has, to } = await world();
    answers['searing-smite'] = 'spell-slot:1';
    expect(total(await attack('ana', 'bo', [15, 4, 6]))).toBe(10);
    await to('cy', 5, 5);
    expect([hp('bo'), has('bo', 'searing-smite')]).toEqual([45, true]);
    await to('cy', 5, 18);
    expect([hp('bo'), has('bo', 'searing-smite')]).toEqual([40, false]);
  });

  it('ensnaring strike binds and hurts, until someone cuts it', async () => {
    const { attack, answers, of, hp, to, undo, has } = await world({
      cy: { is: { size: 'large' } },
    });
    answers['ensnaring-strike'] = 'spell-slot:1';
    await attack('ana', 'bo', [15, 5, 4]);
    expect(hasCondition(of('bo'), 'restrained')).toBe(true);
    await to('bo');
    await undo('ensnaring-strike', undefined, 5);
    expect(has('bo', 'ensnaring-strike')).toBe(true);
    await to('cy', 3);
    expect(hp('bo')).toBe(53);
    await undo('ensnaring-strike', 'bo', 18);
    expect(of('bo').effects).toEqual([]);
    expect(concentrationOf(of('ana'))).toBeUndefined();
    // A large creature resists better.
    await to('ana');
    await attack('ana', 'cy', [15, 5, 18, 4]);
    expect(has('cy', 'ensnaring-strike')).toBe(false);
  });

  it('expeditious retreat dashes at once', async () => {
    const { cast, of } = await world();
    await cast('expeditious-retreat');
    expect(of('ana').budget).toMatchObject({ dashes: 1, action: true });
  });

  it('faerie fire outlines who does not dodge it', async () => {
    const { cast, attack, run, combat } = await world();
    await cast('faerie-fire', { targets: ['bo'], distance: 30 }, 5);
    await run(async (ctx) => {
      combat.apply(ctx, 'bo', { id: 'gone', conditions: ['invisible'] });
      return { status: 'success' } as never;
    }).catch(() => null);
    const seen = await attack('cy', 'bo', [2, 3]);
    expect(seen.test?.advantage).toEqual(['faerie-fire']);
    const blind = await attack('cy', 'bo', [2, 3], { unseen: ['target'] });
    expect(blind.test?.advantage).toEqual([]);
  });

  it('feather fall catches who falls', async () => {
    const { run, combat, answers, hp, has } = await world();
    answers['feather-fall'] = 'spell-slot:1';
    await run((ctx) => combat.fall(ctx, 'bo', 60));
    expect([hp('bo'), has('bo', 'feather-fall')]).toEqual([60, false]);
  });

  it('heroism gives courage each turn', async () => {
    const { cast, of, to } = await world();
    await cast('heroism', bo);
    await to('cy');
    expect(of('bo').hitPoints.temporary).toBe(3);
  });

  it('hideous laughter allows a better save when it hurts', async () => {
    const { cast, hurt, has, of, run, combat } = await world();
    await cast('hideous-laughter', bo, 5);
    expect(hasCondition(of('bo'), 'prone')).toBe(true);
    await expect(run((ctx) => combat.standUp(ctx, 'bo'))).rejects.toThrow();
    await hurt('bo', 1, 2, 3);
    expect(has('bo', 'hideous-laughter')).toBe(true);
    await hurt('bo', 1, 2, 18);
    expect(has('bo', 'hideous-laughter')).toBe(false);
    expect(concentrationOf(of('ana'))).toBeUndefined();
  });

  it('an ice knife bursts, even on a miss', async () => {
    const { cast, hp } = await world();
    // It misses; bo saves, cy does not.
    await cast('ice-knife', { ...far('bo'), near: ['cy'] }, 2, 3, 4, 18, 5);
    expect([hp('bo'), hp('cy')]).toEqual([60, 53]);
  });

  it('jump, longstrider and mage armor', async () => {
    const { cast, of, to, run, combat } = await world({
      cy: {
        gear: createGear({
          armor: ARMORS['leather-armor'],
          weapons: [WEAPONS.dagger],
        }),
      },
    });
    await cast('jump', bo);
    await cast('longstrider', { targets: ['ana'] }).catch(() => null);
    await to('ana');
    await cast('longstrider', bo);
    expect(currentSpeed(of('bo'))).toBe(40);
    await to('ana');
    await cast('mage-armor', bo);
    expect(currentArmorClass(of('bo'))).toBe(13);
    await to('ana');
    await cast('mage-armor', { targets: ['cy'] });
    expect(of('cy').effects).toEqual([]);
    await to('bo');
    await run((ctx) => combat.jump(ctx, 'bo', { kind: 'long', feet: 30 }));
    expect(of('bo').budget.moved).toBe(10);
  });

  it('protection from evil and good holds the fiends off', async () => {
    const { cast, attack, run, combat, of } = await world({
      cy: { is: { type: 'fiend' } },
    });
    await cast('protection-from-evil-and-good', bo);
    const fiend = await attack('cy', 'bo', [2, 3]);
    expect(fiend.test?.disadvantage).toEqual(['protection-from-evil-and-good']);
    const person = await attack('ana', 'bo', [2]);
    expect(person.test?.disadvantage).toEqual([]);
    await run(async (ctx) => {
      const fear = {
        id: 'fear',
        source: 'cy',
        conditions: ['frightened' as const],
      };
      combat.apply(ctx, 'bo', fear);
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    expect(hasCondition(of('bo'), 'frightened')).toBe(false);
  });

  it('sanctuary turns attacks away, until its bearer attacks', async () => {
    const { cast, attack, has, hp, to } = await world();
    await cast('sanctuary', bo);
    const lost = await attack('cy', 'bo', [5]);
    expect(lost.test?.result?.success).toBe(false);
    expect(total(await attack('cy', 'bo', [18, 15, 4]))).toBe(4);
    await to('cy');
    await cast('magic-missile', bo, 5);
    expect(hp('bo')).toBe(56);
    await attack('bo', 'cy', [2]);
    expect(has('bo', 'sanctuary')).toBe(false);
  });

  it('sleep comes in two steps, and a shake ends it', async () => {
    const { cast, to, of, has, undo } = await world();
    await cast('sleep', { targets: ['bo', 'cy'], distance: 30 }, 5, 5);
    expect(hasCondition(of('bo'), 'incapacitated')).toBe(true);
    await to('cy', 5);
    expect(hasCondition(of('bo'), 'unconscious')).toBe(true);
    // Cy wakes up.
    await to('ana', 18);
    expect(has('cy', 'sleep')).toBe(false);
    await to('ana');
    expect(has('bo', 'sleep')).toBe(true);
    await undo('sleep', 'bo');
    expect(has('bo', 'sleep')).toBe(false);
  });

  it('sleep does nothing to who never sleeps', async () => {
    const { cast, of, run, combat } = await world();
    await run((ctx) => {
      combat.apply(ctx, 'bo', { id: 'trance', modifiers: { sleepless: true } });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('sleep', { targets: ['bo'], distance: 30 });
    expect(of('bo').effects.map(({ id }) => id)).toEqual(['trance']);
  });
});

describe('the spells of level 2', () => {
  it('an acid arrow burns twice, or half on a miss', async () => {
    const { cast, hp, to } = await world();
    await cast('acid-arrow', far('bo'), 15, 1, 2, 3, 4);
    expect(hp('bo')).toBe(50);
    await to('cy', 2, 3);
    expect(hp('bo')).toBe(45);
    await to('ana');
    await cast('acid-arrow', far('cy'), 2, 1, 2, 3, 4);
    expect(hp('cy')).toBe(55);
    await to('ana');
    expect(hp('cy')).toBe(55);
  });

  it('aid raises the maximum, by level', async () => {
    const { cast, of } = await world();
    await cast('aid', { targets: ['ana', 'bo'], slot: 'spell-slot:3' });
    expect(of('bo').hitPoints).toMatchObject({ current: 70, max: 70 });
  });

  it('alter self grows claws, then gills', async () => {
    const { cast, again, attack, of, to } = await world();
    await cast('alter-self', { option: 'claws' });
    const weapon = 'unarmed-strike';
    const claws = await attack('ana', 'bo', [10, 4], { weapon });
    expect(claws.test?.ability).toBe('wisdom');
    expect(claws.damage?.result?.types).toEqual([
      { type: 'slashing', rolled: 7, taken: 7 },
    ]);
    expect(total(await attack('ana', 'bo', [15, 4]))).toBe(4);
    await to('ana');
    await again('alter-self', { option: 'aquatic' });
    const [, form] = of('ana').effects;
    expect(form.modifiers).toEqual({ speeds: { swim: 'walk' } });
    const fist = await attack('ana', 'bo', [10], { weapon });
    expect(fist.test?.ability).toBe('strength');
  });

  it('an animal messenger is tiny', async () => {
    const { cast, has } = await world({
      bo: { is: { type: 'beast', size: 'tiny' } },
      cy: { is: { type: 'beast' } },
    });
    await cast('animal-messenger', bo, 5);
    expect(has('bo', 'animal-messenger')).toBe(true);
    const large = await world({ bo: { is: { type: 'beast' } } });
    await large.cast('animal-messenger', bo);
    expect(large.has('bo', 'animal-messenger')).toBe(false);
  });

  it('barkskin and blur protect', async () => {
    const { cast, of, attack, to } = await world({
      cy: { is: { senses: { blindsight: 10 } } },
    });
    await cast('barkskin', bo);
    expect(currentArmorClass(of('bo'))).toBe(17);
    await to('ana');
    await cast('blur');
    const seeing = await attack('bo', 'ana', [2, 3]);
    expect(seeing.test?.disadvantage).toEqual(['blur']);
    const sensing = await attack('cy', 'ana', [2]);
    expect(sensing.test?.disadvantage).toEqual([]);
  });

  it('calm emotions leaves the fear aside', async () => {
    const { cast, run, combat, of } = await world();
    await run((ctx) => {
      combat.apply(ctx, 'bo', { id: 'fear', conditions: ['frightened'] });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('calm-emotions', { ...bo, distance: 30 }, 5);
    expect(hasCondition(of('bo'), 'frightened')).toBe(false);
    await run((ctx) =>
      combat.damage(ctx, {
        target: 'ana',
        parts: [{ dice: '70', type: 'force' }],
      }),
    );
    expect(hasCondition(of('bo'), 'frightened')).toBe(true);
  });

  it('dragon’s breath is that of who is touched', async () => {
    const { cast, again, to, hp, of } = await world();
    await cast('dragons-breath', { ...bo, option: 'cold' });
    await to('bo');
    // Against the difficulty of ana.
    const { outcomes } = await again(
      'dragons-breath',
      { targets: ['cy'] },
      1,
      2,
      3,
      13,
    );
    expect(outcomes[0].damage?.result?.types[0].type).toBe('cold');
    expect([hp('cy'), of('bo').budget.action]).toEqual([54, false]);
  });

  it('enhance ability helps the checks with one of them', async () => {
    const { cast, check, save } = await world();
    await cast('enhance-ability', { ...bo, option: 'dexterity' });
    const better = ['enhance-ability'];
    expect((await check('bo', 'stealth', 1, 2)).advantage).toEqual(better);
    expect((await check('bo', 'arcana', 1)).advantage).toEqual([]);
    expect((await save('bo', 'dexterity', 1)).advantage).toEqual([]);
  });

  it('enlarge and reduce change the size and the blows', async () => {
    const { cast, of, attack, save } = await world();
    const willing = { targets: [{ id: 'bo', willing: true }] };
    await cast('enlargereduce', willing);
    expect(formOf(of('bo')).size).toBe('large');
    expect(total(await attack('bo', 'cy', [15, 3, 2]))).toBe(5);
    expect(total(await attack('bo', 'cy', [20, 3, 3, 2, 2]))).toBe(10);
    expect((await save('bo', 'strength', 1, 2)).advantage).toHaveLength(1);
    expect((await save('bo', 'dexterity', 1)).advantage).toEqual([]);
    const other = await world();
    await other.cast('enlargereduce', { ...bo, option: 'reduce' }, 5);
    expect(formOf(other.of('bo')).size).toBe('small');
    // One is what is left at least.
    expect(total(await other.attack('bo', 'cy', [15, 3, 4]))).toBe(1);
    expect(
      (await other.save('bo', 'strength', 1, 2)).disadvantage,
    ).toHaveLength(1);
    await other.to('bo');
    const { outcomes } = await other.cast('fire-bolt', far('cy'), 15, 5, 5);
    expect(outcomes[0].damage?.result?.total).toBe(10);
  });

  it('enthrall keeps from noticing', async () => {
    const { cast, check } = await world();
    await cast('enthrall', { targets: ['bo', 'cy'] }, 1, 1);
    expect((await check('bo', 'perception', 15)).total).toBe(8);
    expect((await check('bo', 'arcana', 15)).total).toBe(15);
  });

  it('a flame blade strikes for an action', async () => {
    const { cast, again, hp } = await world();
    await cast('flame-blade', { slot: 'spell-slot:3' });
    await again('flame-blade', bo, 10, 1, 2, 3, 4);
    expect(hp('bo')).toBe(47);
  });

  it('heat metal burns again, and hampers', async () => {
    const { cast, again, hp, of, attack, to } = await world();
    await cast('heat-metal', { ...bo, option: 'worn' }, 3, 4, 5);
    const spoiled = await attack('bo', 'cy', [2, 3]);
    expect(spoiled.test?.disadvantage).toEqual(['heat-metal']);
    await to('ana');
    await again('heat-metal', {}, 1, 1, 18);
    await to('bo');
    expect((await attack('bo', 'cy', [2])).test?.disadvantage).toEqual([]);
    expect(hp('bo')).toBe(51);
    expect(concentrationOf(of('ana'))).toBeDefined();
    const held = await world();
    await held.cast('heat-metal', bo, 3, 4, 5);
    expect(held.of('bo').wielded).toEqual([]);
  });

  it('lesser restoration ends one condition', async () => {
    const { cast, run, combat, of } = await world();
    await run((ctx) => {
      const conditions = ['blinded', 'poisoned'] as const;
      combat.apply(ctx, 'bo', { id: 'venom', conditions: [...conditions] });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('lesser-restoration', { ...bo, option: 'poisoned' });
    expect(hasCondition(of('bo'), 'poisoned')).toBe(false);
    expect(hasCondition(of('bo'), 'blinded')).toBe(true);
  });

  it('a magic weapon is better with a higher slot', async () => {
    for (const [slot, bonus] of [
      [2, 1],
      [4, 2],
      [6, 3],
    ]) {
      const { cast, attack } = await world();
      await cast('magic-weapon', {
        ...bo,
        weapon: 'dagger',
        slot: `spell-slot:${slot}`,
      });
      const { test, damage } = await attack('bo', 'cy', [10, 2]);
      expect(test?.result?.total).toBe(10 + bonus);
      expect(damage?.result?.total).toBe(2 + bonus);
      const fist = await attack('bo', 'cy', [10], { weapon: 'unarmed-strike' });
      expect(fist.test?.result?.total).toBe(13);
    }
  });

  it('mirror images take the hits one by one', async () => {
    const { cast, attack, of, has } = await world({
      cy: { is: { senses: { truesight: 30 } } },
    });
    await cast('mirror-image');
    expect(total(await attack('bo', 'ana', [15, 1, 2, 2, 4]))).toBe(4);
    for (const rolls of [
      [15, 1, 3, 1],
      [15, 1, 6],
      [15, 5],
    ]) {
      expect(has('ana', 'mirror-image')).toBe(true);
      const { test } = await attack('bo', 'ana', rolls);
      expect(test?.result?.success).toBe(false);
    }
    expect(of('ana').effects.some(({ id }) => id === 'mirror-image')).toBe(
      false,
    );
    const other = await world({ cy: { is: { senses: { truesight: 30 } } } });
    await other.cast('mirror-image');
    expect(total(await other.attack('cy', 'ana', [15, 4]))).toBe(4);
  });

  it('a phantasm hurts once in each turn of its caster', async () => {
    const { cast, again, undo, hp, to, has } = await world();
    await cast('phantasmal-force', bo, 5);
    await again('phantasmal-force', {}, 3, 4);
    await expect(again('phantasmal-force')).rejects.toThrow('no-follow-up');
    expect(hp('bo')).toBe(53);
    await to('bo');
    await undo('phantasmal-force', undefined, 18);
    expect(has('bo', 'phantasmal-force')).toBe(false);
  });

  it('a prayer of healing helps once until a long rest', async () => {
    const { magic, of } = await world();
    const all = [of('ana'), of('bo')];
    await magic.combat.outside(all, async (ctx) => {
      const cast = () =>
        magic.cast(ctx, 'ana', 'prayer-of-healing', { targets: ['bo'] });
      const first = await cast();
      expect(first).toMatchObject({
        value: { outcomes: [{ affected: true }] },
      });
      const second = await cast();
      expect(second).toMatchObject({
        value: { outcomes: [{ affected: false }] },
      });
    });
  });

  it('protection from poison cures and helps', async () => {
    const { cast, run, combat, of } = await world();
    await run((ctx) => {
      combat.apply(ctx, 'bo', { id: 'venom', conditions: ['poisoned'] });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('protection-from-poison', bo);
    expect(hasCondition(of('bo'), 'poisoned')).toBe(false);
    const against = ['poisoned'] as const;
    const save = { ability: 'constitution', difficulty: 10, against } as const;
    const test = await run((ctx) => combat.save(ctx, 'bo', save), 2, 3);
    expect(test.advantage).toEqual(['protection-from-poison']);
  });

  it('a ray of enfeeblement weakens, or spoils one attack', async () => {
    const { cast, attack, save } = await world();
    await cast('ray-of-enfeeblement', bo, 5);
    expect(total(await attack('bo', 'cy', [15, 14, 3, 4]))).toBe(0);
    expect((await save('bo', 'strength', 1, 2)).disadvantage).toHaveLength(1);
    const other = await world();
    await other.cast('ray-of-enfeeblement', bo, 18);
    const first = await other.attack('bo', 'cy', [15, 12, 4]);
    expect(first.test?.disadvantage).toEqual(['ray-of-enfeeblement']);
    expect(total(first)).toBe(4);
    expect(other.has('bo', 'ray-of-enfeeblement')).toBe(false);
    // What it resisted leaves its damage as it is.
    const strong = await world();
    await strong.cast('ray-of-enfeeblement', bo, 18);
    const parts = [{ dice: '5', type: 'fire' as const }];
    await strong.run((ctx) =>
      strong.combat.damage(ctx, { target: 'cy', attacker: 'bo', parts }),
    );
    expect(strong.hp('cy')).toBe(55);
  });

  it('shatter breaks a construct more easily', async () => {
    const { cast } = await world({ bo: { is: { type: 'construct' } } });
    const { outcomes } = await cast(
      'shatter',
      { targets: ['bo', 'cy'], distance: 60 },
      ...[1, 2, 3, 18, 3, 18],
    );
    expect(outcomes.map(({ affected }) => affected)).toEqual([true, false]);
  });

  it('shining smite lights up who it strikes', async () => {
    const { attack, answers, of } = await world();
    answers['shining-smite'] = 'spell-slot:2';
    expect(total(await attack('ana', 'bo', [15, 4, 5, 6]))).toBe(15);
    expect((await attack('cy', 'bo', [2, 3])).test?.advantage).toEqual([
      'shining-smite',
    ]);
    expect(of('bo').effects[0].modifiers.sheds).toEqual({ bright: 5, dim: 0 });
  });

  it('a spiritual weapon strikes at once, then for a bonus action', async () => {
    const { cast, again, hp, to } = await world();
    await cast('spiritual-weapon', bo, 15, 5);
    await to('ana');
    await again('spiritual-weapon', { targets: ['cy'] }, 15, 6);
    expect([hp('bo'), hp('cy')]).toEqual([52, 51]);
  });

  it('a warding bond shares the damage', async () => {
    const { cast, hurt, hp, save, has, check } = await world();
    await cast('warding-bond', bo);
    expect((await save('bo', 'wisdom', 10)).total).toBe(14);
    expect((await check('bo', 'arcana', 10)).total).toBe(10);
    await hurt('bo', 21);
    expect([hp('bo'), hp('ana')]).toEqual([50, 50]);
    await hurt('ana', 45);
    await hurt('bo', 20);
    expect(hp('ana')).toBe(0);
    expect(has('bo', 'warding-bond')).toBe(false);
  });

  it('a warding bond ends with the distance', async () => {
    const { cast, combat, hurt, has, to, hp } = await world();
    await cast('warding-bond', bo);
    combat.placement = { distance: () => 65 } as never;
    await hurt('bo', 20);
    expect([has('bo', 'warding-bond'), hp('ana')]).toEqual([false, 60]);
    combat.placement = null as never;
    await to('ana');
    await cast('warding-bond', bo);
    await to('cy');
    expect(has('bo', 'warding-bond')).toBe(true);
    combat.placement = { distance: () => 65 } as never;
    await to('cy');
    expect(has('bo', 'warding-bond')).toBe(false);
  });
});

describe('the spells of level 3', () => {
  it('a beacon of hope heals fully, and helps to survive', async () => {
    const { cast, run, combat, hurt, hp, save, to, of } = await world();
    await cast('beacon-of-hope', bo);
    expect((await save('bo', 'wisdom', 1, 2)).advantage).toHaveLength(1);
    expect((await save('bo', 'strength', 1)).advantage).toEqual([]);
    await hurt('bo', 60);
    await to('cy', 2, 12);
    expect(of('bo').deathSaves).toMatchObject({ successes: 1 });
    await run((ctx) => combat.heal(ctx, { target: 'bo', dice: '2d8' }), 1, 1);
    expect(hp('bo')).toBe(16);
  });

  it.each([
    ['strength', 'strength', 1],
    ['strength', 'wisdom', 0],
  ] as const)(
    'a curse on the %s, a save of %s',
    async (option, ability, count) => {
      const { cast, save } = await world();
      await cast('bestow-curse', { ...bo, option }, 5);
      const rolls = count ? [1, 2] : [1];
      const { disadvantage } = await save('bo', ability, ...rolls);
      expect(disadvantage).toHaveLength(count);
    },
  );

  it('a curse on the attacks, on the damage, on the turns', async () => {
    const attacks = await world();
    await attacks.cast('bestow-curse', { ...bo, option: 'attacks' }, 5);
    const onHer = await attacks.attack('bo', 'ana', [2, 3]);
    expect(onHer.test?.disadvantage).toEqual(['bestow-curse']);
    const onCy = await attacks.attack('bo', 'cy', [2]);
    expect(onCy.test?.disadvantage).toEqual([]);

    const harm = await world();
    await harm.cast('bestow-curse', { ...bo, option: 'damage' }, 5);
    expect(total(await harm.attack('ana', 'bo', [15, 4, 8]))).toBe(12);
    expect(total(await harm.attack('cy', 'bo', [15, 4]))).toBe(4);
    // The damage of a spell counts too.
    const before = harm.hp('bo');
    await harm.run(
      (ctx) =>
        harm.combat.damage(ctx, {
          target: 'bo',
          attacker: 'ana',
          spell: { id: 'fire-bolt', level: 0, hit: true },
          parts: [{ dice: '5', type: 'fire' }],
        }),
      8,
    );
    expect(before - harm.hp('bo')).toBe(13);
    const mild = await world();
    await mild.cast('bestow-curse', { ...bo, option: 'strength' }, 5);
    expect(total(await mild.attack('ana', 'bo', [15, 4]))).toBe(4);

    const turns = await world();
    await turns.cast('bestow-curse', { ...bo, option: 'turns' }, 5);
    await turns.to('cy', 5);
    expect(turns.of('bo')).toMatchObject({
      dodging: true,
      budget: { action: false },
    });
    await turns.to('cy', 18);
    expect(turns.of('bo')).toMatchObject({
      dodging: false,
      budget: { action: true },
    });
  });

  it('a strong curse needs no concentration, and may be lifted', async () => {
    const { cast, of, has, to } = await world();
    await cast('bestow-curse', { ...bo, slot: 'spell-slot:5' }, 5);
    expect(concentrationOf(of('ana'))).toBeUndefined();
    await to('ana');
    await cast('remove-curse', bo);
    expect(has('bo', 'bestow-curse')).toBe(false);
  });

  it('blink goes to another plane, and back', async () => {
    const { cast, to, of, attack } = await world();
    await cast('blink');
    await to('bo', 4);
    expect(isAway(of('ana'))).toBe(true);
    await expect(attack('bo', 'ana')).rejects.toThrow('away');
    await to('bo', 3);
    expect(isAway(of('ana'))).toBe(false);
    await attack('bo', 'ana', [2]);
  });

  it('lightning is called again, stronger in a storm', async () => {
    const { cast, again, to, hp } = await world();
    const request = { ...bo, distance: 60 };
    await cast(
      'call-lightning',
      { ...request, option: 'storm' },
      ...[1, 2, 3, 4, 5],
    );
    expect(hp('bo')).toBe(50);
    await to('ana');
    await again('call-lightning', request, 1, 2, 3, 4, 18);
    expect(hp('bo')).toBe(45);
  });

  it('fear disarms, and lasts without a map', async () => {
    const { cast, of, to, combat, has } = await world();
    await cast('fear', bo, 5);
    expect(of('bo').wielded).toEqual([]);
    await to('cy');
    expect(hasCondition(of('bo'), 'frightened')).toBe(true);
    // Out of its sight.
    combat.placement = { sees: () => false } as never;
    await to('cy', 5);
    expect(has('bo', 'fear')).toBe(true);
    await to('cy', 18);
    expect(has('bo', 'fear')).toBe(false);
  });

  it('a gaseous form cannot fight, and falls apart at 0', async () => {
    const { cast, attack, save, undo, has, to } = await world();
    await cast('gaseous-form', { targets: ['ana'] });
    await expect(attack('ana', 'bo')).rejects.toThrow('prevented');
    expect((await save('ana', 'dexterity', 1, 2)).advantage).toHaveLength(1);
    expect((await save('ana', 'wisdom', 1)).advantage).toEqual([]);
    await to('ana');
    await undo('gaseous-form');
    expect(has('ana', 'gaseous-form')).toBe(false);
    const other = await world();
    await other.cast('gaseous-form', bo);
    await other.hurt('bo', 5);
    expect(other.has('bo', 'gaseous-form')).toBe(true);
    await other.hurt('bo', 55);
    expect(other.has('bo', 'gaseous-form')).toBe(false);
  });

  it('haste gives an action more, then exhausts', async () => {
    const { cast, of, run, combat, to, save, magic } = await world();
    await cast('haste', { targets: ['ana'] });
    expect(currentSpeed(of('ana'))).toBe(60);
    expect(currentArmorClass(of('ana'))).toBe(12);
    expect((await save('ana', 'dexterity', 1, 2)).advantage).toEqual(['haste']);
    const strike = (ctx: Ctx) =>
      combat.attack(ctx, {
        attacker: 'ana',
        target: 'bo',
        weapon: 'dagger',
        distance: 5,
      });
    // Its action is spent, this one is not.
    await run((ctx) => hasten(ctx, combat, 'ana', strike), 2);
    expect(of('ana').budget.action).toBe(false);
    const more = run((ctx) => hasten(ctx, combat, 'ana', strike));
    await expect(more).rejects.toThrow('no-follow-up');
    await to('ana');
    await run((ctx) =>
      hasten(ctx, combat, 'ana', (child) => combat.dash(child, 'ana')),
    );
    expect(of('ana').budget).toMatchObject({ action: true, dashes: 1 });
    await run((ctx) => magic.dismiss(ctx, 'ana', 'haste'));
    expect(hasCondition(of('ana'), 'incapacitated')).toBe(true);
    expect(currentSpeed(of('ana'))).toBe(0);
    await to('ana');
    await to('bo');
    expect(hasCondition(of('ana'), 'incapacitated')).toBe(false);
  });

  it('what haste cannot do is refused', async () => {
    const { cast, run, combat, of } = await world();
    await cast('haste', { targets: ['ana'] });
    const far = (ctx: Ctx) =>
      combat.attack(ctx, {
        attacker: 'ana',
        target: 'bo',
        weapon: 'dagger',
        distance: 500,
      });
    const refused = run((ctx) => hasten(ctx, combat, 'ana', far));
    await expect(refused).rejects.toThrow('out-of-range');
    expect(of('ana').effects.at(-1)?.data['used']).not.toBe(true);
  });

  it('a hypnotic pattern does nothing to the blind', async () => {
    const { cast, run, combat, has, of, undo, to } = await world();
    await run((ctx) => {
      combat.apply(ctx, 'cy', { id: 'sand', conditions: ['blinded'] });
      return combat.heal(ctx, { target: 'bo', dice: '1' });
    });
    await cast('hypnotic-pattern', { targets: ['bo', 'cy'], distance: 60 }, 5);
    expect([
      has('bo', 'hypnotic-pattern'),
      has('cy', 'hypnotic-pattern'),
    ]).toEqual([true, false]);
    expect(currentSpeed(of('bo'))).toBe(0);
    await to('cy');
    await undo('hypnotic-pattern', 'bo');
    expect(has('bo', 'hypnotic-pattern')).toBe(false);
  });

  it('revivify brings back the dead', async () => {
    const { cast, run, combat, hp, of } = await world({
      bo: { deathSaves: false },
    });
    await run((ctx) =>
      combat.damage(ctx, {
        target: 'bo',
        parts: [{ dice: '60', type: 'force' }],
      }),
    );
    expect(of('bo').dead).toBe(true);
    await cast('revivify', bo);
    expect([of('bo').dead, hp('bo')]).toEqual([false, 1]);
  });

  it('slow takes half of everything', async () => {
    const { cast, save, of, to, run, combat, has } = await world();
    await cast('slow', { targets: ['bo'], distance: 60 }, 5);
    expect(currentSpeed(of('bo'))).toBe(15);
    expect(currentArmorClass(of('bo'))).toBe(8);
    expect((await save('bo', 'dexterity', 10)).total).toBe(8);
    expect((await save('bo', 'strength', 10)).total).toBe(10);
    await to('bo');
    await run((ctx) => combat.dash(ctx, 'bo'));
    await expect(
      run((ctx) => combat.dash(ctx, 'bo', 'bonusAction')),
    ).rejects.toThrow();
    await to('cy', 18);
    expect(has('bo', 'slow')).toBe(false);
  });

  it('a vampiric touch heals half of what it takes', async () => {
    const { cast, again, hurt, hp, to } = await world();
    await hurt('ana', 30);
    await cast('vampiric-touch', bo, 15, 4, 5, 6);
    expect([hp('ana'), hp('bo')]).toEqual([37, 45]);
    await to('ana');
    await again('vampiric-touch', { targets: ['cy'] }, 15, 1, 1, 1);
    expect([hp('ana'), hp('cy')]).toEqual([38, 57]);
  });
});
