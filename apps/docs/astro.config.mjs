// The documentation of fdw-dnd5: Starlight, in English (default) and French.
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { createStarlightTypeDocPlugin } from 'starlight-typedoc';

// The API reference, from the TSDoc comments of each entry point.
const references = [
  ['core'],
  ['character'],
  ['effects'],
  ['equipment'],
  ['combat'],
  ['magic'],
  ['space'],
  ['srd'],
  ['srd', 'armors'],
  ['srd', 'backgrounds'],
  ['srd', 'catalog'],
  ['srd', 'classes'],
  ['srd', 'contagions'],
  ['srd', 'feats'],
  ['srd', 'gear'],
  ['srd', 'items'],
  ['srd', 'languages'],
  ['srd', 'mounts'],
  ['srd', 'poisons'],
  ['srd', 'species'],
  ['srd', 'spell-texts'],
  ['srd', 'spells'],
  ['srd', 'spills'],
  ['srd', 'tools'],
  ['srd', 'traits'],
  ['srd', 'weapons'],
].map(([name, entry]) => {
  const [plugin, sidebarGroup] = createStarlightTypeDocPlugin();
  const label = entry ? `${name}/${entry}` : name;
  return {
    sidebarGroup,
    plugin: plugin({
      entryPoints: [`../../packages/${name}/src/${entry ?? 'index'}.ts`],
      tsconfig: `../../packages/${name}/tsconfig.lib.json`,
      output: `api/${label.replace('/', '-')}`,
      sidebar: { label, collapsed: true },
    }),
  };
});

export default defineConfig({
  site: 'https://benjamin-fukdawurld.github.io',
  base: '/fdw-dnd5',
  integrations: [
    starlight({
      title: 'fdw-dnd5',
      description: 'Composable rules engine for D&D 5e in TypeScript.',
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        fr: { label: 'Français', lang: 'fr' },
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/benjamin-fukdawurld/fdw-dnd5',
        },
      ],
      plugins: references.map(({ plugin }) => plugin),
      sidebar: [
        {
          label: 'Guides',
          translations: { fr: 'Guides' },
          items: [{ autogenerate: { directory: 'guides' } }],
        },
        {
          label: 'Tutorials',
          translations: { fr: 'Tutoriels' },
          items: [{ autogenerate: { directory: 'tutorials' } }],
        },
        {
          label: 'API',
          items: references.map(({ sidebarGroup }) => sidebarGroup),
        },
      ],
    }),
  ],
});
