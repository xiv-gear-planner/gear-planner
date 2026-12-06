
// TODO remove the above
import {
    GearAcquisitionSource,
    ItemDisplaySettings,
    JobDataConst,
    LevelItemInfo,
    LevelStats,
    PartyBonusAmount,
    RawStats,
    TraitFunc
} from "./geartypes";
import {RawBonusStats} from "./xivstats";

export * from "./xiv_stat_constants";
export type {
    MateriaStatInfoKey,
    SpecialStatInfo,
    SpecialStatKey,
    StatInfo,
    StatInfoDecl,
    StatJobType,
    StatKey,
    StatMathType,
} from "./xiv_stat_types";


/**
 * Maximum number of materia slots on any item.
 */
export const MATERIA_SLOTS_MAX = 5;
/**
 * Minimum level of materia that we would ever consider relevant.
 */
export const MATERIA_LEVEL_MIN_RELEVANT = 5;
/**
 * Max supported materia level.
 */
export const MATERIA_LEVEL_MAX_NORMAL = 12;
/**
 * Max supported materia level for overmeld slots.
 */
export const MATERIA_LEVEL_MAX_OVERMELD = MATERIA_LEVEL_MAX_NORMAL - 1;

/**
 * The unmodified GCD time of a typical GCD skill
 */
export const NORMAL_GCD = 2.5;
/**
 * Highest standard GCD
 */
export const MAX_GCD = NORMAL_GCD;

// These should match the data API
/**
 * Min ilvl of gear items we care about.
 *
 * Should match the value declared in the data API, since items will effectively be filtered to that value anyway.
 */
export const MIN_ILVL_ITEMS = 290;
/**
 * Min ilvl of food items we care about.
 *
 * Should match the value declared in the data API, since items will effectively be filtered to that value anyway.
 */
export const MIN_ILVL_FOOD = 430;
/**
 * Highest ilvl for the foreseeable future
 */
export const MAX_ILVL = 999;

/**
 * How many stat points by which a materia is allowed to overcap before it is
 * considered an overcap. e.g. if we have a +36 materia, and we only have 34 points
 * until the cap, consider that okay.
 */
export const DEFAULT_MATERIA_ACCEPTABLE_OVERCAP_LOSS = 2;

export const STANDARD_ANIMATION_LOCK = 0.6;

export const CAST_SNAPSHOT_PRE = 0.5;
export const CASTER_TAX = 0.1;

export const STANDARD_APPLICATION_DELAY = 0.6;
// TODO: find actual value
export const AUTOATTACK_APPLICATION_DELAY = 0.6;

export const ALL_COMBAT_JOBS = [
    'PLD', 'WAR', 'DRK', 'GNB',
    'WHM', 'SCH', 'AST', 'SGE',
    'MNK', 'DRG', 'NIN', 'SAM', 'RPR', 'VPR', 'BST',
    'BRD', 'MCH', 'DNC',
    'BLM', 'SMN', 'RDM', 'PCT', 'BLU',
] as const;

export const ALL_DOH_JOBS = ['CRP', 'BSM', 'ARM', 'GSM', 'LTW', 'WVR', 'ALC', 'CUL'] as const;

export const ALL_DOL_JOBS = ['MIN', 'BTN', 'FSH'] as const;

export const ALL_JOBS = [...ALL_COMBAT_JOBS, ...ALL_DOH_JOBS, ...ALL_DOL_JOBS] as const;
/**
 * Supported Jobs.
 */
export type JobName = typeof ALL_JOBS[number];

/**
 * All clans/races.
 *
 * TODO: migrate these to be the same names on XIVAPI so that race states can be auto pulled
 */
export type RaceName = 'Duskwight' | 'Wildwood'
    | 'Raen' | 'Xaela'
    | 'Veena' | 'Rava'
    | 'Helion' | 'The Lost'
    | 'Hellsguard' | 'Sea Wolf'
    | 'Seekers of the Sun' | 'Keepers of the Moon'
    | 'Midlander' | 'Highlander'
    | 'Dunesfolk' | 'Plainsfolk'

/**
 * Supported levels.
 */
export const SupportedLevels = [50, 60, 70, 80, 90, 100] as const;
export const CURRENT_MAX_LEVEL: SupportedLevel = 100;
export const TYPICAL_MIN_LEVEL: SupportedLevel = 70;
export const HARD_MIN_LEVEL: SupportedLevel = 50;
export type SupportedLevel = typeof SupportedLevels[number];

