// MiddlewareContext.ts

import { Draft, produce } from 'immer';
import {
  IMiddlewareContext,
  IPipelineContext,
  MiddlewareConfig,
  JournalEntry,
  DeepReadonly,
} from './types.js';
import { PipelineError, MiddlewareError } from './errors.js';
export class MiddlewareContext<C> implements IMiddlewareContext<C> {
  public ctx: IPipelineContext<C>;
  private _mw: MiddlewareConfig<C>;
  private _nextPromise?: Promise<void>;
  private _index: number;
  private _dispatch: (index: number) => Promise<void>;

  constructor({
    index,
    mw,
    ctx,
    dispatch,
  }: {
    index: number;
    mw: MiddlewareConfig<C>;
    ctx: IPipelineContext<C>;
    dispatch: (index: number) => Promise<void>;
  }) {
    this.ctx = ctx;
    this._mw = mw;
    this._dispatch = dispatch;
    this._index = index;

    this.update = this.update.bind(this);
    this.next = this.next.bind(this);
  }

  get value() {
    return this.ctx.value;
  }

  get journal(): DeepReadonly<JournalEntry<C>[]> {
    return this.ctx.journal;
  }

  update(fn: (draft: Draft<C>) => void) {
    try {
      this.ctx.value = produce(this.value, fn, (patches) =>
        this.ctx.log({ ...this._mw, patches }),
      );
    } catch (error) {
      const e = new MiddlewareError(`Middleware update failed`, {
        source: this._mw,
        cause: error,
        journal: this.ctx.journal,
      });
      this.ctx.fail(e);
    }
  }

  async next() {
    if (this._nextPromise) {
      const e = new PipelineError(`Middleware called next multiple times`, {
        source: this._mw,
        journal: this.ctx.journal,
      });
      this.ctx.fail(e);
    }
    this._nextPromise = this._dispatch(this._index + 1);
    this._nextPromise.catch(() => undefined);
    return this._nextPromise;
  }

  get completed(): Promise<void> {
    return this._nextPromise ?? Promise.resolve();
  }
}


// PipelineContext.ts

import { deepFreeze } from './deep-freeze.js';
import { PipelineError } from './errors.js';
import { IPipelineContext, JournalEntry, DeepReadonly } from './types.js';

export class PipelineContext<C> implements IPipelineContext<C> {
  private _value: DeepReadonly<C>;
  private _failure?: Error;
  private _closed = false;

  private _journal: JournalEntry<C>[];

  constructor(value: C) {
    this._value = deepFreeze(value);
    this._journal = [];
  }

  get value(): Readonly<C> {
    return this._value as Readonly<C>;
  }

  set value(value: C) {
    this._value = deepFreeze(value);
  }

  get failure(): Error | undefined {
    return this._failure;
  }

  get journal(): DeepReadonly<JournalEntry<C>[]> {
    return deepFreeze<JournalEntry<C>[]>([...this._journal]);
  }

  get closed(): boolean {
    return this._closed;
  }

  log(entry: JournalEntry<C>): void {
    if (this._closed) {
      throw new PipelineError('Cannot log to a closed context', {
        source: entry,
        journal: this._journal,
      });
    }

    this._journal.push(entry);
  }

  fail(e: Error): void {
    this._failure = e;
    this._closed = true;
    throw e;
  }

  close(): void {
    this._closed = true;
  }
}


// PipelineValidator.ts

import { InvariantViolationError } from './errors.js';
import { PipelineContext } from './PipelineContext.js';
import { Invariant, JournalEntry, DeepReadonly } from './types.js';

export class PipelineValidator<C> {
  readonly invariants: Invariant<C>[];
  readonly ctx: PipelineContext<C>;

  constructor(invariants: Invariant<C>[], ctx: PipelineContext<C>) {
    this.invariants = invariants;
    this.ctx = ctx;
  }

  validate(context: C, journal: DeepReadonly<JournalEntry<C>[]>) {
    for (const invariant of this.invariants) {
      let errorMessage: string | null = null;
      try {
        errorMessage = invariant(context);
      } catch (error) {
        const e = new InvariantViolationError(`Invariant check failed`, {
          journal,
          cause: error,
        });
        this.ctx.fail(e);
      }

      if (errorMessage !== null) {
        this.ctx.fail(
          new InvariantViolationError(`Invariant violated: ${errorMessage}`, {
            journal,
          }),
        );
      }
    }
  }
}


// deep-freeze.ts

import { DeepReadonly } from './types.js';

