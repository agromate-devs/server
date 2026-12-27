import tzdata from 'tzdata';

// Rows of the IANA database as described in the README of the tzdata package. Every value is a string
type Zone = [offset: string, rule: string, format: string, ...unknown[]]; // offset: minutes to add to local time to get UTC
type Time = [hours: string, minutes: string, seconds: string, type: 's' | 'u' | null];
type Rule = [from: string, to: string, unused: string, month: string, day: string, time: Time, save: string, letter: string];

const zones = tzdata.zones as unknown as Record<string, Zone[] | string>; // A string is a link to another zone
const rules = tzdata.rules as unknown as Record<string, Rule[]>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MINUTES = 24 * 60;

const saveOf = (rule: Rule): number => +rule[6];

/** Formats minutes as h or h:mm, with the sign only if negative. */
function formatTime(minutes: number): string {
    const abs = Math.abs(minutes);
    const mm = abs % 60;
    return `${minutes < 0 ? '-' : ''}${Math.floor(abs / 60)}${mm ? ':' + String(mm).padStart(2, '0') : ''}`;
}

/** Abbreviation of a zone (e.g. CEST), from its format: "CE%sT", "GMT/BST" or "%z" (the numeric offset). */
function formatName(format: string, offset: number, rule: Rule | undefined, isDst: boolean): string {
    const letter = rule === undefined || rule[7] === '-' ? '' : rule[7];
    const abs = Math.abs(offset);
    const numeric = (offset > 0 ? '-' : '+') + String(Math.floor(abs / 60)).padStart(2, '0')
        + (abs % 60 ? String(abs % 60).padStart(2, '0') : '');

    const [standard, daylight = standard] = format.split('/');
    const name = (isDst ? daylight : standard).replace('%s', letter).replace('%z', numeric);
    return /^[A-Za-z]+$/.test(name) ? name : `<${name}>`;
}

/**
 * Converts the date of a rule to the POSIX format Mmonth.week.day/time.
 *
 * @param rule - Rule that starts at the date
 * @param offset - Standard offset of the zone
 * @param previousSave - Minutes of DST before the date: POSIX times are in the local time in use before the change
 */
function formatTransition([, , , month, day, [hours, minutes, , type]]: Rule, offset: number, previousSave: number): string {
    let time = +hours * 60 + +minutes;
    if (type === 'u') time -= offset;
    if (type === 'u' || type === 's') time += previousSave;

    let week = 5; // Last week of the month, e.g. "lastSun"
    let weekday = DAYS.indexOf(day.replace('last', '').slice(0, 3));
    const limit = /([<>])=(\d+)$/.exec(day);
    if (limit) { // "Sun>=8" or "Sat<=30", which is the same as "Sat>=24"
        const firstDay = limit[1] === '>' ? +limit[2] : +limit[2] - 6;
        // POSIX weeks start on days 1, 8, 15 and 22: otherwise go back to one of them and add the days to the time
        const extraDays = (firstDay - 1) % 7;
        week = (firstDay - 1 - extraDays) / 7 + 1;
        weekday = (weekday - extraDays + 7) % 7;
        time += extraDays * DAY_MINUTES;
    }

    // The C library of the ESP32 doesn't support negative times (only Greenland, "/-1"): with 0 the DST starts one
    // hour late, only on that night
    time = Math.max(time, 0);
    return `M${MONTHS.indexOf(month) + 1}.${week}.${weekday}${time === 120 ? '' : '/' + formatTime(time)}`;
}

/**
 * Converts an IANA timezone to the POSIX rule used by Agrosmart, which has no timezone database.
 * The rules come from the tzdata package: update it when a country changes them.
 *
 * @param timezone - IANA name (e.g. "Europe/Rome")
 * @returns POSIX rule with the DST changes (e.g. "CET-1CEST,M3.5.0,M10.5.0/3"), undefined if the name is unknown
 */
export function toPosixTimezone(timezone: string): string | undefined {
    if (!Object.hasOwn(zones, timezone)) return undefined;
    const zone = zones[timezone];
    if (typeof zone === 'string') return toPosixTimezone(zone);

    // The last row is the one in use, the others are the history of the zone
    const [offsetText, ruleName, format] = zone[zone.length - 1];
    const offset = +offsetText;
    const zoneRules = rules[ruleName] ?? []; // "-": the zone has no rules
    const activeRules = zoneRules.filter((rule) => rule[1] === 'max');
    const dst = activeRules.find((rule) => saveOf(rule) !== 0);
    const standard = activeRules.find((rule) => saveOf(rule) === 0)
        ?? zoneRules.filter((rule) => saveOf(rule) === 0).pop();

    const standardText = formatName(format, offset, standard, false) + formatTime(offset);
    if (dst === undefined || standard === undefined) return standardText;

    const save = saveOf(dst);
    const dstOffset = offset - save;
    return standardText
        + formatName(format, dstOffset, dst, true) + (save === 60 ? '' : formatTime(dstOffset))
        + ',' + formatTransition(dst, offset, 0)
        + ',' + formatTransition(standard, offset, save);
}
