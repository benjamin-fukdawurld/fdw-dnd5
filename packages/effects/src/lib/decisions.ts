/** What every question says. */
interface Asked {
  /** The id of the creature that decides. */
  creature: string;
  /** What asks: the name of a feature, a spell… */
  source: string;
}

/** Whether to use a reaction. */
export interface ReactionQuestion extends Asked {
  /** Whom it is used against, if anyone. */
  target?: string;
}

/** Which of the dice just thrown to throw again. */
export interface RerollQuestion extends Asked {
  dice: { faces: number; roll: number }[];
}

/** Some of the options: targets, a type of damage… */
export interface ChoiceQuestion extends Asked {
  options: string[];
  min: number;
  max: number;
}

/** The questions the rules ask, and what answers them. */
export interface Decisions {
  reaction: { question: ReactionQuestion; answer: true };
  /** The index of the die. */
  reroll: { question: RerollQuestion; answer: number };
  choice: { question: ChoiceQuestion; answer: string[] };
}

type Answer<K extends keyof Decisions> = Decisions[K]['answer'] | null;

/**
 * How the game answers, at once or later; `null` declines. The signal is that
 * of the run that waits.
 */
export type Decide = <K extends keyof Decisions>(
  kind: K,
  question: Decisions[K]['question'],
  signal?: AbortSignal,
) => Answer<K> | Promise<Answer<K>>;

/** Uses nothing that is optional. */
export const declineAll: Decide = () => null;

function checkAnswer<K extends keyof Decisions>(
  kind: K,
  question: Decisions[K]['question'],
  answer: Decisions[K]['answer'],
): void {
  let valid: boolean;
  if (kind === 'reroll') {
    const { dice } = question as RerollQuestion;
    valid = Object.hasOwn(dice, answer as number);
  } else if (kind === 'choice') {
    const { options, min, max } = question as ChoiceQuestion;
    const chosen = answer as string[];
    valid =
      chosen.length >= min &&
      chosen.length <= max &&
      new Set(chosen).size === chosen.length &&
      chosen.every((option) => options.includes(option));
  } else {
    valid = answer === true;
  }
  if (!valid) {
    throw new Error(
      `Invalid answer to "${question.source}": ${JSON.stringify(answer)}`,
    );
  }
}

/** Asks, and checks the answer; throws on one that was not offered. */
export async function ask<K extends keyof Decisions>(
  decide: Decide,
  kind: K,
  question: Decisions[K]['question'],
  signal?: AbortSignal,
): Promise<Answer<K>> {
  const answer = await decide(kind, question, signal);
  if (answer !== null) checkAnswer(kind, question, answer);
  return answer;
}

/** One answer written in advance. */
export type ScriptedAnswer = {
  [K in keyof Decisions]: { kind: K; answer: Answer<K> };
}[keyof Decisions];

/** Gives these answers in turn, for the tests; throws on any other question. */
export function scriptedDecisions(answers: readonly ScriptedAnswer[]): Decide {
  const left = [...answers];
  return <K extends keyof Decisions>(
    kind: K,
    { source, creature }: Decisions[K]['question'],
  ) => {
    const next = left.shift();
    if (next?.kind !== kind) {
      throw new Error(
        `No answer for the ${kind} of "${creature}" to "${source}"`,
      );
    }
    return next.answer as Answer<K>;
  };
}
