import { enablePatches, produce } from 'immer';
import {
  Invariant,
  JournalEntry,
  MiddlewareConfig,
  DeepReadonly,
} from './types.js';
import { PipelineContext } from './PipelineContext.js';
import { MiddlewareContext } from './MiddlewareContext.js';
import { PipelineValidator } from './PipelineValidator.js';
import { MiddlewareError, PipelineError } from './errors.js';

enablePatches();

export class Pipeline<C> {
  private _middlewares: MiddlewareConfig<C>[] = [];

  get middlewares(): Readonly<MiddlewareConfig<C>[]> {
    return this._middlewares;
  }

  use(params: MiddlewareConfig<C>): () => void {
    let index = 0;
    while (
      index < this._middlewares.length &&
      this._middlewares[index].order <= params.order
    ) {
      index++;
    }
    this._middlewares.splice(index, 0, params);
    return () => {
      const index = this._middlewares.findIndex((m) => m === params);
      if (index !== -1) {
        this._middlewares.splice(index, 1);
      }
    };
  }

  remove(params: MiddlewareConfig<C>): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m !== params);
    return initialLength - this._middlewares.length;
  }

  removeBySource(source: unknown): number {
    const initialLength = this._middlewares.length;
    this._middlewares = this._middlewares.filter((m) => m.source !== source);
    return initialLength - this._middlewares.length;
  }

  async run(
    context: C,
    options?: { invariants?: Invariant<C>[] },
  ): Promise<{ value: C; journal: DeepReadonly<JournalEntry<C>[]> }> {
    const ctx = new PipelineContext<C>(context);
    const validator = new PipelineValidator<C>(options?.invariants ?? [], ctx);

    if (this._middlewares.length === 0) {
      const value = produce(context, () => undefined);

      validator.validate(context, ctx.journal);
      return { value, journal: ctx.journal };
    }

    const middlewares = [...this._middlewares];
    const dispatch = async (index: number) => {
      if (ctx.failure) {
        throw ctx.failure;
      }

      if (ctx.closed || index >= middlewares.length) {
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
        await mwCtx.completed;
        if (ctx.failure) {
          throw ctx.failure;
        }

        if (ctx.closed) {
          return;
        }
      } catch (e) {
        if (e != ctx.failure) {
          if (e instanceof PipelineError || e instanceof MiddlewareError) {
            ctx.fail(e);
          } else {
            ctx.fail(
              new PipelineError(`Middleware failed`, {
                source: middlewares[index],
                cause: e instanceof Error ? e : new Error(String(e)),
                journal: ctx.journal,
              }),
            );
          }
        } else {
          throw e;
        }
      }
    };

    await dispatch(0);
    if (ctx.failure) {
      throw ctx.failure;
    }

    if (ctx.closed) {
      return { value: ctx.value, journal: ctx.journal };
    }

    validator.validate(ctx.value, ctx.journal);

    return { value: ctx.value, journal: ctx.journal };
  }
}
