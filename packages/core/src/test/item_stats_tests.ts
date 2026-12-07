import {CharacterGearSet, previewItemStatDetail} from "../gear";
import {EwRelicStatModel, GearItem, RawStatKey, RawStats} from "@xivgear/xivmath/geartypes";
import {expect} from 'chai';
import {NewApiDataManager} from "../datamanager_new";
import {ALL_COMBAT_JOBS, JOB_DATA, COMBAT_MAIN_STATS} from "@xivgear/xivmath/xivconstants";
import {HEADLESS_SHEET_PROVIDER} from "../sheet";


describe('Individual item math', () => {
    describe('previewItemStatDetail', () => {
        it('can handle a normal unmelded item', () => {
            const stats = new RawStats({crit: 200});
            const statCaps = new RawStats({crit: 250});
            const preview = previewItemStatDetail({
                stats: stats,
                statCaps: statCaps,
                unsyncedVersion: this,
                isSyncedDown: false,
            } as unknown as GearItem, 'crit');
            expect(preview.mode).to.equal('unmelded');
            expect(preview.cap).to.equal(250);
            expect(preview.effectiveAmount).to.equal(200);
            expect(preview.fullAmount).to.equal(200);
            expect(preview.overcapAmount).to.equal(0);
        });
        it('can handle a normal downsynced item', () => {
            const stats = new RawStats({crit: 200});
            const statCaps = new RawStats({crit: 250});
            const syncedStats = new RawStats({crit: 180});
            const syncedStatCaps = new RawStats({crit: 180});
            const preview = previewItemStatDetail({
                stats: syncedStats,
                statCaps: syncedStatCaps,
                unsyncedVersion: {
                    stats: stats,
                    statCaps: statCaps,
                },
                isSyncedDown: true,
            } as GearItem, 'crit');
            expect(preview.mode).to.equal('synced-down');
            expect(preview.cap).to.equal(180);
            expect(preview.effectiveAmount).to.equal(180);
            expect(preview.fullAmount).to.equal(200);
            expect(preview.overcapAmount).to.equal(20);
        });
        it('can handle a downsynced item where the stat in question is not capped', () => {
            const stats = new RawStats({crit: 150});
            const statCaps = new RawStats({crit: 250});
            const syncedStats = new RawStats({crit: 150});
            const syncedStatCaps = new RawStats({crit: 180});
            const preview = previewItemStatDetail({
                stats: syncedStats,
                statCaps: syncedStatCaps,
                unsyncedVersion: {
                    stats: stats,
                    statCaps: statCaps,
                },
                isSyncedDown: true,
            } as GearItem, 'crit');
            expect(preview.mode).to.equal('unmelded');
            expect(preview.cap).to.equal(180);
            expect(preview.effectiveAmount).to.equal(150);
            expect(preview.fullAmount).to.equal(150);
            expect(preview.overcapAmount).to.equal(0);
        });

    });
});

// TODO: add more tests for the gear sheet as a whole after untangling

