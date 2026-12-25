const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const sourcePath = path.join(
    __dirname,
    '..',
    'zepp_export',
    'dashboard',
    'static',
    'monthly-stress-phases.js'
);
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), context);
const phases = context.window.MonthlyStressPhases;

function phaseSet(date, sleep, wakeSleep) {
    return Object.fromEntries(
        phases.createDailyPhases(date, sleep, wakeSleep).map(phase => [phase.key, phase])
    );
}

function records(...readings) {
    return [{ readings: readings.map(([time, value]) => ({ time, value })) }];
}

test('keeps the configured phase times at the 30-minute boundaries', () => {
    const result = phaseSet('2026-12-05', {
        start: '2026-12-05T22:45:00',
        end: '2026-12-06T06:45:00',
    });

    assert.equal(result.sleep.start, 22.25);
    assert.equal(result.sleep.end, 30.25);
    assert.equal(result.evening.end, 22);
    assert.equal(result.meditation.start, 6.5);
});

test('extends evening and sleep for a late bedtime and selects readings to the actual boundary', () => {
    const result = phaseSet('2026-12-05', {
        start: '2026-12-05T22:50:00',
        end: '2026-12-06T06:30:00',
    });
    const currentDay = records(
        ['22:44', 10],
        ['22:46', 20],
        ['22:49', 30],
        ['22:50', 40],
        ['23:00', 50]
    );
    const nextDay = records(['06:14', 60], ['06:15', 70]);

    assert.equal(result.evening.end, 22 + 50 / 60);
    assert.equal(result.sleep.start, 22 + 50 / 60);
    assert.equal(phases.collectPhaseValues(currentDay, null, result.evening).readings, 3);

    const sleepValues = phases.collectPhaseValues(currentDay, nextDay, result.sleep);
    assert.equal(sleepValues.readings, 3);
    assert.equal(sleepValues.average, 50);
});

test('moves meditation to a late wake and shifts morning to avoid overlap', () => {
    const sleep = {
        start: '2026-12-05T22:15:00',
        end: '2026-12-06T07:00:00',
    };
    const sleepNight = phaseSet('2026-12-05', sleep);
    const wakeDay = phaseSet('2026-12-06', null, sleep);

    assert.equal(phases.getSleepPhaseDate(sleep), '2026-12-05');
    assert.equal(phases.getWakePhaseDate(sleep), '2026-12-06');
    assert.equal(sleepNight.sleep.end, 31);
    assert.equal(wakeDay.meditation.start, 7);
    assert.equal(wakeDay.meditation.end, 8.5);
    assert.equal(wakeDay.morning.start, 8.5);
    assert.equal(wakeDay.meditation.end, wakeDay.morning.start);

    const meditationValues = phases.collectPhaseValues(
        records(
            ['06:59', 10],
            ['07:00', 20],
            ['08:25', 30],
            ['08:29', 40],
            ['08:30', 50]
        ),
        null,
        wakeDay.meditation
    );
    assert.equal(meditationValues.readings, 3);
    assert.equal(meditationValues.average, 30);

    const sleepValues = phases.collectPhaseValues(
        records(['22:15', 10]),
        records(['06:44', 20], ['06:45', 30], ['06:59', 40], ['07:00', 50]),
        sleepNight.sleep
    );
    assert.equal(sleepValues.readings, 4);
    assert.equal(sleepValues.average, 25);
});

test('ignores early sleep times and incomplete or invalid sleep periods', () => {
    const early = phaseSet('2026-12-05', {
        start: '2026-12-05T22:00:00',
        end: '2026-12-06T06:00:00',
    });
    const incomplete = phaseSet('2026-12-05', {
        start: '2026-12-05T23:15:00',
    });
    const invalid = phaseSet('2026-12-05', {
        start: 'not-a-time',
        end: '2026-12-06T07:00:00',
    });

    for (const result of [early, incomplete, invalid]) {
        assert.equal(result.sleep.start, 22.25);
        assert.equal(result.sleep.end, 30.25);
        assert.equal(result.evening.end, 22);
        assert.equal(result.meditation.start, 6.5);
    }
});
