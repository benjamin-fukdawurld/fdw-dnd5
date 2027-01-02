import type { Creature } from '@fdw-dnd5/character';
import {
  Combat,
  concentrationOf,
  createCombatant,
  currentSpeed,
  slay,
  startOrder,
  type CombatantInput,
  type Context,
  type Result,
} from '@fdw-dnd5/combat';
import { hasCondition } from '@fdw-dnd5/effects';
import { createGear } from '@fdw-dnd5/equipment';
import {
  MapMagic,
  spellSlots,
  type MapCastRequest,
  type MapProduceRequest,
} from '@fdw-dnd5/magic';
import {
  Space,
  createBattlefield,
  viewOf,
  type Battlefield,
  type SpaceState,
} from '@fdw-dnd5/space';
import { after, before, defineOrders } from '@fdw-kit/pipeline';
import {
  SPELLS,
  teleportAway,
  wish,
  wishToll,
  type SpellId,
} from './spells.js';
import { WEAPONS } from './weapons.js';

/** The spells of levels 7 to 9, on a map, with dice known in advance. */

const IDS = Object.keys(SPELLS) as SpellId[];
type Ctx = Context<SpaceState>;
type Point = { x: number; y: number };
type Input = Partial<CombatantInput> & { is?: Partial<Creature> };
const { act } = defineOrders(['act']);

const person = (id: string, { is, ...input }: Input = {}) =>
  createCombatant({
    creature: {
      id,
      abilities: {
        strength: 10,
        dexterity: 10,
        constitution: 10,
        intelligence: 10,
        wisdom: 16,
        charisma: 10,
      },
      proficiencyBonus: 3,
      saves: [],
      skills: {},
      spellcasting: [
        {
          id: 'mystic',
          ability: 'wisdom',
          cantrips: IDS.filter((one) => SPELLS[one].level === 0),
          prepared: IDS.filter((one) => SPELLS[one].level > 0),
          focus: 'worn',
          level: 17,
        },
      ],
      ...is,
    },
    gear: createGear({ weapons: [WEAPONS.club, WEAPONS.shortbow] }),
    wielded: ['club'],
    hitPoints: 200,
    resources: spellSlots([{ progression: 'full', level: 20 }]),
    ...input,
  });

/** Ana, bo and cy, in that order; a 10, or the highest of a die. */
async function table(
  tokens: Record<string, Point>,
  inputs: Record<string, Input> = {},
  field: Partial<Pick<Battlefield, 'ceiling' | 'ambient'>> = {},
) {
  const rolls: number[] = [];
  const answers: Record<string, unknown> = {};
  const roller = (faces: number) => rolls.shift() ?? Math.min(10, faces);
  const combat = new Combat<SpaceState>(roller, {
    decide: (kind, { source, ...question }) => {
      const answer = answers[source] ?? null;
      const { options } = question as unknown as { options: string[] };
      const isAny = kind === 'choice' && answer === true;
      return (isAny ? [options[0]] : answer) as never;
    },
  });
  const space = new Space(combat);
  const magic = new MapMagic(space, SPELLS);
  let { state } = await space.begin(
    Object.keys(tokens).map((id) => person(id, inputs[id])),
    createBattlefield({
      grid: { width: 60, height: 20, tiles: {} },
      tokens,
      ...field,
    }),
  );
  const turn = async (fn: (ctx: Ctx, id: string) => unknown = () => null) => {
    combat.turn.actions.use({
      source: 'test',
      order: act,
      middleware: async (ctx) => {
        await fn(ctx, ctx.value.turn.current as string);
        await ctx.next();
      },
    });
    const run = await combat.turn
      .run({ ...state, events: [] })
      .catch((error: Error) => {
        // What a middleware has thrown.
        while (error.cause instanceof Error) error = error.cause;
        throw error;
      })
      .finally(() => combat.turn.removeBySource('test'));
    if (run.status === 'failure') throw new Error(run.reason.code);
    state = run.value;
  };
  const must = <T>(run: Result<T>): T => {
    if (run.status === 'failure') throw new Error(run.reason.code);
    return run.value;
  };
  const of = (id: string) => state.combatants[id];
  return {
    ...{ combat, space, magic, rolls, answers, turn, must, of },
    state: () => state,
    at: (id: string) => state.space.tokens[id],
    hp: (id: string) => of(id).hitPoints.current,
    has: (id: string, effect: string) =>
      of(id).effects.some((one) => one.id === effect),
    is: (id: string, condition: Parameters<typeof hasCondition>[1]) =>
      hasCondition(of(id), condition),
    areas: () => Object.keys(state.space.areas),
    /** In the turn of the next one, by it, with its slot. */
    cast: (spell: SpellId, request: MapCastRequest = {}) =>
      turn(async (ctx, id) => {
        const way = { materials: true, ...request };
        must(await magic.cast(ctx, id, spell, way));
      }),
    /** The same, at once, whatever its time. */
    produce: (spell: SpellId, request: MapProduceRequest = {}) =>
      turn(async (ctx, id) => {
        must(await magic.produce(ctx, id, spell, request));
      }),
    /** Plays the turns up to that of someone. */
    to: async (id: string) => {
      do await turn();
      while (state.turn.current !== id);
    },
    /** Changes someone between two turns. */
    change: (id: string, hitPoints: number) => {
      const { combatants } = state;
      const one = combatants[id];
      state = {
        ...state,
        combatants: {
          ...combatants,
          [id]: {
            ...one,
            hitPoints: { ...one.hitPoints, current: hitPoints },
          },
        },
      };
    },
  };
}
const row = (y: number, ...xs: number[]) => xs.map((x) => ({ x, y }));
const two = { ana: { x: 2, y: 4 }, bo: { x: 8, y: 4 } };
const three = { ...two, cy: { x: 9, y: 4 } };
/** Nothing breaks its concentration. */
const steady: Input = {
  defenses: { immunities: ['acid', 'bludgeoning', 'cold', 'lightning'] },
  is: {
    abilities: {
      ...{ strength: 10, dexterity: 10, constitution: 30 },
      ...{ intelligence: 10, wisdom: 16, charisma: 10 },
    },
  },
};
const undead: Input = { is: { type: 'undead' } };