// TODO: block modifications to this
/**
 * Empty stats object.
 */
export const EMPTY_STATS = new RawStats();

/**
 * Melee (including healer/caster, and DNC for some reason) auto-attack potency
 */
export const MELEE_AUTO_POTENCY = 90;
/**
 * BRD/MCH auto-attack potency
 */
export const RANGE_AUTO_POTENCY = 80;


const ALL_JOB_DEFAULTS = {
    minLevel: TYPICAL_MIN_LEVEL,
    maxLevel: CURRENT_MAX_LEVEL,
} as const satisfies Partial<JobDataConst>;

const COMBAT_JOB_DEFAULTS = {
    ...ALL_JOB_DEFAULTS,
    type: 'Combat',
} as const satisfies Partial<JobDataConst>;

const STANDARD_HEALER: JobDataConst = {
    ...COMBAT_JOB_DEFAULTS,
    combatRole: 'Healer',
    mainStat: 'mind',
    secondaryStat: 'piety',
    autoAttackStat: 'strength',
    irrelevantSubstats: ['skillspeed', 'tenacity'],
    traitMulti: (level, attackType) => attackType === 'Auto-attack' ? 1.0 : 1.3, // Maim and Mend II
    aaPotency: MELEE_AUTO_POTENCY,
    excludedRelicSubstats: ['dhit'],
} as const;

const STANDARD_TANK: JobDataConst = {
    ...COMBAT_JOB_DEFAULTS,
    combatRole: 'Tank',
    mainStat: 'strength',
    secondaryStat: 'tenacity',
    autoAttackStat: 'strength',
    irrelevantSubstats: ['spellspeed', 'piety'],
    aaPotency: MELEE_AUTO_POTENCY,
    excludedRelicSubstats: ['dhit'],
} as const;

const STANDARD_MELEE = {
    ...COMBAT_JOB_DEFAULTS,
    combatRole: 'Melee',
    mainStat: 'strength',
    secondaryStat: 'dhit',
    autoAttackStat: 'strength',
    irrelevantSubstats: ['spellspeed', 'tenacity', 'piety'],
    aaPotency: MELEE_AUTO_POTENCY,
    excludedRelicSubstats: [],
} as const;

const MELEE_STRIKING: JobDataConst = {
    ...STANDARD_MELEE,
} as const;

const MELEE_SCOUTING: JobDataConst = {
    ...STANDARD_MELEE,
    mainStat: 'dexterity',
    autoAttackStat: 'dexterity',
} as const;

const MELEE_MAIMING: JobDataConst = {
    ...STANDARD_MELEE,
} as const;

const STANDARD_RANGED: JobDataConst = {
    ...COMBAT_JOB_DEFAULTS,
    combatRole: 'Ranged',
    mainStat: 'dexterity',
    secondaryStat: 'dhit',
    autoAttackStat: 'dexterity',
    irrelevantSubstats: ['spellspeed', 'tenacity', 'piety'],
    traitMulti: (level, attackType) => attackType === 'Auto-attack' ? 1.0 : 1.2, // Increased Action Damage II
    aaPotency: RANGE_AUTO_POTENCY,
    excludedRelicSubstats: [],
} as const;

const STANDARD_CASTER: JobDataConst = {
    ...COMBAT_JOB_DEFAULTS,
    combatRole: 'Caster',
    mainStat: 'intelligence',
    secondaryStat: 'dhit',
    autoAttackStat: 'strength',
    irrelevantSubstats: ['skillspeed', 'tenacity', 'piety'],
    traitMulti: (level, attackType) => attackType === 'Auto-attack' ? 1.0 : 1.3, // Maim and Mend II
    aaPotency: MELEE_AUTO_POTENCY,
    excludedRelicSubstats: [],
} as const;

const NON_COMBAT = {
    ...ALL_JOB_DEFAULTS,
    // Only for combat roles, null them out here
    mainStat: null,
    secondaryStat: null,
    autoAttackStat: null,
    combatRole: null, // Role is for combat roles
    aaPotency: 0,
    excludedRelicSubstats: [],
    offhand: true,
    // Don't display any GCDs
    gcdDisplayOverrides: () => [],
} as const satisfies Partial<JobDataConst>;

