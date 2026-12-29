// The documentation of fdw-dnd5: Starlight, in English (default) and French.
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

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
      sidebar: [
        {
          label: 'Guides',
          translations: { fr: 'Guides' },
          items: [{ autogenerate: { directory: 'guides' } }],
        },
      ],
    }),
  ],
});
