import {
    ALL_COMBAT_SUB_STATS,
    ALL_SUB_STATS,
    bluWdfromInt,
    COMBAT_FAKE_MAIN_STATS,
    COMBAT_MAIN_STATS,
    COMBAT_SPECIAL_SUB_STATS,
    DEFAULT_MATERIA_ACCEPTABLE_OVERCAP_LOSS,
    EMPTY_STATS,
    getLevelStats,
    getRaceStats,
    JobName,
    MateriaSubstat,
    NORMAL_GCD,
    RaceName
} from "@xivgear/xivmath/xivconstants";
import {
    cloneEquipmentSet,
    CollapsibleSlot,
    ComputedSetStats,
    EquipmentSet,
    EquippedItem,
    EquipSlotInfo,
    EquipSlotKey,
    EquipSlots,
    FoodItem,
    GearItem,
    GearSetIssue,
    GearSetResult,
    JobData,
    Materia,
    MateriaAutoFillController,
    MateriaAutoFillPrio,
    MateriaMemoryExport,
    MedicineItem,
    MeldableMateriaSlot,
    NO_SYNC_STATS,
    RawStatKey,
    RawStats,
    RelicStatMemoryExport,
    RelicStats,
    SetDisplaySettingsExport,
    SlotMateriaMemoryExport
} from "@xivgear/xivmath/geartypes";

import {Inactivitytimer} from "@xivgear/util/inactivitytimer";
import {addStats, finalizeStats, finalizeStatsInt, getBaseMainStat} from "@xivgear/xivmath/xivstats";
import {GearPlanSheet} from "./sheet";
import {isMateriaAllowed} from "./materia/materia_utils";

const ALL_ITEM_BONUS_STATS = [...COMBAT_MAIN_STATS, ...ALL_SUB_STATS];

export function nonEmptyRelicStats(stats: RelicStats | undefined): boolean {
    return (stats && !Object.values(stats).every(val => !val)) ?? false;
}

/**
 * Check whether the candidate relic can allocate stats that match or exceed the base item's stats.
 * The gear item's stats are its fixed stats; the relic allocation is added to them separately.
 */
function customRelicCouldMatchStats(
    candidateItem: GearItem,
    baseStats: RawStats,
    isStatRelevant: (stat: RawStatKey) => boolean
): boolean {
    const relicModel = candidateItem.relicStatModel;
    if (!relicModel) {
        return false;
    }

    // Relic allocations only apply to relevant combat substats that this model allows.
    const combatSubstats = new Set<RawStatKey>(ALL_COMBAT_SUB_STATS);
    const relevantStats = new Set<RawStatKey>(ALL_COMBAT_SUB_STATS.filter(stat => isStatRelevant(stat)));
    const allocatableStats = ALL_COMBAT_SUB_STATS.filter(stat =>
        relevantStats.has(stat) && !relicModel.excludedStats.includes(stat)
    );
    const candidateStats = candidateItem.stats;
    const equippedCandidate = new EquippedItem(candidateItem);
    const allocationMeetsBaseStats = (relicStats: RelicStats): boolean => {
        // Check resulting stats first, before asking the model to validate the allocation.
        // Irrelevant combat substats do not affect whether the relic is an alternative.
        for (const [statKey, baseValue] of Object.entries(baseStats)) {
            const stat = statKey as RawStatKey;
            if (combatSubstats.has(stat) && !relevantStats.has(stat)) {
                continue;
            }
            const relicValue = relicStats[stat as keyof RelicStats] ?? 0;
            // Candidate base stats are zero in all currently-known cases, but consider this just in case for future-proofing.
            const candidateValue = candidateStats[stat] + relicValue;
            if (stat === 'skillspeed' || stat === 'spellspeed' || stat === 'gearHaste') {
                if (candidateValue !== baseValue) {
                    return false;
                }
            }
            else if (candidateValue < baseValue) {
                return false;
            }
        }

        // Reuse the model's validation for stat caps, excluded stats, and allocation limits.
        equippedCandidate.relicStats = relicStats;
        return relicModel.validate(equippedCandidate).length === 0;
    };

    switch (relicModel.type) {
        case "ewrelic": {
            // Try to fit stats into the "small" substats first. We can upgrade it later.
            const allocation: RelicStats = {};
            const statsNeedingSmall: (typeof ALL_COMBAT_SUB_STATS[number])[] = [];
            let largeCount = 0;
            for (const stat of allocatableStats) {
                const required = (baseStats[stat] ?? 0) - (candidateStats[stat] ?? 0);
                if (required <= 0) {
                    continue;
                }

                if (required <= relicModel.smallValue) {
                    allocation[stat] = relicModel.smallValue;
                    statsNeedingSmall.push(stat);
                }
                else if (required <= relicModel.largeValue) {
                    allocation[stat] = relicModel.largeValue;
                    largeCount++;
                }
                else {
                    // This stat needs more than a large relic allocation can provide.
                    return false;
                }
            }

            // If we require too many larges, we can't make it work
            if (largeCount > relicModel.numLarge) {
                return false;
            }

            // Any large slots left after required large stats can cover stats that otherwise need small allocations.
            const smallStatsToUpgrade = Math.max(0, statsNeedingSmall.length - relicModel.numSmall);
            if (smallStatsToUpgrade > relicModel.numLarge - largeCount) {
                return false;
            }
            // Only promote stats that can use a large value without breaking exact speed or the model's stat caps.
            const statsUpgradeableToLarge = statsNeedingSmall.filter(stat => {
                if (stat === 'skillspeed' || stat === 'spellspeed') {
                    return false;
                }
                const statCap = candidateItem.unsyncedVersion.statCaps[stat];
                return !statCap || relicModel.largeValue <= statCap;
            });
            if (smallStatsToUpgrade > statsUpgradeableToLarge.length) {
                // There are not enough eligible small stats to fill the remaining large slots.
                return false;
            }
            for (const stat of statsUpgradeableToLarge.slice(0, smallStatsToUpgrade)) {
                allocation[stat] = relicModel.largeValue;
            }
            return allocationMeetsBaseStats(allocation);
        }
        case "customrelic": {
            // The smallest increase that reaches the base stats uses the least of the relic's total budget.
            const allocation: RelicStats = {};
            for (const stat of allocatableStats) {
                // Base stats are generally zero for all relevant stats on a relic item, but account for fixed stats.
                const required = (baseStats[stat] ?? 0) - (candidateStats[stat] ?? 0);
                if (required > 0) {
                    allocation[stat] = required;
                }
            }
            return allocationMeetsBaseStats(allocation);
        }
        case "unknown":
            console.warn(`Unknown relic type, cannot determine if stats could match (item ${candidateItem.id}:${candidateItem.name})`);
            return false;
    }

}

export class RelicStatMemory {
    private readonly memory: Map<number, RelicStats> = new Map();

    get(item: GearItem): RelicStats | undefined {
        const stats = this.memory.get(item.id);
        if (nonEmptyRelicStats(stats)) {
            return stats;
        }
        else {
            return undefined;
        }
    }

    set(item: GearItem, stats: RelicStats) {
        if (nonEmptyRelicStats(stats)) {
            this.memory.set(item.id, stats);
        }
    }

    export(): RelicStatMemoryExport {
        return Object.fromEntries(this.memory);
    }