describe('bug #695 - offhands have wrong stats', () => {
    // This test validates our stat cap calculation logic by verifying that all known items have
    // a big substat exactly equal to their cap
    ALL_COMBAT_JOBS.forEach(job => {
        it(`all normal items for ${job} have big stat, main stat, vitality === stat cap`, async () => {
            const dm = new NewApiDataManager([job], 100, undefined);
            await dm.loadData();
            const failures: string[] = [];
            dm.allItems.forEach(item => {
                // Don't care about items below what the job would be interested in.
                if (item.ilvl < JOB_DATA[job].minLevel) {
                    return;
                }
                if (item.isCustomRelic) {
                    return;
                }
                if (item.isNqVersion) {
                    // TODO: is there a specific pattern we can use for NQ?
                    return;
                }
                if (item.id === 34455 || item.id === 34474) {
                    // Known issue with this specific PLD 1H+Shield
                    return;
                }
                // Due to BLU's lower minimum level, it will pick up a lot of items that offer the wrong main stat.
                // It is expected that these mismatch, because a caster will have a lower value on non-int main stats.
                if (job === 'BLU' && item.stats.intelligence === 0) {
                    // return;
                }
                const primarySub = item.primarySubstat!;
                const primarySubValue = item.stats[primarySub];
                const primarySubCap = item.statCaps[primarySub];
                if (primarySubValue !== primarySubCap) {
                    // hall of the novice ring
                    if (item.id === 44410) {
                        return;
                    }
                    // A few ilvls have different caps for dhit and tenacity
                    if (primarySub === 'dhit' || primarySub === 'tenacity') {
                        const ilvlSyncInfo = dm.getIlvlSyncInfo(item.ilvl)!;
                        const thisCap = ilvlSyncInfo.substatCap(item.occGearSlotName, primarySub, item.meldParamIndex);
                        // The cap for the "normal" substats
                        const normalCap = ilvlSyncInfo.substatCap(item.occGearSlotName, 'crit', item.meldParamIndex);
                        if (thisCap !== normalCap && primarySubValue === normalCap) {
                            return;
                        }
                    }
                    failures.push(`Item ${item.name} i${item.ilvl} (${item.id}, ${item.occGearSlotName}) has substat ${primarySub} ${primarySubValue} !== ${primarySubCap} (computed cap)`);
                }
                // This includes vitality
                COMBAT_MAIN_STATS.forEach(mainStat => {
                    const value = item.stats[mainStat];
                    if (value === 0) {
                        return;
                    }
                    if (mainStat === 'vitality') {
                        // return;
                    }
                    const cap = item.statCaps[mainStat];
                    // See bug #715
                    if (item.ilvl === 380
                        && (item.usableByJob('WHM') || item.usableByJob('RDM'))
                        && (item.occGearSlotName === 'Head' || item.occGearSlotName === 'Hand' || item.occGearSlotName === 'Feet')
                        && mainStat === 'vitality'
                    ) {
                        // return;
                    }
                    if (mainStat === 'vitality' && item.jobs.length > 15) {
                        // Preorder earrings/rings - these seem to not follow the pattern exactly
                        if (item.ilvl === 290 && item.stats.vitality === 46) {
                            return;
                        }
                        else if (item.ilvl === 430 && item.stats.vitality === 80) {
                            return;
                        }
                        else if (item.ilvl === 560 && item.stats.vitality === 115) {
                            return;
                        }
                        else if (item.ilvl === 690 && item.stats.vitality === 214) {
                            return;
                        }
                    }
                    if (value !== cap) {
                        if (mainStat === 'vitality' && Math.abs(value - cap!) === 1) {
                            // Acceptable margin of error since a lot of these items don't sync as expected
                            return;
                        }
                        if (item.id === 6111
                            // Lower level crafter/gathering items
                            || (item.meldParamIndex === 9 && item.ilvl <= 150)
                        ) {
                            return;
                        }
                        if (item.name.endsWith(" Officer's Overcoat")) {
                            return;
                        }
                        failures.push(`Item ${item.name} i${item.ilvl} (${item.id}, ${item.occGearSlotName}) has mainstat ${mainStat} ${value} !== ${cap} (computed cap)`);
                    }
                });
                const defStats: RawStatKey[] = ["defensePhys", "defenseMag"];
                defStats.forEach(defStat => {
                    const value = item.stats[defStat];
                    if (value === 0) {
                        return;
                    }
                    const cap = item.statCaps[defStat];
                    // For some reason, the cap is 0, but the actual value is 1 for accessories.
                    if (value === 0 || value === 1) {
                        return;
                    }
                    // Exclude some specific items
                    if (item.ilvl <= 150
                        // Warlord's Crown
                        || item.id === 6109
                        || (item.name.startsWith("Field Commander's") && item.ilvl === 160)
                        || (item.name.includes("Lieutenant's") && item.ilvl === 100)
                    ) {
                        return;
                    }
                    // Allow a margin of error of one unless we find a confirmed-wrong case.
                    if (Math.abs(value - cap!) > 1) {
                        failures.push(`Item ${item.name} i${item.ilvl} (${item.id}, ${item.occGearSlotName}) has defstat ${defStat} ${value} !== ${cap} (computed cap)`);
                    }

                });
            });
            if (failures.length > 0) {
                throw Error(failures.join('\n'));
            }
        }).timeout(30_000);

    });
});

