// In-memory cooldown for failed logins, keyed by username.
// Agromate runs for small greenhouses with few users, so a Map is enough: the state is lost on
// restart and is not shared between instances. The key is the username and not the IP because,
// behind a reverse proxy without trustProxy, every request would share the proxy's IP.
// The limits come from .env (LOGIN_*), read at import time: dotenv is loaded first by startServer.ts.

// Reads a non-negative number from the environment, `fallback` when unset or empty.
// Throws on a negative or non-numeric value, so a wrong .env stops the server at startup.
function envNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (raw === undefined || raw.trim() === '') return fallback;

    const value = Number(raw);
    if (!Number.isFinite(value)) {
        throw new Error(`Invalid ${name} in .env: "${raw}" is not a number`);
    }
    if (value < 0) {
        throw new Error(`Invalid ${name} in .env: ${value} is negative, it must be >= 0`);
    }
    return value;
}

// Failed attempts allowed before the cooldown starts
const FREE_ATTEMPTS = envNumber('LOGIN_FREE_ATTEMPTS', 5);
// Cooldown after the first failure past FREE_ATTEMPTS, doubled at every further failure
const BASE_COOLDOWN_MS = envNumber('LOGIN_COOLDOWN_BASE_SECONDS', 30) * 1000;
const MAX_COOLDOWN_MS = envNumber('LOGIN_COOLDOWN_MAX_MINUTES', 15) * 60 * 1000;
// Failures older than this (since the last one) are forgotten
const RESET_AFTER_MS = envNumber('LOGIN_FAILURES_RESET_MINUTES', 60) * 60 * 1000;
// How often the stale entries are removed from memory
const CLEANUP_INTERVAL_MS = envNumber('LOGIN_CLEANUP_INTERVAL_MINUTES', 10) * 60 * 1000;
if (CLEANUP_INTERVAL_MS === 0) {
    throw new Error('Invalid LOGIN_CLEANUP_INTERVAL_MINUTES in .env: it must be > 0');
}

type AttemptEntry = {
    failures: number;
    lastFailure: number;
    lockedUntil: number;  // Since the cooldown is exponential we need this entry in the map entry
};

const attempts = new Map<string, AttemptEntry>();

// Removes the stale entries, so usernames tried only once don't stay in memory forever
setInterval(() => {
    const now = Date.now();
    attempts.forEach((entry, username) => {
        if (now - entry.lastFailure > RESET_AFTER_MS && now >= entry.lockedUntil) {
            attempts.delete(username);
        }
    });
}, CLEANUP_INTERVAL_MS).unref();

/**
 * @returns Seconds left before `username` can try to log in again; 0 if it is not in cooldown
 */
export function getLoginCooldown(username: string): number {
    const entry = attempts.get(username);
    if (!entry) return 0;

    const remaining = entry.lockedUntil - Date.now();
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

/**
 * Records a failed login and, past FREE_ATTEMPTS, starts an exponential cooldown.
 *
 * @returns Seconds of cooldown started by this failure; 0 if none
 */
export function registerLoginFailure(username: string): number {
    const now = Date.now();
    let entry = attempts.get(username);

    if (!entry || now - entry.lastFailure > RESET_AFTER_MS) {
        entry = { failures: 0, lastFailure: now, lockedUntil: 0 };
        attempts.set(username, entry);
    }

    entry.failures++;
    entry.lastFailure = now;

    if (entry.failures <= FREE_ATTEMPTS) return 0;

    const exponent = Math.min(entry.failures - FREE_ATTEMPTS - 1, 10);
    const cooldown = Math.min(BASE_COOLDOWN_MS * 2 ** exponent, MAX_COOLDOWN_MS);
    entry.lockedUntil = now + cooldown;
    return Math.ceil(cooldown / 1000);
}

// Forgets the failures of `username` after a successful login
export function resetLoginFailures(username: string): void {
    attempts.delete(username);
}
