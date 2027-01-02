import type { Creature } from '@fdw-dnd5/character';
import {
  createEffect,
  hasCondition,
  type EffectInput,
  type Modifiers,
} from '@fdw-dnd5/effects';
import { createGear, type Gear } from '@fdw-dnd5/equipment';
import { defineOrders, replay } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  Combat,
  WITHERED,
  applyEffect,
  canSee,
  createCombatant,
  currentArmorClass,
  currentSpeed,
  deniedBy,
  endEffect,
  formOf,
  isApart,
  isAway,
  isOutside,
  movementCost,
  slay,
  staysAloft,
  statusOf,
  takeDamage,
  wither,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
  type Result,
} from '../index.js';

/** What the modifiers of an effect change for its bearer, one by one. */

type Ctx = Context<CombatState>;

const hasEffect = ({ effects }: Combatant, id: string) =>
  effects.some((effect) => effect.id === id);

const { act } = defineOrders(['act']);

const gear = createGear({
  weapons: [
    {
      id: 'sword',
      category: 'martial',
      ranged: false,
      damage: '1d8',
      damageType: 'slashing',
      properties: [],
    },
  ],
  training: { armor: ['light'], weapons: ['martial'], masteries: [] },
});

/** Strength 16, dexterity 14, the rest 10. */
const someone = (
  id: string,
  more: Partial<Creature> = {},
  input: Partial<CombatantInput> = {},
): Combatant =>
  createCombatant({
    creature: {
      id,
      abilities: {
        strength: 16,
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
    gear,
    hitPoints: 30,
    wielded: ['sword'],
    attacksPerAction: 2,
    ...input,
  });

/** Mira plays first, then the orc. Rolls 10 once `rolls` are over. */
async function duel(
  rolls: number[] = [],
  combatants = [someone('mira'), someone('orc')],
) {
  const loaded = loadedRoller(rolls);
  let left = rolls.length;
  const combat = new Combat(
    (faces) => {
      left -= 1;
      return left >= 0 ? loaded(faces) : Math.min(10, faces);
    },
    // Every reaction is taken.
    { decide: () => true as never },
  );
  let state = {
    ...(
      await new Combat((faces) => Math.min(10, faces)).begin(combatants, {
        mira: { bonuses: [{ label: 'first', value: 20 }] },
      })
    ).state,
  };
  return {
    combat,
    state: () => state,
    of: (id: string) => state.combatants[id],
    hp: (id: string) => state.combatants[id].hitPoints,
    /** Plays the current turn. */
    turn: async (fn: (ctx: Ctx) => unknown = () => null) => {
      combat.turn.actions.use({
        source: 'test',
        order: act,
        middleware: async (ctx) => {
          await fn(ctx);
          await ctx.next();
        },
      });
      const run = await combat.turn.run({ ...state, events: [] });
      combat.turn.removeBySource('test');
      if (run.status === 'failure') throw new Error(run.reason.code);
      expect(replay({ ...state, events: [] }, run.journal)).toEqual(run.value);
      state = run.value;
    },
  };
}

const swing: AttackRequest = {
  attacker: 'mira',
  target: 'orc',
  weapon: 'sword',
  distance: 5,
};
const codeOf = (run: { status: string; reason?: CombatRefusal }) =>
  run.reason?.code ?? run.status;
/** An effect that only changes something. */
const having = (
  modifiers: Modifiers,
  more: Partial<EffectInput> = {},
): EffectInput => ({ id: 'spell', modifiers, ...more });
/** Someone under an effect, out of any fight. */
const under = async (
  modifiers: Modifiers,
  creature: Partial<Creature> = {},
  input: Partial<CombatantInput> = {},
) => {
  const { combat, turn, of } = await duel(
    [],
    [someone('mira', creature, input), someone('orc')],
  );
  await turn((ctx) => combat.apply(ctx, 'mira', having(modifiers)));
  return of('mira');
};

describe('what a creature is', () => {
  it('grows and shrinks, no further than the sizes go', async () => {
    const sizeUnder = async (grows: number, size?: Creature['size']) =>
      formOf(await under({ grows }, size && { size })).size;
    expect(await sizeUnder(1)).toBe('large');
    expect(await sizeUnder(-1)).toBe('small');
    expect(await sizeUnder(1, 'gargantuan')).toBe('gargantuan');
    expect(await sizeUnder(-1, 'tiny')).toBe('tiny');
  });

  it('gets a better armor class, if its own is lower', async () => {
    const light = createGear({
      training: { armor: ['light'], weapons: [], masteries: [] },
      armor: {
        id: 'leather',
        category: 'light',
        base: 11,
      } as Gear['armor'] & object,
    });
    expect(currentArmorClass(await under({}))).toBe(12);
    expect(currentArmorClass(await under({ armorBase: 13 }))).toBe(15);
    expect(currentArmorClass(await under({ armorBase: 8 }))).toBe(12);
    expect(currentArmorClass(await under({ armorMinimum: 17 }))).toBe(17);
    // Not over an armor.
    expect(
      currentArmorClass(
        await under({ armorBase: 13 }, {}, { gear: light, wielded: [] }),
      ),
    ).toBe(13);
  });

  it('sees the invisible', async () => {
    const { combat, turn, of } = await duel();
    await turn((ctx) => {
      combat.apply(ctx, 'orc', { id: 'veil', conditions: ['invisible'] });
    });
    expect(canSee(statusOf(of('mira')), of('orc'), 30)).toBe(false);
    await turn((ctx) =>
      combat.apply(ctx, 'mira', having({ seesInvisible: true })),
    );
    expect(canSee(statusOf(of('mira')), of('orc'), 30)).toBe(true);
    expect(combat.sees(combatState(of('mira')), 'mira', 'orc')).toBeNull();
  });
});

const combatState = (one: Combatant) =>
  ({ combatants: { [one.creature.id]: one } }) as unknown as CombatState;

describe('how it moves', () => {
  it('twice as fast, half as fast', async () => {
    const speed = async (modifiers: Modifiers) =>
      currentSpeed(await under(modifiers));
    expect(await speed({ doublesSpeed: true })).toBe(60);
    expect(await speed({ doublesSpeed: true, halvesSpeed: true })).toBe(30);
    expect(await speed({ doublesSpeed: true, speed: 10 })).toBe(80);
  });

  it('only as the effect says', async () => {
    const mist = await under(
      { onlySpeeds: { fly: 10, climb: 'walk' }, hovers: true },
      {},
      { speeds: { swim: 40 } },
    );
    expect(
      (['walk', 'fly', 'climb', 'swim'] as const).map((movement) =>
        currentSpeed(mist, movement),
      ),
    ).toEqual([0, 10, 30, 0]);
    expect(staysAloft(mist)).toBe(true);
    expect(staysAloft(await under({}))).toBe(false);
  });

  it('leaps far for little, once a turn', async () => {
    const { combat, turn, of } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ leaps: { feet: 30, cost: 10 } }));
      const jump = async (feet: number) =>
        codeOf(await combat.jump(ctx, 'mira', { kind: 'long', feet }));
      expect(await jump(35)).toBe('combat.too-far');
      expect(await jump(5)).toBe('success');
      expect(ctx.value.combatants['mira'].budget.leapt).toBe(false);
      expect(await jump(30)).toBe('success');
      expect(ctx.value.combatants['mira'].budget).toMatchObject({
        leapt: true,
        moved: 15,
      });
      expect(await jump(30)).toBe('combat.too-far');
    });
    await turn();
    await turn();
    expect(of('mira').budget.leapt).toBe(false);
  });

  it('floats down once', async () => {
    const { combat, turn, hp } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ floats: true }));
      expect(await combat.fall(ctx, 'mira', 60)).toMatchObject({ value: null });
      expect(hasEffect(ctx.value.combatants['mira'], 'spell')).toBe(false);
      expect(ctx.value.pending.fall).toBeNull();
      await combat.fall(ctx, 'mira', 10);
    });
    expect(hp('mira').current).toBe(24);
  });

  it('does not stand up when it is pinned', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ pinned: true }));
      await combat.knockProne(ctx, 'mira');
      expect(await combat.standUp(ctx, 'mira')).toMatchObject({
        reason: { code: 'combat.prevented', detail: { by: 'spell' } },
      });
    });
  });
});

