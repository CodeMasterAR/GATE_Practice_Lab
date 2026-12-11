// Browser storage for the running attempt, the unfinished Online set and the
// last filters. The Android app can replace this module.
const KEY = 'gate-practice-lab.attempt';
const ONLINE_KEY = 'gate-practice-lab.online';
const FILTERS_KEY = 'gate-practice-lab.filters';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

// Returns false when the browser refuses to store data.
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

export const loadAttempt = () => read(KEY);
export const saveAttempt = (attempt) => write(KEY, attempt);
export const clearAttempt = () => remove(KEY);
export const isAttemptKey = (key) => key === KEY;

export const loadOnline = () => read(ONLINE_KEY);
export const saveOnline = (pending) => write(ONLINE_KEY, pending);
export const clearOnline = () => remove(ONLINE_KEY);

export const loadFilters = () => read(FILTERS_KEY);
export const saveFilters = (filters) => write(FILTERS_KEY, filters);
