import type {RawStatKey} from './geartypes';
import type {SPECIAL_STAT_KEYS, StatInfoDeclarations} from './xiv_stat_constants';
import type {Assert, TypeEqual} from '@xivgear/util/util_types';

/**
 * The way a stat factors into various computations.
 *
 * `true-main` represents a true main stat, `fake-main` represents a substat
 * calculated like a main stat, `sub` represents a normal substat, and `other`
 * covers stats with unique calculations such as weapon damage or haste.
 */
export type StatMathType = 'true-main' | 'fake-main' | 'sub' | 'other';

/**
 * Job types to which a stat is relevant.
 */
export type StatJobType = 'Combat' | 'DoH' | 'DoL';

/**
 * Stat metadata as declared in the master record, before its key and relevance
 * predicate are derived from the record key and `relevantJobTypes`.
 */
export type StatInfoDecl = {
    /**
     * What type of stat this is.
     */
    statMathType: StatMathType,
    /**
     * Job types where this stat is relevant.
     */
    relevantJobTypes: readonly StatJobType[],
    /**
     * Whether this stat appears on materia.
     */
    materiaRelevant: boolean,
    /**
     * User-facing full name of the stat. Should ideally either match the in-game UI, or be a shortened form, unless
     * additional clarification is needed (e.g. differentiating types of haste). May contain spaces.
     *
     * @example 'Determination'
     */
    fullName: string,
    /**
     * Short form used in interfaces where space is at a premium.
     *
     * @example 'det'
     */
    abbreviation: string,
    /**
     * The stat's BaseParam row ID.
     */
    rowId: number,
    /**
     * Optional ordering overrides for parts of the UI where we display a variety of stats.
     *
     * These are treated as the primary sort order, with an unspecified value being treated as zero. The declaration
     * order in the stats record effectively becomes the secondary order, so two items with the same relevant
     * `sortOrderOverrides` value will be sorted by their declaration order.
     */
    sortOrderOverrides?: {
        /**
         * Controls the order in stat display lists, including `COMBAT_STAT_DISPLAY_ORDER` and `MateriaSubstats`.
         *
         * This is the default display order on the UI. However, many parts of the UI may use their own hardcoded
         * ordering.
         */
        display?: number,
        /**
         * Controls the order in `DefaultMateriaFillPrio`.
         *
         * SkS/SpS is generally first here, because otherwise the GCD-based autofilling is unlikely to work the way
         * the user would intuitively expect it to function.
         */
        defaultMateriaPrio?: number,
    },
};

/**
 * Metadata associated with a stat key, including fields derived from its
 * declaration and record key.
 */
interface StatInfoValue<Key extends string> extends StatInfoDecl {
    /**
     * The key used for this stat in `RawStats`.
     *
     * Should start with a lowercase letter and contain only letters.
     *
     * @example 'crit'
     */
    readonly key: Key,
    /**
     * Whether this stat is relevant to the requested job type.
     */
    isRelevantTo: (jobType: StatJobType) => boolean,
    /**
     * Whether this stat is a substat. Includes substats that use the mainstat math (fake-main) but not 'other' stats.
     */
    isSubStat: boolean,
}

/**
 * Stat metadata whose key is one of the keys declared in the master stat
 * declarations.
 */
export type StatInfo<Key extends StatKey = StatKey> = StatInfoValue<Key>;

/**
 * A keyed record of stat declarations enriched with their key and relevance
 * predicate while preserving each declaration's literal field types.
 */
export type StatInfoRecord<Declarations extends Record<string, StatInfoDecl>> = {
    [Key in Extract<keyof Declarations, string>]: Declarations[Key] & StatInfoValue<Key>
};

/**
 * Union of keys in the master stat declarations.
 */
export type StatKey = keyof StatInfoDeclarations;

type StatInfoKey = keyof StatInfo;

type StatInfoValueForKey<Key extends StatKey> = StatInfoDeclarations[Key] & StatInfo<Key>;

/**
 * Stat metadata values whose selected field's type matches `V`.
 *
 * @typeParam K - The metadata field to inspect.
 * @typeParam V - The type that the selected field must extend.
 */
export type StatMatching<K extends StatInfoKey, V> = {
    [Key in StatKey]: StatInfoValueForKey<Key>[K] extends V
        ? StatInfoValueForKey<Key>
        : never;
}[StatKey];