describe('its hit points', () => {
  it('have a higher maximum, and as many more', async () => {
    const { combat, turn, hp } = await duel();
    await turn(async (ctx) => {
      valueOfRun(
        await combat.damage(ctx, {
          target: 'mira',
          parts: [{ dice: '1d10', type: 'fire' }],
        }),
      );
      combat.apply(ctx, 'mira', having({ maximum: 5 }));
      expect(ctx.value.combatants['mira'].hitPoints).toMatchObject({
        max: 35,
        current: 25,
      });
      // The same one again changes nothing.
      combat.apply(ctx, 'mira', having({ maximum: 5 }));
    });
    expect(hp('mira')).toMatchObject({ max: 35, current: 25 });
    await turn((ctx) => {
      combat.apply(ctx, 'mira', having({ maximum: -10 }));
    });
    expect(hp('mira')).toMatchObject({ max: 20, current: 20 });
  });

  it('do not come back', async () => {
    const { combat, turn, hp } = await duel();
    await turn(async (ctx) => {
      await combat.damage(ctx, {
        target: 'orc',
        parts: [{ dice: '1d10', type: 'fire' }],
      });
      combat.apply(ctx, 'orc', having({ unhealing: true }));
      await combat.heal(ctx, { target: 'orc', dice: '2d8' });
    });
    expect(hp('orc').current).toBe(20);
  });

  it('are protected from some damage, or from any', async () => {
    const left = async (modifiers: Modifiers) => {
      const { combat, turn, hp } = await duel();
      await turn(async (ctx) => {
        combat.apply(ctx, 'orc', having(modifiers));
        for (const type of ['fire', 'cold'] as const) {
          await combat.damage(ctx, {
            target: 'orc',
            parts: [{ dice: '1d10', type }],
          });
        }
      });
      return hp('orc').current;
    };
    expect(await left({ resists: ['fire'] })).toBe(15);
    expect(await left({ immune: ['fire'] })).toBe(20);
    expect(await left({ resistsAll: true })).toBe(20);
  });
});

