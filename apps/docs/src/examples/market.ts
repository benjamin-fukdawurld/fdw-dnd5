import {
  createBuild,
  pick,
  resolveBuild,
  type Sheet,
} from '@fdw-dnd5/character';
import { combatantOf, currentSpeed } from '@fdw-dnd5/combat';
import {
  ammunitionOf,
  buy,
  craft,
  createInventory,
  emptyInventory,
  inventoryLoad,
  inventoryWeight,
  purseValue,
  sell,
  settleAmmunition,
  stacksIn,
  transfer,
  type Inventory,
} from '@fdw-dnd5/equipment';
import { ARMORS } from '@fdw-dnd5/srd/armors';
import { CATALOG } from '@fdw-dnd5/srd/catalog';
import { ITEMS, ITEM_NAMES } from '@fdw-dnd5/srd/items';

/** Bryn, a soldier who became a fighter: strong, but not that strong. */
function newcomer(): Sheet {
  let bryn = createBuild({
    id: 'bryn',
    abilities: {
      method: 'standard-array',
      scores: {
        strength: 10,
        dexterity: 15,
        constitution: 14,
        intelligence: 8,
        wisdom: 13,
        charisma: 12,
      },
    },
    species: 'dwarf',
    background: 'soldier',
    levels: [{ class: 'fighter' }],
  });
  bryn = pick(bryn, 'background/soldier/gaming-set', 'dice');
  bryn = pick(bryn, 'background/soldier/equipment', 'a');
  bryn = pick(bryn, 'class/fighter/1/equipment', 'a');
  // `null` only without a class or all the scores.
  return resolveBuild(bryn, CATALOG).sheet as Sheet;
}

export default async function run(log: (line: string) => void) {
  const bryn = newcomer();
  const show = (inventory: Inventory) => {
    const gold = purseValue(inventory.purse) / 100;
    const weight = inventoryWeight(inventory, ITEMS);
    log(`${gold} GP, ${weight} lb: ${inventoryLoad(bryn, inventory, ITEMS)}`);
  };

  // What the background and the class give, the packs being opened.
  let bag = createInventory(bryn, ITEMS);
  show(bag);
  const packed = stacksIn(bag, 'backpack').map(
    ({ item, count }) => `${count} ${item}`,
  );
  log(`In the backpack: ${packed.join(', ')}`);

  // The mail is too heavy for Bryn.
  const heavy = combatantOf(bryn, { gear: { armor: ARMORS['chain-mail'] } });
  log(`In chain mail: ${currentSpeed(heavy)} feet`);

  // Half the price for what is sold.
  bag = sell(bag, ITEMS, 'chain-mail');
  bag = buy(bag, ITEMS, 'studded-leather-armor');
  show(bag);

  // The javelins go to a friend.
  let friend = emptyInventory();
  ({ from: bag, to: friend } = transfer(bag, friend, ITEMS, 'javelin'));
  show(bag);
  log(`The friend: ${inventoryWeight(friend, ITEMS)} lb`);

  // A fight later: 7 arrows shot, 3 found again.
  const { arrow } = ammunitionOf(bag, ITEMS);
  bag = settleAmmunition(bag, ITEMS, { arrow: arrow - 7 }, { recover: true });
  log(`Arrows: ${arrow}, then ${ammunitionOf(bag, ITEMS)['arrow']}`);

  // The friend carves wood: more arrows, for the price of the wood.
  const carver = { id: 'joss', tools: ['woodcarvers-tools'] };
  bag = buy(bag, ITEMS, 'woodcarvers-tools');
  const made = craft(bag, ITEMS, 'arrow', [carver]);
  log(`${ITEM_NAMES.arrow.en}: ${made.hours} hours of work`);
  show(made.inventory);
}