    import(relicStatMemory: RelicStatMemoryExport) {
        Object.entries(relicStatMemory).every(([rawKey, stats]) => this.memory.set(parseInt(rawKey), stats));
    }
}

type SingleMateriaMemory = {
    id: number,
    locked: boolean,
}

export class MateriaMemory {
    // Map from equipment slot to item ID to list of materia IDs.
    // The extra layer is needed here because you might have the same (non-unique) ring equipped in both slots.
    private readonly memory: Map<EquipSlotKey, Map<number, SingleMateriaMemory[]>> = new Map();

    /**
     * Get the remembered materia for an item
     *
     * If there is no mapping, returns an empty list
     *
     * @param equipSlot The equipment slot (needed to differentiate left/right ring)
     * @param item The item in question
     */
    get(equipSlot: EquipSlotKey, item: GearItem): SingleMateriaMemory[] {
        const bySlot = this.memory.get(equipSlot);
        if (!bySlot) {
            return [];
        }
        const byItem = bySlot.get(item.id);
        return byItem ?? [];
    }

    /**
     * Provide a new list of materia by providing an equipped item
     *
     * @param equipSlot The slot
     * @param item The item which is about to be unequipped from that slot.
     */
    set(equipSlot: EquipSlotKey, item: EquippedItem) {
        let bySlot: Map<number, SingleMateriaMemory[]>;
        if (this.memory.has(equipSlot)) {
            bySlot = this.memory.get(equipSlot)!;
        }
        else {
            bySlot = new Map();
            this.memory.set(equipSlot, bySlot);
        }
        bySlot.set(item.gearItem.id, item.melds.map(meld => {
            return {
                id: meld.equippedMateria?.id ?? -1,
                locked: meld.locked,
            };
        }));
    }

    export(): MateriaMemoryExport {
        const out: MateriaMemoryExport = {};
        this.memory.forEach((slotValue, slotKey) => {
            const items: SlotMateriaMemoryExport[] = [];
            slotValue.forEach((memories, itemId) => {
                // TODO: this does not remember locked/unlocked status
                items.push([itemId, memories.map(m => m.id), memories.map(m => m.locked)]);
            });
            out[slotKey] = items;
        });
        return out;
    }

    import(memory: MateriaMemoryExport) {
        Object.entries(memory).forEach(([slotKey, itemMemory]) => {
            const slotMap: Map<number, SingleMateriaMemory[]> = new Map();
            for (const itemMemoryElement of itemMemory) {
                const locked: boolean[] | undefined = itemMemoryElement[2];
                slotMap.set(itemMemoryElement[0], itemMemoryElement[1].map((id, index) => {
                    return {
                        id: id,
                        locked: locked ? (locked[index] ?? false) : false,
                    };
                }));
            }
            this.memory.set(slotKey as EquipSlotKey, slotMap);
        });
    }
}


export class SetDisplaySettings {
    private readonly hiddenSlots: Map<CollapsibleSlot, boolean> = new Map();

    isSlotHidden(slot: CollapsibleSlot): boolean {
        const hidden = this.hiddenSlots.get(slot);
        return hidden === true;
    }

    setSlotHidden(slot: CollapsibleSlot, hidden: boolean) {
        this.hiddenSlots.set(slot, hidden);
    }

    setAllHidden(hidden: boolean) {
        console.log("setAllHidden: " + hidden);
        EquipSlots.forEach(slot => this.setSlotHidden(slot, hidden));
    }

    // these import/export methods are not needed - are they used anywhere?
    export(): SetDisplaySettingsExport {
        const hiddenSlots: CollapsibleSlot[] = [];
        this.hiddenSlots.forEach((value, key) => {
            if (value) {
                hiddenSlots.push(key);
            }
        });
        return {
            hiddenSlots: hiddenSlots,
        };
    }

    import(imported: SetDisplaySettingsExport) {
        imported.hiddenSlots.forEach(slot => this.hiddenSlots.set(slot, true));
    }
}

/**
 * @deprecated Use {@link CharacterGearSet#getEquipStatDetail} instead, which properly handles things like extra
 * main or secondary stats.
 * @param item
 * @param stat
 */
export function previewItemStatDetail(item: GearItem, stat: RawStatKey): ItemSingleStatDetail {
    const cap = item.statCaps[stat]!;
    if (item.isSyncedDown) {
        const unsynced = item.unsyncedVersion.stats[stat];
        const synced = item.stats[stat];
        // TODO: I don't really like that 'unsynced' and 'cap' are used kind of interchangeably
        // here, even though they *should* be the same at this point.
        if (synced < unsynced) {
            return {
                effectiveAmount: synced,
                fullAmount: unsynced,
                overcapAmount: unsynced - synced,
                cap: cap,
                mode: "synced-down",
            };
        }
        else {
            return {
                mode: 'unmelded',
                effectiveAmount: synced,
                fullAmount: synced,
                cap: cap,
                overcapAmount: 0,
            };
        }
    }
    else {
        // If there is later an ability to make melds sticky, this would be a good place to implement 'previewing' it.
        const statAmount = item.stats[stat];
        return {
            mode: 'unmelded',
            effectiveAmount: statAmount,
            fullAmount: statAmount,
            overcapAmount: 0,
            cap: cap,
        };
    }
}

// GearSetCheckpoint is the actual data
type GearSetCheckpoint = {
    equipment: EquipmentSet;
    food: FoodItem | undefined;
    medicine: MedicineItem | undefined;
    specialistBonusEnabled: boolean;
    jobOverride: JobName | null;
    name: string;
    description: string | undefined;
}
// GearSetCheckpointNode establishes a doubly-linked list of checkpoints.
// This allows us to easily remove the 'redo' tree if you undo and then make a change.
type GearSetCheckpointNode = {
    value: GearSetCheckpoint;
    prev: GearSetCheckpointNode | null;
    next: GearSetCheckpointNode | null;
}

/**
 * Class representing equipped gear, food, and other overrides.
 */
export class CharacterGearSet {
    private _name: string;
    private _description: string | undefined = undefined;
    equipment: EquipmentSet;
    listeners: (() => void)[] = [];
    private _dirtyComp: boolean = true;
    private _lastResult!: GearSetResult;
    private _jobOverride: JobName | null = null;
    private _raceOverride: RaceName | null = null;
    private _food: FoodItem | undefined;
    private _medicine: MedicineItem | undefined;
    private _specialistBonusEnabled: boolean = false;
    private readonly _sheet: GearPlanSheet;
    private readonly refresher = new Inactivitytimer(0, () => {
        this._notifyListeners();
    });
    readonly relicStatMemory: RelicStatMemory = new RelicStatMemory();
    readonly materiaMemory: MateriaMemory = new MateriaMemory();
    readonly displaySettings: SetDisplaySettings = new SetDisplaySettings();
    currentCheckpoint: GearSetCheckpointNode | undefined = undefined;
    checkpointEnabled: boolean = false;
    private _reverting: boolean = false;
    private _undoHook: () => void = () => null;
    isSeparator: boolean = false;
    private _materiaGradeCache: Map<number, number> = new Map();