const valueOfRun = <T>(run: Result<T>): T => {
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value;
};

describe('what it cannot do', () => {
  it('is said by the effect', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      const deny = (...denies: NonNullable<Modifiers['denies']>) =>
        combat.apply(ctx, 'mira', having({ denies }));
      const prevented = {
        reason: { code: 'combat.prevented', detail: { by: 'spell' } },
      };
      deny('action', 'reaction');
      expect(await combat.dodge(ctx, 'mira')).toMatchObject(prevented);
      expect(await combat.attack(ctx, swing)).toMatchObject(prevented);
      expect(await combat.spend(ctx, 'mira', 'reaction')).toMatchObject(
        prevented,
      );
      expect(deniedBy(ctx.value.combatants['mira'], 'cast')).toBeNull();
      deny('attack');
      expect(await combat.attack(ctx, swing)).toMatchObject(prevented);
      expect(codeOf(await combat.dodge(ctx, 'mira'))).toBe('success');
    });
  });

  it('is an action and a bonus action in the same turn', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ oneAction: true }));
      expect(codeOf(await combat.dodge(ctx, 'mira'))).toBe('success');
      expect(codeOf(await combat.spend(ctx, 'mira', 'bonusAction'))).toBe(
        'combat.prevented',
      );
      expect(codeOf(await combat.spend(ctx, 'mira', 'reaction'))).toBe(
        'success',
      );
    });
  });

  it('is more than one attack', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ oneAttack: true }));
      expect(codeOf(await combat.attack(ctx, swing))).toBe('success');
      expect(codeOf(await combat.attack(ctx, swing))).toBe('combat.spent');
    });
  });

  it('is to reach another plane', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'orc', having({ away: true }));
      expect(isAway(ctx.value.combatants['orc'])).toBe(true);
      expect(await combat.attack(ctx, swing)).toMatchObject({
        reason: { code: 'combat.away', detail: { id: 'orc' } },
      });
      combat.apply(ctx, 'mira', having({ away: true }));
      expect(codeOf(await combat.attack(ctx, swing))).toBe('success');
    });
  });

  it('is to strike who goes away', async () => {
    const { combat, turn } = await duel();
    await turn(async (ctx) => {
      const leave = async () => {
        const threats = [{ attacker: 'orc', weapon: 'sword' }];
        return (await combat.leaveReach(ctx, 'mira', threats)).length;
      };
      combat.apply(ctx, 'orc', having({ denies: ['opportunity'] }));
      expect(await leave()).toBe(0);
      combat.apply(ctx, 'orc', having({ away: true }));
      expect(await leave()).toBe(0);
      combat.apply(ctx, 'orc', having({}));
      expect(await leave()).toBe(1);
    });
  });
});

