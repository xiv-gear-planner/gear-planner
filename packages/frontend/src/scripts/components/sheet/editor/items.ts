import {CharacterGearSet, ItemSingleStatDetail} from "@xivgear/core/gear";
import {
    DisplayGearSlotKey,
    EquipmentSet,
    EquippedItem,
    EquipSlot,
    EquipSlotInfo,
    EquipSlotKey,
    EquipSlots,
    FoodItem,
    FoodStatBonus,
    GearItem,
    GearSlotItem,
    MedicineItem,
    RawStatKey,
    RawStats,
    Substat,
    XivItem
} from "@xivgear/xivmath/geartypes";
import {
    CellRenderer,
    col,
    CustomCell,
    CustomColumn,
    CustomColumnSpec,
    CustomRow,
    CustomTable,
    CustomTableHeaderRow,
    HeaderRow,
    SpecialRow,
    TableSelectionModel,
    TitleRow
} from "@xivgear/common-ui/table/tables";
import {ALL_COMBAT_SUB_STATS, formatAcquisitionSource, MAX_ILVL, STATS} from "@xivgear/xivmath/xivconstants";
import {
    el,
    FieldBoundCheckBox,
    FieldBoundIntField,
    labeledCheckbox,
    makeActionButton,
    quickElement
} from "@xivgear/common-ui/components/util";
import {AllSlotMateriaManager} from "./materia";
import {shortenItemName} from "@xivgear/util/strutils";
import {GearPlanSheet} from "@xivgear/core/sheet";
import {makeRelicStatEditor} from "../../items/relic_stats";
import {ShowHideButton, ShowHideCallback} from "@xivgear/common-ui/components/show_hide_chevron";
import {BaseModal} from "@xivgear/common-ui/components/modal";
import {recordSheetEvent} from "../../../analytics/analytics";
import {hideIcon, makeTrashIcon, showIcon} from "@xivgear/common-ui/components/icons";
import {sortItemsInPlace} from "../../items/item_utils";
import {bold, elt, p} from "@xivgear/common-ui/components/templates";
import {ItemIcon} from "../../items/item_icon";

function removeStatCellStyles(cell: CustomCell<GearSlotItem, unknown>) {
    cell.classList.remove("secondary");
    cell.classList.remove("primary");
    cell.classList.remove("stat-melded-overcapped");
    cell.classList.remove("stat-melded-overcapped-major");
    cell.classList.remove("stat-melded");
    cell.classList.remove("stat-synced-down");
    cell.classList.remove("stat-cell");
    delete cell.title;
}

/**
 * Helper to add classes to cells for stats on a gear item.
 *
 * @param cell The cell
 * @param value Either a raw number (fast path for unmelded stats) or ItemSingleStatDetail which
 * describes meld values and whether it has overcapped or not.
 * @param stat The stat
 */
function applyStatCellStyles(cell: CustomCell<GearSlotItem, unknown>, value: ItemSingleStatDetail, stat: keyof RawStats) {

    let isPrimary: boolean = false;
    let isSecondary: boolean = false;
    cell.classList.add("stat-cell", "stat-" + stat);
    if (cell.dataItem.item.isCustomRelic) {
        const current = value.fullAmount;
        const cap = cell.dataItem.item.statCaps[stat];
        if (cap) {
            if (current >= cap) {
                isPrimary = true;
            }
            else if (current > 0) {
                isSecondary = true;
            }
        }
    }
    else {
        if (cell.dataItem.item.primarySubstat === stat) {
            isPrimary = true;
        }
        else if (cell.dataItem.item.secondarySubstat === stat) {
            isSecondary = true;
        }
    }
    cell.classList.toggle('primary', isPrimary);
    cell.classList.toggle('secondary', isSecondary && !isPrimary);

    cell.classList.toggle('stat-zero', value.effectiveAmount === 0);
    cell.classList.remove("stat-melded-overcapped", "stat-melded-overcapped-major", "stat-melded", "stat-synced-down");
    if (value.mode === 'melded') {
        cell.classList.add("stat-melded");
    }
    else if (value.mode === 'melded-overcapped') {
        cell.classList.add("stat-melded-overcapped");
    }
    else if (value.mode === 'melded-overcapped-major') {
        cell.classList.add("stat-melded-overcapped-major");
    }
    else if (value.mode === 'synced-down') {
        cell.classList.add("stat-synced-down");
    }
}

function statCellTitle(value: ItemSingleStatDetail): string {
    let modeLabel;
    if (value.mode === 'melded') {
        modeLabel = 'Melded: \n';
    }
    else if (value.mode === 'melded-overcapped') {
        modeLabel = 'Overcapped: \n';
    }
    else if (value.mode === 'melded-overcapped-major') {
        modeLabel = 'Overcapped: \n';
    }
    else if (value.mode === 'synced-down') {
        modeLabel = 'Synced Down: \n';
    }
    else {
        modeLabel = '';
    }
    return `${modeLabel}${value.fullAmount} / ${value.cap}`;
}

/**
 * Like statCellStyle, but for food items.
 *
 * @param cell The cell
 * @param stat The stat
 */
function foodStatCellStyler(cell: CustomCell<FoodItem, unknown>, stat: keyof RawStats) {
    cell.classList.add("food-stat-cell");
    cell.classList.add("stat-" + stat);
    if (cell.dataItem.primaryStat === stat) {
        cell.classList.add("primary");
    }
    else if (cell.dataItem.secondaryStat === stat) {
        cell.classList.add("secondary");
    }
    if (cell._cellValue === 0) {
        cell.classList.add("stat-zero");
    }
}

function makeSpan(text: string, classes: string[] = []) {
    const span = document.createElement('span');
    span.textContent = text;
    span.classList.add(...classes);
    return span;
}

const SPECIALIST_BONUS_ROW = 'Specialist';

/**
 * Gear-table-style control for the DoH specialist bonus.
 */
export class SpecialistBonusTable extends CustomTable<string, TableSelectionModel<string, never, never, boolean>> {
    constructor(private readonly gearSet: CharacterGearSet, private readonly readOnly: boolean = false) {
        super();
        this.classList.add('gear-items-table', 'specialist-bonus-table');
        if (readOnly) {
            this.classList.add('gear-items-view-table');
        }
        else {
            this.classList.add('gear-items-edit-table', 'hoverable');
        }
        this.rowTitleSetter = () => '+20 Craftsmanship, +20 Control, +15 CP';

        this.selectionModel = {
            getSelection: () => !this.readOnly && this.gearSet.specialistBonusEnabled,
            clickCell() {
            },
            clickColumnHeader() {
            },
            clickRow: row => {
                if (!this.readOnly && row.dataItem === SPECIALIST_BONUS_ROW) {
                    this.gearSet.specialistBonusEnabled = !this.gearSet.specialistBonusEnabled;
                    this.refreshRowData(row);
                }
            },
            isCellSelectedDirectly() {
                return false;
            },
            isRowSelected: row => !this.readOnly && row.dataItem === SPECIALIST_BONUS_ROW && this.gearSet.specialistBonusEnabled,
            isColumnHeaderSelected() {
                return false;
            },
            clearSelection: () => {
                if (!this.readOnly) {
                    this.gearSet.specialistBonusEnabled = false;
                    this.refreshRowData(SPECIALIST_BONUS_ROW);
                }
            },
        };

        this.columns = [
            col({
                shortName: 'specialist-enabled',
                displayName: '',
                getter: () => this.gearSet.specialistBonusEnabled,
                renderer: () => {
                    const checkbox = new FieldBoundCheckBox(this.gearSet, 'specialistBonusEnabled');
                    checkbox.disabled = this.readOnly;
                    checkbox.setAttribute('aria-label', 'Enable specialist bonus');
                    checkbox.addListener(() => this.refreshSelection());
                    return checkbox;
                },
                fixedWidth: 32,
                condition: () => !this.readOnly,
            }),
            col({
                shortName: 'icon',
                displayName: '',
                // Use fixed item icon, they're all the same
                getter: () => 26048,
                renderer: () => ItemIcon.forIconId(26048),
                fixedWidth: 23,
                fixedData: true,
            }),
            {
                shortName: 'itemname',
                displayName: 'Name',
                getter: item => item,
            },
            {
                shortName: 'cp',
                displayName: STATS.cp.abbreviation,
                getter: () => 15,
                fixedWidth: 36,
            },
            {
                shortName: 'craftsmanship',
                displayName: STATS.craftsmanship.abbreviation,
                getter: () => 20,
                fixedWidth: 36,
            },
            {
                shortName: 'control',
                displayName: STATS.control.abbreviation,
                getter: () => 20,
                fixedWidth: 36,
            },
        ];

        this.data = [
            new SpecialRow<CustomTable<string>>(_tbl => quickElement('div', ['special-row-holder'], [quickElement('span', [], ['Specialist'])])),
            new HeaderRow(),
            SPECIALIST_BONUS_ROW,
        ];
    }

    refresh(): void {
        this.refreshRowData(SPECIALIST_BONUS_ROW);
        this.refreshSelection();
    }
}

