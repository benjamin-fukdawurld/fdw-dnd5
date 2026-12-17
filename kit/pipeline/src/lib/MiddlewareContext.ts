import { Draft, produce } from 'immer';
import {
  IMiddlewareContext,
  IPipelineContext,
  MiddlewareConfig,
} from './types.js';
import { PipelineError } from './errors.js';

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

  update(fn: (draft: Draft<C>) => void) {
    this.ctx.value = produce(this.value, fn, (patches) =>
      this.ctx.journal.push({ ...this._mw, patches }),
    );
  }

  async next() {
    if (this._nextPromise) {
      throw new PipelineError(`Middleware called next multiple times`, {
        source: this._mw,
      });
    }
    this._nextPromise = this._dispatch(this._index + 1);
    this._nextPromise.catch(() => undefined);
    return this._nextPromise;
  }
}
