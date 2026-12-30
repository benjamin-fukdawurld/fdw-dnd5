/** The coins, the least valuable first: copper, silver, electrum… */
export const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;

export type Coin = (typeof COINS)[number];

/** How many of each coin. Plain data. */
export type Purse = Record<Coin, number>;

/** What each coin is worth, in copper pieces, as every price. */
export const COIN_VALUES: Readonly<Purse> = {
  cp: 1,
  sp: 10,
  ep: 50,
  gp: 100,
  pp: 1000,
};

const COINS_PER_POUND = 50;
/** What change is given in. */
const CHANGE: readonly Coin[] = ['gp', 'sp', 'cp'];

export function checkAmount(name: string, value: number, min = 0): void {
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Invalid ${name}: ${value}`);
  }
}

/** A purse with these coins, checked; an empty one by default. */
export function createPurse(coins: Partial<Purse> = {}): Purse {
  const purse = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...coins };
  for (const coin of COINS) checkAmount(`count of ${coin}`, purse[coin]);
  return purse;
}

/** What a purse is worth, in copper pieces. */
export function purseValue(purse: Readonly<Purse>): number {
  return COINS.reduce((sum, coin) => sum + purse[coin] * COIN_VALUES[coin], 0);
}

/** What the coins weigh, in pounds: fifty of them for one. */
export function purseWeight(purse: Readonly<Purse>): number {
  return COINS.reduce((sum, coin) => sum + purse[coin], 0) / COINS_PER_POUND;
}

/** An amount of copper pieces in as few gold, silver and copper as it takes. */
export function toCoins(amount: number): Purse {
  checkAmount('amount', amount);
  const purse = createPurse();
  let left = amount;
  for (const coin of CHANGE) {
    purse[coin] = Math.floor(left / COIN_VALUES[coin]);
    left -= purse[coin] * COIN_VALUES[coin];
  }
  return purse;
}

/** Puts the coins of both purses together. */
export function addCoins(
  purse: Readonly<Purse>,
  coins: Readonly<Partial<Purse>>,
): Purse {
  const more = createPurse(coins);
  const sum = createPurse();
  for (const coin of COINS) sum[coin] = purse[coin] + more[coin];
  return sum;
}

/**
 * Pays an amount of copper pieces, with the smallest coins first and change on
 * the last one; throws when the purse is not worth it.
 */
export function pay(purse: Readonly<Purse>, amount: number): Purse {
  checkAmount('amount', amount);
  if (purseValue(purse) < amount) {
    throw new Error(`Not enough money: ${purseValue(purse)} of ${amount} cp`);
  }
  const rest = { ...purse };
  let due = amount;
  for (const coin of COINS) {
    const given = Math.min(rest[coin], Math.floor(due / COIN_VALUES[coin]));
    rest[coin] -= given;
    due -= given * COIN_VALUES[coin];
  }
  // Every coin left is worth more than what is still due.
  const broken = COINS.find((coin) => due > 0 && rest[coin] > 0);
  if (!broken) return rest;
  rest[broken] -= 1;
  return addCoins(rest, toCoins(COIN_VALUES[broken] - due));
}