customElements.define('specialist-bonus-table', SpecialistBonusTable, {extends: 'table'});

class FoodStatBonusDisplay extends HTMLElement {
    constructor(value: FoodStatBonusWithEffective) {
        super();
        const capped = value.effective >= value.max;
        if (capped) {
            this.classList.add('food-capped');
        }
        else {
            this.classList.add('food-undercapped');
        }
        this.appendChild(makeSpan(`+${value.effective}`, ['food-effective']));
        this.appendChild(quickElement('span', ['food-cap'], [capped ? '✔' : `${value.max}`]));
    }
}

function addFoodCellTooltip(value: FoodStatBonusWithEffective, cell: HTMLElement) {
    cell.title = `Effective: ${value.effective}\nBonus: ${value.percentage}%\nMax: ${value.max}`;
}

type FoodStatBonusWithEffective = FoodStatBonus & {
    effective: number;
}

/**
 * Formats a cell to display the % and max like on a food or tincture.
 *
 * @param value The stat bonus value.
 */
function statBonusDisplay(value: FoodStatBonusWithEffective) {
    if ((value.percentage ?? 0 > 0) || (value.max ?? 0 > 0)) {
        return new FoodStatBonusDisplay(value);
    }
    else {
        return document.createTextNode("");
    }
}

function foodTableStatViewColumn(sheet: GearPlanSheet, set: CharacterGearSet, item: FoodItem, stat: RawStatKey, highlightPrimarySecondary: boolean = false): CustomColumnSpec<FoodItem, unknown, unknown> {
    const wrapped = foodTableStatColumn(sheet, set, stat, highlightPrimarySecondary);
    return {
        ...wrapped,
        condition: () => (item.primaryStat === stat || item.secondaryStat === stat),
    };
}

function foodTableStatColumn(sheet: GearPlanSheet, set: CharacterGearSet, statKey: RawStatKey, highlightPrimarySecondary: boolean = false): CustomColumnSpec<FoodItem, unknown, unknown> {
    const stat = STATS[statKey];
    return col({
        shortName: statKey,
        displayName: stat.abbreviation,
        getter: item => {
            return {
                ...item.bonuses[statKey],
                effective: set.getEffectiveFoodBonuses(item)[statKey],
            } satisfies FoodStatBonusWithEffective;
        },
        renderer: statBonusDisplay,
        condition: () => sheet.isStatRelevant(statKey),
        colStyler: (value, cell, node) => {
            cell.classList.add('food-stat-col');
            if (highlightPrimarySecondary) {
                foodStatCellStyler(cell, statKey);
            }
            addFoodCellTooltip(value, cell);
        },
    });

}

function medicineTableStatColumn(sheet: GearPlanSheet, set: CharacterGearSet, statKey: RawStatKey, highlightPrimarySecondary: boolean = false): CustomColumnSpec<MedicineItem, unknown, unknown> {
    const stat = STATS[statKey];
    return col({
        shortName: statKey,
        displayName: stat.abbreviation,
        getter: item => {
            const bonus = item.bonuses[statKey];
            return bonus ? {
                ...bonus,
                effective: set.getEffectiveMedicineBonuses(item)[statKey],
            } satisfies FoodStatBonusWithEffective : undefined;
        },
        renderer: (value: FoodStatBonusWithEffective | undefined) => value ? statBonusDisplay(value) : document.createTextNode(""),
        condition: () => sheet.isStatRelevant(statKey),
        colStyler: (value, cell) => {
            cell.classList.add('food-stat-col');
            if (highlightPrimarySecondary) {
                foodStatCellStyler(cell, statKey);
            }
            if (value) {
                addFoodCellTooltip(value, cell);
            }
        },
    });
}

function medicineTableStatViewColumn(sheet: GearPlanSheet, set: CharacterGearSet, item: MedicineItem, stat: RawStatKey, highlightPrimarySecondary: boolean = false): CustomColumnSpec<MedicineItem, unknown, unknown> {
    const wrapped = medicineTableStatColumn(sheet, set, stat, highlightPrimarySecondary);
    return {
        ...wrapped,
        condition: () => item.primaryStat === stat || item.secondaryStat === stat,
    };
}


export class FoodItemsTable extends CustomTable<FoodItem, TableSelectionModel<FoodItem, never, never, FoodItem | undefined>> {
    constructor(sheet: GearPlanSheet, private readonly gearSet: CharacterGearSet) {
        super();
        this.classList.add("food-items-table");
        this.classList.add("food-items-edit-table");
        this.classList.add("hoverable");
        this.rowTitleSetter = (rowValue: FoodItem) => {
            const name = rowValue.nameTranslation.asCurrentLang;
            return `${name} (${rowValue.id})`;
        };

        // It seems to work well enough though is a bit odd due to CP/GP scaling differently.
        const highlightDohDol = true;

        super.columns = [
            {
                shortName: "ilvl",
                displayName: "iLvl",
                getter: item => item.ilvl,
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => {
                    return item;
                },
                renderer: itemIconRenderer(),
                fixedData: true,
            }),
            {
                shortName: "itemname",
                displayName: "Name",
                getter: item => {
                    return item.nameTranslation.asCurrentLang;
                },
                renderer: (name: string, rowValue: FoodItem) => {
                    const trashButton = quickElement('button', ['remove-food-button'], [makeTrashIcon()]);
                    trashButton.addEventListener('click', (ev) => {
                        gearSet.food = undefined;
                        this.refreshSelection();
                    });

                    const hideButton = quickElement('button', ['hide-food-button'], ['Hide']);
                    hideButton.replaceChildren(sheet.isItemHidden(rowValue) ? showIcon() : hideIcon());
                    hideButton.addEventListener('click', () => {
                        // This will trigger a refresh on its own, so no need to force any sort of refresh
                        sheet.setItemHidden(rowValue, !sheet.isItemHidden(rowValue));
                        if (sheet.itemDisplaySettings.showHidden) {
                            this.updateHiddenState();
                        }
                    });

                    const buttonsArea = el('div', {class: 'item-hover-buttons-area'}, [trashButton, hideButton]);
                    return quickElement('div', ['food-name-holder-editable'], [quickElement('span', [], [name]), buttonsArea]);
                },
                // renderer: name => {
                //     return quickElement('div', [], [document.createTextNode(name)]);
                // }
                // initialWidth: 200,
            },
            // TODO: VIT always gets filtered out
            foodTableStatColumn(sheet, gearSet, 'vitality'),
            foodTableStatColumn(sheet, gearSet, 'crit', true),
            foodTableStatColumn(sheet, gearSet, 'dhit', true),
            foodTableStatColumn(sheet, gearSet, 'determination', true),
            foodTableStatColumn(sheet, gearSet, 'spellspeed', true),
            foodTableStatColumn(sheet, gearSet, 'skillspeed', true),
            foodTableStatColumn(sheet, gearSet, 'piety', true),
            foodTableStatColumn(sheet, gearSet, 'tenacity', true),
            foodTableStatColumn(sheet, gearSet, 'gathering', highlightDohDol),
            foodTableStatColumn(sheet, gearSet, 'perception', highlightDohDol),
            foodTableStatColumn(sheet, gearSet, 'gp', highlightDohDol),
            foodTableStatColumn(sheet, gearSet, 'craftsmanship', highlightDohDol),
            foodTableStatColumn(sheet, gearSet, 'control', highlightDohDol),
            foodTableStatColumn(sheet, gearSet, 'cp', highlightDohDol),
        ];
        // TODO: write a dedicated selection model for this
        this.selectionModel = {
            clickCell(cell: CustomCell<FoodItem, FoodItem>) {

            },
            clickColumnHeader(col: CustomColumn<FoodItem>) {

            },
            clickRow(row: CustomRow<FoodItem>) {
                gearSet.food = row.dataItem;
            },
            getSelection(): FoodItem {
                return gearSet.food;
            },
            isCellSelectedDirectly(cell: CustomCell<FoodItem, FoodItem>) {
                return false;
            },
            isColumnHeaderSelected(col: CustomColumn<FoodItem>) {
                return false;
            },
            isRowSelected(row: CustomRow<FoodItem>) {
                return gearSet.food === row.dataItem;
            },
            clearSelection(): void {

            },
        };
        const osfCb = new FieldBoundCheckBox(gearSet.sheet.itemDisplaySettings, 'showOneStatFood', {
            id: 'show-osf-cb',
        });
        const oneStatFoodWithLabel = labeledCheckbox('Show Food with One Relevant Stat', osfCb);
        // This should not trigger the show/hide control
        oneStatFoodWithLabel.addEventListener('click', e => e.stopPropagation());
        osfCb.addListener(_ => gearSet.sheet.gearDisplaySettingsUpdateNow());
        // Chrome has weird behavior, this is a workaround
        osfCb.addEventListener('click', e => e.stopPropagation());

