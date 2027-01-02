# @fdw-dnd5/srd

The content of the System Reference Document 5.2.1, as plain data for the other
packages, named in English and in French. One entry point per domain:
`@fdw-dnd5/srd/weapons`, `/armors`, `/species`, `/backgrounds`, `/classes`,
`/feats`, `/spells`, `/spell-texts`, `/tools`, `/items`, `/mounts`, `/languages`, `/poisons`, and `/catalog`
for all that makes a character. Four entries have code: `/traits` for what the
species and the feats do in a fight, `/gear` for the adventuring gear, `/spills`
for what it leaves on a map, and `/contagions` for the magical contagions.

- Guides, in `apps/docs/src/content/docs/guides`: `srd.md`, `traits.md`, `inventory.md`, `gear.md`,
  `magic.md`
- Tutorials, with live examples, in `apps/docs/src/content/docs/tutorials`:
  `bridge-charge.mdx`, `dragon-breath.mdx`, `market-day.mdx`, `sewers.mdx`,
  `night-camp.mdx`, `held-breath.mdx`, `moonlit-corridor.mdx`, `duel-of-wizards.mdx`,
  `hermit-thicket.mdx`, `sealed-vault.mdx`, `stolen-turns.mdx`
- Design (French): `specs/design/srd.md`

```sh
npx nx build @fdw-dnd5/srd
npx nx test @fdw-dnd5/srd
```

## License of the content

This work includes material from the System Reference Document 5.2.1 (“SRD
5.2.1”) by Wizards of the Coast LLC, available at
<https://www.dndbeyond.com/srd>. The SRD 5.2.1 is licensed under the Creative
Commons Attribution 4.0 International License, available at
<https://creativecommons.org/licenses/by/4.0/legalcode>.

The French names are ours.