describe('what an effect keeps away', () => {
  it('is a condition, whoever gives it', async () => {
    const { combat, turn, of } = await duel();
    await turn((ctx) => {
      combat.apply(ctx, 'mira', {
        id: 'fear',
        source: 'orc',
        conditions: ['frightened'],
      });
      combat.apply(ctx, 'mira', having({ wards: ['frightened'] }));
      expect(hasCondition(ctx.value.combatants['mira'], 'frightened')).toBe(
        false,
      );
    });
    expect(of('mira').effects).toHaveLength(2);
  });

  it('is a condition from some creatures only', async () => {
    const { combat, turn, of } = await duel(
      [],
      [someone('mira'), someone('orc', { type: 'fiend' }), someone('bo')],
    );
    await turn((ctx) => {
      combat.apply(
        ctx,
        'mira',
        having({
          wardsFrom: { types: ['fiend'], conditions: ['charmed'] },
        }),
      );
      for (const source of ['orc', 'bo', null, 'trap']) {
        combat.apply(ctx, 'mira', {
          id: 'charm',
          source,
          conditions: ['charmed', 'poisoned'],
        });
      }
    });
    expect(statusOf(of('orc')).type).toBe('fiend');
    expect(
      of('mira')
        .effects.filter(({ id }) => id === 'charm')
        .map(({ source, conditions }) => [source, conditions.length]),
    ).toEqual([
      ['orc', 1],
      ['bo', 2],
      [null, 2],
      ['trap', 2],
    ]);
  });

  it('is who aims at its bearer', async () => {
    const { combat, turn, hp } = await duel();
    const seen: string[] = [];
    let lost = true;
    combat.register({
      id: 'spell',
      onAimed: {
        apply: (ctx) => {
          const { aim } = ctx.value.pending;
          seen.push(`${aim?.by} ${aim?.target}`);
          ctx.update(({ pending }) => {
            (pending.aim as { lost: boolean }).lost = lost;
          });
        },
      },
    });
    await turn(async (ctx) => {
      expect(await combat.isWarded(ctx, 'mira', 'orc')).toBe(false);
      combat.apply(ctx, 'orc', { id: 'spell' });
      expect(await combat.isWarded(ctx, 'orc', 'orc')).toBe(false);
      await combat.attack(ctx, swing);
      expect(ctx.value.combatants['orc'].hitPoints.current).toBe(30);
      lost = false;
      await combat.attack(ctx, swing);
      expect(ctx.value.pending.aim).toBeNull();
    });
    expect(seen).toEqual(['mira orc', 'mira orc']);
    expect(hp('orc').current).toBeLessThan(30);
    combat.unregister('spell');
    await turn((ctx) => combat.isWarded(ctx, 'mira', 'orc'));
    expect(seen).toHaveLength(2);
  });

  it('is refused as anything else is', async () => {
    const { combat, turn, hp } = await duel();
    combat.register({
      id: 'spell',
      onAimed: {
        apply: (ctx) => ctx.refuse({ code: 'combat.dead', detail: { id: '' } }),
      },
    });
    await turn(async (ctx) => {
      combat.apply(ctx, 'orc', { id: 'spell' });
      expect(codeOf(await combat.attack(ctx, swing))).toBe('combat.dead');
    });
    expect(hp('orc').current).toBe(30);
  });
});

describe('what an effect leaves', () => {
  const haste: EffectInput = {
    id: 'haste',
    leaves: { id: 'tired', conditions: ['incapacitated'] },
  };

  it('lasts until the end of the next turn', async () => {
    const { combat, turn, of } = await duel();
    const isTired = () => hasEffect(of('mira'), 'tired');
    await turn((ctx) => {
      combat.apply(ctx, 'mira', haste);
      // Given again, it has not ended.
      combat.apply(ctx, 'mira', haste);
      expect(hasEffect(ctx.value.combatants['mira'], 'tired')).toBe(false);
      combat.change(ctx, 'mira', (value) => ({ ...value, effects: [] }));
      expect(hasCondition(ctx.value.combatants['mira'], 'incapacitated')).toBe(
        true,
      );
    });
    expect(isTired()).toBe(true);
    await turn();
    expect(isTired()).toBe(true);
    await turn();
    expect(isTired()).toBe(false);
  });

  it('lasts a round out of a fight, and spares the dead', async () => {
    const { combat } = await duel();
    const [mira, orc] = await outsideOf(
      combat,
      [someone('mira'), someone('orc')],
      (ctx) => {
        expect(isOutside(ctx.value)).toBe(true);
        for (const id of ['mira', 'orc']) combat.apply(ctx, id, haste);
        combat.change(ctx, 'mira', (value) => ({ ...value, effects: [] }));
        combat.change(ctx, 'orc', (value) => ({
          ...value,
          dead: true,
          effects: [],
        }));
      },
    );
    expect(mira.effects).toMatchObject([
      { id: 'tired', until: { seconds: 6 } },
    ]);
    expect(orc.effects).toEqual([]);
  });
});

