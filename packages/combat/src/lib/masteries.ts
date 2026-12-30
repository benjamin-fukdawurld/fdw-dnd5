import { savingThrow } from '@fdw-dnd5/character';
import { abilityModifier } from '@fdw-dnd5/core';
import {
  hasCondition,
  removeEffect,
  type ActiveEffect,
} from '@fdw-dnd5/effects';
import type { Combat } from './combat.js';
import { findWeapon } from './combatant.js';
import { addCondition } from './conditions.js';
import type { EffectDefinition, EffectHook } from './definitions.js';
import { strikeDifficulty } from './maneuvers.js';
import { findCombatant, nextRoundOf, valueOf, type Context } from './state.js';
import { combatTest } from './tests.js';
import type { Attack, CombatState, CombatTest } from './types.js';

/** The names of the effects that the actions and the masteries put. */
export const COMBAT_EFFECTS = {
  disengaged: 'disengaged',
  hidden: 'hidden',
  ready: 'ready',
  readiedMove: 'readied-move',
  helpAttack: 'help-attack',
  helpCheck: 'help-check',
  sap: 'mastery:sap',
  slow: 'mastery:slow',
  vex: 'mastery:vex',
} as const;

const PUSH = 10;
const SLOW = -10;

/** An effect on the next roll that it concerns, which uses it up. */
interface NextRoll {
  id: string;
  /** Who bears it. */
  bearer: 'roller' | 'target';
  gives: 'advantage' | 'disadvantage';
  concerns(test: Readonly<CombatTest>, effect: ActiveEffect): boolean;
}

const NEXT_ROLLS: readonly NextRoll[] = [
  {
    id: COMBAT_EFFECTS.helpAttack,
    bearer: 'target',
    gives: 'advantage',
    concerns: ({ roller }, { data }) =>
      (data['allies'] as string[]).includes(roller.id),
  },
  {
    id: COMBAT_EFFECTS.helpCheck,
    bearer: 'roller',
    gives: 'advantage',
    concerns: ({ kind, skill }, { data }) =>
      kind === 'check' && skill === data['skill'],
  },
  {
    id: COMBAT_EFFECTS.sap,
    bearer: 'roller',
    gives: 'disadvantage',
    concerns: ({ kind }) => kind === 'attack',
  },
  {
    id: COMBAT_EFFECTS.vex,
    bearer: 'target',
    gives: 'advantage',
    concerns: ({ roller }, { source }) => source === roller.id,
  },
];

/** What makes them act, to be registered in a fight. */
export function nextRollDefinitions<
  C extends CombatState,
>(): EffectDefinition<C>[] {
  return NEXT_ROLLS.map(({ id, bearer, gives, concerns }) => {
    const hook: EffectHook<CombatTest, C> = {
      apply: (ctx, effect) => {
        if (!concerns(ctx.value, effect)) return;
        ctx.update((draft) => {
          draft[gives].push(id);
        });
      },
    };
    return {
      id,
      bySource: true,
      ...(bearer === 'roller' ? { onTest: hook } : { onTargeted: hook }),
    };
  });
}

/** The effects of one side of a test, less those that it used up. */
export function withoutUsed(
  test: Readonly<CombatTest>,
  side: NextRoll['bearer'],
  effects: ActiveEffect[],
): ActiveEffect[] {
  return NEXT_ROLLS.filter(({ bearer }) => bearer === side).reduce(
    (left, { id, concerns }) =>
      left
        .filter((effect) => effect.id === id && concerns(test, effect))
        .reduce((kept, { source }) => removeEffect(kept, id, source), left),
    effects,
  );
}

/** What the mastery of the weapon adds to an attack, hit or miss. */
export async function applyMastery<C extends CombatState>(
  combat: Combat<C>,
  ctx: Context<C>,
): Promise<void> {
  const { request, mastery, test, damage, thrown } = ctx.value.pending
    .attack as Attack;
  const { attacker, target, weapon } = request;
  const victim = findCombatant(ctx.value, target);
  if (!mastery || !test || victim.dead) return;
  const striker = findCombatant(ctx.value, attacker);
  const { creature } = striker;

  if (!test.result?.success) {
    const amount = abilityModifier(creature.abilities[test.ability]);
    if (mastery !== 'graze' || amount <= 0) return;
    const { damageType: type } = findWeapon(striker, weapon);
    const grazed = valueOf(
      ctx,
      await combat.damage(ctx, {
        target,
        attacker,
        fixed: true,
        knockOut: request.knockOut,
        parts: [{ dice: `${amount}`, type }],
      }),
    );
    ctx.update((draft) => {
      ((draft as CombatState).pending.attack as Attack).damage = grazed;
    });
    return;
  }

  const hurt = (damage?.result?.total ?? 0) > 0;
  const round = nextRoundOf(ctx.value, attacker);
  const nextStart = { id: attacker, round, phase: 'start' } as const;
  switch (mastery) {
    case 'cleave':
      if (!thrown) {
        ctx.update((draft) => {
          const { budget } = (draft as CombatState).combatants[attacker];
          if (!budget.cleave?.used) {
            budget.cleave = { weapon, target, used: false };
          }
        });
      }
      break;
    case 'push':
      ctx.update((draft) => {
        (draft as CombatState).events.push({
          name: 'combat.pushed',
          data: { id: target, by: attacker, feet: PUSH },
        });
      });
      break;
    case 'sap':
      combat.apply(ctx, target, {
        id: COMBAT_EFFECTS.sap,
        source: attacker,
        until: nextStart,
      });
      break;
    case 'slow':
      if (hurt) {
        combat.apply(ctx, target, {
          id: COMBAT_EFFECTS.slow,
          source: attacker,
          until: nextStart,
          modifiers: { speed: SLOW },
        });
      }
      break;
    case 'topple': {
      if (hasCondition(victim, 'prone')) break;
      const difficulty = strikeDifficulty(creature, test.ability);
      const save = savingThrow(victim.creature, 'constitution', { difficulty });
      const { result } = valueOf(
        ctx,
        await combat.test(ctx, combatTest(victim, save)),
      );
      if (!result?.success) {
        combat.change(ctx, target, (value) =>
          addCondition(value, { condition: 'prone', source: attacker }),
        );
      }
      break;
    }
    case 'vex':
      if (hurt) {
        combat.apply(ctx, target, {
          id: COMBAT_EFFECTS.vex,
          source: attacker,
          until: { ...nextStart, phase: 'end' },
        });
      }
      break;
  }
}