describe('the spells of level 7', () => {
  it('a celestial light heals or burns, as its caster chooses', async () => {
    const { cast, hp, change, turn, magic, areas } = await table(three, {
      bo: { hitPoints: 200 },
    });
    change('bo', 100);
    await cast('conjure-celestial', { at: 'bo', favored: ['bo'] });
    expect([hp('bo'), hp('cy')]).toEqual([143, 140]);
    // Again at the end of their turns, once a turn.
    await turn();
    await turn();
    expect([hp('bo'), hp('cy')]).toEqual([186, 80]);
    await turn(async (ctx, id) => {
      const run = await magic.move(ctx, id, 'conjure-celestial', {
        x: 14.5,
        y: 4.5,
      });
      expect(run.status).toBe('success');
    });
    expect(areas()).toEqual(['conjure-celestial:ana']);
    expect(hp('cy')).toBe(80);
  });

  it('a delayed fireball grows until it ends, whatever ends it', async () => {
    const { cast, turn, hp, magic, combat, areas } = await table(two);
    await cast('delayed-blast-fireball', { at: 'bo' });
    expect(hp('bo')).toBe(200);
    await turn();
    await turn();
    await turn();
    expect(areas()).toHaveLength(1);
    await turn(async (ctx, id) => {
      await magic.dismiss(ctx, id, 'delayed-blast-fireball');
    });
    // 12d6, and a d6 for each of the two turns of ana that have ended.
    expect([hp('bo'), areas()]).toEqual([200 - 14 * 6, []]);

    const other = await table(two);
    await other.cast('delayed-blast-fireball', { at: 'bo' });
    await other.turn(async (ctx) => {
      // A wound ends the concentration.
      const parts = [{ dice: '40', type: 'cold' as const }];
      await other.combat.damage(ctx, { target: 'ana', parts });
    });
    expect(other.hp('bo')).toBe(200 - 13 * 6);
    expect(combat).not.toBe(other.combat);
  });

  it('a divine word weighs on each one by its hit points', async () => {
    const world = await table(
      {
        ...{ ana: { x: 2, y: 4 }, bo: { x: 5, y: 4 }, cy: { x: 6, y: 4 } },
        ...{ dy: { x: 7, y: 4 }, el: { x: 7, y: 5 }, fo: { x: 7, y: 3 } },
      },
      { dy: { is: { type: 'fiend' } } },
    );
    for (const [id, left] of Object.entries({ bo: 20, cy: 30, el: 45 })) {
      world.change(id, left);
    }
    await world.cast('divine-word', {
      targets: ['bo', 'cy', 'dy', 'el', 'fo'],
    });
    expect(world.of('bo').dead).toBe(true);
    expect(world.is('cy', 'stunned')).toBe(true);
    expect(world.of('dy').effects[0].modifiers).toEqual({ away: 'alone' });
    expect([world.is('el', 'deafened'), world.is('el', 'blinded')]).toEqual([
      true,
      false,
    ]);
    expect(world.of('fo').effects).toEqual([]);
  });

  it('a storm of fire covers squares that touch one another', async () => {
    const { cast, hp } = await table({ ...three, dy: { x: 12, y: 4 } });
    await cast('fire-storm', {
      at: { x: 8, y: 4 },
      also: [{ x: 10, y: 4 }],
    });
    // Once, even for who is in two of them.
    expect([hp('bo'), hp('cy'), hp('dy')]).toEqual([130, 130, 200]);
    const apart = { at: { x: 8, y: 4 }, also: [{ x: 14, y: 4 }] };
    await expect(cast('fire-storm', apart)).rejects.toThrow();
    const many = Array.from({ length: 10 }, () => ({ x: 8, y: 4 }));
    await expect(
      cast('fire-storm', { at: { x: 8, y: 4 }, also: many }),
    ).rejects.toThrow();
  });

  it('a cage holds who is inside, and pushes out the others', async () => {
    const { cast, turn, at, space, magic, rolls, areas, state } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 8, y: 4 },
      cy: { x: 14, y: 4 },
    });
    await cast('forcecage', { at: { x: 9, y: 5 } });
    expect(at('bo')).toMatchObject({ x: 8, y: 4 });
    await turn(async (ctx, id) => {
      const walk = await space.move(ctx, id, row(4, 9, 10, 11));
      expect(walk.refusal).not.toBeNull();
      // A failure wastes the spell, a success does not.
      await magic.produce(ctx, id, 'misty-step', { at: { x: 13, y: 4 } });
      expect(ctx.value.space.tokens[id]).toMatchObject({ x: 8, y: 4 });
      rolls.push(20);
      await magic.produce(ctx, id, 'misty-step', { at: { x: 13, y: 4 } });
      expect(ctx.value.space.tokens[id]).toMatchObject({ x: 13, y: 4 });
      // And nobody comes back in.
      const back = await space.move(ctx, id, row(4, 12, 11, 10));
      expect(back.refusal).not.toBeNull();
    });
    await turn(async (ctx, id) => {
      await magic.produce(ctx, id, 'dispel-magic', { aimedAt: areas()[0] });
    });
    expect(state().space.areas).not.toEqual({});
  });

  it('a box lets nothing through, in either way', async () => {
    const { cast, turn, magic, state, hp, at } = await table(
      { ana: { x: 2, y: 4 }, bo: { x: 8, y: 4 }, cy: { x: 9, y: 5 } },
      { cy: { is: { size: 'large' } } },
    );
    await cast('forcecage', { at: { x: 9, y: 5 }, option: 'box' });
    // Too large to be wholly inside.
    expect(at('cy')).not.toMatchObject({ x: 9, y: 5 });
    expect(viewOf(state(), 'ana', 'bo')).toBe('clear');
    await turn();
    await turn();
    await turn(async (ctx, id) => {
      const run = await magic.produce(ctx, id, 'eldritch-blast', {
        targets: ['bo'],
      });
      expect(run).toMatchObject({ reason: { code: 'combat.covered' } });
      await magic.produce(ctx, id, 'fireball', { at: { x: 6, y: 4 } });
    });
    expect(hp('bo')).toBe(200);
  });

  it('a prismatic spray strikes each one with its ray', async () => {
    const { produce, rolls, hp, is, to, has, of } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 5, y: 4 },
      cy: { x: 6, y: 4 },
    });
    // Two rays for bo, indigo and violet, and cy is burnt.
    rolls.push(8, 6, 8, 7, 10, 1);
    await produce('prismatic-spray', { at: 'bo' });
    expect(hp('cy')).toBe(128);
    expect([is('bo', 'restrained'), is('bo', 'blinded')]).toEqual([true, true]);
    // It fails at the start of the turn of ana, and goes to another plane.
    await to('bo');
    expect(is('bo', 'blinded')).toBe(false);
    expect(
      of('bo').effects.some(({ modifiers }) => modifiers.away === 'alone'),
    ).toBe(true);
    for (let round = 0; round < 3; round += 1) await to('bo');
    expect(is('bo', 'petrified')).toBe(true);
    expect(has('bo', 'prismatic-spray:violet')).toBe(true);
  });

  it('a violet ray may fail to send anyone away', async () => {
    const { produce, rolls, to, of, is, has } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 5, y: 4 },
    });
    rolls.push(7, 1);
    await produce('prismatic-spray', { at: 'bo' });
    expect(is('bo', 'blinded')).toBe(true);
    rolls.push(20);
    await to('bo');
    expect(has('bo', 'prismatic-spray:violet')).toBe(false);
    expect(of('bo').effects).toEqual([]);
  });

  it('regenerates at the start of each turn', async () => {
    const { produce, turn, hp, change } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    change('bo', 50);
    await produce('regenerate', { targets: ['bo'] });
    expect(hp('bo')).toBe(50 + 4 * 8 + 15);
    await turn();
    expect(hp('bo')).toBe(98);
  });

  it('regenerates nothing any more once dead', async () => {
    const { produce, turn, hp, combat, to, of } = await table(three);
    await produce('regenerate', { targets: ['ana'] });
    // At the start of its own turn, by something else.
    combat.register({
      id: 'doom',
      onTurnStart: {
        order: before(after(startOrder.refresh)),
        apply: (ctx, _effect, combat) => {
          combat.change(ctx, 'ana', slay);
        },
      },
    });
    await turn((ctx) => combat.apply(ctx, 'ana', { id: 'doom' }));
    await to('bo');
    expect([of('ana').dead, hp('ana')]).toEqual([true, 0]);
  });

  it('a resurrection gives everything back, but at a cost', async () => {
    const { turn, produce, magic, combat, of, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await turn(async (ctx) => combat.change(ctx, 'bo', slay));
    await produce('resurrection', { targets: ['bo'] });
    expect([of('bo').dead, hp('bo')]).toEqual([false, 200]);
    expect(of('bo').effects[0].data['penalty']).toBe(4);
    expect(magic.spells).toBe(SPELLS);
  });

  it('falls upward, then down when gravity is back', async () => {
    const { cast, turn, at, hp, magic, rolls } = await table(
      { ...three, dy: { x: 10, y: 4 } },
      { dy: { speeds: { fly: 30 } } },
    );
    // Cy holds on to something.
    rolls.push(20, 10, 20);
    await cast('reverse-gravity', { at: 'bo' });
    expect(at('bo').elevation).toBe(95);
    expect([at('cy').elevation ?? 0, at('dy').elevation ?? 0]).toEqual([0, 0]);
    expect(hp('bo')).toBe(200);
    for (let turns = 0; turns < 3; turns += 1) await turn();
    await turn(async (ctx, id) => {
      await magic.dismiss(ctx, id, 'reverse-gravity');
    });
    expect(at('bo').elevation ?? 0).toBe(0);
    expect(hp('bo')).toBe(200 - 9 * 6);

    const low = await table(two, {}, { ceiling: 20 });
    await low.cast('reverse-gravity', { at: 'bo' });
    expect(low.at('bo').elevation).toBe(15);
    expect(low.hp('bo')).toBe(194);
  });

  it('a symbol waits, then strikes whoever is around', async () => {
    const { produce, turn, magic, must, space, areas, is, state } =
      await table(three);
    await produce('symbol', { at: 'ana', option: 'stunning' });
    const [key] = areas();
    await turn();
    expect(is('bo', 'stunned')).toBe(false);
    await turn(async (ctx) => {
      const outcomes = must(await magic.trigger(ctx, key));
      expect(outcomes.filter(({ affected }) => affected)).toHaveLength(3);
    });
    const again = turn((ctx) => magic.trigger(ctx, key));
    await expect(again).rejects.toThrow('waits');
    expect(is('bo', 'stunned')).toBe(true);
    expect(state().space.areas[key].light).toBe('dim');
    expect(space.areas).toBeDefined();
  });

  it('a symbol of discord, of sleep, and a glyph that bursts', async () => {
    const near = { ana: { x: 2, y: 4 }, bo: { x: 3, y: 4 } };
    const world = await table(near);
    const { produce, turn, magic, combat, must, hp, is, areas } = world;
    await produce('symbol', { at: 'ana', option: 'discord' });
    await turn(async (ctx) => {
      must(await magic.trigger(ctx, areas()[0]));
      const shot = { attacker: 'bo', target: 'ana', weapon: 'unarmed-strike' };
      const hit = must(
        await combat.attack(ctx, { ...shot, cost: null, distance: 5 }),
      );
      expect(hit.test?.disadvantage).toContain('symbol');
    });
    await produce('glyph-of-warding', { at: 'bo', option: 'fire' });
    await turn(async (ctx) => {
      must(await magic.trigger(ctx, 'glyph-of-warding:ana'));
    });
    expect(hp('bo')).toBe(160);
    expect(areas()).toEqual(['symbol:ana']);

    const other = await table(near);
    await other.produce('symbol', { at: 'ana', option: 'sleep' });
    await other.turn(async (ctx) => {
      await other.magic.trigger(ctx, other.areas()[0]);
    });
    expect(other.is('bo', 'unconscious')).toBe(true);
    expect(is('bo', 'unconscious')).toBe(false);
  });

  it('teleports somewhere, well or not', async () => {
    const { turn, combat, must, rolls, hp } = await table(two);
    await turn(async (ctx) => {
      const go = async (
        familiarity: Parameters<typeof teleportAway>[3],
        ...dice: number[]
      ) => {
        rolls.push(...dice);
        const ids = ['ana', 'bo'];
        return must(await teleportAway(ctx, combat, ids, familiarity));
      };
      expect(await go('linked-object', 1)).toEqual({
        where: 'on-target',
        mishaps: 0,
      });
      expect(await go('very-familiar', 20, 3, 4, 2)).toEqual({
        where: 'off-target',
        miles: 7,
        direction: 'southeast',
        mishaps: 0,
      });
      const dice = [1, 1, 1, 1, 2, 2, 2];
      expect(await go('false-destination', ...dice, 60)).toEqual({
        where: 'similar-area',
        mishaps: 1,
      });
    });
    expect([hp('ana'), hp('bo')]).toEqual([197, 194]);
  });

  it('a mishap may kill, and another one does nothing more', async () => {
    const { turn, combat, must, rolls, of, hp } = await table(two, {
      bo: { hitPoints: 3 },
    });
    await turn(async (ctx) => {
      rolls.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 60);
      const ids = ['ana', 'bo'];
      const way = 'false-destination';
      const { mishaps } = must(await teleportAway(ctx, combat, ids, way));
      expect(mishaps).toBe(2);
    });
    expect([of('bo').dead, hp('ana')]).toEqual([true, 194]);
  });

  it('goes to the Ethereal Plane, with others from level 8', async () => {
    const { cast, of } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await cast('etherealness', {
      slot: 'spell-slot:8',
      targets: ['ana', 'bo'],
    });
    expect(of('bo').effects[0].modifiers.away).toBe(true);
  });
});