/** Does something out of a fight. */
async function outsideOf(
  combat: Combat,
  combatants: Combatant[],
  fn: (ctx: Ctx) => unknown,
) {
  const run = await combat.outside(combatants, async (ctx) => {
    await fn(ctx);
  });
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value.combatants;
}

describe('what an effect does once a turn', () => {
  it('is done, then done again in the next turn', async () => {
    const { combat, turn, of } = await duel();
    let bonuses = 0;
    combat.register({
      id: 'spell',
      onTest: {
        apply: (ctx, { data }) => {
          if (data['used'] === true) return;
          bonuses += 1;
          ctx.update((draft) => {
            draft.spent.push({ creature: 'mira', effect: 'spell' });
          });
        },
      },
    });
    const isUsed = () =>
      of('mira').effects.find(({ id }) => id === 'spell')?.data['used'];
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', { id: 'spell' });
      combat.apply(ctx, 'mira', { id: 'other' });
      await combat.attack(ctx, swing);
      await combat.attack(ctx, swing);
    });
    expect([bonuses, isUsed()]).toEqual([1, true]);
    await turn();
    expect(isUsed()).toBe(false);
  });
});

it('strikes for more than its weapon does', async () => {
  const { combat, turn, hp } = await duel([15, 4, 3]);
  await turn(async (ctx) => {
    combat.apply(ctx, 'orc', having({ immune: ['slashing'] }));
    await combat.attack(ctx, {
      ...swing,
      damageType: 'radiant',
      added: [{ dice: '1d6', type: 'fire' }],
    });
  });
  // 4 + 3 of strength, then 3.
  expect(hp('orc').current).toBe(20);
});

describe('what holds and what harms', () => {
  const free = { id: 'free', modifiers: { unhindered: true } };

  it('no magic slows down who is unhindered', async () => {
    const { turn, combat, of } = await duel();
    await turn((ctx) => {
      combat.apply(ctx, 'mira', {
        id: 'slow',
        level: 3,
        modifiers: { halvesSpeed: true, speed: -5 },
      });
      combat.apply(ctx, 'mira', { id: 'boots', modifiers: { speed: 10 } });
    });
    expect(currentSpeed(of('mira'))).toBe(17);
    await turn((ctx) => combat.apply(ctx, 'mira', free));
    expect(currentSpeed(of('mira'))).toBe(40);
    await turn((ctx) => {
      combat.apply(ctx, 'mira', { id: 'mud', modifiers: { stops: true } });
    });
    expect(currentSpeed(of('mira'))).toBe(0);
  });

  it('no difficult terrain either, but the thorns', async () => {
    const { turn, combat, state } = await duel();
    await turn((ctx) => {
      const cost = (difficult: boolean | number) =>
        movementCost(ctx.value, 'mira', 10, { difficult }).needed;
      expect([cost(true), cost(3), cost(false)]).toEqual([20, 40, 10]);
      combat.apply(ctx, 'mira', free);
      expect([cost(true), cost(3), cost(false)]).toEqual([10, 40, 10]);
    });
    expect(state().turn.current).toBe('orc');
  });

  it('slips out of what holds it, for 5 feet, but not of a spell', async () => {
    const { turn, combat, of } = await duel();
    await turn(async (ctx) => {
      const hold = { conditions: ['grappled' as const], source: 'orc' };
      combat.apply(ctx, 'mira', { id: 'grasp', ...hold });
      const slip = (effect?: string) =>
        combat.slip(ctx, 'mira', effect ? { effect } : undefined);
      expect(await slip()).toMatchObject({
        reason: { code: 'combat.no-effect' },
      });
      combat.apply(ctx, 'mira', free);
      combat.apply(ctx, 'mira', {
        id: 'web',
        level: 2,
        conditions: ['restrained'],
      });
      expect((await slip('web')).status).toBe('failure');
      expect((await slip('chains')).status).toBe('failure');
      expect((await slip('grasp')).status).toBe('success');
      expect(hasEffect(ctx.value.combatants['mira'], 'grasp')).toBe(false);
      expect((await slip()).status).toBe('failure');
      // 5 feet of the 30.
      expect((await combat.move(ctx, 'mira', 30)).status).toBe('failure');
      expect((await combat.move(ctx, 'mira', 25)).status).toBe('success');
    });
    expect(hasEffect(of('mira'), 'web')).toBe(true);
  });

  it('who is alone on its plane is out of reach of everyone', () => {
    const plane = (away?: Modifiers['away']) => {
      const one = someone('mira');
      const effects = away
        ? [createEffect({ id: 'gone', modifiers: { away } })]
        : [];
      return { ...one, effects };
    };
    const [here, gone, alone] = [plane(), plane(true), plane('alone')];
    expect(isApart(here, plane())).toBe(false);
    expect(isApart(gone, plane(true))).toBe(false);
    expect(isApart(gone, here)).toBe(true);
    expect(isApart(alone, gone)).toBe(true);
    expect(isApart(alone, plane('alone'))).toBe(true);
    expect(isApart(alone, alone)).toBe(false);
  });

  it('a vulnerability comes and goes with its effect', async () => {
    const { turn, combat, hp } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'orc', {
        id: 'curse',
        modifiers: { vulnerable: ['cold'] },
      });
      await combat.damage(ctx, {
        target: 'orc',
        parts: [
          { dice: '4', type: 'cold' },
          { dice: '3', type: 'fire' },
        ],
      });
    });
    expect(hp('orc').current).toBe(19);
  });
});

