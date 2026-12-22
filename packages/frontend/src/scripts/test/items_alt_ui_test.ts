import 'global-jsdom/register';
import {expect} from 'chai';
import {CharacterGearSet} from '@xivgear/core/gear';
import {HEADLESS_SHEET_PROVIDER} from '@xivgear/core/sheet';
import {EquipSlotKey, GearItem} from '@xivgear/xivmath/geartypes';
import {HeaderRow} from '@xivgear/common-ui/table/tables';
import {GearItemsViewTable} from '../components/sheet/editor/items';

describe('gear item alternatives in the set viewer', () => {
    it('uses the equipped materia when determining custom relic alternatives', async () => {
        const sheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'test', 'SGE', 100, undefined, false);
        await sheet.load();
        const gearSet = new CharacterGearSet(sheet);
        const weapon = sheet.itemById(49500)!;
        const customRelic = sheet.itemById(51018)!;
        const spellspeedMateria = sheet.allMateria.find(materia =>
            materia.primaryStat === 'spellspeed' && materia.primaryStatValue === 54
        )!;
        const directHitMateria = sheet.allMateria.find(materia =>
            materia.primaryStat === 'dhit' && materia.primaryStatValue === 54
        )!;

        gearSet.setEquip('Weapon', weapon);
        gearSet.equipment.Weapon.melds[0].equippedMateria = spellspeedMateria;
        gearSet.equipment.Weapon.melds[1].equippedMateria = directHitMateria;

        const itemMapping = new Map<EquipSlotKey, GearItem>([['Weapon', weapon]]);
        const table = new GearItemsViewTable(sheet, gearSet, itemMapping, ['Weapon']);
        const header = table.data.find(row => row instanceof HeaderRow) as HeaderRow & {alts: GearItem[]};

        expect(header.alts).not.to.contain(customRelic);
    });
});
