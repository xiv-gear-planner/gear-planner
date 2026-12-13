import {expect} from 'chai';
import {
    ALL_COMBAT_NORMAL_STATS,
    ALL_COMBAT_SUB_STATS,
    ALL_SUB_STATS,
    COMBAT_FAKE_MAIN_STATS,
    COMBAT_MAIN_STATS,
    COMBAT_SPECIAL_SUB_STATS,
    COMBAT_STAT_DISPLAY_ORDER,
    DefaultMateriaFillPrio,
    MATERIA_SUBSTAT_KEYS,
    statById,
    STATS
} from '../xivconstants';
import type {StatInfo} from '../xiv_stat_types';
import {getStatKeys, hasMathTypeAndJobType, hasMathTypeIn} from '../xiv_stat_helpers';

type SortKey = 'display' | 'defaultMateriaPrio';

function orderedKeys(predicate: (stat: StatInfo) => boolean, sortBy?: SortKey) {
    return (Object.values(STATS) as StatInfo[])
        .map((stat, sourceOrder) => ({
            stat,
            sourceOrder,
            order: sortBy ? stat.sortOrderOverrides?.[sortBy] ?? 0 : 0,
        }))
        .sort((left, right) => left.order - right.order || left.sourceOrder - right.sourceOrder)
        .filter(entry => predicate(entry.stat))
        .map(entry => entry.stat.key);
}

describe('stat metadata', () => {
    it('derives stat lists and their ordering from the metadata', () => {
        expect(COMBAT_MAIN_STATS).to.deep.equal(orderedKeys(stat => stat.statMathType === 'true-main' && stat.relevantJobTypes.includes('Combat')));
        expect(COMBAT_FAKE_MAIN_STATS).to.deep.equal(orderedKeys(stat => stat.statMathType === 'fake-main' && stat.relevantJobTypes.includes('Combat')));
        expect(COMBAT_SPECIAL_SUB_STATS).to.deep.equal(orderedKeys(stat => stat.statMathType === 'sub' && stat.relevantJobTypes.includes('Combat')));
        expect(ALL_COMBAT_SUB_STATS).to.deep.equal(orderedKeys(stat => (stat.statMathType === 'fake-main' || stat.statMathType === 'sub') && stat.relevantJobTypes.includes('Combat')));
        expect(ALL_COMBAT_NORMAL_STATS).to.deep.equal(orderedKeys(stat => stat.statMathType !== 'other' && stat.relevantJobTypes.includes('Combat')));
        expect(COMBAT_STAT_DISPLAY_ORDER).to.deep.equal(orderedKeys(
            stat => stat.statMathType !== 'other' && stat.relevantJobTypes.includes('Combat'),
            'display'
        ));
        expect(getStatKeys(Object.values(STATS), hasMathTypeIn('true-main', 'fake-main', 'sub'), 'display'))
            .to.deep.equal(orderedKeys(stat => stat.statMathType !== 'other', 'display'));
        expect(getStatKeys(Object.values(STATS), hasMathTypeAndJobType(['sub'], 'DoH')))
            .to.deep.equal(orderedKeys(stat => stat.statMathType === 'sub' && stat.relevantJobTypes.includes('DoH')));
        expect(getStatKeys(Object.values(STATS), hasMathTypeAndJobType(['sub'], 'DoL')))
            .to.deep.equal(orderedKeys(stat => stat.statMathType === 'sub' && stat.relevantJobTypes.includes('DoL')));
        expect(ALL_SUB_STATS).to.deep.equal(orderedKeys(stat => stat.statMathType === 'fake-main' || stat.statMathType === 'sub'));
        expect(MATERIA_SUBSTAT_KEYS).to.deep.equal(orderedKeys(stat => stat.materiaRelevant, 'display'));
        expect(DefaultMateriaFillPrio).to.deep.equal(orderedKeys(stat => stat.materiaRelevant, 'defaultMateriaPrio'));
    });

    // it('derives labels and abbreviations from the metadata in declaration order', () => {
    //     expect(STAT_FULL_NAMES).to.deep.equal(Object.fromEntries(
    //         Object.entries(STATS).map(([key, stat]) => [key, stat.fullName])
    //     ));
    //     expect(STAT_ABBREVIATIONS).to.deep.equal(Object.fromEntries(
    //         Object.entries(STATS).map(([key, stat]) => [key, stat.abbreviation])
    //     ));
    // });

    it('maps record keys and BaseParam IDs to their metadata', () => {
        Object.entries(STATS).forEach(([recordKey, stat]) => {
            expect(stat.key).to.equal(recordKey);
            expect(statById(stat.rowId)).to.equal(recordKey);
        });
        expect(statById(36)).to.equal(undefined);
        expect(statById(999)).to.equal(undefined);
    });

    it('reports job-type relevance from the declaration metadata', () => {
        (Object.values(STATS) as StatInfo[]).forEach(stat => {
            (['Combat', 'DoH', 'DoL'] as const).forEach(jobType => {
                expect(stat.isRelevantTo(jobType)).to.equal(stat.relevantJobTypes.includes(jobType));
            });
        });
    });
});
