import attack from './attack.js';
import initiative from './initiative.js';

/** What the live examples of the tutorials print. */
async function output(run: (log: (line: string) => void) => Promise<void>) {
  const lines: string[] = [];
  await run((line) => lines.push(line));
  return lines;
}

describe('the live examples', () => {
  it('attack: misses, hits with Bless, then meets Shield', async () => {
    expect(await output(attack)).toEqual([
      '16 against 17: miss',
      '18 against 17: hit',
      '18 against 22: miss',
      '- Bless',
      '- Roll the d20',
      '- Shield',
      '- Resolve the test',
    ]);
  });

  it('initiative: rolls it, then sorts the turns', async () => {
    expect(await output(initiative)).toEqual([
      'knight: [12] gives 12',
      'goblin: [9, 15] gives 11',
      'First: knight',
    ]);
  });
});
