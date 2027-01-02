# @fdw-dnd5/magic

The magic of D&D 5e: spell slots and pact magic, prepared spells, rituals, and
the casting of a spell in a fight of `@fdw-dnd5/combat` or out of it, with its
components, targets, attack or saving throws, damage, healing and effects.
Spells cast as reactions are offered at their moment, and one may be readied.
`MapMagic` casts on the map of `@fdw-dnd5/space`, and leaves there what lasts.
Concentration is in `combat`, and the spells themselves in `@fdw-dnd5/srd/spells`.

- Guide: `apps/docs/src/content/docs/guides/magic.md`
- Tutorials, with live examples, in `apps/docs/src/content/docs/tutorials`:
  `held-breath.mdx`, `moonlit-corridor.mdx`, `duel-of-wizards.mdx`,
  `hermit-thicket.mdx`, `sealed-vault.mdx`, `stolen-turns.mdx`
- Design (French): `specs/design/magic.md`

```sh
npx nx build @fdw-dnd5/magic
npx nx test @fdw-dnd5/magic
```
