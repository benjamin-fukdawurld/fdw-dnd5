import attack from './attack.js';
import character from './character.js';
import gear from './gear.js';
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

  it('character: rolls from the sheet, then gains a level', async () => {
    expect(await output(character)).toEqual([
      '31 hit points',
      'Passive perception: 13',
      'stealth: dexterity 3, expertise 4',
      '= 15',
      'save: wisdom 1',
      '= 9',
      '38 hit points',
      'stealth: dexterity 3, expertise 6',
      '= 17',
    ]);
  });

  it('gear: attacks, then hides with and without the mail', async () => {
    expect(await output(gear)).toEqual([
      'AC 18: chain-mail 16 + shield 2',
      'Longsword',
      '[12] gives 17',
      '1d8 + 3 slashing',
      'Stealth in chain mail',
      '[15, 6] gives 8',
      'Without the mail: AC 14',
      '[15] gives 17',
    ]);
  });
});
