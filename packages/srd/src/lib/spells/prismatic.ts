import { endEffect, type EffectDefinition } from '@fdw-dnd5/combat';
import type { SpellDamage, SpellDeeds, SpellEffect } from '@fdw-dnd5/magic';
import { rollDice, type Roller } from '@fdw-tgk/dice';
import { resist, untilThree } from './shared.js';

/** A color, of a ray or of a layer: what it deals, or what it leaves. */
type Color =
  | { damage: SpellDamage; effect?: undefined }
  | { damage?: undefined; effect: SpellEffect };

const ray = (type: SpellDamage['type']): Color => ({
  damage: { dice: '12d6', type },
});

/** The colors of a prismatic spell, from red to violet. */
const colorsOf = (spell: string): Record<string, Color> => ({
  red: ray('fire'),
  orange: ray('acid'),
  yellow: ray('lightning'),
  green: ray('poison'),
  blue: ray('cold'),
  indigo: {
    effect: {
      as: `${spell}:indigo`,
      conditions: ['restrained'],
      lasts: 'dispelled',
    },
  },
  violet: {
    effect: {
      as: `${spell}:violet`,
      conditions: ['blinded'],
      lasts: 'dispelled',
    },
  },
});

/** What some colors do together, after a single saving throw. */
function deedsOf(colors: readonly Color[]): SpellDeeds {
  const damage = colors.flatMap((one) => one.damage ?? []);
  const [effect, next] = colors.flatMap((one) => one.effect ?? []);
  return {
    save: { ability: 'dexterity', half: true },
    ...(damage.length > 0 && { damage }),
    ...(effect && { effect }),
    ...(next && { then: { effect: next } }),
  };
}

/** What each layer of a prismatic wall does, in order. */
export const layersOf = (spell: string): Record<string, SpellDeeds> =>
  Object.fromEntries(
    Object.entries(colorsOf(spell)).map(([name, color]) => [
      name,
      deedsOf([color]),
    ]),
  );

/** The ray that strikes a creature, or the two of them on an 8. */
export function rollRays(spell: string, roller: Roller): SpellDeeds {
  const rays = Object.values(colorsOf(spell));
  const roll = () => rollDice('1d8', roller).total;
  const again = () => {
    let result = roll();
    while (result > rays.length) result = roll();
    return result;
  };
  const first = roll();
  const rolled = first > rays.length ? [again(), again()] : [first];
  return deedsOf(rolled.map((number) => rays[number - 1]));
}

/** What the last two colors do over time. */
export const fadingOf = (
  spell: string,
): Record<string, Omit<EffectDefinition, 'id'>> => ({
  [`${spell}:indigo`]: {
    onTurnEnd: untilThree('constitution', { conditions: ['petrified'] }),
  },
  [`${spell}:violet`]: {
    onSourceTurnStart: async (ctx, effect, combat, bearer) => {
      const { id, source, level, data } = effect;
      if (data['gone'] === true) return;
      if (await resist(ctx, effect, combat, bearer, 'wisdom')) return;
      combat.change(ctx, bearer, (value) => endEffect(value, id, source));
      // On another plane: the game says which one.
      combat.apply(ctx, bearer, {
        ...{ id, source, level },
        modifiers: { away: 'alone' },
        data: { ...data, gone: true },
      });
    },
  },
});
