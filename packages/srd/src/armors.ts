import type { Armor, Shield } from '@fdw-dnd5/equipment';
import type { Name } from './lib/types.js';

/** The armors of the SRD, by id: light, medium, then heavy. */
export const ARMORS = {
  'leather-armor': { id: 'leather-armor', category: 'light', base: 11 },
  'padded-armor': {
    id: 'padded-armor',
    category: 'light',
    base: 11,
    noisy: true,
  },
  'studded-leather-armor': {
    id: 'studded-leather-armor',
    category: 'light',
    base: 12,
  },
  'hide-armor': { id: 'hide-armor', category: 'medium', base: 12 },
  'chain-shirt': { id: 'chain-shirt', category: 'medium', base: 13 },
  breastplate: { id: 'breastplate', category: 'medium', base: 14 },
  'scale-mail': { id: 'scale-mail', category: 'medium', base: 14, noisy: true },
  'half-plate-armor': {
    id: 'half-plate-armor',
    category: 'medium',
    base: 15,
    noisy: true,
  },
  'ring-mail': { id: 'ring-mail', category: 'heavy', base: 14, noisy: true },
  'chain-mail': {
    id: 'chain-mail',
    category: 'heavy',
    base: 16,
    noisy: true,
    strength: 13,
  },
  'splint-armor': {
    id: 'splint-armor',
    category: 'heavy',
    base: 17,
    noisy: true,
    strength: 15,
  },
  'plate-armor': {
    id: 'plate-armor',
    category: 'heavy',
    base: 18,
    noisy: true,
    strength: 15,
  },
} satisfies Record<string, Armor>;

export const SHIELDS = {
  shield: { id: 'shield', bonus: 2 },
} satisfies Record<string, Shield>;

export type ArmorId = keyof typeof ARMORS;
export type ShieldId = keyof typeof SHIELDS;

export const ARMOR_NAMES: Readonly<Record<ArmorId | ShieldId, Name>> = {
  'leather-armor': { en: 'Leather Armor', fr: 'Armure de cuir' },
  'padded-armor': { en: 'Padded Armor', fr: 'Armure matelassée' },
  'studded-leather-armor': {
    en: 'Studded Leather Armor',
    fr: 'Armure de cuir clouté',
  },
  'hide-armor': { en: 'Hide Armor', fr: 'Armure de peau' },
  'chain-shirt': { en: 'Chain Shirt', fr: 'Chemise de mailles' },
  breastplate: { en: 'Breastplate', fr: 'Cuirasse' },
  'scale-mail': { en: 'Scale Mail', fr: "Armure d'écailles" },
  'half-plate-armor': { en: 'Half Plate Armor', fr: 'Demi-plate' },
  'ring-mail': { en: 'Ring Mail', fr: 'Broigne' },
  'chain-mail': { en: 'Chain Mail', fr: 'Cotte de mailles' },
  'splint-armor': { en: 'Splint Armor', fr: 'Clibanion' },
  'plate-armor': { en: 'Plate Armor', fr: 'Harnois' },
  shield: { en: 'Shield', fr: 'Bouclier' },
};