    constructor(sheet: GearPlanSheet) {
        this._sheet = sheet;
        this._name = "";
        this.equipment = new EquipmentSet();
        if (sheet.isMultiJob) {
            // This acts as a default. For a variety of reasons, such as changing the main class of a sheet, we want
            // this to be set to the current job upon sheet creation/import.
            this.earlySetJobOverride(sheet.classJobName);
        }
    }


    /**
     * The name of the set
     */
    get name() {
        return this._name;
    }

    set name(name) {
        this._name = name;
        this.notifyListeners();
    }

    /**
     * Optional description for the set. May be undefined if not specified.
     */
    get description(): string | undefined {
        return this._description;
    }

    set description(desc: string | undefined) {
        this._description = desc;
        this.notifyListeners();
    }

    /**
     * The food item currently equipped, else undefined if no food is equipped.
     */
    get food(): FoodItem | undefined {
        return this._food;
    }

    set food(food: FoodItem | undefined) {
        this._food = food;
        this.invalidate();
        this.notifyListeners();
    }

    /**
     * The medicine item currently selected, else undefined if no medicine is selected.
     */
    get medicine(): MedicineItem | undefined {
        return this._medicine;
    }

    set medicine(medicine: MedicineItem | undefined) {
        this._medicine = medicine;
        this.forceRecalc();
    }

    /**
     * Like {@link medicine}, but will try to auto-select a medicine item if none is selected.
     */
    get medicineForSim(): MedicineItem | undefined {
        if (this._medicine) {
            return this._medicine;
        }

        // Nothing explicitly selected
        let best: MedicineItem | undefined;
        for (const medicine of this.sheet.allMedicineItems) {
            if (!this.isStatRelevant(medicine.primaryStat) && !this.isStatRelevant(medicine.secondaryStat)) {
                continue;
            }
            if (!best || medicine.ilvl > best.ilvl) {
                best = medicine;
            }
        }
        return best;
    }

    /**
     * The sheet of which this set is a member.
     */
    get sheet(): GearPlanSheet {
        return this._sheet;
    }

    private invalidate() {
        this._dirtyComp = true;
    }

    get specialistBonusEnabled(): boolean {
        return this._specialistBonusEnabled;
    }

    set specialistBonusEnabled(enabled: boolean) {
        if (this._specialistBonusEnabled === enabled) {
            return;
        }
        this._specialistBonusEnabled = enabled;
        this.forceRecalc();
    }

    get jobOverride(): JobName | null {
        return this._jobOverride;
    }

    set jobOverride(job: JobName | null) {
        this._jobOverride = job;
        const newEffectiveJob = this.job;
        // Unequip items which are no longer usable under the new job
        EquipSlots.forEach((slot: EquipSlotKey) => {
            const equipped = this.equipment[slot];
            if (equipped && !equipped.gearItem.usableByJob(newEffectiveJob)) {
                this.setEquip(slot, null);
            }
        });
        // TODO: technically, this should check if it is the active sheet
        this.sheet.gearDisplaySettingsUpdateNow();
        this.forceRecalc();
    }

    /**
     * Like setting jobOverride, but does not trigger any hooks. Useful when initializing an imported set, as the
     * hooks and such will not have been configured correctly.
     *
     * @param job
     */
    earlySetJobOverride(job: JobName | null) {
        this._jobOverride = job;
    }

    private getMaxGradeForIlvl(ilvl: number): number {
        const cached = this._materiaGradeCache.get(ilvl);
        if (cached !== undefined) {
            return cached;
        }
        const materia = this.sheet.allMateria.filter(mat => mat.ilvl <= ilvl && mat.primaryStat === 'determination');
        if (materia.length === 0) {
            this._materiaGradeCache.set(ilvl, 0);
            return 0;
        }
        const maxGrade = Math.max(...materia.map(mat => mat.materiaGrade));
        this._materiaGradeCache.set(ilvl, maxGrade);
        return maxGrade;
    }

    /**
     * Set a new equipment piece into the given slot. Unlike directly setting fields on {@link equipment}, this will
     * also handle things like materia autofill, invalidation, saving, etc.
     *
     * @param slot
     * @param item
     * @param materiaAutoFillController
     */
    setEquip(slot: EquipSlotKey, item: GearItem | null, materiaAutoFillController?: MateriaAutoFillController) {
        if (this.equipment[slot]?.gearItem === item) {
            return;
        }
        const old = this.equipment[slot];
        if (old) {
            if (old.relicStats) {
                this.relicStatMemory.set(old.gearItem, old.relicStats);
            }
            if (old.melds.length > 0) {
                this.materiaMemory.set(slot, old);
            }
        }
        this.invalidate();
        this.equipment[slot] = this.toEquippedItem(item);
        // console.debug(`Set ${this.name}: slot ${slot} => ${item?.name}`);
        if (materiaAutoFillController) {
            const mode = materiaAutoFillController.autoFillMode;
            // This var tracks what we would like to re-equip
            let reEquip: {
                materia: Materia | null,
                locked: boolean,
            }[] = [];
            if (mode === 'retain_slot' || mode === 'retain_slot_else_prio') {
                if (old && old.melds.find(meld => meld.equippedMateria)) {
                    reEquip = old.melds.map(meld => {
                        return {
                            materia: meld.equippedMateria,
                            locked: meld.locked,
                        };
                    }).filter(value => value);
                }
            }
            else if (item) {
                const remembered = this.materiaMemory.get(slot, item);
                remembered.forEach((slotMemory, index) => {
                    const materiaId = slotMemory.id;
                    if (materiaId <= 0) {
                        reEquip.push({
                            materia: null,
                            locked: slotMemory.locked,
                        });
                    }
                    else {
                        const meld = this.equipment[slot]?.melds[index];
                        if (meld) {
                            reEquip.push({
                                materia: this._sheet.getMateriaById(materiaId) ?? null,
                                locked: slotMemory.locked,
                            });
                        }
                        else {
                            reEquip.push({
                                materia: null,
                                locked: slotMemory.locked,
                            });
                        }
                    }
                });
            }
            // We want to unconditionally restore locked materia
            const eq = this.equipment[slot];
            if (eq) {
                for (let i = 0; i < reEquip.length; i++) {
                    if (i in eq.melds) {
                        const meld = eq.melds[i];
                        const req = reEquip[i];
                        meld.locked = req.locked;
                        const materia = req.materia;
                        if (materia && isMateriaAllowed(materia, meld.materiaSlot)
                            // We want to restore the materia if the slot is locked, or if the mode is not autofill
                            && (meld.locked || (mode !== 'autofill' && mode !== 'leave_empty'))) {
                            meld.equippedMateria = materia;
                        }
                    }
                }

                // If the mode is 'autofill', unconditionally refill materia according to prio
                // If the mode is 'retain_item_else_prio' or 'retain_slot_else_prio', only refill if either there
                // was no memory whatsoever, or all slots were empty.
                if (mode === 'autofill'
                    || ((reEquip.length === 0 || !reEquip.find(re => re.materia !== null))
                        && (mode === 'retain_item_else_prio' || mode === 'retain_slot_else_prio'))) {
                    this.fillMateria(materiaAutoFillController.prio, false, [slot]);
                }
            }
        }
        this.notifyListeners();
    }

    toEquippedItem<T extends GearItem | null>(item: T): T extends GearItem ? EquippedItem : null;

