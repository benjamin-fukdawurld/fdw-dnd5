import { JournalEntry, MiddlewareConfig } from './types.js';

export class MiddlewareError<C> extends Error {
  readonly source: MiddlewareConfig<C>;

  constructor(
    message: string,
    { source, cause }: { source: MiddlewareConfig<C>; cause?: Error },
  ) {
    super(message, { cause });
    this.name = 'MiddlewareError';
    this.source = source;
  }
}

export class PipelineError<C> extends Error {
  readonly source: MiddlewareConfig<C>;

  constructor(
    message: string,
    { source, cause }: { source: MiddlewareConfig<C>; cause?: Error },
  ) {
    super(message, { cause });
    this.name = 'PipelineError';
    this.source = source;
  }
}

export class InvariantViolationError<C> extends Error {
  readonly journal: JournalEntry<C>[];

  constructor(
    message: string,
    { journal, cause }: { journal: JournalEntry<C>[]; cause?: Error },
  ) {
    super(message, { cause });
    this.name = 'InvariantViolationError';
    this.journal = journal;
  }
}
