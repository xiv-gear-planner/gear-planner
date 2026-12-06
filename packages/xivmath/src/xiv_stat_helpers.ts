import type {STATS} from './xiv_stat_constants';
import type {
    MateriaStatInfo,
    StatInfo,
    StatInfoByNumericId,
    StatInfoDecl,
    StatInfoId,
    StatInfoKeyById,
    StatInfoRecord,
    StatInfoSortKey,
    StatInfoValuesForMathAndJobType,
    StatJobType,
    StatMatching,
    StatMathType
} from './xiv_stat_types';

/**
 * Assemble full stat metadata from declarations by filling in each record key
 * and adding a job-type relevance predicate.
 */
export function createStatInfoRecord<const Declarations extends Record<string, StatInfoDecl>>(
    declarations: Declarations
): StatInfoRecord<Declarations> {
    const entries = Object.entries(declarations).map(([key, declaration]) => [
        key,
        {
            ...declaration,
            key,
            isRelevantTo: (jobType: StatJobType) => declaration.relevantJobTypes.includes(jobType),
            isSubStat: declaration.statMathType === 'sub' || declaration.statMathType === 'fake-main',
        },
    ]);
    return Object.fromEntries(entries) as StatInfoRecord<Declarations>;
}

/**
 * Sort stat metadata stably, treating missing sort orders as zero.
 *
 * Since this is a stable sort, elements with equal sort keys are ordered by their declaration order in
 * {@link STATS}.
 */
function getOrderedStatInfo(stats: readonly StatInfo[], sortBy?: StatInfoSortKey | null): StatInfo[] {
    const expanded: {
        stat: StatInfo,
        order: number,
        sourceOrder: number,
    }[] = [];

    stats.forEach((stat, sourceOrder) => {
        const configuredOrder = sortBy ? stat.sortOrderOverrides?.[sortBy] : undefined;
        expanded.push({
            stat,
            order: configuredOrder ?? 0,
            sourceOrder,
        });
    });

    return expanded
        .sort((left, right) => left.order - right.order || left.sourceOrder - right.sourceOrder)
        .map(entry => entry.stat);
}

/**
 * Filter and sort stat metadata, returning the matched stat keys.
 */
export function getStatKeys<MatchedStat extends StatInfo>(
    stats: readonly StatInfo[],
    predicate: (stat: StatInfo) => stat is MatchedStat,
    sortBy?: StatInfoSortKey
): MatchedStat['key'][] {
    return getOrderedStatInfo(stats, sortBy)
        .filter(predicate)
        .map(stat => stat.key as MatchedStat['key']);
}

/**
 * Map each stat to a value and return a record indexed by stat key.
 */
export function mapAllStats<MatchedStat extends StatInfo, Value>(
    stats: readonly MatchedStat[],
    mapperFunc: (stat: MatchedStat) => Value
): Record<MatchedStat['key'], Value> {
    return Object.fromEntries(stats.map(stat => [stat.key, mapperFunc(stat)])) as Record<MatchedStat['key'], Value>;
}

/**
 * Create a guard for stats with one of the requested calculation types.
 */
export function hasMathTypeIn<MathType extends StatMathType>(
    ...mathTypes: readonly MathType[]
): (stat: StatInfo) => stat is StatMatching<'statMathType', MathType> {
    return (stat): stat is StatMatching<'statMathType', MathType> =>
        mathTypes.some(mathType => mathType === stat.statMathType);
}

/**
 * Create a guard for stats matching one of the requested calculation types and a job type.
 */
export function hasMathTypeAndJobType<MathType extends StatMathType, JobType extends StatJobType>(
    mathTypes: readonly MathType[],
    jobType: JobType
): (stat: StatInfo) => stat is StatInfoValuesForMathAndJobType<MathType, JobType> {
    return (stat): stat is StatInfoValuesForMathAndJobType<MathType, JobType> =>
        mathTypes.some(mathType => mathType === stat.statMathType)
        && stat.isRelevantTo(jobType);
}

/**
 * Type guard for stats that can be granted by materia.
 */
export function isMateriaRelevantStat(stat: StatInfo): stat is MateriaStatInfo {
    return stat.materiaRelevant;
}

/**
 * Create a lookup function that converts BaseParam IDs to stat keys.
 */
export function createStatById(statInfoById: StatInfoByNumericId) {
    return function statById<Id extends number>(id: Id): StatInfoKeyById<Id> {
        return statInfoById[id as StatInfoId]?.key as StatInfoKeyById<Id>;
    };
}

/**
 * Create a lookup function for BLU weapon damage values indexed by gear intelligence.
 */
export function createBluWdFromInt(table: readonly (readonly number[])[]) {
    return function bluWdfromInt(gearIntStat: number): number {
        for (let i = 0; i < table.length; i++) {
            if (gearIntStat < table[i][0]) {
                return table[Math.max(0, i - 1)][1];
            }
        }
        return table[table.length - 1][1];
    };
}