describe('Feature 24 - support items that give primary/secondary stat directly such as pre-order earrings', () => {


    describe('NIN 430', () => {
        const sheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'main stat test sheet', 'NIN', 80, 430, true);
        before(async function () {
            this.timeout(30_000);
            await sheet.load();
            sheet.partyBonus = 0;
        });
        // in-game NIN: 78 main/79 dh/80 vit /79 det
        it('Supports primary and secondary stats', () => {
            // Menphina's earring (i430 - no sync)
            const menphina = sheet.itemById(33648)!;
            expect(menphina.stats.extraMainStat).to.equal(78);
            expect(menphina.stats.extraSecondaryStat).to.equal(79);
            expect(menphina.stats.vitality).to.equal(80);
            expect(menphina.stats.determination).to.equal(79);
            expect(menphina.primarySubstat).to.eq('determination');
            expect(menphina.secondarySubstat).to.be.null;
            const set = new CharacterGearSet(sheet);
            const statsBefore = set.computedStats;
            const dexterityBefore = statsBefore.dexterity;
            const dhitBefore = statsBefore.dhit;
            expect(dexterityBefore).to.equal(374);
            expect(dhitBefore).to.equal(380);
            set.setEquip("Ears", menphina);
            const statsAfter = set.computedStats;
            const dexterityAfter = statsAfter.dexterity;
            const dhitAfter = statsAfter.dhit;
            expect(dexterityAfter).to.eq(374 + 78);
            expect(dhitAfter).to.eq(380 + 79);
        });
        // in-game NIN: 71 main/79 dh/72 vit /79 det
        it('Respects ilvl downsync', () => {
            // Azeyma's earring (i560 - should be synced)
            const azeyma = sheet.itemById(41081)!;
            // Post-refactor - this allways returns the full amounts
            expect(azeyma.stats.extraMainStat).to.equal(78);
            expect(azeyma.stats.extraSecondaryStat).to.equal(79);
            expect(azeyma.stats.vitality).to.equal(72);
            expect(azeyma.stats.determination).to.equal(79);
            expect(azeyma.unsyncedVersion.stats.extraMainStat).to.equal(115);
            expect(azeyma.unsyncedVersion.stats.extraSecondaryStat).to.equal(111);
            expect(azeyma.unsyncedVersion.stats.vitality).to.equal(115);
            expect(azeyma.unsyncedVersion.stats.determination).to.equal(111);
            expect(azeyma.primarySubstat).to.eq('determination');
            expect(azeyma.secondarySubstat).to.be.null;

            const set = new CharacterGearSet(sheet);
            // These are folded into the real stat that they represent, so they should be zero here
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'extraMainStat');
                expect(mainEff.effectiveAmount).to.equal(0);
                const secEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'extraSecondaryStat');
                expect(secEff.effectiveAmount).to.equal(0);
            }
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'dexterity');
                expect(mainEff.effectiveAmount).to.equal(71);
                const secEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'dhit');
                expect(secEff.effectiveAmount).to.equal(79);
            }

            const statsBefore = set.computedStats;
            const dexterityBefore = statsBefore.dexterity;
            const dhitBefore = statsBefore.dhit;
            expect(dexterityBefore).to.equal(374);
            expect(dhitBefore).to.equal(380);

            set.setEquip("Ears", azeyma);

            const effective = set.getSlotEffectiveStats('Ears');
            expect(effective.dexterity).to.eq(71);
            expect(effective.dhit).to.eq(79);

            const statsAfter = set.computedStats;
            const dexterityAfter = statsAfter.dexterity;
            const dhitAfter = statsAfter.dhit;
            expect(dexterityAfter).to.eq(374 + 71);
            expect(dhitAfter).to.eq(380 + 79);
        });

        it('Does not treat said items as custom relics', () => {
            const menphina = sheet.itemById(33648)!;
            expect(menphina.isCustomRelic).to.equal(false);
        });
    }).timeout(30_000);

    // TODO: add 425
    describe('SGE 430', () => {
        const sheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'main stat test sheet', 'SGE', 80, 430, true);
        before(async function () {
            this.timeout(30_000);
            await sheet.load();
            sheet.partyBonus = 0;
        });
        // in-game SGE: 78 main/79 piety/80 vit/79 det
        it('Supports primary and secondary stats', () => {
            // Menphina's earring (i430 - no sync)
            const menphina = sheet.itemById(33648)!;
            expect(menphina.stats.extraMainStat).to.equal(78);
            expect(menphina.stats.extraSecondaryStat).to.equal(79);
            expect(menphina.stats.vitality).to.equal(80);
            expect(menphina.stats.determination).to.equal(79);
            expect(menphina.primarySubstat).to.eq('determination');
            expect(menphina.secondarySubstat).to.be.null;
            const set = new CharacterGearSet(sheet);
            const statsBefore = set.computedStats;
            const mindBefore = statsBefore.mind;
            const pietyBefore = statsBefore.piety;
            expect(mindBefore).to.equal(391);
            expect(pietyBefore).to.equal(340);
            set.setEquip("Ears", menphina);
            const statsAfter = set.computedStats;
            const mindAfter = statsAfter.mind;
            const pietyAfter = statsAfter.piety;
            expect(mindAfter).to.eq(391 + 78);
            expect(pietyAfter).to.eq(340 + 79);
        });
        // in-game SGE: 71 main/71 piety/72 vit/79 det
        it('Respects ilvl downsync', () => {
            // Azeyma's earring (i560 - should be synced)
            const azeyma = sheet.itemById(41081)!;
            expect(azeyma.stats.extraMainStat).to.equal(78);
            expect(azeyma.stats.extraSecondaryStat).to.equal(79);
            expect(azeyma.stats.vitality).to.equal(72);
            expect(azeyma.stats.determination).to.equal(79);
            expect(azeyma.unsyncedVersion.stats.extraMainStat).to.equal(115);
            expect(azeyma.unsyncedVersion.stats.extraSecondaryStat).to.equal(111);
            expect(azeyma.unsyncedVersion.stats.vitality).to.equal(115);
            expect(azeyma.unsyncedVersion.stats.determination).to.equal(111);
            expect(azeyma.primarySubstat).to.eq('determination');
            expect(azeyma.secondarySubstat).to.be.null;

            const set = new CharacterGearSet(sheet);
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'extraMainStat');
                expect(mainEff.effectiveAmount).to.equal(0);
                expect(mainEff.mode).to.equal('unmelded');
                const secEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'extraSecondaryStat');
                expect(secEff.effectiveAmount).to.equal(0);
                expect(secEff.mode).to.equal('unmelded');
            }
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'mind');
                expect(mainEff.effectiveAmount).to.equal(71);
                expect(mainEff.fullAmount).to.equal(115);
                expect(mainEff.mode).to.equal('synced-down');
                const secEff = set.getEquipStatDetail(set.toEquippedItem(azeyma), 'piety');
                expect(secEff.effectiveAmount).to.equal(71);
                expect(secEff.mode).to.equal('synced-down');
                expect(secEff.fullAmount).to.equal(111);
            }

            const statsBefore = set.computedStats;
            const mindBefore = statsBefore.mind;
            const pietyBefore = statsBefore.piety;
            expect(mindBefore).to.equal(391);
            expect(pietyBefore).to.equal(340);

            set.setEquip("Ears", azeyma);

            const effective = set.getSlotEffectiveStats('Ears');
            expect(effective.mind).to.eq(71);
            expect(effective.piety).to.eq(71);

            const statsAfter = set.computedStats;
            const mindAfter = statsAfter.mind;
            const pietyAfter = statsAfter.piety;
            expect(mindAfter).to.eq(391 + 71);
            expect(pietyAfter).to.eq(340 + 71);
        });

        it('Does not treat said items as custom relics', () => {
            const menphina = sheet.itemById(33648)!;
            expect(menphina.isCustomRelic).to.equal(false);
        });
    }).timeout(30_000);
    describe('SGE 425', () => {
        const sheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'main stat test sheet', 'SGE', 80, 425, true);
        before(async function () {
            this.timeout(30_000);
            await sheet.load();
            sheet.partyBonus = 0;
        });
        // in-game SGE: 71 main/71 piety/72 vit/79 det
        it('Respects ilvl downsync', () => {
            // Menphina's earring (i430 - should be synced)
            const menphina = sheet.itemById(33648)!;
            // Actual values in-game:
            // 72 vit, 69 mind, 78 det, 70 piety

            // 77 is same as a high ilvl earring
            expect(menphina.stats.extraMainStat).to.equal(77);
            expect(menphina.stats.extraSecondaryStat).to.equal(78);
            expect(menphina.stats.vitality).to.equal(72);
            expect(menphina.stats.determination).to.equal(78);
            expect(menphina.unsyncedVersion.stats.extraMainStat).to.equal(78);
            expect(menphina.unsyncedVersion.stats.extraSecondaryStat).to.equal(79);
            expect(menphina.unsyncedVersion.stats.vitality).to.equal(80);
            expect(menphina.unsyncedVersion.stats.determination).to.equal(79);
            expect(menphina.primarySubstat).to.eq('determination');
            expect(menphina.secondarySubstat).to.be.null;

            const set = new CharacterGearSet(sheet);
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(menphina), 'extraMainStat');
                expect(mainEff.effectiveAmount).to.equal(0);
                expect(mainEff.mode).to.equal('unmelded');
                const secEff = set.getEquipStatDetail(set.toEquippedItem(menphina), 'extraSecondaryStat');
                expect(secEff.effectiveAmount).to.equal(0);
                expect(secEff.mode).to.equal('unmelded');
            }
            {
                const mainEff = set.getEquipStatDetail(set.toEquippedItem(menphina), 'mind');
                expect(mainEff.effectiveAmount).to.equal(69);
                expect(mainEff.fullAmount).to.equal(78);
                expect(mainEff.mode).to.equal('synced-down');
                const secEff = set.getEquipStatDetail(set.toEquippedItem(menphina), 'piety');
                expect(secEff.effectiveAmount).to.equal(70);
                expect(secEff.mode).to.equal('synced-down');
                expect(secEff.fullAmount).to.equal(79);
            }

            const statsBefore = set.computedStats;
            const mindBefore = statsBefore.mind;
            const pietyBefore = statsBefore.piety;
            expect(mindBefore).to.equal(391);
            expect(pietyBefore).to.equal(340);

            set.setEquip("Ears", menphina);

            const effective = set.getSlotEffectiveStats('Ears');
            expect(effective.mind).to.eq(69);
            expect(effective.piety).to.eq(70);

            const statsAfter = set.computedStats;
            const mindAfter = statsAfter.mind;
            const pietyAfter = statsAfter.piety;
            expect(mindAfter).to.eq(391 + 69);
            expect(pietyAfter).to.eq(340 + 70);
        });

        it('Does not treat said items as custom relics', () => {
            const menphina = sheet.itemById(33648)!;
            expect(menphina.isCustomRelic).to.equal(false);
        });
    }).timeout(30_000);
});