const STANDARD_DOL: JobDataConst = {
    ...NON_COMBAT,
    type: 'DoL',
} as const;

const STANDARD_DOH: JobDataConst = {
    ...NON_COMBAT,
    type: 'DoH',
} as const;


/**
 * Create a trait applier function for a standard haste trait.
 *
 * @param amount
 */
function hasteTrait(amount: number): TraitFunc {
    return (stats: RawBonusStats) => {
        stats.traitHaste.push(attackType =>
            attackType === 'Weaponskill'
            || attackType === 'Spell'
            || attackType === 'Auto-attack'
                ? amount : 0);
    };
}

/**
 * Job-specific data items.
 *
 * TODO: PLD/RDM weirdness
 */
export const JOB_DATA: Record<JobName, JobDataConst> = {
    // Healers
    WHM: {
        ...STANDARD_HEALER,
        gcdDisplayOverrides() {
            return [{
                shortLabel: 'GCD',
                longLabel: '2.5s GCD',
                description: 'Standard 2.5s GCD recast time',
                gcdTime: 2.5,
                attackType: 'Spell',
                buffHaste: 0,
                basis: 'sps',
            }, {
                shortLabel: 'PoM GCD',
                longLabel: '2.5s GCD with PoM',
                description: '2.5s GCD recast time under Presence of Mind',
                gcdTime: 2.5,
                attackType: 'Spell',
                buffHaste: 20,
                basis: 'sps',
            }];
        },
    },
    SGE: STANDARD_HEALER,
    SCH: STANDARD_HEALER,
    AST: STANDARD_HEALER,
    // Tanks
    PLD: {
        ...STANDARD_TANK,
        // irrelevantSubstats: ['piety'],
        offhand: true,
    },
    WAR: STANDARD_TANK,
    DRK: STANDARD_TANK,
    GNB: STANDARD_TANK,
    // Melee
    DRG: MELEE_MAIMING,
    MNK: {
        ...MELEE_STRIKING,
        traits: [
            {
                minLevel: 1,
                maxLevel: 19,
                apply: hasteTrait(5),
            },
            {
                minLevel: 20,
                maxLevel: 39,
                apply: hasteTrait(10),
            },
            {
                minLevel: 40,
                maxLevel: 75,
                apply: hasteTrait(15),
            },
            {
                minLevel: 76,
                apply: hasteTrait(20),
            }],
    },
    NIN: {
        ...MELEE_SCOUTING,
        traits: [{
            apply: hasteTrait(15),
        },
        ],
    },
    SAM: {
        ...MELEE_STRIKING,
        gcdDisplayOverrides: (level) => {
            if (level < 78) {
                return [{
                    shortLabel: 'GCD',
                    longLabel: '2.5s GCD w/ Fuka',
                    description: 'GCD recast time w/ Fuka',
                    gcdTime: 2.5,
                    attackType: 'Weaponskill',
                    buffHaste: 10,
                    basis: 'sks',
                    isPrimary: true,
                }];
            }
            else {
                return [{
                    shortLabel: 'GCD',
                    longLabel: '2.5s GCD w/ Fuka',
                    description: 'GCD recast time w/ Fuka',
                    gcdTime: 2.5,
                    attackType: 'Weaponskill',
                    buffHaste: 13, // Enhanced Fugetsu and Fuka
                    basis: 'sks',
                    isPrimary: true,
                }];
            }
        },
    },
    RPR: MELEE_MAIMING,
    VPR: {
        ...MELEE_SCOUTING,
        gcdDisplayOverrides() {
            return [{
                shortLabel: 'GCD',
                longLabel: '2.5s GCD w/ Swiftscaled',
                description: '2.5s GCD with swiftscaled buff',
                gcdTime: 2.5,
                attackType: 'Weaponskill',
                buffHaste: 15,
                basis: 'sks',
                isPrimary: true,
            }];
        },
    },
    BST: {
        ...MELEE_STRIKING,
        offhand: true,
        minLevel: 50,
        maxLevel: 50,
        // TODO: centralize this since we need it for BLU too
        extraItemFilter: item => item.equipLvl <= 50 && item.stats.strength > 0 || item.stats.extraMainStat > 0,
        defaultPartyBonus: 1,
    },
    // Ranged
    BRD: STANDARD_RANGED,
    MCH: STANDARD_RANGED,
    DNC: {
        ...STANDARD_RANGED,
        aaPotency: MELEE_AUTO_POTENCY,
    },
    // Caster
    BLM: STANDARD_CASTER,
    SMN: STANDARD_CASTER,
    RDM: {
        ...STANDARD_CASTER,
        // irrelevantSubstats: ['skillspeed', 'tenacity', 'piety'],
    },
    BLU: {
        ...STANDARD_CASTER,
        minLevel: 50,
        maxLevel: 80,
        traitMulti: (level, attackType) => attackType === 'Auto-attack' ? 1.0 : 1.5, // Maim and Mend V
        // BLU having 50/60 support means a ton of junk would be included. BLU's WD is based on Int, so just filter out anything without Int except weapons.
        extraItemFilter: (item) => item.stats.intelligence > 0 || item.stats.extraMainStat > 0 || item.displayGearSlotName === 'Weapon',
        defaultPartyBonus: 1,
    },
    PCT: STANDARD_CASTER,

    MIN: STANDARD_DOL,
    BTN: STANDARD_DOL,
    FSH: STANDARD_DOL,

    ALC: STANDARD_DOH,
    ARM: STANDARD_DOH,
    BSM: STANDARD_DOH,
    CRP: STANDARD_DOH,
    CUL: STANDARD_DOH,
    GSM: STANDARD_DOH,
    LTW: STANDARD_DOH,
    WVR: STANDARD_DOH,

};

