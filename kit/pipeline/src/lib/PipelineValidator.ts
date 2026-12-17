import { InvariantViolationError } from './errors.js';
import { Invariant, JournalEntry } from './types.js';

export class PipelineValidator<C> {
  readonly invariants: Invariant<C>[];

  constructor(invariants: Invariant<C>[]) {
    this.invariants = invariants;
  }

  validate(context: C, journal: JournalEntry<C>[]) {
    for (const invariant of this.invariants) {
      const errorMessage = invariant(context);
      if (errorMessage) {
        throw new InvariantViolationError(
          `Invariant violated: ${errorMessage}`,
          {
            journal,
          },
        );
      }
    }
  }
}