    /**
     * Preview an item as if it were equipped
     *
     * @param item The item with relic stat memory and such applied
     */
    toEquippedItem(item: GearItem | null): EquippedItem | null {
        if (item === null) {
            return null;
        }
        const equipped = new EquippedItem(item);
        if (item.isCustomRelic) {
            const oldStats = this.relicStatMemory.get(item);
            if (oldStats) {
                equipped.relicStats = oldStats;
            }
        }
        return equipped;
    }

    private notifyListeners() {
        // This records a checkpoint and also triggers an eventual save.

        // TODO: a little janky. This is to work around an issue where by updating properties after importing, we
        // get an extra refresh request. Simple hack is to just refuse to issue any requests until we have at least
        // one listener.
        if (this.listeners.length > 0) {
            this.refresher.ping();
        }
        if (this.checkpointEnabled) {
            this.recordCheckpoint();
        }
    }

    private _notifyListeners() {
        for (const listener of this.listeners) {
            listener();
        }
    }

    /**
     * Invalidate calculations for this set, and notify listeners that something has changed about the set, possibly
     * triggering a UI refresh. This will typically also save and create an undo checkpoint.
     */
    forceRecalc() {
        this.invalidate();
        this.notifyListeners();
    }

    /**
     * Notify listeners that something has changed, without invalidating. This will typically also save and create an
     * undo checkpoint.
     */
    nonRecalcNotify() {
        this.notifyListeners();
    }

    /**
     * Add a listener, which will be called when modifications are made to this set.
     * @param listener
     */
    addListener(listener: () => void) {
        this.listeners.push(listener);
    }

    /**
     * Return the plain gear item in a slot.
     * @param slot
     */
    getItemInSlot(slot: keyof EquipmentSet): GearItem | null {
        const inSlot = this.equipment[slot];
        if (inSlot === null || inSlot === undefined) {
            return null;
        }

        return inSlot.gearItem;
    }

    /**
     * All items currently equipped (excluding food)
     */
    get allEquippedItems(): GearItem[] {
        return Object.values(this.equipment)
            .filter(slotEquipment => slotEquipment && slotEquipment.gearItem)
            .map((slotEquipment: EquippedItem) => slotEquipment.gearItem);
    }

    /**
     * Get a list of errors and warnings regarding this gear set.
     */
    get issues(): readonly GearSetIssue[] {
        return this.results.issues;
    }

    /**
     * Get the computed stats of this set.
     */
    get computedStats(): ComputedSetStats {
        return this.results.computedStats;
    }

    get job(): JobName {
        return this._jobOverride ?? this.sheet.classJobName;
    }

    get classJobStats(): JobData {
        return this.sheet.statsForJob(this.job);
    }

    /**
     * Get the computed stats ({@link computedStats}) and issues ({@link issues}).
     */
    get results(): GearSetResult {
        const issues: GearSetIssue[] = [];
        if (!this._dirtyComp) {
            return this._lastResult;
        }
        const combinedStats = new RawStats(EMPTY_STATS);
        const classJob = this.job;
        const classJobStats = this._jobOverride ? this._sheet.statsForJob(this._jobOverride) : this._sheet.classJobStats;
        const raceStats = this._raceOverride ? getRaceStats(this._raceOverride) : this._sheet.raceStats;
        const level = this._sheet.level;
        const levelStats = getLevelStats(level);

        // Item stats
        for (const key of EquipSlots) {
            if (this.equipment[key]) {
                const slotEffectiveStatsFull = this.getSlotEffectiveStatsFull(key);
                addStats(combinedStats, slotEffectiveStatsFull.stats);
                issues.push(...slotEffectiveStatsFull.issues);
            }
        }

        if (classJobStats.type === 'DoH' && this._specialistBonusEnabled) {
            addStats(combinedStats, {
                craftsmanship: 20,
                control: 20,
                cp: 15,
            });
        }

        // Intelligence stat from gear only (no modifiers) for BLU
        const gearIntStat = combinedStats.intelligence;

        // Base stats based on job and level
        for (const statKey of COMBAT_MAIN_STATS) {
            combinedStats[statKey] += getBaseMainStat(levelStats, classJobStats, statKey);
        }
        for (const statKey of COMBAT_FAKE_MAIN_STATS) {
            combinedStats[statKey] += Math.floor(levelStats.baseMainStat);
        }
        for (const statKey of COMBAT_SPECIAL_SUB_STATS) {
            combinedStats[statKey] += Math.floor(levelStats.baseSubStat);
        }

        // Add race stats
        addStats(combinedStats, raceStats);

        this._dirtyComp = false;
        // Add BLU weapon damage modifier
        combinedStats.wdMag += classJob === "BLU" ? bluWdfromInt(gearIntStat) : 0;
        // Since DoH/DoL have long-duration potions, it is reasonable to include them in the real stats.
        // However, combat job potions have short durations, so simulations decide if and when to use them.
        const medicineBonuses = classJobStats.type === 'Combat' ? {} : this._medicine?.bonuses ?? {};
        const computedStats = finalizeStats(
            combinedStats,
            this._food?.bonuses ?? {},
            level,
            levelStats,
            classJob,
            classJobStats,
            this._sheet.partyBonus,
            raceStats,
            medicineBonuses
        );
        const leftRing = this.getItemInSlot('RingLeft');
        const rightRing = this.getItemInSlot('RingRight');
        if (leftRing && leftRing.isUnique && rightRing && rightRing.isUnique) {
            if (leftRing.id === rightRing.id) {
                issues.push({
                    severity: 'error',
                    description: `You cannot equip ${leftRing.nameTranslation} in both ring slots because it is a unique item.`,
                });
            }
        }
        const weapon = this.getItemInSlot('Weapon');
        if (!weapon) {
            issues.push({
                severity: 'error',
                description: 'You must equip a weapon',
            });
        }
        this.allEquippedItems.forEach(item => {
            item.slotMapping.getBlockedSlots().forEach(blockedSlot => {
                const inBlockedSlot = this.equipment[blockedSlot];
                if (inBlockedSlot) {
                    issues.push({
                        severity: 'error',
                        description: `You cannot equip ${inBlockedSlot.gearItem.nameTranslation} in ${EquipSlotInfo[blockedSlot].name} because ${item.nameTranslation} prevents it.`,
                        affectedSlots: [blockedSlot],
                    });
                }
            });
        });
        this._lastResult = {
            computedStats: computedStats,
            issues: this.isSeparator ? [] : issues,
        };
        return this._lastResult;
    }

    /**
     * Given a food item, get the actual bonuses it would provide.
     *
     * @param foodItem
     */
    getEffectiveFoodBonuses(foodItem: FoodItem): RawStats {
        const stats = this.computedStats;
        const finalized = finalizeStatsInt(
            stats.gearStats,
            foodItem.bonuses,
            stats.level,
            stats.levelStats,
            stats.job,
            stats.jobStats,
            this.sheet.partyBonus
        );
        return finalized.effectiveFoodBonuses;
    }

    getEffectiveMedicineBonuses(medicineItem: MedicineItem): RawStats {
        const stats = this.computedStats;
        const finalized = finalizeStatsInt(
            stats.gearStats,
            this.food?.bonuses ?? {},
            stats.level,
            stats.levelStats,
            stats.job,
            stats.jobStats,
            this.sheet.partyBonus,
            medicineItem.bonuses
        );
        return finalized.effectiveMedicineBonuses;
    }

