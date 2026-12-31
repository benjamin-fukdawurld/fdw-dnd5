import { MINUTE, type Entries } from './shared.js';

/** Some spells of level 4 of the SRD, by id. */
export const LEVEL_4 = {
  'wall-of-fire': {
    level: 4,
    school: 'evocation',
    classes: ['druid', 'sorcerer', 'wizard'],
    range: 120,
    components: { verbal: true, somatic: true, material: {} },
    concentration: true,
    duration: MINUTE,
    area: { shape: 'line', size: 60, height: 20 },
    save: { ability: 'dexterity', half: true },
    damage: [{ dice: '5d8', more: '1d8', type: 'fire' }],
    lasting: {
      on: ['appear', 'enter', 'end'],
      limit: 'entry',
      unavoidable: true,
      terrain: { opaque: true },
      beside: 10,
    },
  },
} satisfies Entries;
