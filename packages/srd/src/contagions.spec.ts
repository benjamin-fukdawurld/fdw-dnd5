import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  createCombatant,
  exhaust,
  longRest,
  passTime,
  takeDamage,
  type CombatState,
  type Combatant,
  type Context,
} from '@fdw-dnd5/combat';
import { elapseEffects, hasCondition } from '@fdw-dnd5/effects';
import { loadedRoller } from '@fdw-tgk/dice';
import {
  CONTAGIONS,
  CONTAGION_NAMES,
  applyOintment,
  contract,
  cureContagion,
  infect,
  recuperate,
  type ContagionId,
} from './contagions.js';

/** The magical contagions, day after day. */

const person = (id: string, more: object = {}): Combatant => {
  const creature: Creature = {
    id,
    abilities: {
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    proficiencyBonus: 2,
    saves: [],
    skills: {},
    ...more,
  };
  return createCombatant({ creature, hitPoints: 30, deathSaves: true });
};

async function outside(
  rolls: number[],
  fn: (combat: Combat, ctx: Context<CombatState>) => Promise<void>,
  combatants = [person('ana'), person('bo')],
) {
  const combat = new Combat(loadedRoller(rolls), { traits: CONTAGIONS });
  const run = await combat.outside(combatants, (ctx) => fn(combat, ctx));
  if (run.status === 'failure') throw new Error(run.reason.code);
  return run.value.combatants;
}

const effectsOf = ({ effects }: Combatant) => effects.map(({ id }) => id);
const ana = (ctx: Context<CombatState>) => ctx.value.combatants['ana'];

describe('catching a contagion', () => {
  it('takes a failed save, and spares for a day who succeeds', async () => {
    const [sick, well] = await outside([1, 2, 10], async (combat, ctx) => {
      const near = { carrier: 'zed' };
      await contract(combat, ctx, 'ana', 'cackle-fever', near);
      const catches = (carrier?: string) =>
        contract(combat, ctx, 'bo', 'cackle-fever', { carrier });
      expect(await catches('zed')).toMatchObject({
        value: { result: { success: true } },
      });
      expect(await catches('zed')).toMatchObject({ value: null });
    });
    expect(sick.effects).toMatchObject([
      { id: 'cackle-fever', data: { days: 2 } },
    ]);
    expect(well.effects).toMatchObject([
      { source: 'zed', until: { seconds: 86_400 } },
    ]);
  });

  it('may come again from water, or from someone else', async () => {
    const [sick] = await outside([15, 15, 14], async (combat, ctx) => {
      await contract(combat, ctx, 'ana', 'sight-rot');
      await contract(combat, ctx, 'ana', 'sight-rot', { carrier: 'zed' });
      await contract(combat, ctx, 'ana', 'sight-rot', { carrier: 'yan' });
      expect(await contract(combat, ctx, 'ana', 'sight-rot')).toMatchObject({
        value: null,
      });
    });
    expect(hasCondition(sick, 'blinded')).toBe(true);
  });

  it('only affects some creatures', async () => {
    const gnome = person('gnome', { species: 'gnome' });
    const elf = person('elf', { species: 'elf' });
    const rat = person('rat', { type: 'beast' });
    const dead = takeDamage(person('dead'), 99);
    const all = [gnome, elf, rat, dead];
    await outside(
      [1, 1],
      async (combat, ctx) => {
        const codes = async (contagion: ContagionId) => {
          const found = [];
          for (const { creature } of all) {
            const run = await infect(combat, ctx, creature.id, contagion);
            found.push(run.status === 'success');
          }
          return found;
        };
        expect(await codes('cackle-fever')).toEqual([
          false,
          true,
          false,
          false,
        ]);
        expect(await codes('sight-rot')).toEqual([true, true, true, false]);
        expect(await codes('sight-rot')).toEqual(Array(4).fill(false));
        for (const { creature } of [rat, dead]) {
          expect(
            await contract(combat, ctx, creature.id, 'cackle-fever'),
          ).toMatchObject({ value: null });
        }
      },
      all,
    );
  });
});

describe('cackle fever', () => {
  it('shows after some days, and exhausts until it ends', async () => {
    const [cured] = await outside([2, 5, 13, 13, 13], async (combat, ctx) => {
      await infect(combat, ctx, 'ana', 'cackle-fever');
      await combat.happen(ctx, 'ana', 'dawn');
      expect(ana(ctx).exhaustion).toBe(0);
      await combat.happen(ctx, 'ana', 'dawn');
      await combat.happen(ctx, 'ana', 'dawn');
      expect(ana(ctx).exhaustion).toBe(1);
      expect(exhaust(ana(ctx), -1).exhaustion).toBe(1);
      const save = { bonuses: [{ label: 'exhaustion', value: 2 }] };
      combat.pipelines.test.use({
        source: 'test',
        order: 0 as never,
        middleware: async (test) => {
          test.update((draft) => {
            draft.bonuses.push(...save.bonuses);
          });
          await test.next();
        },
      });
      for (let night = 0; night < 4; night += 1) {
        expect(effectsOf(ana(ctx))).toContain('cackle-fever');
        await combat.happen(ctx, 'ana', 'long-rest');
      }
      expect(await infect(combat, ctx, 'ana', 'cackle-fever')).toMatchObject({
        reason: { code: 'combat.no-effect' },
      });
      expect(await contract(combat, ctx, 'ana', 'cackle-fever')).toMatchObject({
        value: null,
      });
    });
    expect(cured.exhaustion).toBe(0);
    expect(cured.effects).toMatchObject([
      { id: 'cackle-fever:spared', until: { seconds: 31_536_000 } },
    ]);
  });

  it('makes who is hurt laugh', async () => {
    const hit = (type: 'fire' | 'psychic') => ({
      target: 'ana',
      parts: [{ dice: '1', type }],
    });
    await outside([1, 14, 10], async (combat, ctx) => {
      await infect(combat, ctx, 'ana', 'cackle-fever');
      await combat.damage(ctx, hit('fire'));
      await combat.happen(ctx, 'ana', 'dawn');
      await combat.damage(ctx, hit('psychic'));
      expect(ana(ctx).hitPoints.current).toBe(28);
      // 14, less 2 for the exhaustion.
      await combat.damage(ctx, hit('fire'));
      expect(ana(ctx).hitPoints.current).toBe(17);
    });
    const [well] = await outside([1, 15, 1, 5], async (combat, ctx) => {
      await infect(combat, ctx, 'ana', 'cackle-fever');
      await combat.happen(ctx, 'ana', 'dawn');
      await combat.damage(ctx, hit('fire'));
      expect(hasCondition(ana(ctx), 'incapacitated')).toBe(false);
      await combat.damage(ctx, hit('fire'));
      expect(hasCondition(ana(ctx), 'incapacitated')).toBe(true);
      expect(ana(ctx).hitPoints.current).toBe(23);
      combat.change(ctx, 'ana', (value) =>
        cureContagion(value, 'cackle-fever'),
      );
    });
    expect(well).toMatchObject({ effects: [], exhaustion: 0 });
  });
});

describe('the sewer plague', () => {
  it('exhausts more or less each dawn, until none is left', async () => {
    const levels: number[] = [];
    const [cured] = await outside([1, 3, 15, 13], async (combat, ctx) => {
      await infect(combat, ctx, 'ana', 'sewer-plague');
      while (effectsOf(ana(ctx)).length > 0) {
        await combat.happen(ctx, 'ana', 'dawn');
        levels.push(ana(ctx).exhaustion);
      }
    });
    expect(levels).toEqual([1, 2, 1, 0]);
    expect(cured.dead).toBe(false);
  });

  it('spoils the rests once it shows, until it ends', async () => {
    const hurt = takeDamage(person('ana'), 20);
    await outside(
      [1, 13],
      async (combat, ctx) => {
        const rest = async () => {
          await longRest(combat, ctx, 'ana');
          passTime(combat, ctx, 'ana', { amount: 16, unit: 'hour' });
          const { hitPoints, exhaustion } = ana(ctx);
          return [hitPoints.current, exhaustion];
        };
        await infect(combat, ctx, 'ana', 'sewer-plague');
        await combat.happen(ctx, 'ana', 'dawn');
        expect(await rest()).toEqual([10, 1]);
        await combat.happen(ctx, 'ana', 'dawn');
        expect(await rest()).toEqual([30, 0]);
      },
      [hurt],
    );
  });
});

describe('sight rot', () => {
  it('is over after three days of ointment', async () => {
    const day = 86_400;
    const combat = new Combat(loadedRoller([]), { traits: CONTAGIONS });
    const step = async (
      before: Combatant,
      fn: (ctx: Context<CombatState>) => Promise<void>,
    ) => {
      const run = await combat.outside([before], fn);
      if (run.status === 'failure') throw new Error(run.reason.code);
      return run.value.combatants[0];
    };
    let sick = await step(person('ana'), async (ctx) => {
      expect(await applyOintment(combat, ctx, 'ana')).toMatchObject({
        reason: { code: 'combat.no-effect' },
      });
      await infect(combat, ctx, 'ana', 'sight-rot');
    });
    for (let dose = 1; dose <= 3; dose += 1) {
      expect(hasCondition(sick, 'blinded')).toBe(true);
      sick = await step(sick, async (ctx) => {
        await applyOintment(combat, ctx, 'ana');
        expect(await applyOintment(combat, ctx, 'ana')).toMatchObject({
          reason: { code: 'combat.no-effect' },
        });
      });
      expect(hasCondition(sick, 'blinded')).toBe(false);
      sick = { ...sick, effects: elapseEffects(sick.effects, day) };
    }
    expect(sick.effects).toEqual([]);
  });
});

it('is fought better after three days of rest', async () => {
  const [rested, tired] = await outside(
    [15, 3, 11, 14],
    async (combat, ctx) => {
      await recuperate(combat, ctx, 'ana');
      const run = await contract(combat, ctx, 'ana', 'sewer-plague');
      expect(run).toMatchObject({
        value: { advantage: ['recuperated'], result: { success: true } },
      });
      await recuperate(combat, ctx, 'bo');
    },
  );
  expect(effectsOf(rested)).toEqual(['recuperated']);
  expect(tired.effects).toEqual([]);
});

it('is cured by magic, or left alone', () => {
  const healthy = person('ana');
  expect(cureContagion(healthy, 'sight-rot')).toBe(healthy);
  expect(Object.keys(CONTAGION_NAMES)).toHaveLength(3);
});