export const JOB_IDS: Record<JobName, number> = {
    CRP: 8,
    BSM: 9,
    ARM: 10,
    GSM: 11,
    LTW: 12,
    WVR: 13,
    ALC: 14,
    CUL: 15,
    MIN: 16,
    BTN: 17,
    FSH: 18,

    PLD: 19,
    MNK: 20,
    WAR: 21,
    DRG: 22,
    BRD: 23,
    WHM: 24,
    BLM: 25,
    SMN: 27,
    SCH: 28,
    NIN: 30,
    MCH: 31,
    DRK: 32,
    AST: 33,
    SAM: 34,
    RDM: 35,
    BLU: 36,
    GNB: 37,
    DNC: 38,
    RPR: 39,
    SGE: 40,
    VPR: 41,
    PCT: 42,
    BST: 43,
};

/**
 * Clan/race-specific stats
 *
 * TODO: All of this can be xivapi
 */
export const RACE_STATS: Record<RaceName, RawStats> = {
    // Elezen
    'Duskwight': new RawStats({
        vitality: -1,
        intelligence: 3,
        mind: 1,
    }),
    'Wildwood': new RawStats({
        dexterity: 3,
        vitality: -1,
        intelligence: 2,
        mind: -1,
    }),
    // Miqo
    "Seekers of the Sun": new RawStats({
        strength: 2,
        dexterity: 3,
        intelligence: -1,
        mind: -1,
    }),
    "Keepers of the Moon": new RawStats({
        strength: -1,
        dexterity: 2,
        vitality: -2,
        intelligence: 1,
        mind: 3,
    }),
    // Roe
    "Sea Wolf": new RawStats({
        strength: 2,
        dexterity: -1,
        vitality: 3,
        intelligence: -2,
        mind: 1,
    }),
    Hellsguard: new RawStats({
        strength: 0,
        dexterity: -2,
        vitality: 3,
        intelligence: 0,
        mind: 2,
    }),
    // Hroth
    "The Lost": new RawStats({
        strength: 3,
        dexterity: -3,
        vitality: 3,
        intelligence: -3,
        mind: 3,
    }),
    Helion: new RawStats({
        strength: 3,
        dexterity: -3,
        vitality: 3,
        intelligence: -3,
        mind: 3,
    }),
    // Hyur
    Highlander: new RawStats({
        strength: 3,
        dexterity: 0,
        vitality: 2,
        intelligence: -2,
        mind: 0,
    }),
    Midlander: new RawStats({
        strength: 2,
        dexterity: -1,
        vitality: 0,
        intelligence: 3,
        mind: -1,
    }),
    // Lala
    Plainsfolk: new RawStats({
        strength: -1,
        dexterity: 3,
        vitality: -1,
        intelligence: 2,
        mind: 0,
    }),
    Dunesfolk: new RawStats({
        strength: -1,
        dexterity: 1,
        vitality: -2,
        intelligence: 2,
        mind: 3,
    }),
    // Viera
    Rava: new RawStats({
        strength: 0,
        dexterity: 3,
        vitality: -2,
        intelligence: 1,
        mind: 1,
    }),
    Veena: new RawStats({
        strength: -1,
        dexterity: 0,
        vitality: -1,
        intelligence: 3,
        mind: 2,
    }),
    // Au Ra
    Xaela: new RawStats({
        strength: 3,
        dexterity: 0,
        vitality: 2,
        intelligence: 0,
        mind: -2,
    }),
    Raen: new RawStats({
        strength: -1,
        dexterity: 2,
        vitality: -1,
        intelligence: 0,
        mind: 3,
    }),
};