    /**
     * Get the effective stats and issues pertaining to a specific slot.
     *
     * @param slotId
     */
    getSlotEffectiveStatsFull(slotId: EquipSlotKey): {
        stats: RawStats,
        issues: GearSetIssue[]
    } {
        const issues: GearSetIssue[] = [];
        const equip = this.equipment[slotId];
        if (!equip?.gearItem) {
            return {
                stats: EMPTY_STATS,
                issues: [],
            };
        }
        // Start with the raw stats of the item
        const itemStats = new RawStats(equip.gearItem.stats);
        // Note for future: if we ever get an item that has both custom stats AND materia, this logic will need to be extended.

        for (const statRaw of Object.keys(itemStats)) {
            const stat = statRaw as RawStatKey;
            const statDetail = this.getStatDetail(slotId, stat);
            itemStats[stat] = statDetail.effectiveAmount;
            if (statDetail.mode === 'melded-overcapped-major') {
                issues.push({
                    severity: "warning",
                    description: `${EquipSlotInfo[slotId].name} is overcapped, losing ${statDetail.overcapAmount} ${stat}.`,
                    affectedSlots: [slotId],
                });
            }
        }
        if (equip.gearItem.isCustomRelic) {
            const failures = equip.gearItem.relicStatModel!.validate(equip);
            for (const failure of failures) {
                issues.push({
                    ...failure,
                    affectedSlots: [slotId],
                });

            }
        }
        return {
            stats: itemStats,
            issues: issues,
        };
    }


    getSlotEffectiveStats(slotId: EquipSlotKey): RawStats {
        return this.getSlotEffectiveStatsFull(slotId).stats;
    }

    /**
     * Compute the stat details for a specific slot and stat. Accepts an optional materiaOverride argument which allows you to
     * "preview" the stats without actually equipping those materia.
     * @param slotId
     * @param stat
     * @param materiaOverride
     */
    getStatDetail(slotId: keyof EquipmentSet, stat: RawStatKey, materiaOverride?: Materia[]): ItemSingleStatDetail {
        const equip = this.equipment[slotId];
        return this.getEquipStatDetail(equip, stat, materiaOverride);
    }

    /**
     * Compute the stat details for a specific slot and stat, but also allows overriding the equipped item.
     * @param equip
     * @param stat
     * @param materiaOverride
     */
    getEquipStatDetail(equip: EquippedItem | null, stat: RawStatKey, materiaOverride?: Materia[]): ItemSingleStatDetail {
        const gearItem = equip?.gearItem;
        if (!gearItem) {
            return {
                mode: 'unequipped',
                overcapAmount: 0,
                effectiveAmount: 0,
                fullAmount: 0,
                cap: 0,
            };
        }
        const itemStats = new RawStats(gearItem.stats);
        if (equip.relicStats) {
            const relicStats = new RawStats(equip.relicStats);
            addStats(itemStats, relicStats);
        }
        let extraKey: RawStatKey | null;
        if (stat === this.classJobStats.mainStat) {
            extraKey = 'extraMainStat';
        }
        else if (stat === this.classJobStats.secondaryStat) {
            extraKey = 'extraSecondaryStat';
        }
        // Since we fold the stats in this function, we shouldn't return a potentially misleading value for these
        else if (stat === 'extraMainStat' || stat === 'extraSecondaryStat') {
            return {
                mode: 'unmelded',
                overcapAmount: 0,
                effectiveAmount: 0,
                fullAmount: 0,
                cap: 0,
            };
        }
        else {
            extraKey = null;
        }
        // We don't actually care about the cap on extraMain/Secondary itself because we
        // are re-applying the cap on the stat it is actually going to become.
        let extra = extraKey !== null ? gearItem.unsyncedVersion.stats[extraKey] : 0;
        // Apply the real stat cap to the extra amount
        const cap = gearItem.statCaps[stat] ?? 9999;
        if (gearItem.isSyncedDown && extra > cap) {
            extra = cap;
        }
        const baseStatValue = itemStats[stat] + extra;
        if (gearItem.isSyncedDown) {
            // TODO: this branch is not covered
            if (gearItem.isCustomRelic) {
                if (cap && baseStatValue > cap) {
                    return {
                        effectiveAmount: cap,
                        fullAmount: baseStatValue,
                        overcapAmount: baseStatValue - cap,
                        cap: cap,
                        mode: "synced-down",
                    };
                }
                else {
                    return {
                        effectiveAmount: baseStatValue,
                        fullAmount: baseStatValue,
                        overcapAmount: 0,
                        cap: cap,
                        mode: 'unmelded',
                    };
                }
            }
            else {
                const unsyncedStats = gearItem.unsyncedVersion.stats;
                const unsynced = unsyncedStats[stat] + (extraKey !== null ? unsyncedStats[extraKey] : 0);
                const synced = baseStatValue;
                if (synced < unsynced) {
                    return {
                        effectiveAmount: synced,
                        fullAmount: unsynced,
                        overcapAmount: unsynced - synced,
                        cap: synced,
                        mode: "synced-down",
                    };
                }
                else {
                    return {
                        effectiveAmount: synced,
                        fullAmount: synced,
                        overcapAmount: 0,
                        cap: synced,
                        mode: 'unmelded',
                    };
                }
            }
        }
        let meldedStatValue = baseStatValue;
        let smallestMateria = 999999;
        const materiaEffective = materiaOverride === undefined ? equip.melds.map(meld => meld.equippedMateria) : materiaOverride;
        const materiaList = materiaEffective.filter(item => item !== null && item !== undefined);
        for (const materia of materiaList) {
            const materiaStatValue = materia.stats[stat];
            if (materiaStatValue > 0) {
                meldedStatValue += materiaStatValue;
                smallestMateria = Math.min(smallestMateria, materiaStatValue);
            }
        }
        // Not melded or melds are not relevant to this stat
        if (meldedStatValue === baseStatValue) {
            return {
                mode: 'unmelded',
                overcapAmount: 0,
                effectiveAmount: meldedStatValue,
                fullAmount: meldedStatValue,
                cap: cap,
            };
        }
        // Overcapped
        const overcapAmount = meldedStatValue - cap;
        if (overcapAmount <= 0) {
            return {
                effectiveAmount: meldedStatValue,
                fullAmount: meldedStatValue,
                overcapAmount: 0,
                cap: cap,
                mode: "melded",
            };
        }
        else if (overcapAmount < smallestMateria) {
            return {
                effectiveAmount: cap,
                fullAmount: meldedStatValue,
                overcapAmount: overcapAmount,
                cap: cap,
                mode: "melded-overcapped",
            };
        }
        else {
            // TODO: this branch is not covered
            return {
                effectiveAmount: cap,
                fullAmount: meldedStatValue,
                overcapAmount: overcapAmount,
                cap: cap,
                mode: "melded-overcapped-major",
            };
        }
    }

