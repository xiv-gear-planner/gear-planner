import {
    createBluWdFromInt,
    createStatById,
    createStatInfoRecord,
    getStatKeys,
    hasMathTypeAndJobType,
    hasMathTypeIn,
    isMateriaRelevantStat
} from './xiv_stat_helpers';
import type {
    MateriaStatInfoKey,
    SpecialStatInfo,
    SpecialStatKey,
    StatInfoByNumericId,
    StatInfoDecl,
    StatInfoKeysByMathType,
    StatInfoKeysForMathAndJobType,
    StatInfoRecord,
    StatInfoValues
} from './xiv_stat_types';

const STAT_INFO_DECLARATIONS = {
    // Main Stats
    strength: {
        statMathType: 'true-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Strength',
        abbreviation: 'STR',
        rowId: 1,
    },
    dexterity: {
        statMathType: 'true-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Dexterity',
        abbreviation: 'DEX',
        rowId: 2,
    },
    intelligence: {
        statMathType: 'true-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Intelligence',
        abbreviation: 'INT',
        rowId: 4,
    },
    mind: {
        statMathType: 'true-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Mind',
        abbreviation: 'MND',
        rowId: 5,
    },
    vitality: {
        statMathType: 'true-main',
        relevantJobTypes: ['Combat', 'DoH', 'DoL'],
        materiaRelevant: false,
        fullName: 'Vitality',
        abbreviation: 'VIT',
        rowId: 3,
        sortOrderOverrides: {
            display: -5,
        },
    },

    // Sub stats

    determination: {
        statMathType: 'fake-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Determination',
        abbreviation: 'DET',
        rowId: 44,
        sortOrderOverrides: {
            display: 3,
            defaultMateriaPrio: 5,
        },
    },
    piety: {
        statMathType: 'fake-main',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Piety',
        abbreviation: 'PIE',
        rowId: 6,
        sortOrderOverrides: {
            display: 6,
            defaultMateriaPrio: 6,
        },
    },

    crit: {
        statMathType: 'sub',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Critical Hit',
        abbreviation: 'CRT',
        rowId: 27,
        sortOrderOverrides: {
            display: 1,
            defaultMateriaPrio: 3,
        },
    },
    dhit: {
        statMathType: 'sub',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Direct Hit',
        abbreviation: 'DHT',
        rowId: 22,
        sortOrderOverrides: {
            display: 2,
            defaultMateriaPrio: 4,
        },
    },
    spellspeed: {
        statMathType: 'sub',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Spell Speed',
        abbreviation: 'SpS',
        rowId: 46,
        sortOrderOverrides: {
            display: 4,
            defaultMateriaPrio: 1,
        },
    },
    skillspeed: {
        statMathType: 'sub',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Skill Speed',
        abbreviation: 'SkS',
        rowId: 45,
        sortOrderOverrides: {
            display: 5,
            defaultMateriaPrio: 2,
        },
    },
    tenacity: {
        statMathType: 'sub',
        relevantJobTypes: ['Combat'],
        materiaRelevant: true,
        fullName: 'Tenacity',
        abbreviation: 'TNC',
        rowId: 19,
        sortOrderOverrides: {
            display: 7,
            defaultMateriaPrio: 7,
        },
    },

    // DoH stats
    craftsmanship: {
        statMathType: 'sub',
        relevantJobTypes: ['DoH'],
        materiaRelevant: true,
        fullName: 'Craftsmanship',
        abbreviation: 'Cms',
        rowId: 70,
        sortOrderOverrides: {
            defaultMateriaPrio: 9,
        },
    },
    control: {
        statMathType: 'sub',
        relevantJobTypes: ['DoH'],
        materiaRelevant: true,
        fullName: 'Control',
        abbreviation: 'Ctr',
        rowId: 71,
        sortOrderOverrides: {
            defaultMateriaPrio: 10,
        },
    },
    cp: {
        statMathType: 'sub',
        relevantJobTypes: ['DoH'],
        materiaRelevant: true,
        fullName: 'Crafting Points',
        abbreviation: 'CP',
        rowId: 11,
        sortOrderOverrides: {
            defaultMateriaPrio: 8,
        },
    },

    // DoL stats
    perception: {
        statMathType: 'sub',
        relevantJobTypes: ['DoL'],
        materiaRelevant: true,
        fullName: 'Perception',
        abbreviation: 'Pc',
        rowId: 73,
        sortOrderOverrides: {
            defaultMateriaPrio: 13,
        },
    },
    gathering: {
        statMathType: 'sub',
        relevantJobTypes: ['DoL'],
        materiaRelevant: true,
        fullName: 'Gathering',
        abbreviation: 'Gt',
        rowId: 72,
        sortOrderOverrides: {
            defaultMateriaPrio: 12,
        },
    },
    gp: {
        statMathType: 'sub',
        relevantJobTypes: ['DoL'],
        materiaRelevant: true,
        fullName: 'Gathering Points',
        abbreviation: 'GP',
        rowId: 10,
        sortOrderOverrides: {
            defaultMateriaPrio: 11,
        },
    },

    // Misc stats
    hp: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Hit Points',
        abbreviation: 'HP',
        rowId: 7,
    },
    wdPhys: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Weapon Damage (Physical)',
        abbreviation: 'WDp',
        rowId: 12,
    },
    wdMag: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Weapon Damage (Magical)',
        abbreviation: 'WDm',
        rowId: 13,
    },
    weaponDelay: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Auto-Attack Delay',
        abbreviation: 'Dly',
        rowId: 14,
    },
    defenseMag: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Magic Defense',
        abbreviation: 'MD',
        rowId: 24,
    },
    defensePhys: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Defense',
        abbreviation: 'DEF',
        rowId: 21,
    },
    gearHaste: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Gear Haste',
        abbreviation: 'Hst',
        rowId: 47,
    },
    extraMainStat: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Extra Main Stat',
        abbreviation: 'MA',
        rowId: 55,
    },
    extraSecondaryStat: {
        statMathType: 'other',
        relevantJobTypes: ['Combat'],
        materiaRelevant: false,
        fullName: 'Extra Secondary Stat',
        abbreviation: 'SA',
        rowId: 56,
    },
} as const satisfies Record<string, StatInfoDecl>;