        const showHideRow = makeShowHideRow('Food', gearSet.isSlotCollapsed('food'), (val, count) => {
            gearSet.setSlotCollapsed('food', val);
            recordSheetEvent('hideFood', sheet, {
                hidden: val,
            });
            this.updateShowHide();
        }, [oneStatFoodWithLabel]);
        const displayItems = [...sheet.foodItemsForDisplay];
        const selectedFood = this.gearSet.food;
        if (selectedFood && !displayItems.includes(selectedFood)) {
            displayItems.push(selectedFood);
        }
        sortItemsInPlace(displayItems);
        if (displayItems.length > 0) {
            super.data = [showHideRow.row, new HeaderRow(), ...displayItems];
        }
        else {
            super.data = [showHideRow.row, new HeaderRow(), new TitleRow('No items available - please check your filters')];
        }
        this.updateShowHide();
        this.updateHiddenState();
    }

    private updateShowHide() {
        this.dataRowMap.forEach((row, value) => {
            if (this.gearSet.isSlotCollapsed('food') && !this.selectionModel.isRowSelected(row)) {
                row.style.display = 'none';
            }
            else {
                row.style.display = '';
            }
        });
    }

    private updateHiddenState() {
        this.dataRowMap.forEach((row, value) => {
            row.classList.toggle('hidden-item', this.gearSet.sheet.isItemHidden(value));
        });
    }
}

class FoodViewHeaderSpec extends HeaderRow {
    constructor(readonly item: FoodItem, readonly alts: ReturnType<(thisItem: FoodItem) => FoodItem[]>, readonly sheet: GearPlanSheet) {
        super();
    }
}

class FoodViewHeaderRow extends CustomTableHeaderRow<FoodItem> {
    private readonly _spec: FoodViewHeaderSpec;

    constructor(table: CustomTable<FoodItem, TableSelectionModel<unknown>>, spec: FoodViewHeaderSpec) {
        // const adjustedColumns = table.columns.map(col => {
        //     return col;
        // });
        super(table);
        this._spec = spec;
        const firstCell = this._cells[0];
        const headerSpec = spec;
        const headingTextSlot = quickElement('span', ['wide-only'], ['Food: ']);
        const foodItem = headerSpec.item;
        const headingTextItem = `i${foodItem.ilvl}`;
        const alts = headerSpec.alts;
        const out = quickElement('div', ['gear-items-view-item-header'], [headingTextSlot, headingTextItem]);
        if (alts.length > 0) {
            const narrowSpan = makeSpan(`${alts.length} alts`, ['narrow-only']);
            const wideSpan = makeSpan(`+${alts.length} alt items`, ['wide-only']);
            const altButton = makeActionButton([narrowSpan, wideSpan], () => {
                const modal = new AltFoodsModal(foodItem, alts, spec.sheet);
                modal.attachAndShowExclusively();
            });
            altButton.classList.add('gear-items-view-alts-button');
            out.appendChild(altButton);
        }
        firstCell.replaceChildren(out);
        firstCell.colSpan = 2;
        const secondCell = this._cells[1];
        secondCell.style.display = 'none';
    }

    headerSpec(): FoodViewHeaderSpec {
        return this._spec;
    }

}

/**
 * Table for viewing a food item. If no food is equipped, then do not display a table at all.
 */
export class FoodItemViewTable extends CustomTable<FoodItem> {

    protected makeHeaderRow(headerSpec: HeaderRow): CustomTableHeaderRow<FoodItem> {
        if (headerSpec instanceof FoodViewHeaderSpec) {
            return new FoodViewHeaderRow(this, headerSpec);
        }
        else {
            return super.makeHeaderRow(headerSpec);
        }
    }

    constructor(sheet: GearPlanSheet, gearSet: CharacterGearSet, item: FoodItem, alts: FoodItem[]) {
        super();
        this.classList.add("food-items-table");
        this.classList.add("food-items-view-table");

        // It seems to work well enough though is a bit odd due to CP/GP scaling differently.
        const highlightDohDol = true;

        super.columns = [
            // {
            //     shortName: "ilvl",
            //     displayName: "",
            //     getter: item => item.ilvl,
            // },
            col({
                shortName: "icon",
                displayName: `Food: i${item.ilvl}`,
                getter: item => {
                    return item;
                },
                renderer: itemIconRenderer(),
                fixedData: true,
                headerStyler: (cell, node) => {
                    node.colSpan = 2;
                    node.querySelector('div')?.classList.add('gear-items-view-item-header');
                },
            }),
            col({
                shortName: "itemname",
                displayName: '',
                getter: item => {
                    return item.nameTranslation.asCurrentLang;
                },
                headerStyler: (cell, node) => {
                    node.style.display = 'none';
                },
            }),
            foodTableStatViewColumn(sheet, gearSet, item, 'vitality'),
            foodTableStatViewColumn(sheet, gearSet, item, 'crit', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'dhit', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'determination', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'spellspeed', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'skillspeed', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'piety', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'tenacity', true),
            foodTableStatViewColumn(sheet, gearSet, item, 'gathering', highlightDohDol),
            foodTableStatViewColumn(sheet, gearSet, item, 'perception', highlightDohDol),
            foodTableStatViewColumn(sheet, gearSet, item, 'gp', highlightDohDol),
            foodTableStatViewColumn(sheet, gearSet, item, 'craftsmanship', highlightDohDol),
            foodTableStatViewColumn(sheet, gearSet, item, 'control', highlightDohDol),
            foodTableStatViewColumn(sheet, gearSet, item, 'cp', highlightDohDol),
        ];
        super.data = [new FoodViewHeaderSpec(item, alts, sheet), item];
    }
}

export class MedicineItemsTable extends CustomTable<MedicineItem, TableSelectionModel<MedicineItem, never, never, MedicineItem | undefined>> {
    constructor(sheet: GearPlanSheet, private readonly gearSet: CharacterGearSet) {
        super();
        this.classList.add("medicine-items-table", "medicine-items-edit-table", "hoverable");
        this.rowTitleSetter = (rowValue: MedicineItem) => {
            const name = rowValue.nameTranslation.asCurrentLang;
            return `${name} (${rowValue.id})`;
        };
        super.columns = [
            {
                shortName: "ilvl",
                displayName: "iLvl",
                getter: item => item.ilvl,
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => item,
                renderer: itemIconRenderer(),
                fixedData: true,
            }),
            {
                shortName: "itemname",
                displayName: "Name",
                getter: item => item.nameTranslation.asCurrentLang,
                renderer: (name: string, rowValue: MedicineItem) => {
                    const trashButton = quickElement('button', ['remove-food-button'], [makeTrashIcon()]);
                    trashButton.addEventListener('click', () => {
                        gearSet.medicine = undefined;
                        this.refreshSelection();
                    });
                    const hideButton = quickElement('button', ['hide-food-button'], ['Hide']);
                    hideButton.replaceChildren(sheet.isItemHidden(rowValue) ? showIcon() : hideIcon());
                    hideButton.addEventListener('click', () => {
                        sheet.setItemHidden(rowValue, !sheet.isItemHidden(rowValue));
                    });
                    const buttonsArea = el('div', {class: 'item-hover-buttons-area'}, [trashButton, hideButton]);
                    return quickElement('div', ['food-name-holder-editable'], [quickElement('span', [], [name]), buttonsArea]);
                },
            },
            // DoW/DoM
            medicineTableStatColumn(sheet, gearSet, 'strength', true),
            medicineTableStatColumn(sheet, gearSet, 'dexterity', true),
            medicineTableStatColumn(sheet, gearSet, 'intelligence', true),
            medicineTableStatColumn(sheet, gearSet, 'mind', true),
            // medicineTableStatColumn(sheet, gearSet, 'vitality'),

            // DoH/DoL
            medicineTableStatColumn(sheet, gearSet, 'craftsmanship', true),
            medicineTableStatColumn(sheet, gearSet, 'control', true),
            medicineTableStatColumn(sheet, gearSet, 'cp', true),
            medicineTableStatColumn(sheet, gearSet, 'gathering', true),
            medicineTableStatColumn(sheet, gearSet, 'perception', true),
            medicineTableStatColumn(sheet, gearSet, 'gp', true),
        ];
        this.selectionModel = {
            clickCell(cell: CustomCell<MedicineItem, MedicineItem>) {

            },
            clickColumnHeader(col: CustomColumn<MedicineItem>) {

            },
            clickRow(row: CustomRow<MedicineItem>) {
                gearSet.medicine = row.dataItem;
            },
            getSelection(): MedicineItem | undefined {
                return gearSet.medicine;
            },
            isCellSelectedDirectly(cell: CustomCell<MedicineItem, MedicineItem>) {
                return false;
            },
            isColumnHeaderSelected(col: CustomColumn<MedicineItem>) {
                return false;
            },
            isRowSelected(row: CustomRow<MedicineItem>) {
                return gearSet.medicine === row.dataItem;
            },
            clearSelection(): void {

            },
        };
        const showHideRow = makeShowHideRow('Medicine', gearSet.isSlotCollapsed('medicine'), (val) => {
            gearSet.setSlotCollapsed('medicine', val);
            recordSheetEvent('hideMedicine', sheet, {hidden: val});
            this.updateShowHide();
        });
        const displayItems = [...sheet.medicineItemsForDisplay];
        const selectedMedicine = this.gearSet.medicine;
        if (selectedMedicine && !displayItems.includes(selectedMedicine)) {
            displayItems.push(selectedMedicine);
        }
        const specialRow = new SpecialRow(() => {
            return elt('span', {style: {fontWeight: 'normal'}})`Potion bonuses are not reflected in the stats table. They are applied by simulations, but only if enabled in the simulation's settings.`;
        });
        sortItemsInPlace(displayItems);
        const data: typeof this.data = [showHideRow.row];
        if (sheet.classJobEarlyStats.type === 'Combat') {
            data.push(specialRow);
        }
        data.push(new HeaderRow());
        if (displayItems.length > 0) {
            data.push(...displayItems);
        }
        else {
            data.push(new TitleRow('No items available - please check your filters'));
        }