export function deepFreeze<T>(obj: T): DeepReadonly<T> {
  if (obj === null || typeof obj !== 'object') {
    return obj as DeepReadonly<T>;
  }

  if (!Object.isFrozen(obj)) {
    Object.freeze(obj);
  }

  Reflect.ownKeys(obj).forEach((key) => {
    const value = (obj as Record<PropertyKey, unknown>)[key];
    if (value !== null && typeof value === 'object') {
      deepFreeze(value);
    }
  });

  return obj as DeepReadonly<T>;
}


// errors.ts

import { DeepReadonly, JournalEntry, MiddlewareConfig } from './types.js';

export class MiddlewareError<C> extends Error {
  readonly source: MiddlewareConfig<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source: MiddlewareConfig<C>;
      journal: DeepReadonly<JournalEntry<C>[]>;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'MiddlewareError';
    this.source = source;
    this.journal = journal;
  }
}

export class PipelineError<C> extends Error {
  readonly source: MiddlewareConfig<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      source,
      journal,
      cause,
    }: {
      source: MiddlewareConfig<C>;
      journal: DeepReadonly<JournalEntry<C>[]>;
      cause?: unknown;
    },
  ) {
    super(message, { cause });
    this.name = 'PipelineError';
    this.source = source;
    this.journal = journal;
  }
}

export class InvariantViolationError<C> extends Error {
  readonly journal: DeepReadonly<JournalEntry<C>[]>;

  constructor(
    message: string,
    {
      journal,
      cause,
    }: { journal: DeepReadonly<JournalEntry<C>[]>; cause?: unknown },
  ) {
    super(message, { cause });
    this.name = 'InvariantViolationError';
    this.journal = journal;
  }
}


// order.ts

import { Order } from './types.js';

const STEP = 1000;

export function defineOrders<const K extends string>(
  names: readonly K[],
): Readonly<Record<K, Order>> {
  return Object.freeze(
    Object.fromEntries(
      names.map((name, index) => [name, (index * STEP) as Order]),
    ),
  ) as Readonly<Record<K, Order>>;
}

export function before(order: Order, offset = 1): Order {
  if (offset < 0) {
    throw new Error('Offset must be non-negative');
  }

  return (order - offset) as Order;
}

export function after(order: Order, offset = 1): Order {
  if (offset < 0) {
    throw new Error('Offset must be non-negative');
  }

  return (order + offset) as Order;
}


// pipeline.spec.ts

import { type Draft } from 'immer';
import { after, before, defineOrders } from './order.js';
import { Pipeline } from './pipeline.js';
import { MiddlewareConfig } from './types.js';
import {
  PipelineError,
  MiddlewareError,
  InvariantViolationError,
} from './errors.js';

const order = defineOrders(['first', 'second', 'third', 'fourth']);