/**
 * Literal stat declarations used to derive stat keys and declaration-based
 * type filters.
 */
export type StatInfoDeclarations = typeof STAT_INFO_DECLARATIONS;

/**
 * Main record of stat metadata, keyed by each stat's `RawStats` key.
 *
 * The declaration order is the default order used by derived lists when no sort override is requested.
 *
 * This type declaration enforces that each value's `key` field matches its record key.
 */
const STAT_INFO_INTERNAL: StatInfoRecord<typeof STAT_INFO_DECLARATIONS> = createStatInfoRecord(STAT_INFO_DECLARATIONS);

export const STATS = STAT_INFO_INTERNAL;

export const STAT_INFO_VALUES = Object.values(STATS) as StatInfoValues[];

/**
 * Combat true main stats used by stat calculations.
 */
export const COMBAT_MAIN_STATS: readonly StatInfoKeysForMathAndJobType<'true-main', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['true-main'], 'Combat')
);

/**
 * Combat substats treated as main stats by stat calculations.
 */
export const COMBAT_FAKE_MAIN_STATS: readonly StatInfoKeysForMathAndJobType<'fake-main', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['fake-main'], 'Combat')
);

/**
 * Combat substats that receive substat-specific stat calculation treatment.
 */
export const COMBAT_SPECIAL_SUB_STATS: readonly StatInfoKeysForMathAndJobType<'sub', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['sub'], 'Combat')
);

/**
 * Combat fake main stats and substats, in metadata declaration order.
 */
export const ALL_COMBAT_SUB_STATS: readonly StatInfoKeysForMathAndJobType<'fake-main' | 'sub', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['fake-main', 'sub'], 'Combat')
);

/**
 * Combat main stats and substats, excluding stats classified as `other`.
 */
export const ALL_COMBAT_NORMAL_STATS: readonly StatInfoKeysForMathAndJobType<'true-main' | 'fake-main' | 'sub', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['true-main', 'fake-main', 'sub'], 'Combat')
);

/**
 * Combat stats in display order, excluding stats classified as `other`.
 */
export const COMBAT_STAT_DISPLAY_ORDER: StatInfoKeysForMathAndJobType<'true-main' | 'fake-main' | 'sub', 'Combat'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeAndJobType(['true-main', 'fake-main', 'sub'], 'Combat'),
    'display'
);

