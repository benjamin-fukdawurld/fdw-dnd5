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
  private _context?: PipelineContext<C>;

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

  abort(): PipelineContext<C> | undefined {
    if (!this._context) {
      return this._context;
    }

    this._context.abort();
    const context = this._context;
    this._context = undefined;
    return context;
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
    if (this._context) {
      throw new PipelineError('Pipeline is already running', {
        source: undefined,
        journal: this._context.journal,
      });
    }

    this._context = new PipelineContext<C>(context);
    const validator = new PipelineValidator<C>(
      options?.invariants ?? [],
      this._context,
    );

    if (this._middlewares.length === 0) {
      const value = produce(context, () => undefined);

      validator.validate(context, this._context.journal);
      return { value, journal: this._context.journal };
    }

    const middlewares = [...this._middlewares];
    const dispatch = async (index: number) => {
      if (!this._context) {
        throw new PipelineError('Pipeline context is not initialized', {
          source: this.middlewares[index],
          journal: [],
        });
      }

      if (this._context.failure) {
        throw this._context.failure;
      }

      if (!this._context.open || index >= middlewares.length) {
        return;
      }

      try {
        const mw = middlewares[index];
        const mwCtx = new MiddlewareContext<C>({
          index,
          mw,
          ctx: this._context,
          dispatch,
        });

        await mw.middleware(mwCtx);
        await mwCtx.completed;
        if (this._context.failure) {
          throw this._context.failure;
        }

        if (!this._context.open) {
          return;
        }
      } catch (e) {
        if (e != this._context.failure) {
          if (e instanceof PipelineError || e instanceof MiddlewareError) {
            this._context.fail(e);
          } else {
            this._context.fail(
              new PipelineError(`Middleware failed`, {
                source: middlewares[index],
                cause: e instanceof Error ? e : new Error(String(e)),
                journal: this._context.journal,
              }),
            );
          }
        } else {
          throw e;
        }
      }
    };

    await dispatch(0);
    if (this._context.failure) {
      throw this._context.failure;
    }

    if (!this._context.open) {
      return { value: this._context.value, journal: this._context.journal };
    }

    validator.validate(this._context.value, this._context.journal);

    const result = {
      value: this._context.value,
      journal: this._context.journal,
    };
    this._context = undefined;

    return result;
  }
}