/**
 * Level-specific stat modifiers
 */
export const LEVEL_STATS: Record<SupportedLevel, LevelStats> = {
    50: {
        level: 50,
        baseMainStat: 202,
        baseSubStat: 341,
        levelDiv: 341,
        hp: 1400,
        hpScalar: {
            Tank: 15.5,
            other: 11.2,
        },
        mainStatPowerMod: {
            Tank: 56,
            other: 75,
        },
    },
    60: {
        level: 60,
        baseMainStat: 218,
        baseSubStat: 354,
        levelDiv: 600,
        hp: 1500,
        hpScalar: {
            Tank: 17.5,
            other: 12.9,
        },
        mainStatPowerMod: {
            Tank: 91,
            other: 114,
        },
    },
    70: {
        level: 70,
        baseMainStat: 292,
        baseSubStat: 364,
        levelDiv: 900,
        hp: 1700,
        hpScalar: {
            Tank: 18.8,
            other: 14,
        },
        mainStatPowerMod: {
            Tank: 105,
            other: 125,
        },
    },
    80: {
        level: 80,
        baseMainStat: 340,
        baseSubStat: 380,
        levelDiv: 1300,
        hp: 2000,
        hpScalar: {
            Tank: 26.6,
            other: 18.8,
        },
        mainStatPowerMod: {
            Tank: 115,
            other: 165,
        },
    },
    90: {
        level: 90,
        baseMainStat: 390,
        baseSubStat: 400,
        levelDiv: 1900,
        hp: 3000,
        hpScalar: {
            Tank: 34.6,
            other: 24.3,
        },
        mainStatPowerMod: {
            Tank: 156,
            other: 195,
        },
    },
    100: {
        level: 100,
        // Verified
        baseMainStat: 440,
        // Updated
        baseSubStat: 420,
        // Updated
        levelDiv: 2780,
        // Verified
        hp: 4000,
        hpScalar: {
            Tank: 43,
            other: 30.1,
        },
        mainStatPowerMod: {
            // Verified per Mahdi
            Tank: 190,
            // Verified per Mahdi
            other: 237,
        },
    },
};

const defaultItemDispBase = {
    showNq: false,
    higherRelics: true,
    minILvlFood: 770,
    maxILvlFood: 999,
    showOneStatFood: false,
    showHidden: false,
} as const satisfies Partial<ItemDisplaySettings>;

/**
 * Numbers governing the minimum/maximum item levels to request from xivapi, as well as default display settings.
 */