describe('a maximum of hit points that goes down', () => {
  it('adds up, down to 1, and heals nobody when it comes back', async () => {
    const { turn, combat, hp, of } = await duel();
    const change = (fn: (one: Combatant) => Combatant) =>
      turn((ctx) => combat.change(ctx, 'mira', fn));
    await change((one) => wither(one, 10));
    expect(hp('mira')).toMatchObject({ max: 20, current: 20 });
    await change((one) => wither(one, 5));
    expect(of('mira').effects).toHaveLength(1);
    expect(hp('mira')).toMatchObject({ max: 15, current: 15 });
    // Someone strengthens it meanwhile.
    await change((one) =>
      applyEffect(one, { id: 'aid', modifiers: { maximum: 5 } }),
    );
    expect(hp('mira')).toMatchObject({ max: 20, current: 20 });
    await change((one) => endEffect(one, WITHERED));
    expect(hp('mira')).toMatchObject({ max: 35, current: 20 });
    await change((one) => wither(one, 500));
    expect(hp('mira')).toMatchObject({ max: 1, current: 1 });
    // One that grows and another that shrinks it, at once.
    await change((one) =>
      applyEffect(endEffect(one, WITHERED), {
        id: 'curse',
        modifiers: { maximum: -34 },
      }),
    );
    expect(hp('mira')).toMatchObject({ max: 1, current: 1 });
  });

  it('is nothing for the dead, nor without a loss', () => {
    const one = someone('mira');
    expect(wither(one, 0)).toBe(one);
    const dead = slay(one);
    expect(wither(dead, 5)).toBe(dead);
    expect(dead).toMatchObject({ dead: true, hitPoints: { current: 0 } });
    expect(() => wither(one, -1)).toThrow('reduction');
  });

  it('lets its bearer survive anything, when it always does', () => {
    const one = someone('mira');
    const left = (survive: boolean | 'always', amount: number) =>
      takeDamage(one, amount, { survive }).hitPoints.current;
    expect(left('always', 500)).toBe(1);
    expect(left(true, 59)).toBe(1);
    expect(left(true, 60)).toBe(0);
    expect(takeDamage(one, 60, { survive: true }).dead).toBe(true);
  });
});