describe('the spells of level 8', () => {
  it('no magic works in an antimagic field', async () => {
    const { cast, turn, magic, has, must, hp, state, areas, space, to } =
      await table({ ...two, cy: { x: 12, y: 4 } });
    await cast('antimagic-field');
    await turn(async (ctx, id) => {
      const [blast] = must(
        await magic.produce(ctx, id, 'eldritch-blast', { targets: ['ana'] }),
      ).outcomes;
      expect(blast.affected).toBe(false);
      await magic.produce(ctx, id, 'bless', { targets: ['bo'] });
      await magic.produce(ctx, id, 'fog-cloud', { at: 'ana' });
      // It no longer helps inside.
      const active = async () =>
        must(
          await magic.combat.save(ctx, id, {
            ability: 'wisdom',
            difficulty: 9,
          }),
        ).bonuses.length;
      await magic.produce(ctx, id, 'bless', { targets: ['bo'] });
      const before = await active();
      await space.move(ctx, id, row(4, 7, 6, 5, 4));
      expect(await active()).toBe(before - 1);
      const inside = await magic.cast(ctx, id, 'light', { on: 'bo' });
      expect(inside).toMatchObject({ reason: { code: 'combat.prevented' } });
      const out = await space.teleport(ctx, id, { x: 20, y: 4 });
      expect(out.status).toBe('failure');
      await space.move(ctx, id, row(4, 5, 6));
      expect(await active()).toBe(before);
    });
    expect(hp('ana')).toBe(200);
    await turn(async (ctx, id) => {
      const key = areas()[0];
      await magic.produce(ctx, id, 'dispel-magic', { aimedAt: key });
    });
    expect(Object.keys(state().space.areas)).toContain('antimagic-field:ana');
    await to('bo');
    expect(has('ana', 'antimagic-field')).toBe(true);
  });

  it('a fog waits for an antimagic to go', async () => {
    const { cast, turn, magic, state } = await table(two);
    await turn();
    await cast('fog-cloud', { at: 'ana' });
    const inside = () => state().space.areas['fog-cloud:bo'].inside;
    expect(inside()).toContain('ana');
    await cast('antimagic-field');
    expect(inside()).not.toContain('ana');
    await turn();
    await turn(async (ctx, id) => {
      await magic.dismiss(ctx, id, 'antimagic-field');
    });
    expect(inside()).toContain('ana');
  });

  it('an antipathy keeps some away, until they resist', async () => {
    const { produce, turn, rolls, is, magic, has } = await table(three, {
      bo: undead,
      cy: undead,
    });
    rolls.push(10, 20);
    await produce('antipathy-sympathy', {
      on: 'ana',
      types: ['undead'],
      option: 'antipathy',
    });
    expect([is('bo', 'frightened'), is('cy', 'frightened')]).toEqual([
      true,
      false,
    ]);
    await turn(async (ctx, id) => {
      rolls.push(20);
      await magic.magic.undo(ctx, id, 'antipathy-sympathy');
      // It took no action.
      expect(ctx.value.combatants[id].budget.action).toBe(true);
    });
    expect(is('bo', 'frightened')).toBe(false);
    expect(has('cy', 'antipathy-sympathy')).toBe(true);
  });

  it('who is befuddled casts nothing until it is restored', async () => {
    const { cast, turn, magic, hp, has } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await cast('befuddlement', { targets: ['bo'] });
    expect(hp('bo')).toBe(100);
    await turn(async (ctx, id) => {
      const run = await magic.cast(ctx, id, 'guidance', { targets: ['bo'] });
      expect(run).toMatchObject({ reason: { code: 'combat.prevented' } });
    });
    await cast('heal', { targets: ['bo'] });
    expect([hp('bo'), has('bo', 'befuddlement')]).toEqual([170, false]);
  });

  it('the ground shakes again at the end of each turn', async () => {
    const { cast, turn, is, has, magic, combat } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 30, y: 4 },
    });
    await cast('earthquake', { at: 'bo' });
    expect(is('bo', 'prone')).toBe(true);
    await turn(async (ctx, id) => {
      await combat.standUp(ctx, id);
      await magic.produce(ctx, id, 'shield-of-faith', { targets: ['bo'] });
    });
    expect([is('bo', 'prone'), has('bo', 'shield-of-faith')]).toEqual([
      false,
      true,
    ]);
    await turn();
    expect([is('bo', 'prone'), has('bo', 'shield-of-faith')]).toEqual([
      true,
      false,
    ]);
  });

  it('glibness makes any charisma check good', async () => {
    const { cast, turn, combat, must, rolls } = await table(two);
    await cast('glibness');
    await turn(async (ctx) => {
      const say = async (roll: number) => {
        rolls.push(roll);
        return must(
          await combat.influence(ctx, 'ana', {
            skill: 'persuasion',
            target: 'bo',
            cost: 'reaction',
          }),
        ).result?.total;
      };
      expect(await say(2)).toBe(15);
    });
  });

  it('glibness is for charisma alone', async () => {
    const { cast, turn, combat, must, rolls } = await table(two);
    await cast('glibness');
    await turn(async (ctx) => {
      rolls.push(2);
      const save = { ability: 'charisma' as const, difficulty: 10 };
      expect(must(await combat.save(ctx, 'ana', save)).result?.total).toBe(2);
    });
  });

  it('a holy aura protects, and blinds the undead that hit', async () => {
    const { cast, turn, combat, must, rolls, is } = await table(
      { ana: { x: 2, y: 4 }, bo: { x: 3, y: 4 } },
      { bo: undead },
    );
    await cast('holy-aura', { spared: ['bo'] });
    await turn(async (ctx, attacker) => {
      rolls.push(19, 18);
      const hit = must(
        await combat.attack(ctx, {
          ...{ attacker, target: 'ana', weapon: 'club' },
          distance: 5,
        }),
      );
      expect(hit.test?.disadvantage).toEqual(['holy-aura']);
      const save = must(
        await combat.save(ctx, 'ana', { ability: 'wisdom', difficulty: 10 }),
      );
      expect(save.advantage).toEqual(['holy-aura']);
    });
    expect(is('bo', 'blinded')).toBe(true);
    await turn();
    await turn();
    expect(is('bo', 'blinded')).toBe(false);
  });

  it('a holy aura leaves alone the living, and who resists', async () => {
    for (const type of ['humanoid', 'fiend'] as const) {
      const { cast, turn, combat, rolls, is } = await table(
        { ana: { x: 2, y: 4 }, bo: { x: 3, y: 4 } },
        { bo: { is: { type } } },
      );
      await cast('holy-aura', { spared: ['bo'] });
      await turn(async (ctx, attacker) => {
        rolls.push(19, 18, ...(type === 'fiend' ? [20] : []), 4);
        const swing = { attacker, target: 'ana', weapon: 'club' };
        await combat.attack(ctx, { ...swing, distance: 5 });
      });
      expect(is('bo', 'blinded')).toBe(false);
    }
  });

  it('a maze lets go who finds the way', async () => {
    const { cast, turn, magic, rolls, of } = await table(two);
    await cast('maze', { targets: ['bo'] });
    expect(of('bo').effects[0].modifiers.away).toBe('alone');
    await turn(async (ctx, id) => {
      rolls.push(19);
      await magic.magic.undo(ctx, id, 'maze');
    });
    expect(of('bo').effects).toHaveLength(1);
    await turn();
    await turn(async (ctx, id) => {
      rolls.push(20);
      await magic.magic.undo(ctx, id, 'maze');
    });
    expect(of('bo').effects).toEqual([]);
    expect(concentrationOf(of('ana'))).toBeUndefined();
  });

  it('a power word stuns the weak, and stops the strong', async () => {
    const { cast, turn, rolls, is, of, change } = await table(two);
    await cast('power-word-stun', { targets: ['bo'] });
    expect([is('bo', 'stunned'), currentSpeed(of('bo'))]).toEqual([false, 0]);
    await turn();
    change('bo', 150);
    await cast('power-word-stun', { targets: ['bo'] });
    expect(is('bo', 'stunned')).toBe(true);
    await turn();
    expect(is('bo', 'stunned')).toBe(true);
    await turn();
    await turn(() => rolls.push(20));
    expect(is('bo', 'stunned')).toBe(false);
  });

  it('a sunburst blinds, and ends the darkness', async () => {
    const { turn, cast, areas, hp, is } = await table(two);
    await cast('darkness', { at: 'bo' });
    expect(areas()).toHaveLength(1);
    await cast('sunburst', { at: 'bo' });
    expect(areas()).toEqual([]);
    expect([hp('bo'), is('bo', 'blinded')]).toEqual([128, true]);
    await turn();
  });

  it('a great wave carries everyone away, and sinks', async () => {
    const { produce, turn, state, at, hp, areas } = await table({
      ana: { x: 2, y: 10 },
      bo: { x: 15, y: 10 },
    });
    await produce('tsunami', { at: { x: 15, y: 0 }, toward: { x: 15, y: 9 } });
    expect(hp('bo')).toBe(140);
    const wave = () => state().space.areas['tsunami:ana'].zone;
    await turn();
    await turn();
    expect(at('bo').x).toBe(25);
    expect(hp('bo')).toBe(90);
    expect(wave()).toMatchObject({ height: 250, origin: { x: 25 } });
    await turn();
    await turn();
    expect([at('bo').x, hp('bo')]).toEqual([35, 50]);
    for (let turns = 0; turns < 8; turns += 1) await turn();
    expect(areas()).toEqual([]);
  });

  it('a great wave no longer hurts the biggest ones', async () => {
    const { produce, turn, hp } = await table(
      { ana: { x: 2, y: 10 }, bo: { x: 15, y: 10 } },
      { bo: { is: { size: 'gargantuan' } } },
    );
    await produce('tsunami', { at: { x: 15, y: 0 }, toward: { x: 15, y: 9 } });
    expect(hp('bo')).toBe(140);
    for (let turns = 0; turns < 4; turns += 1) await turn();
    expect(hp('bo')).toBe(140);
  });

  it('a cloud of embers drifts', async () => {
    const { cast, hp } = await table(two);
    await cast('incendiary-cloud', { at: 'bo' });
    expect(hp('bo')).toBe(120);
  });

  it('a mind that is blank feels nothing', async () => {
    const { cast, turn, combat, hp, is } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await cast('mind-blank', { targets: ['bo'] });
    await turn(async (ctx) => {
      const parts = [{ dice: '20', type: 'psychic' as const }];
      await combat.damage(ctx, { target: 'bo', parts });
      combat.apply(ctx, 'bo', {
        ...{ id: 'charm', source: 'ana' },
        conditions: ['charmed'],
      });
    });
    expect([hp('bo'), is('bo', 'charmed')]).toEqual([200, false]);
  });
});

