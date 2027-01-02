import {
  isQuelled,
  modifiersOf,
  sumModifiers,
  type Bearer,
} from '@fdw-dnd5/effects';
import { checkCount } from './combatant.js';
import { addCondition, applyEffect, removeCondition } from './conditions.js';
import type { Combatant, DeathSaves } from './types.js';

/** The source of the unconsciousness of a creature at 0 hit points. */
export const DOWNED = '@fdw-dnd5/combat:downed';

/** The source of the unconsciousness of a creature knocked out. */
export const KNOCKED_OUT = '@fdw-dnd5/combat:knocked-out';

/** The effect of who has its maximum of hit points reduced. */
export const WITHERED = 'withered';

const FATAL = 3;

/** Kills a creature at once. */
export function slay(combatant: Combatant): Combatant {
  return {
    ...combatant,
    dead: true,
    hitPoints: { ...combatant.hitPoints, current: 0, temporary: 0 },
  };
}

function noSaves(): DeathSaves {
  return { successes: 0, failures: 0, stable: false };
}

/** Whether it must make a death saving throw at the start of its turn. */
export function isDying({ dead, deathSaves, hitPoints }: Combatant): boolean {
  return (
    !dead &&
    hitPoints.current === 0 &&
    deathSaves !== null &&
    !deathSaves.stable
  );
}

/** Failed death saving throws; the third one kills. */
export function failDeathSave(combatant: Combatant, count = 1): Combatant {
  const { successes, failures } = combatant.deathSaves ?? noSaves();
  const deathSaves = {
    successes,
    failures: Math.min(FATAL, failures + count),
    stable: false,
  };
  const failed = { ...combatant, deathSaves };
  return deathSaves.failures === FATAL ? slay(failed) : failed;
}

/** A successful death saving throw; the third one stabilizes. */
export function passDeathSave(combatant: Combatant): Combatant {
  const { successes, failures } = combatant.deathSaves ?? noSaves();
  return successes + 1 >= FATAL
    ? stabilize(combatant)
    : {
        ...combatant,
        deathSaves: { successes: successes + 1, failures, stable: false },
      };
}

/** No longer dying, but still at 0 hit points. */
export function stabilize(combatant: Combatant): Combatant {
  if (!isDying(combatant)) return combatant;
  return { ...combatant, deathSaves: { ...noSaves(), stable: true } };
}

/**
 * Takes damage, the temporary hit points first. At 0, the creature dies, or
 * falls unconscious if it makes death saving throws; it still dies at once if
 * what is left of the damage reaches its maximum. With `knockOut`, it is left
 * unconscious at 1 hit point instead, until the end of a short rest. With
 * `survive`, it is left at 1 hit point, awake, unless it would die at once;
 * `always` even then.
 */
export function takeDamage(
  combatant: Combatant,
  amount: number,
  {
    critical = false,
    knockOut = false,
    survive = false,
  }: {
    critical?: boolean;
    knockOut?: boolean;
    survive?: boolean | 'always';
  } = {},
): Combatant {
  checkCount('damage', amount);
  if (combatant.dead || amount === 0) return combatant;

  const { current, max, temporary } = combatant.hitPoints;
  const absorbed = Math.min(temporary, amount);
  const left = amount - absorbed;
  const hurt: Combatant = {
    ...combatant,
    hitPoints: {
      max,
      current: Math.max(0, current - left),
      temporary: temporary - absorbed,
    },
  };
  if (left < current) return hurt;
  if (
    survive &&
    current > 0 &&
    (survive === 'always' || left - current < max)
  ) {
    return { ...hurt, hitPoints: { ...hurt.hitPoints, current: 1 } };
  }
  if (knockOut && current > 0) {
    return addCondition(
      { ...hurt, hitPoints: { ...hurt.hitPoints, current: 1 } },
      {
        condition: 'unconscious',
        source: KNOCKED_OUT,
        endsOn: ['short-rest'],
      },
    );
  }
  if (!hurt.deathSaves || left - current >= max) return slay(hurt);
  if (current > 0) {
    return addCondition(
      { ...hurt, deathSaves: noSaves() },
      { condition: 'unconscious', source: DOWNED },
    );
  }
  return left === 0 ? hurt : failDeathSave(hurt, critical ? 2 : 1);
}

