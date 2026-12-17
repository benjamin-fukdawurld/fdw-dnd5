import type { Draft, Patch } from 'immer';

declare const orderBrand: unique symbol;
export type Order = number & { [orderBrand]: true };

type ContextUpdater<C> = (fn: (draft: Draft<C>) => void) => void;

export interface IMiddlewareContext<C> {
  readonly value: C;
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

export type Invariant<C> = (context: C) => string | undefined;

export interface IPipelineContext<C> {
  value: C;
  journal: JournalEntry<C>[];
}
