import { IPipelineContext, JournalEntry } from './types.js';

export class PipelineContext<C> implements IPipelineContext<C> {
  private _value: C;
  journal: JournalEntry<C>[];

  constructor(value: C) {
    this._value = value;
    this.journal = [];
  }

  get value() {
    return this._value;
  }

  set value(value: C) {
    this._value = value;
  }
}