        super.data = data;
        this.updateShowHide();
    }

    private updateShowHide() {
        this.dataRowMap.forEach((row) => {
            row.style.display = this.gearSet.isSlotCollapsed('medicine') && !this.selectionModel.isRowSelected(row) ? 'none' : '';
        });
    }

}

export class MedicineItemViewTable extends CustomTable<MedicineItem> {
    protected makeHeaderRow(headerSpec: HeaderRow): CustomTableHeaderRow<MedicineItem> {
        if (headerSpec instanceof MedicineViewHeaderSpec) {
            return new MedicineViewHeaderRow(this, headerSpec);
        }
        else {
            return super.makeHeaderRow(headerSpec);
        }
    }

    constructor(sheet: GearPlanSheet, gearSet: CharacterGearSet, item: MedicineItem, alts: MedicineItem[]) {
        super();
        this.classList.add("medicine-items-table", "medicine-items-view-table");
        const highlight = true;
        super.columns = [
            col({
                shortName: "icon",
                displayName: `Medicine: i${item.ilvl}`,
                getter: medicine => medicine,
                renderer: itemIconRenderer(),
                fixedData: true,
                headerStyler: (cell, node) => {
                    node.colSpan = 2;
                    node.querySelector('div')?.classList.add('gear-items-view-item-header');
                },
            }),
            col({
                shortName: "itemname",
                displayName: '',
                getter: medicine => medicine.nameTranslation.asCurrentLang,
                headerStyler: (cell, node) => {
                    node.style.display = 'none';
                },
            }),
            medicineTableStatViewColumn(sheet, gearSet, item, 'strength', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'dexterity', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'intelligence', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'mind', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'vitality'),
            medicineTableStatViewColumn(sheet, gearSet, item, 'crit', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'dhit', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'determination', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'spellspeed', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'skillspeed', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'piety', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'tenacity', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'craftsmanship', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'control', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'cp', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'gathering', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'perception', highlight),
            medicineTableStatViewColumn(sheet, gearSet, item, 'gp', highlight),
        ];
        super.data = [new MedicineViewHeaderSpec(item, alts), item];
    }
}

class MedicineViewHeaderSpec extends HeaderRow {
    constructor(readonly item: MedicineItem, readonly alts: MedicineItem[]) {
        super();
    }
}

class MedicineViewHeaderRow extends CustomTableHeaderRow<MedicineItem> {
    private readonly _spec: MedicineViewHeaderSpec;

    constructor(table: CustomTable<MedicineItem>, spec: MedicineViewHeaderSpec) {
        super(table);
        this._spec = spec;
        const firstCell = this._cells[0];
        const headingTextSlot = quickElement('span', ['wide-only'], ['Medicine: ']);
        const medicineItem = spec.item;
        const out = quickElement('div', ['gear-items-view-item-header'], [headingTextSlot, `i${medicineItem.ilvl}`]);
        if (spec.alts.length > 0) {
            const narrowSpan = makeSpan(`${spec.alts.length} alts`, ['narrow-only']);
            const wideSpan = makeSpan(`+${spec.alts.length} alt items`, ['wide-only']);
            const altButton = makeActionButton([narrowSpan, wideSpan], () => {
                const modal = new AltMedicinesModal(medicineItem, spec.alts);
                modal.attachAndShowExclusively();
            });
            altButton.classList.add('gear-items-view-alts-button');
            out.appendChild(altButton);
        }
        firstCell.replaceChildren(out);
        firstCell.colSpan = 2;
        this._cells[1].style.display = 'none';
    }

    headerSpec(): MedicineViewHeaderSpec {
        return this._spec;
    }
}

class RelicCellInfo {
    constructor(public readonly set: CharacterGearSet,
                public readonly item: GearItem,
                public readonly slotId: EquipSlotKey,
                public readonly stat: Substat,
                public readonly statDetail: ItemSingleStatDetail,
                public readonly supportedStat: boolean) {
    }
}

function itemTableStatColumn(sheet: GearPlanSheet, set: CharacterGearSet, statKey: RawStatKey, highlightPrimarySecondary: boolean = false): CustomColumnSpec<GearSlotItem, ItemSingleStatDetail | RelicCellInfo | 'relic-zero', unknown> {
    const stat = STATS[statKey];
    return {
        shortName: statKey,
        displayName: stat.abbreviation,
        getter: slotItem => {
            const item = slotItem.item;
            // If custom relic, and the value is editable, then
            if (item.isCustomRelic
                && item.stats[statKey] === 0
                && stat.materiaRelevant) {
                const currentEquipment: EquippedItem = set.equipment[slotItem.slotId];
                const preview = set.toEquippedItem(item);
                // If not equipped, and there is a saved set of stats for that relic, display them
                // after syncing down and such
                if (!currentEquipment || currentEquipment.gearItem !== item) {
                    // If the relic has no stats configured, return a special marker value that causes all of the cells
                    // to display blank values rather than 0.
                    if (!(ALL_COMBAT_SUB_STATS.find(stat => {
                        const statValue = preview.relicStats[stat];
                        return statValue !== undefined && statValue !== 0;
                    }))) {
                        return 'relic-zero';
                    }
                    return set.getEquipStatDetail(preview, statKey);
                }
                // If it is equipped, then display the relic cell editor.
                // Use currentEquipment so that recent changes to the relic stats will be reflecjted.
                return new RelicCellInfo(set, currentEquipment.gearItem, slotItem.slotId, statKey as Substat, set.getStatDetail(slotItem.slotId, statKey), !item.relicStatModel.excludedStats.includes(statKey as Substat));
            }
            else {
                // Not a relic, or not an editable stat. Display normally
                const selected = set.getItemInSlot(slotItem.slotId) === item;
                if (selected) {
                    return set.getStatDetail(slotItem.slotId, statKey);
                }
                else {
                    return set.getEquipStatDetail(set.toEquippedItem(item), statKey);
                }
            }
        },
        renderer: (value, rowValue: GearSlotItem) => {
            // First, check if the cell is an editable relic stat
            if (value instanceof RelicCellInfo) {
                const equipment: EquippedItem = value.set.equipment[value.slotId];
                // Then, check if equipped.
                if (equipment && equipment.gearItem === value.item) {
                    if (equipment.relicStats[value.stat] === undefined) {
                        equipment.relicStats[value.stat] = 0;
                    }
                    // If read-only, display stat normally
                    if (sheet.isViewOnly) {
                        const cap = equipment.gearItem.statCaps[statKey];
                        if (cap) {
                            return document.createTextNode(Math.min(equipment.relicStats[value.stat] ?? 0, cap).toString());
                        }
                        else {
                            return document.createTextNode(equipment.relicStats[value.stat].toString());
                        }
                    }
                    else { // If not, display the editor
                        return makeRelicStatEditor(equipment, value.stat, set);
                    }
                }
                else {
                    // This should never happen - we only get passed in a RelicCellInfo if the relic in question is equipped.
                    return null;
                }
            }
            else if (value === 'relic-zero') {
                return null;
            }
            else {
                if (rowValue.item.isCustomRelic) {
                    if (rowValue.item.relicStatModel.excludedStats.includes(statKey as Substat)) {
                        return document.createTextNode('-');
                    }
                }
                return document.createTextNode(value.effectiveAmount.toString());
            }
        },
        initialWidth: 33,
        condition: () => sheet.isStatRelevant(statKey),
        colStyler: (value, cell, node) => {
            if (highlightPrimarySecondary) {
                if (value instanceof RelicCellInfo) {
                    if (sheet.isViewOnly) {
                        applyStatCellStyles(cell, value.statDetail, statKey);
                    }
                    else {
                        removeStatCellStyles(cell);
                    }
                }
                else if (value !== 'relic-zero') {
                    applyStatCellStyles(cell, value, statKey);
                    const item = cell.dataItem.item;
                    // These items are a bit weird in that they don't really have a "big" or "small" stat
                    if (item.stats.extraMainStat && statKey === set.classJobStats.mainStat) {
                        if (item.unsyncedVersion.stats.extraMainStat === item.unsyncedVersion.statCaps.extraMainStat) {
                            cell.classList.add('primary');
                        }
                        else {
                            cell.classList.add('secondary');
                        }
                    }
                    else if (item.stats.extraSecondaryStat && statKey === set.classJobStats.secondaryStat) {
                        if (item.unsyncedVersion.stats.extraSecondaryStat === item.unsyncedVersion.statCaps.extraSecondaryStat) {
                            cell.classList.add('primary');
                        }
                        else {
                            cell.classList.add('secondary');
                        }
                    }
                }
            }
            else {
                cell.classList.add('stat-cell');
            }
        },
        titleSetter: (value, rowValue: GearSlotItem) => {
            if (value instanceof RelicCellInfo) {
                const currentEquipment: EquippedItem = set.equipment[value.slotId];
                // If not equipped, and there is a saved set of stats for that relic, display them
                // after syncing down and such
                if (!currentEquipment || currentEquipment.gearItem !== value.item) {
                    const preview = set.toEquippedItem(value.item);
                    const statDetail = set.getEquipStatDetail(preview, statKey);
                    return statCellTitle(statDetail);
                }
                return statCellTitle(set.getStatDetail(value.slotId, statKey));
            }
            else if (value !== 'relic-zero') {
                return statCellTitle(value);
            }
            else {
                return null;
            }
        },
        headerStyler: (cell, node) => {
            node.classList.add('stat-cell-header');
        },
        finisher: (value, rowValue, cell) => {
            if (value instanceof RelicCellInfo) {
                if (!value.supportedStat) {
                    cell.classList.add('stat-cell', 'stat-zero');
                }
            }
        },
    };
}