describe('pipeline', () => {
  it('should register middlewares in correct order', async () => {
    const pipeline = new Pipeline();
    pipeline.use({
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'd',
      order: order.second,
    });

    expect(pipeline.middlewares.map((m) => m.source)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
  });

  it('should remove middlewares', async () => {
    const pipeline = new Pipeline();
    const toDelete = {
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    };
    pipeline.use(toDelete);
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'd',
      order: order.second,
    });

    expect(pipeline.remove(toDelete)).toBe(1);

    expect(pipeline.middlewares.map((m) => m.source)).toEqual(['b', 'c', 'd']);
  });

  it('should remove middlewares by source', async () => {
    const pipeline = new Pipeline();
    pipeline.use({
      middleware: async () => undefined,
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'b',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.first,
    });
    pipeline.use({
      middleware: async () => undefined,
      source: 'c',
      order: order.second,
    });
    expect(pipeline.removeBySource('c')).toBe(2);
    expect(pipeline.middlewares.map((m) => m.source)).toEqual(['b', 'a']);
  });

  it('should update context correctly', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBe(1);
  });

  it('should execute middlewares in order', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value /= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value -= 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });

    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(0.5);
    console.log(result.journal);
  });

  it('should end if middleware does not call next', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: before(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value /= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.first),
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value -= 1;
        });
      },
      source: 'a',
      order: order.first,
    });

    const result = await pipeline.run(context);
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(1);
  });

  it('should throw if middleware fails', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    pipeline.use({
      middleware: () => {
        throw new Error('Middleware failed');
      },
      source: 'a',
      order: order.first,
    });
    await expect(async () => pipeline.run(context)).rejects.toThrow(
      'Middleware failed',
    );
  });

  it('should throw if middleware calls next multiple times', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    const failingMiddleware: MiddlewareConfig<{ value: number }> = {
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    };
    pipeline.use(failingMiddleware);
    await expect(async () => pipeline.run(context)).rejects.toThrow(
      'Middleware called next multiple times',
    );
    try {
      await pipeline.run(context);
    } catch (e) {
      expect(e).toBeInstanceOf(PipelineError<{ value: number }>);
      console.log(e);
      expect((e as PipelineError<{ value: number }>).source).toBe(
        failingMiddleware,
      );
    }
  });

  it('should provide the failing middleware in exception', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    const failingMiddleware: MiddlewareConfig<{ value: number }> = {
      middleware: async (ctx) => {
        throw new MiddlewareError('Middleware failed', {
          source: failingMiddleware,
          journal: ctx.journal,
        });
      },
      source: 'a',
      order: order.first,
    };
    pipeline.use(failingMiddleware);
    try {
      await pipeline.run(context);
    } catch (e) {
      expect(e).toBeInstanceOf(MiddlewareError<{ value: number }>);
      expect((e as MiddlewareError<{ value: number }>).source).toBe(
        failingMiddleware,
      );
    }
  });

  it('should ignore new middlewares added during execution', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    let resolver!: () => void;
    const p = new Promise<void>((resolve) => {
      resolver = resolve;
    });

    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    pipeline.use({
      middleware: async (ctx) => {
        await p;
        await ctx.next();
      },
      source: 'a',
      order: order.second,
    });
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= 2;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.third,
    });

    const run = pipeline.run(context);
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= -1;
        });
        await ctx.next();
      },
      source: 'a',
      order: after(order.second),
    });

    resolver();

    const result = await run;
    expect(context.value).toBe(0);
    expect(result.value.value).toBeCloseTo(2);
  });

  it('should throw when invariants are violated', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 1 };
    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value *= -1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    const invariant = (ctx: { value: number }) =>
      ctx.value !== 1 ? 'Value must be 1' : null;

    try {
      await pipeline.run(context, { invariants: [invariant] });
    } catch (e) {
      expect(e).toBeInstanceOf(InvariantViolationError);
      expect(
        (e as InvariantViolationError<{ value: number }>).journal,
      ).toHaveLength(1);
      expect((e as InvariantViolationError<{ value: number }>).message).toBe(
        'Invariant violated: Value must be 1',
      );
    }
  });

  it('should wait for asynchronous middlewares to complete', async () => {
    const pipeline = new Pipeline<{ value: number }>();
    const context = { value: 0 };
    let resolver!: () => void;
    const p = new Promise<void>((resolve) => {
      resolver = resolve;
    });

    pipeline.use({
      middleware: async (ctx) => {
        ctx.update((draft: Draft<{ value: number }>) => {
          draft.value += 1;
        });
        await ctx.next();
      },
      source: 'a',
      order: order.first,
    });
    pipeline.use({
      middleware: async (ctx) => {
        await p;
        await ctx.next();
      },
      source: 'a',
      order: order.second,
    });

    const onResolved = vi.fn((result) => result);

    const run = pipeline.run(context).then(onResolved);
    expect(onResolved).not.toHaveBeenCalled();

    resolver();
    const result = await run;
    expect(onResolved).toHaveBeenCalled();
    expect(context.value).toBe(0);
    expect(result.value.value).toBe(1);
  });
});


// pipeline.ts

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
          ctx.fail(e instanceof Error ? e : new Error(String(e)));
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


// types.ts

import type { Draft, Patch } from 'immer';

export type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

declare const orderBrand: unique symbol;
export type Order = number & { [orderBrand]: true };

type ContextUpdater<C> = (fn: (draft: Draft<C>) => void) => void;

export interface IMiddlewareContext<C> {
  readonly value: Readonly<C>;
  readonly journal: DeepReadonly<JournalEntry<C>[]>;
  update: ContextUpdater<C>;
  next: () => Promise<void>;
}

export type Middleware<C> = (context: IMiddlewareContext<C>) => Promise<void>;

export type MiddlewareConfig<C> = {
  label?: string;
  middleware: Middleware<C>;
  source: unknown;
  order: Order;
};

export type JournalEntry<C> = MiddlewareConfig<C> & {
  patches: Patch[];
};

export type Invariant<C> = (context: C) => string | null;

export interface IPipelineContext<C> {
  value: C;
  journal: DeepReadonly<JournalEntry<C>[]>;
  fail(e: Error): void;
  log(entry: JournalEntry<C>): void;
  close(): void;
}