    /**
     * Perform a materia auto-fill.
     *
     * @param prio The priority of stats.
     * @param overwrite true to fill all slots, even if already occupied. false to only fill empty slots.
     * @param slots Omit to fill all slots. Specify one or more slots to specifically fill those slots.
     */
    fillMateria(prio: MateriaAutoFillPrio, overwrite: boolean, slots?: EquipSlotKey[]) {
        const statPrio: MateriaSubstat[] = prio.statPrio;
        // If overwriting, first delete everything. We have to pre-delete everything so that the GCD-specific
        // logic won't remove SpS/SkS melds in materia on the first few items because it thinks we're good on speed
        // (since the materia are already there).
        if (overwrite) {
            for (const slotKey of (slots === undefined ? EquipSlots : slots)) {
                const equipSlot = this.equipment[slotKey] as EquippedItem | null;
                const gearItem = equipSlot?.gearItem;
                if (gearItem) {
                    equipSlot.melds.forEach(meldSlot => {
                        if (!meldSlot.locked) {
                            meldSlot.equippedMateria = null;
                        }
                    });
                }
            }
            this.forceRecalc();
        }
        for (const slotKey of (slots === undefined ? EquipSlots : slots)) {
            const equipSlot = this.equipment[slotKey] as EquippedItem | null;
            const gearItem = equipSlot?.gearItem;
            if (gearItem) {
                materiaLoop: for (const meldSlot of equipSlot.melds) {
                    // If overwriting, we already cleared the slots, so this check is fine in any scenario.
                    if (meldSlot.equippedMateria || meldSlot.locked) {
                        continue;
                    }
                    const slotStats = this.getSlotEffectiveStats(slotKey);
                    // TODO: we also have gearItem.substatCap we can use to make it more direct
                    const override = this.sheet.classJobStats.gcdDisplayOverrides?.(this.sheet.level) ?? [];
                    for (const stat of statPrio) {
                        const maxWaste = prio.maxWaste[stat] ?? DEFAULT_MATERIA_ACCEPTABLE_OVERCAP_LOSS;
                        if (stat === 'skillspeed') {
                            const over = override.find(over => over.basis === 'sks' && over.isPrimary);
                            const attackType = over ? over.attackType : 'Weaponskill';
                            const haste = this.computedStats.haste(attackType, over?.buffHaste ?? 0, over?.gaugeHaste ?? 0);
                            if (this.computedStats.gcdPhys(NORMAL_GCD, haste) <= prio.minGcd) {
                                continue;
                            }
                            this.forceRecalc();
                            if (this.computedStats.gcdPhys(NORMAL_GCD, haste) <= prio.minGcd) {
                                continue;
                            }
                        }
                        if (stat === 'spellspeed') {
                            const over = override.find(over => over.basis === 'sps' && over.isPrimary);
                            const attackType = over ? over.attackType : 'Spell';
                            const haste = this.computedStats.haste(attackType, over?.buffHaste ?? 0, over?.gaugeHaste ?? 0);
                            // Check if we're already there before forcing a recomp
                            if (this.computedStats.gcdMag(NORMAL_GCD, haste) <= prio.minGcd) {
                                continue;
                            }
                            this.forceRecalc();
                            if (this.computedStats.gcdMag(NORMAL_GCD, haste) <= prio.minGcd) {
                                continue;
                            }
                        }
                        const newMateria: Materia | undefined = this._sheet.getBestMateria(stat, meldSlot);
                        if (!newMateria) {
                            continue;
                        }
                        // TODO make this a setting?
                        // console.log(`Materia Fill: ${stat} ${newMateria.primaryStatValue} ${slotStats[stat]} ${cap}`);
                        // Allow for losing 1 or 2 stat points
                        const cap = gearItem.statCaps[stat] ?? (() => {
                            console.error(`Failed to calculate substat cap for ${stat} on ${gearItem.id} (${gearItem.id})`);
                            return 1000;
                        })();
                        if (newMateria.primaryStatValue + slotStats[stat] - maxWaste <= cap) {
                            meldSlot.equippedMateria = newMateria;
                            continue materiaLoop;
                        }
                    }
                }
            }
        }
        this.forceRecalc();
    }

    /**
     * Whether a stat is relevant to this set.
     * @param stat
     */
    isStatRelevant(stat: RawStatKey | undefined) {
        return this._sheet.isStatRelevant(stat, this.job);
    }

    /**
     * Whether a particular slot should be collapsed on the UI.
     * @param slotId
     */
    isSlotCollapsed(slotId: CollapsibleSlot) {
        return this.displaySettings.isSlotHidden(slotId);
    }

    setSlotCollapsed(slotId: CollapsibleSlot, val: boolean) {
        this.displaySettings.setSlotHidden(slotId, val);
    }

    setAllSlotsCollapsed(val: boolean) {
        this.displaySettings.setAllHidden(val);
    }

    /*
    The way the undo/redo works is this:
    You must first call startCheckpoint(callback) with a callback function that is notified when a roll back/forward
    happens. This goes above and beyond the usual listener mechanism, since it should ideally refresh potentially
    the entire sheet UI.
    There is a doubly-linked list of undo states, where currentCheckpoint is a pointer to some node in this list.
    Typically this points to the most recent, but if you have undone anything, it will point to somewhere else in the list.
    When a checkpoint is requested, use checkpointTimer to debounce requests.
    recordCheckpointInt() does the actual recording.
    When you roll back (or forward) to a checkpoint, notify listeners, and the callback.
    In addition, while performing a roll, _reverting is temporarily set to true, so that it doesn't try to checkpoint
    an undo/redo itself.

    Furthermore, as this complicates the web of requestSave/invalidate/recordCheckpoint, the way this should work is:
    If something makes a change that would require a recalculation, it should only call forceRecalc().
    forceRecalc() will trigger everything - notifyListeners (which also results in a save), and recordCheckpoint.

    If something makes a change that does not require a recalc (e.g. locking/unlocking a materia slot),
    but still needs to be saved, then it should instead
    call nonRecalcNotify, which results in a save + checkpoint but not a recalc.
     */
    readonly checkpointTimer = new Inactivitytimer(100, () => {
        this.recordCheckpointInt();
    });

    private recordCheckpointInt() {
        if (!this.checkpointEnabled || this._reverting) {
            return;
        }
        const checkpoint: GearSetCheckpoint = {
            equipment: cloneEquipmentSet(this.equipment),
            food: this._food,
            medicine: this._medicine,
            specialistBonusEnabled: this._specialistBonusEnabled,
            jobOverride: this._jobOverride,
            name: this._name,
            description: this._description,
        };
        const prev = this.currentCheckpoint;
        // Initial checkpoint
        if (prev === undefined) {
            this.currentCheckpoint = {
                value: checkpoint,
                prev: null,
                next: null,
            };
        }
        else {  // There was a previous checkpoint
            const newNode: GearSetCheckpointNode = {
                value: checkpoint,
                prev: prev,
                next: null,
            };
            // Insert into the chain, replacing any previous redo history
            prev.next = newNode;
            this.currentCheckpoint = newNode;
        }
        console.log("Recorded checkpoint");

    }

    /**
     * Request a checkpoint be recorded.
     */
    recordCheckpoint() {
        if (!this.checkpointEnabled || this._reverting) {
            return;
        }
        this.checkpointTimer.ping();
    }

    /**
     * Initialize the undo/checkpoint mechanism.
     *
     * @param hook A hook which will be called when a roll back/forward happens.
     */
    startCheckpoint(hook: () => void) {
        this._undoHook = hook;
        this.checkpointEnabled = true;
        this.recordCheckpoint();
    }