/**
 * Make a table row that shows/hides something when clicked.
 *
 * @param label The label for the row - NOT the literal text "Show/Hide", but rather a descriptive label for what is
 * shown/hidden when the row is clicked.
 * @param initiallyHidden The initial state of the row.
 * @param callback A callback that is called when the row is clicked, which is passed into the ShowHideButton. The
 * parameters are whether the row is hidden or shown (after processing the click), and the click count, allowing you to
 * add additional behavior to 2+ clicks.
 * @param extraElements Extra elements to append to the row.
 * @param preservePositionOnDoubleClick Whether to keep the row at the same viewport position after a double click.
 */
function makeShowHideRow(
    label: string,
    initiallyHidden: boolean = false,
    callback: ShowHideCallback,
    extraElements: HTMLElement[] = [],
    preservePositionOnDoubleClick: boolean = false
): {
    row: SpecialRow<CustomTable<GearSlotItem>>,
    setState: (hidden: boolean) => void,
} {

    const showHide = new ShowHideButton(initiallyHidden, callback);

    return {
        row: new SpecialRow<CustomTable<GearSlotItem>>(
            tbl => {
                const div = document.createElement('div');
                div.classList.add('special-row-holder');
                const text = document.createElement('span');
                text.textContent = label;
                div.appendChild(text);
                // div.classList.add('weapon-ilvl-bypass-setting');
                div.appendChild(showHide);
                extraElements.forEach(el => {
                    div.appendChild(el);
                });
                return div;
            }, row => {
                row.addEventListener('click', (e) => {
                    if (preservePositionOnDoubleClick && e.detail === 2) {
                        preserveScreenPosition(row, () => showHide.toggle(e.detail));
                    }
                    else {
                        showHide.toggle(e.detail);
                    }
                });
                if (row.cells.length) {
                    row.cells.item(0).classList.add('hoverable');
                }
            }),
        setState: hidden => showHide.isHidden = hidden,
    };
}

function preserveScreenPosition(element: HTMLElement, callback: () => void) {
    const top = element.getBoundingClientRect().top;
    callback();

    requestAnimationFrame(() => {
        if (!element.isConnected) {
            return;
        }

        let remainingOffset = element.getBoundingClientRect().top - top;
        for (let parent = element.parentElement; parent && Math.abs(remainingOffset) > 0.5; parent = parent.parentElement) {
            if (parent === document.body || parent === document.documentElement) {
                continue;
            }
            const overflowY = getComputedStyle(parent).overflowY;
            if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && parent.scrollHeight > parent.clientHeight) {
                parent.scrollTop += remainingOffset;
                remainingOffset = element.getBoundingClientRect().top - top;
            }
        }

        if (Math.abs(remainingOffset) > 0.5) {
            window.scrollBy(0, remainingOffset);
        }
    });
}

/**
 * Table for displaying gear options for all slots
 aa
 */
export class GearItemsTable extends CustomTable<GearSlotItem, TableSelectionModel<GearSlotItem, never, never, EquipmentSet>> {
    private readonly materiaManagers: AllSlotMateriaManager[];
    private selectionTracker: Map<keyof EquipmentSet, CustomRow<GearSlotItem> | GearSlotItem>;
    private showHideCallbacks: Map<keyof EquipmentSet, (value: boolean) => void> = new Map();
    private anyHaste: boolean = false;

