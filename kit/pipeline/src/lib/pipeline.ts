import { enablePatches } from 'immer';
import {
  PipelineError,
  MiddlewareError,
  InvariantViolationError,
} from './errors.js';
import { Invariant, JournalEntry, MiddlewareConfig } from './types.js';
import { PipelineContext } from './PipelineContext.js';
import { MiddlewareContext } from './MiddlewareContext.js';
import { PipelineValidator } from './PipelineValidator.js';

enablePatches();

export class Pipeline<C> {
  middlewares: MiddlewareConfig<C>[] = [];

  use(params: MiddlewareConfig<C>): () => void {
    let index = 0;
    while (
      index < this.middlewares.length &&
      this.middlewares[index].order <= params.order
    ) {
      index++;
    }
    this.middlewares.splice(index, 0, params);
    return () => {
      this.middlewares = this.middlewares.filter((m) => m !== params);
    };
  }

  remove(params: MiddlewareConfig<C>): number {
    const initialLength = this.middlewares.length;
    this.middlewares = this.middlewares.filter((m) => m !== params);
    return initialLength - this.middlewares.length;
  }

  removeBySource(source: unknown): number {
    const initialLength = this.middlewares.length;
    this.middlewares = this.middlewares.filter((m) => m.source !== source);
    return initialLength - this.middlewares.length;
  }

  async run(
    context: C,
    options?: { invariants?: Invariant<C>[] },
  ): Promise<{ value: C; journal: JournalEntry<C>[] }> {
    const validator = new PipelineValidator<C>(options?.invariants ?? []);
    if (this.middlewares.length === 0) {
      const journal: JournalEntry<C>[] = [];
      if (!options?.invariants) {
        return { value: context, journal: journal as JournalEntry<C>[] };
      }

      validator.validate(context, journal);
      return { value: context, journal };
    }

    const middlewares = [...this.middlewares];

    const ctx = new PipelineContext<C>(context);
    const dispatch = async (index: number) => {
      if (index >= middlewares.length) {
        return;
      }

      try {
        const mw = middlewares[index];
        const mwCtx = new MiddlewareContext<C>({
          index,
          mw,
          ctx,
          dispatch,
        });

        await mw.middleware(mwCtx);
      } catch (e) {
        if (
          e instanceof InvariantViolationError ||
          e instanceof MiddlewareError ||
          e instanceof PipelineError
        ) {
          throw e;
        }
        throw new MiddlewareError(`Middleware failed`, {
          source: middlewares[index],
          cause: e instanceof Error ? e : new Error(String(e)),
        });
      }
    };

    await dispatch(0);

    if (!options?.invariants) {
      return { value: ctx.value, journal: ctx.journal as JournalEntry<C>[] };
    }

    validator.validate(ctx.value, ctx.journal);

    return { value: ctx.value, journal: ctx.journal };
  }
}
