import type {
  IMiddlewareContext,
  MiddlewareConfig,
  Order,
  Refusal,
} from '@fdw-kit/pipeline';
import { applyingEffects } from './effects.js';
import { activeEffects } from './suppression.js';
import type { ActiveEffect } from './types.js';

/** What names an effect in the rules, whoever bears it. */
export interface EffectName {
  id: string;
  /** Each source has its own, instead of the strongest one alone. */
  bySource?: boolean;
}

/** The source of the middlewares of an effect, to remove them. */
export function effectSource(id: string): string {
  return `effect:${id}`;
}

/**
 * The middleware that makes an effect act on a pipeline. It is registered
 * once, whoever bears the effect: `read` finds the effects of the creature
 * concerned in the value, and `apply` runs for each one of this name that
 * counts. What follows always runs, unless `apply` refuses.
 */
export function effectMiddleware<C, R extends Refusal = never>(
  { id, bySource }: EffectName,
  {
    order,
    read,
    apply,
  }: {
    order: Order;
    read: (value: Readonly<C>) => readonly ActiveEffect[];
    apply: (
      ctx: IMiddlewareContext<C, R>,
      effect: ActiveEffect,
    ) => void | Promise<void>;
  },
): MiddlewareConfig<C, R> {
  return {
    label: id,
    source: effectSource(id),
    order,
    middleware: async (ctx) => {
      const named = activeEffects(read(ctx.value)).filter(
        (effect) => effect.id === id,
      );
      for (const effect of applyingEffects(named, { bySource })) {
        await apply(ctx, effect);
      }
      await ctx.next();
    },
  };
}
