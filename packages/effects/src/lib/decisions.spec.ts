import {
  ask,
  declineAll,
  scriptedDecisions,
  type ScriptedAnswer,
} from '../index.js';

const asked = { creature: 'ana', source: 'shield' };
const dice = [
  { faces: 20, roll: 3 },
  { faces: 20, roll: 18 },
];
const choice = { ...asked, options: ['orc', 'elf'], min: 1, max: 1 };
const answering = (kind: string, answer: unknown) =>
  scriptedDecisions([{ kind, answer } as ScriptedAnswer]);

describe('a decision', () => {
  it('is declined by default', async () => {
    expect(await ask(declineAll, 'reaction', asked)).toBeNull();
  });

  it('gives the answer, now or later', async () => {
    expect(await ask(answering('reaction', true), 'reaction', asked)).toBe(
      true,
    );
    const later = async () => null;
    expect(await ask(later, 'choice', choice)).toBeNull();
    expect(await ask(answering('choice', ['elf']), 'choice', choice)).toEqual([
      'elf',
    ]);
    const reroll = { ...asked, dice };
    expect(await ask(answering('reroll', 1), 'reroll', reroll)).toBe(1);
  });

  it('passes on the signal', async () => {
    const { signal } = new AbortController();
    const decide = vi.fn(() => null);
    await ask(decide, 'reaction', asked, signal);
    expect(decide).toHaveBeenCalledWith('reaction', asked, signal);
  });

  it.each([
    ['none', []],
    ['too many', ['orc', 'elf']],
    ['not offered', ['ogre']],
  ])('refuses a choice: %s', async (_, answer) => {
    await expect(
      ask(answering('choice', answer), 'choice', choice),
    ).rejects.toThrow('Invalid answer to "shield"');
  });

  it('refuses the same option twice, a die that is not there, a false', async () => {
    const twice = { ...choice, max: 2 };
    await expect(
      ask(answering('choice', ['orc', 'orc']), 'choice', twice),
    ).rejects.toThrow('Invalid answer');
    await expect(
      ask(answering('reroll', 2), 'reroll', { ...asked, dice }),
    ).rejects.toThrow('Invalid answer');
    await expect(
      ask(answering('reaction', false), 'reaction', asked),
    ).rejects.toThrow('Invalid answer');
  });

  it('crashes on a question that the script does not expect', async () => {
    const decide = answering('reaction', true);
    await expect(ask(decide, 'choice', choice)).rejects.toThrow(
      'No answer for the choice of "ana" to "shield"',
    );
    await expect(ask(decide, 'reaction', asked)).rejects.toThrow('No answer');
  });
});
