import type { Creature } from '@fdw-dnd5/character';
import { hasCondition, type Decide } from '@fdw-dnd5/effects';
import { createGear, type Weapon } from '@fdw-dnd5/equipment';
import { Pipeline, defineOrders } from '@fdw-kit/pipeline';
import { loadedRoller } from '@fdw-tgk/dice';
import { createCursor } from '@fdw-tgk/turn';
import {
  Combat,
  addCondition,
  createCombatant,
  movementCost,
  valueOf,
  type AttackRequest,
  type CombatRefusal,
  type CombatState,
  type Combatant,
  type CombatantInput,
  type Context,
  type Placement,
} from '../index.js';

/** What a map brings to a fight, and what the fight asks of it. */

const sword: Weapon = {
  id: 'sword',
  category: 'martial',
  ranged: false,
  damage: '1d8',
  damageType: 'slashing',
  properties: [],
};
const bow: Weapon = {
  ...sword,
  id: 'bow',
  ranged: true,
  range: { normal: 80, long: 320 },
};

const fighter = (
  id: string,
  {
    size,
    ...input
  }: Partial<CombatantInput> & Pick<Partial<Creature>, 'size'> = {},
): Combatant =>
  createCombatant({
    creature: {
      id,
      ...(size && { size }),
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
    },
    gear: createGear({
      weapons: [sword, bow],
      training: { armor: [], weapons: ['martial'] },
    }),
    hitPoints: 30,
    wielded: ['sword'],
    ...input,
  });

const { step } = defineOrders(['step']);

/** Runs `fn` in the turn of the first one. */
async function play<T>(
  combatants: Combatant[],
  rolls: number[],
  fn: (combat: Combat, ctx: Context<CombatState>) => Promise<T>,
  {
    decide,
    placement,
  }: { decide?: Decide; placement?: Placement<CombatState> } = {},
): Promise<{ state: CombatState; value: T }> {
  const combat = new Combat(loadedRoller(rolls), { decide });
  combat.placement = placement ?? null;
  let value: T | undefined;
  const pipeline = new Pipeline<CombatState, CombatRefusal>();
  pipeline.use({
    source: 'test',
    order: step,
    middleware: async (ctx) => {
      value = await fn(combat, ctx);
    },
  });
  const run = await pipeline.run({
    turn: createCursor(
      combatants.map(({ creature: { id } }, index) => ({
        id,
        initiative: 20 - index,
      })),
    ),
    events: [],
    combatants: Object.fromEntries(
      combatants.map((combatant) => [combatant.creature.id, combatant]),
    ),
    pending: {
      attack: null,
      test: null,
      damage: null,
      healing: null,
      casting: null,
      aim: null,
      fall: null,
    },
  });
  if (run.status === 'failure') throw new Error(run.reason.code);
  return { state: run.value, value: value as T };
}

describe('who does not see the other', () => {
  const strike = async (
    unseen: AttackRequest['unseen'],
    request: Partial<AttackRequest> = {},
    orc = fighter('orc'),
  ) => {
    const { value } = await play(
      [fighter('mira', { wielded: ['sword'] }), orc],
      [10, 8, 1],
      (combat, ctx) =>
        combat.attack(ctx, {
          attacker: 'mira',
          target: 'orc',
          weapon: 'sword',
          distance: 5,
          unseen,
          ...request,
        }),
    );
    if (value.status === 'failure') throw new Error(value.reason.code);
    const { advantage, disadvantage } = value.value.test ?? {};
    return { advantage, disadvantage };
  };

  it('changes the attack roll', async () => {
    expect(await strike(['target'])).toEqual({
      advantage: [],
      disadvantage: ['target unseen'],
    });
    expect(await strike(['attacker'])).toEqual({
      advantage: ['unseen'],
      disadvantage: [],
    });
    expect(await strike(['attacker', 'target'], {}, fighter('orc'))).toEqual({
      advantage: ['unseen'],
      disadvantage: ['target unseen'],
    });
  });

  it('does not dodge what it does not see', async () => {
    const orc = { ...fighter('orc'), dodging: true };
    expect((await strike([], {}, orc)).disadvantage).toEqual([
      'target dodging',
    ]);
    expect((await strike(['attacker'], {}, orc)).disadvantage).toEqual([]);
    const blind = addCondition(orc, { condition: 'blinded' });
    expect((await strike([], {}, blind)).disadvantage).toEqual([]);
  });

  it('does not hinder a shot next to it', async () => {
    const shot = { weapon: 'bow' };
    const seen = await play(
      [fighter('mira', { wielded: ['bow'] }), fighter('orc')],
      [10, 10, 1, 10, 10, 1],
      async (combat, ctx) => {
        const shoot = async (unseen: AttackRequest['unseen']) => {
          const attack = { attacker: 'mira', target: 'orc', ...shot };
          const run = await combat.attack(ctx, {
            ...attack,
            distance: 5,
            cost: null,
            unseen,
          });
          return valueOf(ctx, run).test?.disadvantage;
        };
        return [await shoot([]), await shoot(['attacker'])];
      },
    );
    expect(seen.value).toEqual([['enemy too close'], []]);
  });

  it('makes no opportunity attack', async () => {
    const { value } = await play(
      [fighter('mira'), fighter('orc')],
      [],
      (combat, ctx) =>
        combat.leaveReach(ctx, 'mira', [
          { attacker: 'orc', unseen: ['target'] },
        ]),
      { decide: () => true as never },
    );
    expect(value).toEqual([]);
  });
});