    constructor(sheet: GearPlanSheet, private readonly gearSet: CharacterGearSet, itemMapping: Map<DisplayGearSlotKey, GearItem[]>, handledSlots: EquipSlotKey[], afterShowHideAll: () => void) {
        super();
        this.classList.add("gear-items-table");
        this.classList.add("gear-items-edit-table");
        this.classList.add("hoverable");
        // Include haste if it is relevant to the sheet AND there are any items with haste in this table.
        // const includeHaste: boolean = sheet.isStatRelevant('gearHaste') && handledSlots.some(slot => itemMapping.get(slot)?.some(item => item.stats.gearHaste > 0));
        this.rowTitleSetter = (rowValue: GearSlotItem) => {
            const name = rowValue.item.nameTranslation.asCurrentLang;
            let title: string;
            if (rowValue.item.acquisitionType === 'custom') {
                title = `${name} (Custom Item)`;
            }
            else {
                title = `${name} (${rowValue.item.id})`;
                const formattedAcqSrc = formatAcquisitionSource(rowValue.item.acquisitionType);
                if (formattedAcqSrc) {
                    title += `\nAcquired from: ${formattedAcqSrc}`;
                }
            }
            if (rowValue.item.isSyncedDown) {
                title += `\nSynced to ${rowValue.item.syncedDownTo}`;
            }
            return title;
        };
        const data: (TitleRow | HeaderRow | GearSlotItem)[] = [];
        const slotMateriaManagers = new Map<keyof EquipmentSet, AllSlotMateriaManager>();
        this.materiaManagers = [];
        // Track the selected item in every category so that it can be more quickly refreshed
        const selectionTracker = new Map<keyof EquipmentSet, CustomRow<GearSlotItem> | GearSlotItem>();
        this.selectionTracker = selectionTracker;
        const refreshSingleItem = (item: CustomRow<GearSlotItem> | GearSlotItem) => this.refreshRowData(item);
        const isCombat = sheet.classJobEarlyStats.type === 'Combat';
        for (const [name, slot] of Object.entries(EquipSlotInfo)) {
            if (handledSlots && !handledSlots.includes(name as EquipSlotKey)) {
                continue;
            }
            const slotId = name as keyof EquipmentSet;
            const extras = [];
            if (slotId === 'Weapon') {
                const cb = new FieldBoundCheckBox(sheet.itemDisplaySettings, 'higherRelics');
                cb.addListener(() => {
                    sheet.gearDisplaySettingsUpdateNow();
                });
                const lcb = labeledCheckbox('Display relics above max ilvl setting', cb);
                lcb.addEventListener('click', e => e.stopPropagation());
                extras.push(lcb);
            }
            // TODO: initial value needs to apply to this
            // TODO: just make the getters/setters on this class instead
            const showHideRow = makeShowHideRow(slot.name, gearSet.isSlotCollapsed(slotId), (val, count) => {
                if (count === 1) {
                    gearSet.setSlotCollapsed(slotId, val);
                    recordSheetEvent('hideSlot', sheet, {
                        hidden: val,
                    });
                    this.updateShowHide();
                }
                else if (count === 2) {
                    gearSet.setAllSlotsCollapsed(val);
                    recordSheetEvent('hideAllSlots', sheet, {
                        hidden: val,
                    });
                    afterShowHideAll();
                }
            }, extras, true);
            data.push(showHideRow.row);
            this.showHideCallbacks.set(slotId, showHideRow.setState);
            let itemsInSlot = itemMapping.get(slot.gearSlot);
            if (itemsInSlot === undefined) {
                itemsInSlot = [];
            }
            // Also display selected item
            const selection = gearSet.getItemInSlot(slotId);
            if (selection) {
                if (!itemsInSlot.includes(selection)) {
                    itemsInSlot.push(selection);
                }
            }
            if (itemsInSlot && itemsInSlot.length > 0) {
                const sortedItems = [...itemsInSlot];
                sortItemsInPlace(sortedItems);
                data.push(new HeaderRow());
                for (const gearItem of sortedItems) {
                    const item = {
                        slot: slot,
                        item: gearItem,
                        slotId: slotId,
                    };
                    data.push(item);
                    if (item.item.stats.gearHaste > 0) {
                        this.anyHaste = true;
                    }
                    if (gearSet.getItemInSlot(slotId) === gearItem) {
                        selectionTracker.set(slotId, item);
                    }
                }
            }
            else {
                data.push(new TitleRow('No items available - please check your filters'));
            }
            const matMgr = new AllSlotMateriaManager(sheet, gearSet, slotId, true, () => {
                // Update whatever was selected
                const prevSelection = selectionTracker.get(slotId);
                if (prevSelection) {
                    refreshSingleItem(prevSelection);
                }

            });
            this.materiaManagers.push(matMgr);
            slotMateriaManagers.set(slotId, matMgr);
            data.push(new SpecialRow(tbl => matMgr));
        }
        this.selectionModel = {
            clickCell(cell: CustomCell<GearSlotItem, unknown>) {

            },
            clickColumnHeader(col: CustomColumn<GearSlotItem>) {

            },
            clickRow(newSelection: CustomRow<GearSlotItem>) {
                // refreshSingleItem old and new items
                gearSet.setEquip(newSelection.dataItem.slotId, newSelection.dataItem.item, sheet.materiaAutoFillController);
                const matMgr = slotMateriaManagers.get(newSelection.dataItem.slotId);
                if (matMgr) {
                    matMgr.refreshFull();
                }
                const oldSelection = selectionTracker.get(newSelection.dataItem.slotId);
                if (oldSelection) {
                    refreshSingleItem(oldSelection);
                }
                if (newSelection) {
                    refreshSingleItem(newSelection);
                }
                selectionTracker.set(newSelection.dataItem.slotId, newSelection);
            },
            getSelection(): EquipmentSet {
                return gearSet.equipment;
            },
            isCellSelectedDirectly(cell: CustomCell<GearSlotItem, unknown>) {
                return false;
            },
            isColumnHeaderSelected(col: CustomColumn<GearSlotItem>) {
                return false;
            },
            isRowSelected(row: CustomRow<GearSlotItem>) {
                return gearSet.getItemInSlot(row.dataItem.slotId) === row.dataItem.item;
            },
            clearSelection() {
                // no-op
            },
        };
        super.columns = [
            {
                shortName: "ilvl",
                displayName: "iLvl",
                getter: item => {
                    return item.item.ilvl.toString();
                },
                fixedWidth: 32,
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => {
                    return item.item;
                },
                renderer: itemIconRenderer(),
                fixedData: true,
            }),
            col({
                shortName: "itemname",
                displayName: "Name",
                getter: item => {
                    return item.item.nameTranslation.asCurrentLang;
                },
                renderer: (name: string, rowValue: GearSlotItem) => {
                    const trashButton = quickElement('button', ['remove-item-button'], [makeTrashIcon()]);
                    trashButton.title = 'Click to un-equip item';
                    trashButton.addEventListener('click', (ev) => {
                        gearSet.setEquip(rowValue.slotId, null);
                        selectionTracker.set(rowValue.slotId, null);
                        this.refreshSelection();
                        this.refreshMateria();
                        this.refreshRowData(rowValue);
                    });

                    const hideButton = quickElement('button', ['hide-item-button'], ['Hide']);
                    const isHidden = sheet.isItemHidden(rowValue.item);
                    hideButton.replaceChildren(isHidden ? showIcon() : hideIcon());
                    hideButton.title = `Click to ${isHidden ? 'un-hide' : 'hide'} item`;
                    hideButton.addEventListener('click', () => {
                        // This will trigger a refresh on its own, so no need to force any sort of refresh
                        sheet.setItemHidden(rowValue.item, !isHidden);
                        if (sheet.itemDisplaySettings.showHidden) {
                            this.updateHiddenState();
                        }
                    });

                    const buttonsArea = el('div', {class: 'item-hover-buttons-area'}, [trashButton, hideButton]);
                    return quickElement('div', ['item-name-holder-editable'], [quickElement('span', [], [shortenItemName(name)]), buttonsArea]);
                },
                colStyler: (value, colElement, internalElement, rowValue) => {
                },
            }),
            col({
                shortName: 'haste',
                displayName: 'Hst',
                getter: item => {
                    return item.item.stats.gearHaste;
                },
                initialWidth: 30,
                renderer: (haste: number) => {
                    return el('span', {}, [haste !== 0 ? haste.toString() : '']);
                },
                condition: () => {
                    return this.anyHaste;
                },
            }),
            col({
                shortName: "mats",
                displayName: "Mat",
                getter: item => {
                    return item.item;
                },
                initialWidth: 30,
                renderer: (value: GearItem) => {
                    const span = document.createElement('span');
                    if (value.isSyncedDown) {
                        span.textContent = value.unsyncedVersion.materiaSlots.length.toString();
                        span.style.textDecoration = "line-through";
                        span.style.opacity = "50%";
                    }
                    else {
                        span.textContent = value.materiaSlots.length.toString();
                    }
                    return span;
                },
                titleSetter: (value, rowValue, cell) => {
                    if (value.isSyncedDown) {
                        return "Melds unavailable due to ilvl sync";
                    }
                    else {
                        const lgCount = value.materiaSlots.filter(slot => slot.allowsHighGrade).length;
                        const smCount = value.materiaSlots.filter(slot => !slot.allowsHighGrade).length;
                        return `${lgCount} full + ${smCount} restricted`;
                    }
                },
            }),
            col({
                shortName: "wd",
                displayName: "WD",
                getter: item => {
                    // return Math.max(item.item.stats.wdMag, item.item.stats.wdPhys);
                    return Math.max(item.item.stats.wdMag, item.item.stats.wdPhys);
                },
                renderer: value => {
                    if (value) {
                        return document.createTextNode(String(value));
                    }
                    else {
                        return document.createTextNode("");
                    }
                },
                initialWidth: 33,
                condition: () => isCombat && (handledSlots === undefined || handledSlots.includes('Weapon')),
                titleSetter: (_, rowValue: GearSlotItem) => {
                    const statDetail = gearSet.getEquipStatDetail(gearSet.toEquippedItem(rowValue.item), rowValue.item.stats.wdPhys > rowValue.item.stats.wdMag ? 'wdPhys' : 'wdMag');
                    return statCellTitle(statDetail);
                },
            }),
            itemTableStatColumn(sheet, gearSet, 'vitality'),
            itemTableStatColumn(sheet, gearSet, 'strength'),
            itemTableStatColumn(sheet, gearSet, 'dexterity'),
            itemTableStatColumn(sheet, gearSet, 'intelligence'),
            itemTableStatColumn(sheet, gearSet, 'mind'),
            itemTableStatColumn(sheet, gearSet, 'crit', true),
            itemTableStatColumn(sheet, gearSet, 'dhit', true),
            itemTableStatColumn(sheet, gearSet, 'determination', true),
            itemTableStatColumn(sheet, gearSet, 'spellspeed', true),
            itemTableStatColumn(sheet, gearSet, 'skillspeed', true),
            itemTableStatColumn(sheet, gearSet, 'piety', true),
            itemTableStatColumn(sheet, gearSet, 'tenacity', true),
            itemTableStatColumn(sheet, gearSet, 'gp', false),
            itemTableStatColumn(sheet, gearSet, 'gathering', false),
            itemTableStatColumn(sheet, gearSet, 'perception', false),
            itemTableStatColumn(sheet, gearSet, 'cp', false),
            itemTableStatColumn(sheet, gearSet, 'craftsmanship', false),
            itemTableStatColumn(sheet, gearSet, 'control', false),
        ];
        this.data = data;
        this.updateShowHide();
        this.updateHiddenState();
    }

    refreshMateria() {
        this.materiaManagers.forEach(mgr => {
            mgr.refresh();
        });
        for (const equipSlot of EquipSlots) {
            const selection = this.selectionTracker.get(equipSlot);
            if (selection) {
                this.refreshRowData(selection);
            }
        }
        // setTimeout(() => mgr.updateColors());
        this.materiaManagers.forEach(mgr => {
            mgr.updateDisplay();
        });
    }

    recheckHiddenSlots() {
        this.showHideCallbacks.forEach((fn, slot) => {
            fn(this.gearSet.isSlotCollapsed(slot));
        });
    }

    private updateShowHide() {
        this.dataRowMap.forEach((row, value) => {
            if (this.gearSet.isSlotCollapsed(value.slotId) && !this.selectionModel.isRowSelected(row)) {
                row.style.display = 'none';
            }
            else {
                row.style.display = '';
            }
        });
    }

    private updateHiddenState() {
        this.dataRowMap.forEach((row, value) => {
            row.classList.toggle('hidden-item', this.gearSet.sheet.isItemHidden(value.item));
        });
    }
}

class GearViewHeaderSpec extends HeaderRow {
    constructor(readonly item: GearItem, readonly slot: EquipSlot, readonly alts: ReturnType<(thisItem: GearItem) => GearItem[]>, readonly sheet: GearPlanSheet) {
        super();
    }
}

class GearViewHeaderRow extends CustomTableHeaderRow<GearSlotItem> {
    private readonly _spec: GearViewHeaderSpec;