export const LEVEL_ITEMS: Record<SupportedLevel, LevelItemInfo> = {
    50: {
        minILvl: 50,
        maxILvl: 999,
        defaultIlvlSync: 135,
        minILvlFood: 250,
        maxILvlFood: 999,
        minMateria: 4,
        maxMateria: 4,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            minILvl: 115,
            maxILvl: 135,
        },
    },
    60: {
        minILvl: 135,
        maxILvl: 999,
        defaultIlvlSync: 275,
        minILvlFood: 250,
        maxILvlFood: 999,
        minMateria: 4,
        maxMateria: 5,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            minILvl: 250,
            maxILvl: 275,
        },
    },
    70: {
        minILvl: 290,
        maxILvl: 999,
        defaultIlvlSync: 405,
        minILvlFood: 250,
        // No reason to cap food - it isn't level-bound.
        // You can use 90 food at 70.
        maxILvlFood: 999,
        minMateria: 5,
        maxMateria: 6,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            minILvl: 380,
            maxILvl: 405,
        },
    },
    80: {
        minILvl: 430,
        maxILvl: 999,
        defaultIlvlSync: 535,
        minILvlFood: 380,
        maxILvlFood: 999,
        minMateria: 7,
        maxMateria: 8,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            // Defaults appropriate for TEA since it is the most common reason to be making
            // a level 80 gear set.
            // There is a BLU-specific override since BLU's only level 80 weapons are 530,
            // see below.
            minILvl: 450,
            maxILvl: 475,
        },
    },
    // DAWNTRAIL TODO: cap off level 90 items
    90: {
        // Would expect 570, but it has those 560 scaling artifacts
        minILvl: 560,
        maxILvl: 999,
        defaultIlvlSync: 665,
        minILvlFood: 570,
        maxILvlFood: 999,
        minMateria: 7,
        maxMateria: 10,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            minILvl: 640,
            maxILvl: 665,
        },
    },
    100: {
        minILvl: 640,
        maxILvl: 999,
        minILvlFood: 640,
        maxILvlFood: 999,
        minMateria: 9,
        maxMateria: 12,
        defaultDisplaySettings: {
            ...defaultItemDispBase,
            // Raise this when more gear is available
            minILvl: 770,
            maxILvl: 999,
        },
    },
};

const BLU_ITEM_DISPLAY = {
    ...LEVEL_ITEMS[80].defaultDisplaySettings,
    minILvl: 520,
    maxILvl: 535,
} as const satisfies ItemDisplaySettings;

const DOH_DOL_ITEM_DISPLAY = {
    ...LEVEL_ITEMS[100].defaultDisplaySettings,
    minILvl: 700,
    // This controls potions as well, so needs to currently be 665
    minILvlFood: 660,
} as const satisfies ItemDisplaySettings;

export function getDefaultDisplaySettings(level: SupportedLevel, job: JobName, isync: number | undefined): Readonly<ItemDisplaySettings> {
    if (job === 'BLU' && level === JOB_DATA.BLU.maxLevel) {
        return BLU_ITEM_DISPLAY;
    }
    if (JOB_DATA[job]?.type !== 'Combat') {
        return DOH_DOL_ITEM_DISPLAY;
    }
    // Make a defensive copy - there was a bug where this could get modified and would affect subsequent defaults
    const out = {
        ...LEVEL_ITEMS[level].defaultDisplaySettings,
    };
    // Special logic for current-content sync
    if (isync !== undefined && level === CURRENT_MAX_LEVEL) {
        out.minILvl = isync - 5;
        out.maxILvl = isync;
    }
    return out;
}

export function getLevelStats(level: SupportedLevel) {
    if (level) {
        return LEVEL_STATS[level];
    }
    else {
        console.error("Invalid level!");
        return LEVEL_STATS[90];
    }
}

export function getClassJobStats(job: JobName) {
    return JOB_DATA[job];
}

export function getRaceStats(race: RaceName | undefined) {
    if (race) {
        return RACE_STATS[race];
    }
    else {
        return EMPTY_STATS;
    }
}

// Are these still needed? This is done server-side now.
export const ARTIFACT_ITEM_LEVELS = [
    290,
    430,
    560,
    690,
];

export const BASIC_TOME_GEAR_ILVLS = [
    310,
    440,
    570,
    700,
];

export const RAID_TIER_ILVLS = [
    340, 370, 400,
    470, 500, 530,
    600, 630, 660,
    730, 760, 790,
] as const as readonly number[];

export function formatAcquisitionSource(source: GearAcquisitionSource): string | null {
    switch (source) {
        case "augtome":
            return "Aug. Tome";
        case "augcrafted":
            return "Aug. Crafted";
        case "normraid":
            return "Normal Raid";
        case "extrial":
            return "Ex. Trial";
        case "alliance":
            return "Alliance Raid";
        case "fieldoperation":
            return "Field operation";
        case "deepdungeon":
            return "Deep Dungeon";
        case "other":
            return null;
    }
    return source[0].toUpperCase() + source.substring(1);
}

export const defaultItemDisplaySettings: Readonly<ItemDisplaySettings> = {
    minILvl: 680,
    maxILvl: 999,
    minILvlFood: 770,
    maxILvlFood: 999,
    higherRelics: true,
    showNq: false,
    showOneStatFood: false,
    showHidden: false,
} as const;

export const MAX_PARTY_BONUS: PartyBonusAmount = 5;