describe('a map under a fight', () => {
  const horse = () => fighter('horse', { size: 'large' });
  const rider = () =>
    fighter('mira', { riding: { mount: 'horse', controlled: false } });

  it('is told who is pushed, then who falls off', async () => {
    const told: unknown[] = [];
    const placement: Placement<CombatState> = {
      pushed: (_, push) => void told.push(push),
      unseated: (_, fall) => void told.push(fall),
    };
    const { state } = await play(
      [rider(), horse(), fighter('orc')],
      [1],
      (combat, ctx) => combat.push(ctx, 'horse', 'orc', 10),
      { placement },
    );
    expect(told).toEqual([
      { id: 'horse', by: 'orc', feet: 10 },
      { id: 'mira', mount: 'horse' },
    ]);
    expect(hasCondition(state.combatants['mira'], 'prone')).toBe(true);
  });

  it('may push from a point, or pull', async () => {
    const { state } = await play([fighter('mira')], [], (combat, ctx) =>
      combat.push(ctx, 'mira', { x: 1, y: 2 }, 10, { pull: true }),
    );
    expect(state.events).toEqual([
      {
        name: 'combat.pushed',
        data: { id: 'mira', by: { x: 1, y: 2 }, feet: 10, pull: true },
      },
    ]);
  });
});

describe('the cost of a move', () => {
  it('is known before moving', () => {
    const mira = fighter('mira', { speeds: { fly: 60 } });
    const cat = fighter('cat', { size: 'tiny' });
    const orc = fighter('orc');
    const combatants = { mira, cat, orc };
    const cost = (options?: Parameters<typeof movementCost>[3]) =>
      movementCost({ combatants }, 'mira', 10, options);
    expect(cost()).toEqual({ needed: 10, speed: 'walk' });
    expect(cost({ movement: 'fly' })).toEqual({ needed: 10, speed: 'fly' });
    expect(cost({ movement: 'swim', difficult: true })).toEqual({
      needed: 30,
      speed: 'walk',
    });
    expect(cost({ dragging: 'orc' }).needed).toBe(20);
    expect(cost({ dragging: 'cat' }).needed).toBe(10);
  });
});

describe('an action of the game', () => {
  it('gives a value, or undoes what it did', async () => {
    const { state, value } = await play(
      [fighter('mira')],
      [],
      async (combat, ctx) => {
        const act = (fails: boolean) =>
          combat.action(ctx, 'Pray', async (child) => {
            valueOf(child, await combat.spend(child, 'mira', 'action'));
            if (fails) {
              child.refuse({
                code: 'combat.prevented',
                detail: { by: 'game' },
              });
            }
            return 'heard';
          });
        const refused = await act(true);
        const { action } = ctx.value.combatants['mira'].budget;
        return [refused.status, action, await act(false)] as const;
      },
    );
    expect(value.slice(0, 2)).toEqual(['failure', true]);
    expect(value[2]).toMatchObject({ status: 'success', value: 'heard' });
    expect(state.combatants['mira'].budget.action).toBe(false);
  });
});