/**
 * What a change of its effects does to the maximum of hit points of a
 * creature. One that rises gives as many hit points, unless it only comes back
 * to what it was.
 */
export function withMaximum(old: Combatant, changed: Combatant): Combatant {
  const raised = ({ effects }: Bearer) =>
    modifiersOf(effects, 'maximum')
      .filter((value) => value > 0)
      .reduce((sum, value) => sum + value, 0);
  const gained =
    sumModifiers(changed.effects, 'maximum') -
    sumModifiers(old.effects, 'maximum');
  // What an antimagic gives back was already there.
  const given =
    isQuelled(old.effects) === isQuelled(changed.effects)
      ? raised(changed) - raised(old)
      : 0;
  if (gained === 0 && given === 0) return changed;
  const { hitPoints } = changed;
  const max = Math.max(1, hitPoints.max + gained);
  const current = Math.min(max, hitPoints.current);
  const adjusted = { ...changed, hitPoints: { ...hitPoints, max, current } };
  return given > 0 ? regainHitPoints(adjusted, given) : adjusted;
}

/**
 * Reduces the maximum of hit points of a creature, down to 1, until the end of
 * a long rest. What was already lost adds up.
 */
export function wither(combatant: Combatant, amount: number): Combatant {
  checkCount('reduction', amount);
  const lost = Math.min(amount, combatant.hitPoints.max - 1);
  if (combatant.dead || lost === 0) return combatant;
  const before = combatant.effects.find(({ id }) => id === WITHERED);
  return applyEffect(combatant, {
    id: WITHERED,
    endsOn: ['long-rest'],
    modifiers: { maximum: (before?.modifiers.maximum ?? 0) - lost },
  });
}

/** Wakes up who was knocked out, but not who is at 0 hit points. */
export function wakeUp(combatant: Combatant): Combatant {
  return removeCondition(combatant, 'unconscious', KNOCKED_OUT);
}

/**
 * Regains hit points, up to the maximum, and wakes up. Not for the dead, nor
 * for the wounds that an effect keeps open.
 */
export function regainHitPoints(
  combatant: Combatant,
  amount: number,
): Combatant {
  checkCount('healing', amount);
  if (combatant.dead || amount === 0) return combatant;
  if (modifiersOf(combatant.effects, 'unhealing').some(Boolean)) {
    return combatant;
  }
  const { current, max, temporary } = combatant.hitPoints;
  const wounds = sumModifiers(combatant.effects, 'wounds');
  const most = Math.max(current, max - wounds);
  if (wounds > 0 && most === current) return combatant;
  const healed: Combatant = {
    ...combatant,
    hitPoints: { max, current: Math.min(most, current + amount), temporary },
  };
  const awake = wakeUp(healed);
  if (current > 0) return awake;
  return removeCondition(
    { ...awake, deathSaves: awake.deathSaves && noSaves() },
    'unconscious',
    DOWNED,
  );
}

/**
 * Brings a creature back from the dead. The spell gives its hit points; what
 * lasts on it goes on, and it loses a level of exhaustion.
 */
export function revive(combatant: Combatant, hitPoints = 1): Combatant {
  checkCount('hit points', hitPoints, 1);
  if (!combatant.dead) return combatant;
  const { deathSaves, exhaustion } = combatant;
  const alive: Combatant = {
    ...combatant,
    dead: false,
    exhaustion: Math.max(0, exhaustion - 1),
    deathSaves: deathSaves && noSaves(),
  };
  const healed = regainHitPoints(alive, hitPoints);
  if (healed.hitPoints.current > 0) return healed;
  // Its wounds do not heal, but it lives.
  const { max, temporary } = healed.hitPoints;
  return removeCondition(
    { ...healed, hitPoints: { max, current: 1, temporary } },
    'unconscious',
    DOWNED,
  );
}

/** Temporary hit points do not add up: the higher number is kept. */
export function grantTemporary(
  combatant: Combatant,
  amount: number,
): Combatant {
  checkCount('temporary hit points', amount);
  const { hitPoints } = combatant;
  return {
    ...combatant,
    hitPoints: {
      ...hitPoints,
      temporary: Math.max(hitPoints.temporary, amount),
    },
  };
}