describe('what the mightiest spells ask for', () => {
  it('kills without any damage, unless something goes in its place', async () => {
    const { combat, turn, of } = await duel();
    await turn((ctx) => {
      combat.apply(ctx, 'orc', having({ outlives: true }));
      expect(combat.kill(ctx, 'orc')).toBe(false);
      expect(ctx.value.combatants['orc'].effects).toEqual([]);
      expect(combat.kill(ctx, 'orc')).toBe(true);
      // Only once.
      expect(combat.kill(ctx, 'orc')).toBe(false);
    });
    expect(of('orc').dead).toBe(true);
  });

  it('gives another turn before the others', async () => {
    const { combat, turn, state } = await duel();
    await turn((ctx) => combat.playAgain(ctx));
    expect(state().turn.current).toBe('mira');
    await turn();
    expect(state().turn.current).toBe('orc');
  });

  it('deals damage that nothing lowers', async () => {
    const { combat, turn, hp } = await duel();
    await turn(async (ctx) => {
      combat.apply(ctx, 'orc', having({ resistsAll: true, immune: ['cold'] }));
      const request = {
        target: 'orc',
        parts: [{ dice: '9', type: 'cold' as const }],
      };
      await combat.damage(ctx, request);
      expect(ctx.value.combatants['orc'].hitPoints.current).toBe(30);
      await combat.damage(ctx, { ...request, certain: true });
    });
    expect(hp('orc').current).toBe(21);
  });

  it('acts as the turn of who made it starts', async () => {
    const { combat, turn } = await duel();
    const seen: string[] = [];
    combat.register({
      id: 'doom',
      onSourceTurnStart: (ctx, { source }, _combat, bearer) => {
        seen.push(`${ctx.value.turn.current} ${source} ${bearer}`);
      },
    });
    await turn((ctx) => {
      combat.apply(ctx, 'orc', { id: 'doom', source: 'mira' });
      combat.apply(ctx, 'mira', { id: 'doom', source: 'orc' });
      combat.change(ctx, 'mira', (value) => value);
    });
    await turn();
    await turn((ctx) => combat.change(ctx, 'orc', slay));
    expect(seen).toEqual(['orc orc mira', 'mira mira orc']);
    await turn();
    expect(seen).toHaveLength(2);
  });

  it('keeps from shooting, or from magic', async () => {
    const bow = { ...gear.weapons[0], id: 'bow', ranged: true };
    const range = { normal: 80, long: 320 };
    const armed = {
      gear: createGear({
        weapons: [...gear.weapons, { ...bow, range } as never],
      }),
      wielded: ['sword', 'bow'],
    };
    const { combat, turn } = await duel(
      [],
      [someone('mira', {}, armed), someone('orc')],
    );
    await turn(async (ctx) => {
      combat.apply(ctx, 'mira', having({ denies: ['shoot', 'magic'] }));
      const shot = { ...swing, weapon: 'bow', distance: 30 };
      expect(codeOf(await combat.attack(ctx, shot))).toBe('combat.prevented');
      expect(codeOf(await combat.magic(ctx, 'mira'))).toBe('combat.prevented');
      expect(codeOf(await combat.attack(ctx, swing))).toBe('success');
    });
  });

  it('ends once its bearer does something to another one', async () => {
    const { combat, turn } = await duel();
    const parts = [{ dice: '1', type: 'cold' as const }];
    await turn(async (ctx) => {
      const put = () =>
        combat.apply(ctx, 'mira', { id: 'still', endsOn: ['affects'] });
      const isStill = () => hasEffect(ctx.value.combatants['mira'], 'still');
      put();
      await combat.damage(ctx, { target: 'mira', attacker: 'mira', parts });
      expect(isStill()).toBe(true);
      await combat.damage(ctx, { target: 'orc', attacker: 'mira', parts });
      expect(isStill()).toBe(false);
      put();
      await combat.attack(ctx, swing);
      expect(isStill()).toBe(false);
      put();
      await combat.shove(ctx, {
        attacker: 'mira',
        target: 'orc',
        effect: 'prone',
        distance: 5,
      } as never);
      expect(isStill()).toBe(false);
    });
  });

  it('gives no hit points back with the magic that returns', async () => {
    const { combat, turn, hp } = await duel();
    await turn((ctx) => {
      combat.apply(ctx, 'orc', {
        ...{ id: 'aid', level: 2, modifiers: { maximum: 10 } },
      });
      combat.change(ctx, 'orc', (one) => takeDamage(one, 15));
      const field = { id: 'field', modifiers: { quells: true } };
      combat.apply(ctx, 'orc', field);
      expect(ctx.value.combatants['orc'].hitPoints.max).toBe(30);
      combat.change(ctx, 'orc', (one) => endEffect(one, 'field'));
    });
    expect(hp('orc')).toMatchObject({ max: 40, current: 25 });
  });
});