describe('Custom relic detection', () => {
    const bluSheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'relic test BLU', 'BLU', 50, 135, false);
    const pldSheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'relic test PLD', 'PLD', 90, 665, false);
    before(async function () {
        this.timeout(30_000);
        await Promise.all([bluSheet.load(), pldSheet.load()]);
    });
    it('detects PLD items as relics correctly', () => {
        // Relic Sword
        expect(pldSheet.itemById(40932)!.isCustomRelic).to.eq(true);
        // Relic Shield
        expect(pldSheet.itemById(40951)!.isCustomRelic).to.eq(true);
        // Non-relic sword
        expect(pldSheet.itemById(40165)!.isCustomRelic).to.eq(false);
        // Non-relic shield
        expect(pldSheet.itemById(40184)!.isCustomRelic).to.eq(false);
        // Pre-order earrings
        const menphina = pldSheet.itemById(33648)!;
        expect(menphina.isCustomRelic).to.equal(false);
    });
    it('detects BLU items correctly', () => {
        // eslint-disable-next-line no-constant-condition
        if (true) {
            // TODO: re-enable this test once issues from BST are fixed
            return;
        }
        // Random 1-rarity item
        // Disabled because this is now getting filtered out
        // expect(bluSheet.itemById(11958).isCustomRelic).to.eq(false);
        expect(bluSheet.itemById(11958)).to.be.undefined;
        // Pentameld item
        expect(bluSheet.itemById(10922)!.isCustomRelic).to.eq(false);
        // Aetherial item
        // expect(bluSheet.itemById(13417).isCustomRelic).to.eq(false);
        expect(bluSheet.itemById(13417)).to.be.undefined;
        // Normal item
        expect(bluSheet.itemById(8922)!.isCustomRelic).to.eq(false);
        // Should pick up weapons despite them not having INT
        expect(bluSheet.itemById(41700)!.isCustomRelic).to.eq(false);
        // Should pick up the level 50 weapon
        expect(bluSheet.itemById(24551)!.isCustomRelic).to.eq(false);
    });

});

describe('Custom relic issues', () => {
    const pldSheet = HEADLESS_SHEET_PROVIDER.fromScratch(undefined, 'relic test PLD', 'PLD', 100, undefined, false);
    before(async function () {
        this.timeout(30_000);
        await pldSheet.load();
    });
    it('has correct PLD 100 weapon stats', () => {
        const phantomSword = pldSheet.itemById(51000)!;
        expect(phantomSword.isCustomRelic).to.equal(true);
        const relic = phantomSword.relicStatModel as EwRelicStatModel;
        expect(relic.type).to.equal('ewrelic');
        expect(relic.largeValue).to.equal(319);
        expect(relic.smallValue).to.equal(76);
    });
    it('has correct PLD 100 shield stats', () => {
        const phantomShield = pldSheet.itemById(51021)!;
        expect(phantomShield.isCustomRelic).to.equal(true);
        const relic = phantomShield.relicStatModel as EwRelicStatModel;
        expect(relic.type).to.equal('ewrelic');
        expect(relic.largeValue).to.equal(128);
        expect(relic.smallValue).to.equal(32);

    });

});
