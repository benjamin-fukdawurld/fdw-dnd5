import type { CombatState, Combatant, Cost } from '@fdw-dnd5/combat';
import { concentrationOf, findCombatant } from '@fdw-dnd5/combat';
import {
  ROUND,
  inSeconds,
  resourceLeft,
  type Duration,
} from '@fdw-dnd5/effects';
import { spellSlotsOf } from './slots.js';
import type { CastRequest, Casting, CastingPlan, Spell } from './types.js';

const RITUAL: Duration = { amount: 10, unit: 'minute' };

/** Whether a casting takes minutes. */
export const isLong = (time: Cost | Duration): time is Duration =>
  typeof time === 'object';

/** The minutes that a casting takes, in rounds; 0 for an action or less. */
export function roundsOf(
  { time = 'action' }: Spell,
  way: Casting['way'],
): number {
  const seconds =
    (isLong(time) ? inSeconds(time) : 0) +
    (way === 'ritual' ? inSeconds(RITUAL) : 0);
  return Math.ceil(seconds / ROUND);
}

/** What a casting was planned to be, without the rest. */
export const planOf = ({
  spell,
  caster,
  source,
  level,
  way,
  resource,
  ability,
  difficulty,
  option,
  weapon,
}: CastingPlan): CastingPlan => ({
  spell,
  caster,
  source,
  level,
  way,
  resource,
  ability,
  difficulty,
  ...(option !== undefined && { option }),
  ...(weapon !== undefined && { weapon }),
});

/** A spell as it is cast: with the option chosen, and what its level changes. */
export function shapeOf(
  spell: Spell,
  option: string | undefined,
  level: number,
): Spell {
  const { options = {}, from = {} } = spell;
  return Object.assign(
    {},
    spell,
    option === undefined ? {} : options[option],
    ...Object.entries(from).flatMap(([at, deeds]) =>
      level >= Number(at) ? [deeds] : [],
    ),
  );
}

/** The spell that a creature holds, once readied, with what it waits for. */
export function readiedOf(
  combatant: Pick<Combatant, 'effects'>,
): (CastingPlan & { readied: string }) | null {
  const data = concentrationOf(combatant)?.data;
  if (typeof data?.['readied'] !== 'string') return null;
  return {
    ...planOf(data as unknown as CastingPlan),
    readied: data['readied'],
  };
}

/** The Magic actions that a casting under way still takes. */
export function leftOf(
  state: Readonly<CombatState>,
  id: string,
  spell: string,
): number | null {
  const data = concentrationOf(findCombatant(state, id))?.data;
  const left = data?.['on'] === spell ? data['left'] : null;
  return typeof left === 'number' ? left : null;
}

/** A request, with how the casting was started if it is under way. */
export function resumed(
  state: Readonly<CombatState>,
  id: string,
  spell: string,
  request: CastRequest,
): CastRequest {
  if (leftOf(state, id, spell) === null) return request;
  const { data } = concentrationOf(findCombatant(state, id)) as {
    data: Record<string, unknown>;
  };
  const { source, way, resource, materials } = data as unknown as Pick<
    CastingPlan,
    'source' | 'way' | 'resource'
  > & { materials: boolean };
  return {
    ...request,
    source,
    ritual: way === 'ritual',
    free: way === 'free',
    slot: way === 'slot' && resource !== null ? resource : undefined,
    materials: materials || request.materials,
  };
}

/** How a creature may cast a spell now, by the resource that it takes. */
export function waysOf(
  { creature: { spellcasting = [] }, resources }: Combatant,
  spell: string,
): [string, CastRequest][] {
  return spellcasting.flatMap(({ id: source, cantrips, prepared, free }) => {
    const use = free && Object.hasOwn(free, spell) ? free[spell] : undefined;
    return [
      ...(cantrips.includes(spell)
        ? [[spell, { source }] as [string, CastRequest]]
        : []),
      ...(use !== undefined && resourceLeft(resources, use) > 0
        ? [[use, { source, free: true }] as [string, CastRequest]]
        : []),
      ...(prepared.includes(spell)
        ? spellSlotsOf(resources)
            .filter(({ left }) => left > 0)
            .map(({ resource }): [string, CastRequest] => [
              resource,
              { source, slot: resource },
            ])
        : []),
    ];
  });
}
