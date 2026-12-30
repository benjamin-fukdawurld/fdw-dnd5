import type { IMiddlewareContext, RunResult } from '@fdw-kit/pipeline';
import type { CombatRefusal, CombatState, Combatant } from './types.js';

export type Context<C extends CombatState> = IMiddlewareContext<
  C,
  CombatRefusal
>;
export type Result<T> = RunResult<T, CombatRefusal>;

/** A combatant of a fight; throws on an unknown id. */
export function findCombatant(
  { combatants }: Pick<CombatState, 'combatants'>,
  id: string,
): Combatant {
  if (!Object.hasOwn(combatants, id)) {
    throw new Error(`"${id}" is not in the fight`);
  }
  return combatants[id];
}

/** The value of a run, whose refusal becomes that of the current one. */
export function valueOf<T>(
  ctx: { refuse(reason: CombatRefusal): never },
  run: Result<T>,
): T {
  return run.status === 'failure' ? ctx.refuse(run.reason) : run.value;
}

/** The round of the next turn of a creature, after the one being played. */
export function nextRoundOf(
  { turn: { order, current, round } }: Pick<CombatState, 'turn'>,
  id: string,
): number {
  const rank = (who: string | null) =>
    order.findIndex((other) => other.id === who);
  return rank(id) > rank(current) ? round : round + 1;
}
