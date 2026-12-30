import { loadedRoller } from '@fdw-tgk/dice';
import {
  HEROIC_INSPIRATION,
  createResource,
  inspire,
  recoverResources,
  resourceLeft,
  spendResource,
  type Recovery,
  type Resource,
} from '../index.js';

describe('a resource', () => {
  it('starts full', () => {
    expect(createResource({ max: 3 })).toEqual({
      current: 3,
      max: 3,
      recovers: [],
    });
  });

  it.each<[string, Partial<Resource>]>([
    ['Invalid maximum: -1', { max: -1 }],
    ['Invalid count: 0.5', { current: 0.5 }],
    ['Invalid count: 4 of 3', { current: 4 }],
    ['Invalid recovery: 0', { recovers: [{ on: 'dawn', amount: 0 }] }],
    ['Invalid dice', { recovers: [{ on: 'dawn', amount: 'some' }] }],
    [
      'Invalid recharge: 1',
      { recovers: [{ on: 'turn-start', amount: 'all', recharge: 1 }] },
    ],
  ])('refuses: %s', (message, input) => {
    expect(() => createResource({ max: 3, ...input })).toThrow(message);
  });

  it('is spent, never below 0', () => {
    const resources = { rage: createResource({ max: 2 }) };
    expect(spendResource(resources, 'rage').rage.current).toBe(1);
    expect(resources.rage.current).toBe(2);
    expect(resourceLeft(resources, 'ki')).toBe(0);
    expect(() => spendResource(resources, 'rage', 3)).toThrow(
      'Not enough of "rage": 2 of 3',
    );
    expect(() => spendResource(resources, 'ki')).toThrow('Not enough');
    expect(() => spendResource(resources, 'rage', 0)).toThrow('Invalid amount');
  });
});

describe('the recovery', () => {
  const recover = (
    recovers: Recovery[],
    event: string,
    rolls: number[] = [],
    current = 0,
  ) =>
    recoverResources(
      { it: createResource({ max: 7, current, recovers }) },
      event,
      loadedRoller(rolls),
    ).it.current;

  it('gives a number, dice or everything, up to the maximum', () => {
    expect(recover([{ on: 'dawn', amount: 2 }], 'dawn')).toBe(2);
    expect(recover([{ on: 'dawn', amount: 2 }], 'dawn', [], 6)).toBe(7);
    expect(recover([{ on: 'dawn', amount: '1d6+1' }], 'dawn', [4])).toBe(5);
    expect(recover([{ on: 'dawn', amount: '1d6-3' }], 'dawn', [1])).toBe(0);
    expect(recover([{ on: 'dawn', amount: 'all' }], 'dawn')).toBe(7);
  });

  it('comes from a long rest where a short one is enough', () => {
    const recovers: Recovery[] = [
      { on: 'short-rest', amount: 1 },
      { on: 'long-rest', amount: 'all' },
    ];
    expect(recover(recovers, 'short-rest')).toBe(1);
    expect(recover(recovers, 'long-rest')).toBe(7);
    expect(recover([recovers[0]], 'long-rest')).toBe(1);
  });

  it('recharges on a d6, thrown only when something is missing', () => {
    const recovers: Recovery[] = [
      { on: 'turn-start', amount: 'all', recharge: 5 },
    ];
    expect(recover(recovers, 'turn-start', [4])).toBe(0);
    expect(recover(recovers, 'turn-start', [5])).toBe(7);
    expect(recover(recovers, 'turn-start', [], 7)).toBe(7);
  });

  it('gives the same resources when nothing changes', () => {
    const resources = { it: createResource({ max: 1 }) };
    const roller = loadedRoller([]);
    expect(recoverResources(resources, 'dawn', roller)).toBe(resources);
  });
});

it('Heroic Inspiration is held once', () => {
  const resources = inspire(inspire({}));
  expect(resourceLeft(resources, HEROIC_INSPIRATION)).toBe(1);
});
