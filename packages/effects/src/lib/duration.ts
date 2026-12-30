import type { Duration, TimeLeft, TurnPoint, Until } from './types.js';

/** In seconds. */
export const ROUND = 6;

const UNITS: Readonly<Record<Duration['unit'], number>> = {
  round: ROUND,
  minute: 60,
  hour: 3600,
  day: 86_400,
};

export function inSeconds({ amount, unit }: Duration): number {
  const seconds = amount * UNITS[unit];
  if (!Number.isInteger(seconds) || seconds < 1) {
    throw new Error(`Invalid duration: ${amount} ${unit}`);
  }
  return seconds;
}

/** An end counted in seconds, outside of a fight. */
export function lasting(duration: Duration): TimeLeft {
  return { seconds: inSeconds(duration) };
}

export function isTurnPoint(until: Until): until is TurnPoint {
  return 'round' in until;
}

/**
 * The end in a fight, counted from the turn of `id` in `round`: at the start
 * of its turn, once the rounds have gone by. One already in turns is kept.
 */
export function toTurns(
  until: Until,
  { id, round }: Omit<TurnPoint, 'phase'>,
): TurnPoint {
  return isTurnPoint(until)
    ? until
    : { id, round: round + Math.ceil(until.seconds / ROUND), phase: 'start' };
}

/** What is left when a fight ends in `round`; `null` for less than a round. */
export function toTime(until: Until, round: number): TimeLeft | null {
  if (!isTurnPoint(until)) return until;
  const rounds = until.round - round;
  return rounds > 0 ? { seconds: rounds * ROUND } : null;
}
