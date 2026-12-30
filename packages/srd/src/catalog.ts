import type { Catalog } from '@fdw-dnd5/character';
import { BACKGROUNDS } from './backgrounds.js';
import { CLASSES } from './classes.js';
import { FEATS } from './feats.js';
import { RARE_LANGUAGES, STANDARD_LANGUAGES } from './languages.js';
import { SPECIES } from './species.js';
import { SPELLS } from './spells.js';
import { TOOLS } from './tools.js';

/** All that a character of the SRD is made of, for `resolveBuild`. */
export const CATALOG: Catalog = {
  common: {
    languages: ['common'],
    choices: [
      {
        id: 'languages',
        kind: 'language',
        count: 2,
        from: STANDARD_LANGUAGES,
      },
    ],
  },
  species: SPECIES,
  backgrounds: BACKGROUNDS,
  classes: CLASSES,
  feats: FEATS,
  tools: Object.keys(TOOLS),
  spells: SPELLS,
  languages: ['common', ...STANDARD_LANGUAGES, ...RARE_LANGUAGES],
};