    constructor(table: CustomTable<GearSlotItem, TableSelectionModel<unknown>>, spec: GearViewHeaderSpec) {
        // const adjustedColumns = table.columns.map(col => {
        //     return col;
        // });
        super(table);
        this._spec = spec;
        const firstCell = this._cells[0];
        const headerSpec = spec;
        const headingTextSlot = quickElement('span', ['wide-only'], [`${headerSpec.slot.name}: `]);
        let headingTextItem: string;
        const slotItem = headerSpec.item;
        const acqSource = formatAcquisitionSource(slotItem.acquisitionType);
        if (acqSource) {
            headingTextItem = `i${slotItem.ilvl} ${acqSource}`;
        }
        else {
            headingTextItem = `i${slotItem.ilvl} `;
        }
        const alts = headerSpec.alts;
        const out = quickElement('div', ['gear-items-view-item-header'], [headingTextSlot, headingTextItem]);
        if (alts.length > 0) {
            const narrowSpan = makeSpan(`${alts.length} alts`, ['narrow-only']);
            const wideSpan = makeSpan(`+${alts.length} alt items`, ['wide-only']);
            const altButton = makeActionButton([narrowSpan, wideSpan], () => {
                const modal = new AltItemsModal(slotItem, alts, spec.sheet);
                modal.attachAndShowExclusively();
            });
            altButton.classList.add('gear-items-view-alts-button');
            out.appendChild(altButton);
        }
        firstCell.replaceChildren(out);
        firstCell.colSpan = 2;
        const secondCell = this._cells[1];
        secondCell.style.display = 'none';
    }

    headerSpec(): GearViewHeaderSpec {
        return this._spec;
    }

}


/**
 * Table for displaying only equipped items, read-only
 */
export class GearItemsViewTable extends CustomTable<GearSlotItem> {

    protected makeHeaderRow(headerSpec: HeaderRow): CustomTableHeaderRow<GearSlotItem> {
        if (headerSpec instanceof GearViewHeaderSpec) {
            return new GearViewHeaderRow(this, headerSpec);
        }
        else {
            return super.makeHeaderRow(headerSpec);
        }
    }

    constructor(sheet: GearPlanSheet, gearSet: CharacterGearSet, itemMapping: Map<EquipSlotKey, GearItem>, handledSlots?: EquipSlotKey[]) {
        super();
        this.classList.add("gear-items-table");
        this.classList.add("gear-items-view-table");
        const data: (TitleRow | HeaderRow | GearSlotItem)[] = [];
        const relevantStats = new Set<RawStatKey>();
        // Track the selected item in every category so that it can be more quickly refreshed
        for (const [name, slot] of Object.entries(EquipSlotInfo)) {
            if (handledSlots && !handledSlots.includes(name as EquipSlotKey)) {
                continue;
            }
            const slotId = name as keyof EquipmentSet;
            const equippedItem = itemMapping.get(slot.slot);
            if (equippedItem) {
                const item = {
                    slot: slot,
                    item: equippedItem,
                    slotId: slotId,
                    // alts: sheet.getAltItemsFor(equippedItem)
                };
                const currentEquipment = gearSet.equipment[slotId];
                const altBase = currentEquipment?.gearItem === equippedItem
                    ? currentEquipment
                    : gearSet.toEquippedItem(equippedItem);
                const alts: ReturnType<typeof gearSet.getAltItemsFor> = gearSet.getAltItemsFor(altBase);
                data.push(new GearViewHeaderSpec(equippedItem, slot, alts, sheet));
                data.push(item);
                if (!equippedItem.isCustomRelic) {
                    const matMgr = new AllSlotMateriaManager(sheet, gearSet, slotId, false);
                    data.push(new SpecialRow(tbl => matMgr));
                }
                if (equippedItem.stats) {
                    for (const [stat, value] of Object.entries(equippedItem.stats)) {
                        if (value) {
                            relevantStats.add(stat as RawStatKey);
                        }
                    }
                }
            }
        }

        const outer = this;

        function w(spec: CustomColumnSpec<GearSlotItem, ItemSingleStatDetail | RelicCellInfo | "relic-zero", unknown>): CustomColumnSpec<GearSlotItem, ItemSingleStatDetail | RelicCellInfo | "relic-zero", unknown> {
            // If stat is irrelevant to this item, hide on narrow display
            return {
                ...spec,
                // headerStyler: (value, colHeader, headerRow) => {
                //     spec.headerStyler?.(value, colHeader, headerRow);
                //     colHeader.classList.add('embed-wide-only');
                // },
                finisher: (value, rowValue, cell) => {
                    spec.finisher?.(value, rowValue, cell);
                    setTimeout(() => {

                        // If all items lack a particular stat, then hide the column on narrow displays
                        // TODO: this causes a flash before the columns are hidden
                        if (cell.classList.contains('stat-zero')) {
                            const all = outer.querySelectorAll(`td[col-id="${spec.shortName}"]`);
                            const allZero = Array.from(all).every(el => el.classList.contains('stat-zero'));
                            const headers = outer.querySelectorAll(`th[col-id="${spec.shortName}"]`);
                            const className = 'col-zero-stat';
                            all.forEach(el => el.classList.toggle(className, allZero));
                            headers.forEach(el => el.classList.toggle(className, allZero));
                        }
                    });
                },
            };
        }

        const statCols: ReturnType<typeof w>[] = [];

        switch (gearSet.classJobStats.type) {
            case 'Combat': {
                statCols.push(
                    w(itemTableStatColumn(sheet, gearSet, 'crit', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'dhit', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'determination', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'spellspeed', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'skillspeed', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'piety', true)),
                    w(itemTableStatColumn(sheet, gearSet, 'tenacity', true))
                );
                break;
            }
            case "DoL": {
                statCols.push(
                    w(itemTableStatColumn(sheet, gearSet, 'gp', false)),
                    w(itemTableStatColumn(sheet, gearSet, 'gathering', false)),
                    w(itemTableStatColumn(sheet, gearSet, 'perception', false))
                );
                break;
            }
            case "DoH": {
                statCols.push(
                    w(itemTableStatColumn(sheet, gearSet, 'cp', false)),
                    w(itemTableStatColumn(sheet, gearSet, 'craftsmanship', false)),
                    w(itemTableStatColumn(sheet, gearSet, 'control', false))
                );
                break;
            }
        }

        super.columns = [
            col({
                shortName: "icon",
                displayName: "",
                getter: item => {
                    return item.item;
                },
                renderer: itemIconRenderer(),
                fixedData: true,
            }),
            col({
                shortName: "itemname",
                displayName: "Name",
                getter: item => {
                    return item.item.nameTranslation.asCurrentLang;
                },
                renderer: (itemName, item) => {
                    return quickElement('div', ['item-name-holder'], [quickElement('span', ['item-name'], [shortenItemName(itemName)])]);
                },
                // initialWidth: 300,
            }),
            ...statCols,
            // {
            //     shortName: "wd",
            //     displayName: "WD",
            //     getter: item => {
            //         // return Math.max(item.item.stats.wdMag, item.item.stats.wdPhys);
            //         return Math.max(item.item.stats.wdMag, item.item.stats.wdPhys);
            //     },
            //     renderer: value => {
            //         if (value) {
            //             return document.createTextNode(value);
            //         }
            //         else {
            //             return document.createTextNode("");
            //         }
            //     },
            //     initialWidth: 30,
            //     condition: () => handledSlots === undefined || handledSlots.includes('Weapon'),
            // },
            // itemTableStatColumn(sheet, gearSet, 'vitality'),
            // itemTableStatColumn(sheet, gearSet, 'strength'),
            // itemTableStatColumn(sheet, gearSet, 'dexterity'),
            // itemTableStatColumn(sheet, gearSet, 'intelligence'),
            // itemTableStatColumn(sheet, gearSet, 'mind'),
        ];
        this.data = data;
    }

}

export class AltItemsModal extends BaseModal {
    constructor(baseItem: GearItem, altItems: GearItem[], sheet: GearPlanSheet) {
        super();
        this.headerText = 'Alternative Items';

        let text: HTMLParagraphElement;
        if (sheet.ilvlSync) {
            text = p`These items are ${bold`equivalent to`} ${baseItem.nameTranslation.asCurrentLang} when synced to i${sheet.ilvlSync}:`;
        }
        else {
            text = p`These items are ${bold`equivalent to or better than`} ${baseItem.nameTranslation.asCurrentLang}:`;
        }
        this.contentArea.appendChild(el('div', {class: 'alt-items-text-holder'}, [text]));

        const table: CustomTable<GearItem> = new CustomTable<GearItem>();
        table.columns = [
            {
                shortName: "ilvl",
                displayName: "iLv",
                getter: item => {
                    return item.ilvl.toString();
                },
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => {
                    return item;
                },
                renderer: itemIconRenderer(),
            }),
            {
                shortName: "itemname",
                displayName: "Name",
                getter: item => {
                    return item.nameTranslation.asCurrentLang;
                },
            },
            col({
                shortName: 'acqsrc',
                displayName: 'Source',
                getter: item => item.acquisitionType,
                renderer: value => {
                    return document.createTextNode(value ? (formatAcquisitionSource(value) ?? 'Unknown') : 'Unknown');
                },
            }),
        ];
        sortItemsInPlace(altItems);
        // Now that this respects ilvl sort order, including the reverse order setting, it is awkward to include the
        // base item as if it were any other item. Instead, there are two options - either show it at the top with
        // a separator between the base item and the other items, or omit it entirely.
        // Possible UI option - show a separator row.
        // table.data = [new HeaderRow(), baseItem, new SpecialRow(() => document.createTextNode(' ')), ...altItems];
        // Other UI option - don't show the base item at all.
        table.data = [new HeaderRow(), ...altItems];
        this.contentArea.appendChild(table);