/**
 * All fake main stats and true substats, in declaration order.
 */
export const ALL_SUB_STATS: StatInfoKeysByMathType<'fake-main' | 'sub'>[] = getStatKeys(
    STAT_INFO_VALUES,
    hasMathTypeIn('fake-main', 'sub')
);

/**
 * Materia-relevant stats in display order.
 */
export const MATERIA_SUBSTAT_KEYS: MateriaStatInfoKey[] = getStatKeys(
    STAT_INFO_VALUES,
    isMateriaRelevantStat,
    'display'
);

/**
 * Materia-eligible stats in the order used to fill materia automatically.
 */
export const DefaultMateriaFillPrio: MateriaStatInfoKey[] = getStatKeys(
    STAT_INFO_VALUES,
    isMateriaRelevantStat,
    'defaultMateriaPrio'
);


const STAT_INFO_BY_ID = Object.fromEntries(
    Object.values(STATS).map(stat => [stat.rowId, stat])
) as unknown as StatInfoByNumericId;

/**
 * Convert from a BaseParam ID to the actual stat.
 *
 * @param id The ID
 * @returns The stat key, or undefined if the ID is unknown
 */
export const statById = createStatById(STAT_INFO_BY_ID);

export const BASE_GP = 400;
export const BASE_CP = 180;

/**
 * BLU intelligence stat to weapon damage modifier lookup table in [INT, WD] format
 */
const BLU_INT_WD = [
    [0, 12], [9, 13], [10, 14], [11, 15], [12, 16], [13, 18], [14, 20], [16, 21],
    [17, 22], [18, 23], [19, 24], [20, 26], [21, 27], [23, 28], [24, 29], [26, 30],
    [29, 31], [30, 32], [32, 33], [34, 34], [36, 35], [38, 36], [40, 37], [44, 38],
    [46, 39], [49, 40], [52, 41], [54, 42], [58, 43], [61, 44], [62, 46], [65, 47],
    [66, 48], [67, 49], [70, 50], [72, 51], [73, 52], [74, 53], [77, 54], [78, 55],
    [79, 56], [81, 57], [94, 58], [140, 59], [160, 60], [180, 61], [230, 62],
    [250, 63], [280, 64], [320, 65], [350, 66], [360, 67], [380, 68], [400, 69],
    [420, 70], [440, 71], [460, 72], [480, 73], [500, 74], [510, 75], [530, 76],
    [550, 77], [570, 78], [590, 79], [620, 80], [650, 81], [680, 82], [710, 83],
    [740, 84], [750, 85], [770, 86], [790, 87], [810, 88], [830, 89], [860, 90],
    [880, 91], [900, 92], [930, 93], [960, 94], [990, 95], [1030, 96], [1060, 97],
    [1080, 98], [1110, 99], [1140, 100], [1170, 101], [1200, 102], [1230, 103],
    [1260, 104], [1290, 105],
    // TODO: the following are predicted values for lvl90 BLU, will need to be verified
    [1340, 106], [1360, 107], [1390, 111], [1510, 113], [1590, 115], [1680, 117],
    [1780, 119], [1880, 121], [1980, 123], [2090, 125], [2200, 127], [2320, 129],
    [2410, 131],
] as const as readonly (readonly number[])[];

/**
 * Lookup a BLU weapon damage modifier value for a given intelligence stat value.
 *
 * @param gearIntStat Intelligence stat from gear only (excludes all modifiers).
 * @returns BLU weapon damage modifier.
 */
export const bluWdfromInt = createBluWdFromInt(BLU_INT_WD);

export const SPECIAL_STAT_KEYS = ['OccultCrescent', 'Bozja', 'Eureka', 'Crucible'] as const;

export const SPECIAL_STATS_MAPPING: Record<SpecialStatKey, SpecialStatInfo> = {
    Eureka: {
        level: 70,
        ilvls: [300],
        showHaste: true,
    },
    Bozja: {
        level: 80,
        ilvls: [430],
        showHaste: true,
    },
    OccultCrescent: {
        level: 100,
        ilvls: [700],
        showHaste: false,
    },
    Crucible: {
        level: 50,
        ilvls: [135],
        showHaste: false,
    },
};