    /**
     * Reset the current state
     *
     * @param checkpoint
     * @private
     */
    private revertToCheckpoint(checkpoint: GearSetCheckpoint) {
        if (!this.checkpointEnabled) {
            return;
        }
        console.log("Reverting");
        // This flag causes things to not record more checkpoints in the middle of reverting to a checkpoint
        this._reverting = true;
        const newEquipment = cloneEquipmentSet(checkpoint.equipment);
        Object.assign(this.equipment, newEquipment);
        this._food = checkpoint.food;
        this._medicine = checkpoint.medicine;
        this._specialistBonusEnabled = checkpoint.specialistBonusEnabled;
        this._name = checkpoint.name;
        this._description = checkpoint.description;
        if (checkpoint.jobOverride !== this._jobOverride) {
            this.jobOverride = checkpoint.jobOverride;
        }
        try {
            this.forceRecalc();
            this._undoHook();
        }
        finally {
            this._reverting = false;
        }
    }

    /**
     * Perform an undo - i.e. restore this set's state to the previous checkpoint.
     *
     * If there was no previous checkpoint, returns false.
     */
    undo(): boolean {
        const prev = this.currentCheckpoint?.prev;
        if (prev) {
            this.revertToCheckpoint(prev.value);
            this.currentCheckpoint = prev;
            return true;
        }
        else {
            return false;
        }
    }

    /**
     * Perform a redo - i.e. restore this set's state to the next checkpoint.
     *
     * If there was no previous checkpoint, returns false.
     */
    redo(): boolean {
        const next = this.currentCheckpoint?.next;
        if (next) {
            this.revertToCheckpoint(next.value);
            this.currentCheckpoint = next;
            return true;
        }
        else {
            return false;
        }
    }

    /**
     * Whether there is a previous checkpoint available.
     */
    canUndo(): boolean {
        return this.currentCheckpoint?.prev?.value !== undefined;
    }

    /**
     * Whether there is a next checkpoint available.
     */
    canRedo(): boolean {
        return this.currentCheckpoint?.next?.value !== undefined;
    }

    /**
     * Run a function against every equipment slot, regardless of whether anything is equipped or not.
     *
     * @param f The function. The first parameter is the EquipSlotKey, the second is the EquippedItem or null
     * if nothing is equipped.
     */
    forEachSlot(f: (key: EquipSlotKey, item: EquippedItem | null) => void): void {
        for (const equipmentKey of EquipSlots) {
            const equipment: EquippedItem | null = this.equipment[equipmentKey];
            f(equipmentKey, equipment);
        }
    }

    /**
     * Run a function against every equipment slot which has an item equipped.
     *
     * @param f The function. The first parameter is the EquipSlotKey, the second is the EquippedItem.
     */
    forEachEquippedItem(f: (key: EquipSlotKey, item: EquippedItem) => void): void {
        this.forEachSlot((key, item) => {
            if (item !== null) {
                f(key, item);
            }
        });
    }

    /**
     * Run a function against every materia slot on currently equipped gear.
     *
     * @param f The function. The first parameter is the EquipSlotKey, the second is the EquippedItem, third is the
     * materia slot itself, and fourth is the index of the materia slot on the item.
     */
    forEachMateriaSlot(f: (key: EquipSlotKey, item: EquippedItem, slot: MeldableMateriaSlot, slotIndex: number) => void) {
        this.forEachEquippedItem((key, item) => {
            for (let i = 0; i < item.melds.length; i++) {
                f(key, item, item.melds[i], i);
            }
        });
    }

    get avgIlvl(): number {
        /*
        Rules:
        Empty slots count as zero.
        BLU mainhand is ignored.
        2H weapon counts as two slots.
         */
        // Rules: Empty slots count as 0
        const values: number[] = [];
        this.forEachSlot((key, itemMaybe) => {
            if (key === 'Weapon' || key === 'OffHand') {
                // These will be computed separately
                return;
            }
            values.push(itemMaybe ? itemMaybe.gearItem.ilvl : 0);
        });
        // ignore BLU weapon
        if (this.sheet.classJobName !== 'BLU') {
            const weap = this.equipment.Weapon;
            if (weap && weap.gearItem.occGearSlotName === 'Weapon2H') {
                values.push(weap.gearItem.ilvl, weap.gearItem.ilvl);
            }
            else {
                values.push(weap?.gearItem.ilvl ?? 0);
                values.push(this.equipment.OffHand?.gearItem.ilvl ?? 0);
            }
        }
        return values.reduce((a, b) => a + b) / values.length;
    }

    /**
     * Get items that could replace the given item - either identical or better.
     *
     * @param thisItem
     */
    getAltItemsFor(thisItem: EquippedItem): GearItem[] {
        // Ignore this for relics - consider them to be incompatible until we can
        // figure out a good way to do this.
        if (thisItem.gearItem.isCustomRelic) {
            return [];
        }
        return this.sheet.allItems.filter(otherItem => {
            // Static relic-rarity items have neither editable stats nor materia slots to compare.
            if (otherItem.rarity === 4 && !otherItem.isCustomRelic && otherItem.materiaSlots.length === 0) {
                return false;
            }
            // Cannot be the same item
            if (!(otherItem.id !== thisItem.gearItem.id
                // Must be same slot
                && otherItem.occGearSlotName === thisItem.gearItem.occGearSlotName
                // Must be better or same stats
                && this.isSameOrBetterItem(otherItem, thisItem)
                // Only allow items up to current max level for this job
                && otherItem.equipLvl <= this.classJobStats.maxLevel)) {
                return false;
            }
            if (!otherItem.usableByJob(this.job)) {
                return false;
            }
            // For unique rings specifically, we need to check if the player already has that ring equipped in the
            // other slot, since you would not be able to equip it into both slots.
            if (otherItem.isUnique && otherItem.displayGearSlotName === 'Ring') {
                if (this.equipment['RingLeft']?.gearItem.id === otherItem.id
                    || this.equipment['RingRight']?.gearItem.id === otherItem.id) {
                    return false;
                }
            }
            return true;
        });
    }

    /**
     * Get food items that could replace the given food - either identical in terms of effective stats, or strictly
     * better with the exception that sps/sks must match exactly. Since food provides % bonuses, this considers the
     * actual amount it would give. Note that this means that unlike gear, this result may depend on other slots,
     * i.e. changing a different gear slot may result in a change in what food is considered equivalent.
     *
     * @param thisFood
     */
    getAltFoodFor(thisFood: FoodItem): FoodItem[] {
        return this.sheet.allFoodItems.filter(thatFood => {
            // Cannot be the same food item
            if (thisFood.id === thatFood.id) {
                return false;
            }
            const thisBonuses = this.getEffectiveFoodBonuses(thisFood);
            const thatBonuses = this.getEffectiveFoodBonuses(thatFood);
            for (const stat of ALL_ITEM_BONUS_STATS) {
                const thisValue = thisBonuses[stat];
                const thatValue = thatBonuses[stat];
                if (stat === 'skillspeed' || stat === 'spellspeed') {
                    // sks/sps requires exact equality
                    if (thisValue !== thatValue) {
                        return false;
                    }
                }
                else {
                    // other stats only require greater than or equal
                    if (thisValue > thatValue) {
                        return false;
                    }
                }
            }
            return true;
        });
    }