/**
 * Stat keys where a given field matches a given value.
 *
 * @typeParam K - The metadata field to inspect.
 * @typeParam V - The type that the selected field must extend.
 */
type StatInfoDeclarationKey = keyof StatInfoDeclarations[StatKey];

type StatKeyMatching<K extends StatInfoDeclarationKey, V> = {
    [Key in StatKey]: StatInfoDeclarations[Key][K] extends V ? Key : never;
}[StatKey];

/**
 * Union of stat metadata values from the master record.
 */
export type StatInfoValues = {
    [Key in StatKey]: StatInfoValueForKey<Key>;
}[StatKey];

/**
 * Selects a sort order override.
 */
export type StatInfoSortKey = keyof NonNullable<StatInfo['sortOrderOverrides']>;

/**
 * Keys of stats with the requested calculation type.
 */
export type StatInfoKeysByMathType<MathType extends StatMathType> = StatKeyMatching<'statMathType', MathType>;

/**
 * Metadata values matching both a calculation type and a relevant job type.
 */
export type StatInfoValuesForMathAndJobType<MathType extends StatMathType, JobType extends StatJobType> = {
    [Key in StatKey]: StatInfoDeclarations[Key]['statMathType'] extends MathType
        ? Extract<JobType, StatInfoDeclarations[Key]['relevantJobTypes'][number]> extends never
            ? never
            : StatInfoValueForKey<Key>
        : never;
}[StatKey];

/**
 * Keys of stats matching both a calculation type and a relevant job type.
 *
 * @internal Used as a type helper for stat lists, not as a schema definition.
 */
export type StatInfoKeysForMathAndJobType<MathType extends StatMathType, JobType extends StatJobType> = {
    [Key in StatKey]: StatInfoDeclarations[Key]['statMathType'] extends MathType
        ? Extract<JobType, StatInfoDeclarations[Key]['relevantJobTypes'][number]> extends never
            ? never
            : Key
        : never;
}[StatKey];

export type MateriaStatInfo = StatMatching<'materiaRelevant', true>;

/**
 * Keys of stats that can be granted by materia.
 */
export type MateriaStatInfoKey = StatKeyMatching<'materiaRelevant', true>;

/**
 * Verify that declaration-filtered materia keys match the corresponding stat
 * metadata values.
 */
// used only as type assertion
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type MateriaStatInfoKeyTypeAssertion = Assert<TypeEqual<MateriaStatInfoKey, MateriaStatInfo['key']>>;

/**
 * Union of keys for special stat environments.
 */
export type SpecialStatKey = (typeof SPECIAL_STAT_KEYS)[number];

/**
 * Extra rules associated with a special stat environment.
 */
export type SpecialStatInfo = {
    level: number;
    ilvls: number[];
    showHaste: boolean;
};

/**
 * Numeric BaseParam IDs represented by the master stat record.
 */
export type StatInfoId = StatMatching<'rowId', number>['rowId'];

/**
 * Stat metadata indexed by its numeric BaseParam ID.
 */
export type StatInfoByNumericId = {
    [Id in StatInfoId]: StatMatching<'rowId', Id>;
};

/**
 * Stat metadata selected by a numeric BaseParam ID type.
 */
type StatInfoById<Id extends number> = number extends Id
    ? StatMatching<'rowId', StatInfoId> | undefined
    : (Id extends StatInfoId ? StatMatching<'rowId', Id> : undefined);

/**
 * Stat key selected by a numeric BaseParam ID type.
 */
export type StatInfoKeyById<Id extends number> = number extends Id
    ? StatKey | undefined
    : (Id extends StatInfoId
        ? StatMatching<'rowId', Id>['key']
        : undefined);

/**
 * Keep metadata keys aligned with the still-separate RawStatKey type.
 */
// used only as type assertion
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type StatInfoKeyMatchesRawStatKey = Assert<TypeEqual<StatKey, RawStatKey>>;

/**
 * Verify that metadata-derived numeric ID types stay precise.
 */
// used only as type assertion
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type StatInfoIdTypeAssertions = [
    Assert<TypeEqual<keyof StatInfoByNumericId, StatInfoId>>,
    Assert<TypeEqual<StatInfoByNumericId[StatInfoId]['rowId'], StatInfoId>>,
    Assert<TypeEqual<StatInfoById<1>['rowId'], 1>>,
    Assert<TypeEqual<StatInfoKeyById<1>, StatMatching<'rowId', 1>['key']>>,
];
