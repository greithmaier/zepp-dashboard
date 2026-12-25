(function (global) {
    const BASE_PHASES = [
        { key: 'sleep', label: 'Sleep', start: 22.25, end: 30.25, expectedMinutes: 480 },
        { key: 'meditation', label: 'Meditation', start: 6.5, end: 8, expectedMinutes: 90 },
        { key: 'morning', label: 'Morning', start: 8, end: 12, expectedMinutes: 240 },
        { key: 'afternoon', label: 'Afternoon', start: 12, end: 16, expectedMinutes: 240 },
        { key: 'evening', label: 'Evening', start: 16, end: 22, expectedMinutes: 360 },
    ];

    function getSleepPhaseDate(sleep) {
        if (!sleep || typeof sleep.start !== 'string') return null;

        const sleepStart = new Date(sleep.start);
        if (Number.isNaN(sleepStart.getTime())) return null;

        const phaseDate = new Date(sleepStart);
        const startHour = sleepStart.getHours() + sleepStart.getMinutes() / 60;
        if (startHour < 6.25) {
            phaseDate.setDate(phaseDate.getDate() - 1);
        }
        const year = phaseDate.getFullYear();
        const month = String(phaseDate.getMonth() + 1).padStart(2, '0');
        const day = String(phaseDate.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function getWakePhaseDate(sleep) {
        if (!sleep || typeof sleep.end !== 'string') return null;
        const wakeTime = new Date(sleep.end);
        if (Number.isNaN(wakeTime.getTime())) return null;

        const year = wakeTime.getFullYear();
        const month = String(wakeTime.getMonth() + 1).padStart(2, '0');
        const day = String(wakeTime.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function getOffsetHours(timestamp, date) {
        const [year, month, day] = date.split('-').map(Number);
        const localTime = new Date(timestamp);
        if (Number.isNaN(localTime.getTime())) return null;

        const phaseDateUtc = Date.UTC(year, month - 1, day);
        const localTimeUtc = Date.UTC(
            localTime.getFullYear(),
            localTime.getMonth(),
            localTime.getDate(),
            localTime.getHours(),
            localTime.getMinutes(),
            localTime.getSeconds()
        );
        return (localTimeUtc - phaseDateUtc) / (60 * 60 * 1000);
    }

    function stressReadingHour(time) {
        if (typeof time === 'number') {
            const date = new Date(time);
            if (Number.isNaN(date.getTime())) return null;
            return date.getHours() + date.getMinutes() / 60;
        }

        if (typeof time === 'string') {
            const clockTime = time.match(/^(\d{1,2}):(\d{2})/);
            if (clockTime) {
                const hour = Number(clockTime[1]);
                const minutes = Number(clockTime[2]);
                if (hour < 24 && minutes < 60) return hour + minutes / 60;
                return null;
            }

            const date = new Date(time);
            if (Number.isNaN(date.getTime())) return null;
            return date.getHours() + date.getMinutes() / 60;
        }

        return null;
    }

    function collectPhaseValues(records, nextRecords, phase) {
        const values = [];

        function collect(source, dayOffset) {
            if (!Array.isArray(source)) return;
            source.forEach(record => {
                if (!record || !Array.isArray(record.readings)) return;
                record.readings.forEach(reading => {
                    if (reading.value === null || reading.value === undefined) return;
                    const hour = stressReadingHour(reading.time);
                    const phaseHour = hour === null ? null : hour + dayOffset * 24;
                    const value = Number(reading.value);
                    if (phaseHour === null || phaseHour < phase.start || phaseHour >= phase.end ||
                        !Number.isFinite(value) || value < 0 || value > 100) return;
                    values.push(value);
                });
            });
        }

        collect(records, 0);
        collect(nextRecords, 1);
        if (values.length < 3) return null;

        const estimatedMinutes = values.length * 5;
        return {
            average: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
            coverage: Math.min(100, Math.round((estimatedMinutes / phase.expectedMinutes) * 100)),
            readings: values.length,
        };
    }

    function setDuration(phase) {
        phase.expectedMinutes = Math.max(0, Math.round((phase.end - phase.start) * 60));
    }

    function createDailyPhases(date, sleep, wakeSleep) {
        const phases = BASE_PHASES.map(phase => ({ ...phase }));
        const sleepPhase = phases.find(phase => phase.key === 'sleep');
        const eveningPhase = phases.find(phase => phase.key === 'evening');
        const meditationPhase = phases.find(phase => phase.key === 'meditation');
        const morningPhase = phases.find(phase => phase.key === 'morning');

        if (sleep && typeof sleep.start === 'string' && typeof sleep.end === 'string') {
            const sleepStart = getOffsetHours(sleep.start, date);
            const sleepEnd = getOffsetHours(sleep.end, date);
            if (sleepStart !== null && sleepEnd !== null && sleepEnd > sleepStart) {
                if (sleepStart > 22.75) {
                    sleepPhase.start = sleepStart;
                    eveningPhase.end = sleepStart;
                    setDuration(sleepPhase);
                    setDuration(eveningPhase);
                }
                if (sleepEnd > 30.75) {
                    sleepPhase.end = sleepEnd;
                    setDuration(sleepPhase);
                }
            }
        }

        if (wakeSleep && typeof wakeSleep.end === 'string') {
            const wakeTime = getOffsetHours(wakeSleep.end, date);
            if (wakeTime !== null && wakeTime > 6.75) {
                meditationPhase.start = wakeTime;
                meditationPhase.end = wakeTime + 1.5;
                setDuration(meditationPhase);
                morningPhase.start = Math.min(meditationPhase.end, morningPhase.end);
                setDuration(morningPhase);
            }
        }
        return phases;
    }

    global.MonthlyStressPhases = {
        BASE_PHASES,
        collectPhaseValues,
        createDailyPhases,
        getSleepPhaseDate,
        getWakePhaseDate,
        stressReadingHour,
    };
})(window);