    /**
     * Get medicine items with equivalent or better effective bonuses than the given medicine. Skill and spell speed
     * must match exactly, while other stats may be higher. Medicine bonuses depend on the current gear and food.
     */
    getAltMedicineFor(thisMedicine: MedicineItem): MedicineItem[] {
        const thisBonuses = this.getEffectiveMedicineBonuses(thisMedicine);
        const hasRelevantStats = (medicine: MedicineItem) =>
            (medicine.primaryStat !== 'vitality' && this.isStatRelevant(medicine.primaryStat))
            || (medicine.secondaryStat !== 'vitality' && this.isStatRelevant(medicine.secondaryStat));

        return this.sheet.allMedicineItems.filter(thatMedicine => {
            if (thisMedicine.id === thatMedicine.id || !hasRelevantStats(thatMedicine)) {
                return false;
            }
            const thatBonuses = this.getEffectiveMedicineBonuses(thatMedicine);
            for (const stat of ALL_ITEM_BONUS_STATS) {
                const thisValue = thisBonuses[stat];
                const thatValue = thatBonuses[stat];
                if (stat === 'skillspeed' || stat === 'spellspeed') {
                    if (thisValue !== thatValue) {
                        return false;
                    }
                }
                else if (thisValue > thatValue) {
                    return false;
                }
            }
            return true;
        });
    }

    /**
     * Returns true if 'candidateItem' has identical or better stats than 'baseItem'.
     *
     * In order to be true, every stat must be identical or greater.
     *
     * This method assumes that baseItem is not a custom relic.
     *
     * @param candidateItem
     * @param baseItem
     */
    private isSameOrBetterItem(candidateItem: GearItem, baseItem: EquippedItem): boolean {
        // Phase 1: Raw stats
        const baseGearItem = baseItem.gearItem;
        const baseStats = baseGearItem.stats;
        const candidateStats = candidateItem.stats;
        if (candidateItem.displayGearSlotName === 'Weapon' && baseGearItem.displayGearSlotName === 'Weapon'
            && (candidateStats.wdPhys < baseStats.wdPhys || candidateStats.wdMag < baseStats.wdMag)) {
            return false;
        }
        if (candidateItem.isCustomRelic) {
            // Compare against the base item's effective stats so its equipped materia contributes to the target.
            const effectiveBaseStats = new RawStats();
            for (const stat of Object.keys(baseStats) as RawStatKey[]) {
                effectiveBaseStats[stat] = this.getEquipStatDetail(baseItem, stat).effectiveAmount;
            }
            return customRelicCouldMatchStats(candidateItem, effectiveBaseStats, stat => this.isStatRelevant(stat));
        }
        for (const [statKey, baseValue] of Object.entries(baseStats)) {
            const candidateValue = candidateStats[statKey as RawStatKey] as number;
            // For skill/spell speed, we want an exact match, since allowing extra sks/sps could cause
            // it to bump up a GCD tier.
            if (statKey as RawStatKey === 'skillspeed' || statKey as RawStatKey === 'spellspeed' || statKey as RawStatKey === 'gearHaste') {
                if (candidateValue !== baseValue) {
                    return false;
                }
            }
            else { // For everything else, it's fine if the candidate value is greater than the base value.
                if (candidateValue < baseValue) {
                    return false;
                }
            }
        }
        // Phase 2: Materia
        // Only the materia actually populated on the base item need to fit in the candidate's slots.
        // e.g. if we have a g8 and two g7 equipped, then we need to have a g8 or higher large slot, and two g7+ small slots,
        // even if the original item had more materia slots, had small materia in large slots, could have supported g10 or g12, etc.
        const equippedMateria = baseItem.melds
            .map(meld => meld.equippedMateria)
            .filter(materia => materia !== null);
        // Fail-fast - don't bother with the more in-depth comparison if the candidate doesn't have enough slots to fit
        // all of the materia equipped on the base item.
        if (candidateItem.materiaSlots.length < equippedMateria.length) {
            return false;
        }
        // Sort the materia such that the most demanding materia are first
        // We don't care about the grade of materia
        equippedMateria.sort((left, right) => (right.isHighGrade ? 1 : 0) - (left.isHighGrade ? 1 : 0));
        // Gear lists high grade slots first, so traverse from the end to fill the most restrictive slots first.
        const availableCandidateSlots = [...candidateItem.materiaSlots].reverse();
        for (const materia of equippedMateria) {
            // Find first (actually last, because we reversed it) slot that can hold this materia
            const slotIndex = availableCandidateSlots.findIndex(slot => isMateriaAllowed(materia, slot));
            if (slotIndex < 0) {
                // If not found, not a valid alt item
                return false;
            }
            // If found, remove it from the list
            availableCandidateSlots.splice(slotIndex, 1);
        }

        return true;
    }
}

export function applyStatCaps(stats: RawStats, statCaps: { [K in RawStatKey]?: number }): RawStats {
    const out = {
        ...stats,
    } as RawStats;
    Object.entries(stats).forEach(([stat, value]) => {
        if (NO_SYNC_STATS.includes(stat as RawStatKey)) {
            return;
        }
        out[stat as RawStatKey] = Math.min(value, statCaps[stat as RawStatKey] ?? 999999);
    });
    return out;
}

/**
 * Represents a single stat of an item (possibly equipped) or item slot.
 *
 * 'mode' is a general description of what is going on with the item/slot.
 * 'unmelded' and 'synced-down' are self-explanatory.
 * 'melded' means it is melded and is not overcapped at all.
 * 'melded-overcapped' means that you're wasting a small amount of stats. See xivconstants' MATERIA_ACCEPTABLE_OVERCAP_LOSS.
 * 'melded-overcapped-major' means that you're wasting a larger amount of stats via overcapped melds.
 * 'unequipped' is only applicable when examining a slot rather than specific item. It means there is nothing equipped in that slot.
 *
 * 'effectiveAmount' is the amount of the stat actually being provided.
 * 'fullAmount' is the amount that would be provided if not capped.
 * 'overcapAmount' is how much is being lost by syncing down or overcapping materia.
 * 'cap' is the cap.
 */
export type ItemSingleStatDetail = {
    // TODO: see if there's a way to enforce that effectiveAmount === fullAMount === cap for this branch
    mode: 'unmelded' | 'melded',
    overcapAmount: 0,
    effectiveAmount: number,
    fullAmount: number,
    cap: number,
} | {
    mode: 'melded-overcapped' | 'melded-overcapped-major' | 'synced-down',
    overcapAmount: number,
    effectiveAmount: number,
    fullAmount: number,
    cap: number,
} | {
    mode: 'unequipped',
    overcapAmount: 0,
    effectiveAmount: 0,
    fullAmount: 0,
    cap: 0,
};


export type LvlSyncInfo = {
    lvlSync: number | null;
}

export type NoIsyncInfo = {
    ilvlSync: null;
}

export type IsyncInfo = {
    ilvlSync: number;
    ilvlSyncIsExplicit: boolean;
}

export type SyncInfo = LvlSyncInfo & (NoIsyncInfo | IsyncInfo);