describe('the spells of level 9', () => {
  it('foresight helps every roll, and hides from attacks', async () => {
    const { produce, turn, combat, must } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await produce('foresight', { targets: ['bo'] });
    await turn(async (ctx, attacker) => {
      const blow = { weapon: 'club', distance: 5, cost: null };
      const mine = { ...blow, attacker, target: 'ana' };
      expect(must(await combat.attack(ctx, mine)).test?.advantage).toEqual([
        'foresight',
      ]);
      const back = { ...blow, attacker: 'ana', target: 'bo' };
      expect(must(await combat.attack(ctx, back)).test?.disadvantage).toEqual([
        'foresight',
      ]);
    });
  });

  it('only a spell of level 9 opens a prison', async () => {
    const { produce, turn, magic, has } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await produce('imprisonment', { targets: ['bo'], option: 'chaining' });
    await turn(async (ctx, id) => {
      for (const level of [8, 9]) {
        expect(has('bo', 'imprisonment')).toBe(true);
        await magic.produce(ctx, id, 'dispel-magic', {
          ...{ targets: ['bo'], level },
        });
      }
    });
    expect(has('bo', 'imprisonment')).toBe(false);
  });

  it('a mass healing is shared out', async () => {
    const { cast, hp, change } = await table(three, {
      ana: { hitPoints: 400 },
      bo: { hitPoints: 500 },
    });
    change('ana', 1);
    change('bo', 100);
    change('cy', 100);
    await cast('mass-heal', {
      targets: [{ id: 'bo', share: 350 }, 'ana', 'cy'],
    });
    // 350 for bo, and the 350 left for ana.
    expect([hp('ana'), hp('bo'), hp('cy')]).toEqual([351, 450, 100]);
  });

  it('meteors strike once who is under several', async () => {
    const { cast, hp } = await table(two, {
      bo: { hitPoints: 400 },
    });
    await cast('meteor-swarm', {
      at: { x: 14, y: 4 },
      also: [{ x: 15, y: 4 }],
    });
    expect(hp('bo')).toBe(400 - 240);
  });

  it('a power word kills, or hurts', async () => {
    const { cast, produce, turn, change, of, hp, combat } = await table(three);
    await cast('power-word-kill', { targets: ['bo'] });
    expect(hp('bo')).toBe(80);
    await turn((ctx) => {
      // A death ward goes in its place.
      const modifiers = { outlives: true };
      combat.apply(ctx, 'bo', { id: 'death-ward', source: 'cy', modifiers });
    });
    await produce('power-word-kill', { targets: ['bo'] });
    expect([of('bo').dead, of('bo').effects]).toEqual([false, []]);
    change('cy', 100);
    await turn();
    await turn();
    await produce('power-word-kill', { targets: ['cy'] });
    expect(of('cy').dead).toBe(true);
  });

  it('a power word heals all, and lets stand up', async () => {
    const { cast, turn, combat, change, answers, hp, is } = await table(two);
    await turn(async (ctx, id) => {
      combat.apply(ctx, 'bo', {
        ...{ id: 'venom', source: id },
        conditions: ['poisoned', 'prone'],
      });
      await combat.knockProne(ctx, 'bo');
    });
    change('bo', 3);
    answers['power-word-heal'] = true;
    await cast('power-word-heal', { targets: ['bo'] });
    expect([hp('bo'), is('bo', 'poisoned'), is('bo', 'prone')]).toEqual([
      200,
      false,
      false,
    ]);
  });

  it('a prismatic wall burns through its layers, one by one', async () => {
    const { cast, turn, space, magic, must, rolls, hp, is, has, areas, state } =
      await table(
        { ana: { x: 2, y: 4 }, bo: { x: 12, y: 4 } },
        { bo: { hitPoints: 400 } },
      );
    const across = { at: { x: 6.5, y: 0 }, toward: { x: 6.5, y: 9 } };
    await cast('prismatic-wall', across);
    expect(areas()).toHaveLength(2);
    const [key] = areas();
    await turn(async (ctx, id) => {
      const near = await space.move(ctx, id, row(4, 11, 10));
      expect(near.refusal).toBeNull();
      expect(ctx.value.combatants[id].effects[0].id).toBe(
        'prismatic-wall:near',
      );
    });
    expect(is('bo', 'blinded')).toBe(true);
    await turn(async (ctx) => {
      // The caster goes through.
      await space.move(ctx, 'ana', row(4, 3, 4, 5, 6, 5, 4));
      expect(must(await magic.peel(ctx, key))).toBe('red');
    });
    expect(hp('ana')).toBe(200);
    // Four rays that burn, with a success on the first one.
    rolls.push(...Array<number>(12).fill(6), 20);
    await turn(async (ctx, id) => {
      const through = await space.move(ctx, id, row(4, 9, 8, 7, 6));
      expect(through.refusal).toBeNull();
    });
    expect(has('bo', 'prismatic-wall:indigo')).toBe(true);
    // Orange is halved; yellow, green and blue are not.
    expect(hp('bo')).toBe(400 - 36 - 3 * 72);
    await turn(async (ctx) => {
      for (const name of ['orange', 'yellow', 'green', 'blue', 'indigo']) {
        expect(must(await magic.peel(ctx, key))).toBe(name);
      }
      expect(must(await magic.peel(ctx, key))).toBe('violet');
    });
    // What was around it is gone too.
    expect(state().space.areas).toEqual({});
  });

  it('no prismatic wall where someone stands', async () => {
    const { cast, areas } = await table(two);
    await cast('prismatic-wall', {
      at: { x: 8.5, y: 0 },
      toward: { x: 8.5, y: 9 },
    });
    expect(areas()).toEqual([]);
    const other = await table(two);
    await other.cast('prismatic-wall', {
      ...{ at: { x: 8.5, y: 4.5 }, option: 'globe' },
    });
    expect(other.areas()).toHaveLength(2);
  });

  it('a storm rages for ten turns', async () => {
    const { cast, turn, hp, is, answers, space, state, has } = await table(
      { ...two, cy: { x: 30, y: 4 } },
      { ana: steady, bo: { hitPoints: 600 } },
    );
    const round = async () => {
      for (let turns = 0; turns < 3; turns += 1) await turn();
    };
    await cast('storm-of-vengeance', { at: 'bo' });
    expect([hp('bo'), is('bo', 'deafened')]).toEqual([588, true]);
    await round();
    expect(hp('bo')).toBe(564);
    answers['storm-of-vengeance'] = ['bo'];
    await round();
    // Only three of them, under six bolts.
    expect(hp('bo')).toBe(504);
    await round();
    expect(hp('bo')).toBe(492);
    await round();
    expect(hp('bo')).toBe(486);
    const { terrain } = state().space.areas['storm-of-vengeance:ana'];
    expect(terrain).toEqual({ difficult: true, obscured: 'heavily' });
    expect(has('bo', 'storm-of-vengeance')).toBe(true);
    await turn(async (ctx, attacker) => {
      const shot = { attacker, target: 'cy', weapon: 'shortbow' };
      const run = await space.attack(ctx, shot);
      expect(run).toMatchObject({ reason: { code: 'combat.prevented' } });
    });
    await round();
    expect(hp('bo')).toBe(480);
  });

  it('time stops for some turns, until someone is touched', async () => {
    const { cast, produce, turn, rolls, state, has, magic } = await table(two);
    rolls.push(1);
    await cast('time-stop');
    // 1d4 + 1 more turns in a row.
    for (const who of ['ana', 'ana', 'bo']) {
      expect(state().turn.current).toBe(who);
      await turn();
    }
    expect(has('ana', 'time-stop')).toBe(false);
    await produce('time-stop');
    expect(state().turn.current).toBe('ana');
    await turn(async (ctx, id) => {
      await magic.produce(ctx, id, 'fire-bolt', { targets: ['bo'] });
    });
    expect([has('ana', 'time-stop'), state().turn.current]).toEqual([
      false,
      'bo',
    ]);
  });

  it('a true resurrection lifts all that weighed on the dead', async () => {
    const { turn, produce, combat, of, hp } = await table({
      ana: { x: 2, y: 4 },
      bo: { x: 3, y: 4 },
    });
    await turn(async (ctx, source) => {
      combat.apply(ctx, 'bo', { id: 'hex', source, data: { curse: true } });
      combat.apply(ctx, 'bo', { id: 'sight-rot', source });
      combat.change(ctx, 'bo', slay);
    });
    await produce('true-resurrection', { targets: ['bo'] });
    expect([hp('bo'), of('bo').effects]).toEqual([200, []]);
  });

  it('terrors come back at the end of each turn', async () => {
    const { cast, turn, rolls, hp, is } = await table(two);
    await cast('weird', { at: 'bo', spared: ['ana'] });
    expect([hp('bo'), is('bo', 'frightened')]).toEqual([100, true]);
    await turn();
    expect(hp('bo')).toBe(50);
    await turn();
    await turn(() => rolls.push(20));
    expect([hp('bo'), is('bo', 'frightened')]).toEqual([50, false]);
  });

  it('a wish duplicates a spell, without its components', async () => {
    const { turn, magic, must, hp, has } = await table(two);
    await turn(async (ctx, id) => {
      const request = { at: 'bo' };
      const run = must(await wish(ctx, magic, id, 'sunburst', { request }));
      expect(run?.outcomes.some((one) => one.id === 'bo')).toBe(true);
    });
    expect(hp('bo')).toBe(128);
    // It is no stress.
    expect(has('ana', 'wish')).toBe(false);
    const greater = turn((ctx, id) => wish(ctx, magic, id, 'weird'));
    await expect(greater).rejects.toThrow('No wish');
  });

  it('a wish may be countered', async () => {
    const { turn, magic, must, answers, hp } = await table(two);
    Object.assign(answers, { counterspell: true });
    await turn(async (ctx, id) => {
      const request = { at: 'bo' };
      const done = must(await wish(ctx, magic, id, 'sunburst', { request }));
      expect(done).toBeNull();
    });
    expect(hp('bo')).toBe(200);
  });

  it('any other wish strains who makes it', async () => {
    const { cast, turn, magic, combat, hp, change, has, of } =
      await table(three);
    change('bo', 1);
    await cast('wish', { option: 'health', targets: ['ana', 'bo'] });
    expect([hp('bo'), hp('ana')]).toEqual([200, 200]);
    await turn();
    await turn();
    await turn(async (ctx, id) => {
      // Nothing for a cantrip, 1d10 for each level of the others.
      await magic.cast(ctx, id, 'light', { on: id });
      expect(ctx.value.combatants[id].hitPoints.current).toBe(200);
      await magic.cast(ctx, id, 'healing-word', { targets: ['bo'] });
      expect(ctx.value.combatants[id].hitPoints.current).toBe(190);
      await combat.happen(ctx, id, 'long-rest');
    });
    expect(has('ana', 'wish')).toBe(false);
    await turn();
    await turn();
    await cast('wish', { option: 'resistance-fire', targets: ['bo'] }).catch(
      () => null,
    );
    expect(of('bo').dead).toBe(false);
    const dice = [3, 4, 33];
    expect(wishToll(() => dice.shift() as number)).toEqual({
      days: 7,
      lost: true,
    });
  });

  it('a wish gives a resistance for good', async () => {
    const { cast, of } = await table(two);
    await cast('wish', { option: 'resistance-fire', targets: ['bo'] });
    expect(of('bo').effects).toMatchObject([
      { id: 'wish:fire', until: null, modifiers: { resists: ['fire'] } },
    ]);
  });
});