        const disclaimer = p`Please note that this is not an exhaustive list. Other items, such as custom relics, may also be equivalent or better.`;
        this.contentArea.appendChild(disclaimer);

        this.addCloseButton();
    }
}

export class AltFoodsModal extends BaseModal {
    constructor(baseItem: FoodItem, altItems: FoodItem[], sheet: GearPlanSheet) {
        super();
        this.headerText = 'Alternative Items';

        let text: HTMLParagraphElement;
        if (sheet.ilvlSync) {
            text = p`These food items are ${bold`equivalent to`} ${baseItem.nameTranslation.asCurrentLang} when synced to i${sheet.ilvlSync}:`;
        }
        else {
            text = p`These food items are ${bold`equivalent to or better than`} ${baseItem.nameTranslation.asCurrentLang}:`;
        }
        this.contentArea.appendChild(el('div', {class: 'alt-items-text-holder'}, [text]));

        const table: CustomTable<FoodItem> = new CustomTable<FoodItem>();
        table.columns = [
            {
                shortName: "ilvl",
                displayName: "iLv",
                getter: item => {
                    return item.ilvl.toString();
                },
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => {
                    return item;
                },
                renderer: itemIconRenderer(),
            }),
            {
                shortName: "itemname",
                displayName: "Name",
                getter: item => {
                    return item.nameTranslation.asCurrentLang;
                },
            },
        ];
        sortItemsInPlace(altItems);
        // Now that this respects ilvl sort order, including the reverse order setting, it is awkward to include the
        // base item as if it were any other item. Instead, there are two options - either show it at the top with
        // a separator between the base item and the other items, or omit it entirely.
        // Possible UI option - show a separator row.
        // table.data = [new HeaderRow(), baseItem, new SpecialRow(() => document.createTextNode(' ')), ...altItems];
        // Other UI option - don't show the base item at all.
        table.data = [new HeaderRow(), ...altItems];
        this.contentArea.appendChild(table);

        this.addCloseButton();
    }
}

export class AltMedicinesModal extends BaseModal {
    constructor(baseItem: MedicineItem, altItems: MedicineItem[]) {
        super();
        this.headerText = 'Alternative Items';

        const text = p`These medicine items are ${bold`equivalent to or better than`} ${baseItem.nameTranslation.asCurrentLang} for this gear set:`;
        this.contentArea.appendChild(el('div', {class: 'alt-items-text-holder'}, [text]));

        const table: CustomTable<MedicineItem> = new CustomTable<MedicineItem>();
        table.columns = [
            {
                shortName: "ilvl",
                displayName: "iLv",
                getter: item => item.ilvl.toString(),
            },
            col({
                shortName: "icon",
                displayName: "",
                getter: item => item,
                renderer: itemIconRenderer(),
            }),
            {
                shortName: "itemname",
                displayName: "Name",
                getter: item => item.nameTranslation.asCurrentLang,
            },
        ];
        sortItemsInPlace(altItems);
        table.data = [new HeaderRow(), ...altItems];
        this.contentArea.appendChild(table);

        this.addCloseButton();
    }
}

/**
 * Component for an ilvl range picker. Binds to an object with a minimum and maximum field, but defers updates to
 * the underlying object until input validation passes.
 *
 * Future TODO: make "minimum too low" a warning so that if someone wants to be lazy they can just put "0" or "1" in the field
 * to effectively mean "show as low as possible".
 */
export class ILvlRangePicker<ObjType extends {}> extends HTMLElement {
    private readonly validityListener: (min: number, max: number) => boolean;
    private readonly _listeners: ((min: number, max: number) => void)[] = [];
    private isInputValid: boolean = true;
    private readonly tempValues: {
        min: number,
        max: number,
    };

    /**
     * Construct an ilvl picker.
     *
     * @param obj The object to bind to.
     * @param minField The field representing the minimum ilvl.
     * @param maxField The field representing the maximum ilvl.
     * @param label The label for this field. undefined results in no label being created.
     * @param minIlvl The absolute minimum ilvl to allow. Lower inputs are not allowed.
     */
    constructor(obj: ObjType, minField: { [K in keyof ObjType]: ObjType[K] extends number ? K : never }[keyof ObjType], maxField: { [K in keyof ObjType]: ObjType[K] extends number ? K : never }[keyof ObjType], label: string | undefined, minIlvl: number) {
        super();
        this.classList.add('ilvl-range-picker');

        if (label) {
            const labelElement = document.createElement('span');
            labelElement.textContent = label;
            this.appendChild(labelElement);
        }

        this.tempValues = {
            min: obj[minField] as number,
            max: obj[maxField] as number,
        };

        const lowerBoundControl = new FieldBoundIntField(this.tempValues, 'min');
        const upperBoundControl = new FieldBoundIntField(this.tempValues, 'max');
        lowerBoundControl.title = `Minimum value must be between ${minIlvl} and the chosen maximum value`;
        upperBoundControl.title = `Maximum value must be between the chosen minimum value and ${MAX_ILVL}`;
        this.validityListener = function (min: number, max: number): boolean {
            const invalid = min > max;
            lowerBoundControl.classList.toggle("invalid-numeric-input", invalid);
            upperBoundControl.classList.toggle("invalid-numeric-input", invalid);
            if (min < minIlvl) {
                lowerBoundControl.classList.add('invalid-numeric-input');
                lowerBoundControl.title = `Must be at least ${minIlvl}`;
                return false;
            }
            return !invalid;
        };
        this.addListener((min, max) => {
            // @ts-expect-error don't have concrete type
            obj[minField] = this.tempValues.min;
            // @ts-expect-error don't have concrete type
            obj[maxField] = this.tempValues.max;
        });

        lowerBoundControl.addListener(() => this.runListeners());
        upperBoundControl.addListener(() => this.runListeners());
        const hyphen = document.createElement('span');
        hyphen.textContent = '-';
        this.appendChild(lowerBoundControl);
        this.appendChild(hyphen);
        this.appendChild(upperBoundControl);
        this.runListeners();
    }

    addListener(listener: (min: number, max: number) => void) {
        this._listeners.push(listener);
    }

    private runListeners() {
        const minField = this.tempValues.min;
        const maxField = this.tempValues.max;
        this.isInputValid = this.validityListener(minField, maxField);
        if (!this.isInputValid) {
            return;
        }
        for (const listener of this._listeners) {
            listener(minField, maxField);
        }
    }
}

export function itemIconRenderer<RowType>(): CellRenderer<RowType, XivItem> {
    return item => {
        const hr = item.iconUrl.toString();
        // TODO: move server side
        const lr = hr.replaceAll("_hr1", "");
        const image = el('img', {
            attributes: {
                'intrinsicsize': '40x40',
            },
            props: {
                src: lr,
                srcset: `${lr} 1.3x, ${hr} 2x`,
            },
            class: 'item-icon',
        });
        if ('rarity' in item) {
            const rarity = item.rarity as number;
            switch (rarity) {
                case 1:
                    image.classList.add('item-rarity-normal');
                    break;
                case 2:
                    image.classList.add('item-rarity-green');
                    break;
                case 3:
                    image.classList.add('item-rarity-blue');
                    break;
                case 4:
                    image.classList.add('item-rarity-relic');
                    break;
            }
        }
        else {
            image.classList.add('item-rarity-unknown');
        }
        if (item.quality === 'hq') {
            image.classList.add('item-quality-hq');
        }
        else if (item.quality === 'nq') {
            image.classList.add('item-quality-nq');
        }
        image.addEventListener('load', () => {
            image.classList.add('loaded');
        });
        const wrapper = el('div', {class: 'item-icon-wrapper'}, [image]);
        return wrapper;
    };
}

customElements.define("gear-items-table", GearItemsTable, {extends: "table"});
customElements.define("gear-items-view-table", GearItemsViewTable, {extends: "table"});
customElements.define('gear-view-header-row', GearViewHeaderRow, {extends: 'tr'});
customElements.define("food-items-table", FoodItemsTable, {extends: "table"});
customElements.define("food-items-view-table", FoodItemViewTable, {extends: "table"});
customElements.define("medicine-items-table", MedicineItemsTable, {extends: "table"});
customElements.define("medicine-items-view-table", MedicineItemViewTable, {extends: "table"});
customElements.define('food-view-header-row', FoodViewHeaderRow, {extends: 'tr'});
customElements.define('medicine-view-header-row', MedicineViewHeaderRow, {extends: 'tr'});
customElements.define("ilvl-range-picker", ILvlRangePicker);
customElements.define("food-stat-bonus", FoodStatBonusDisplay);
customElements.define("alt-items-modal", AltItemsModal);
customElements.define("alt-foods-modal", AltFoodsModal);
customElements.define("alt-medicines-modal", AltMedicinesModal);
