// Saves the current attempt. The Android app can replace this module.
const KEY = 'gate-practice-lab.attempt';

export function loadAttempt() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

// Returns false when the browser refuses to store data.
export function saveAttempt(attempt) {
  try {
    localStorage.setItem(KEY, JSON.stringify(attempt));
    return true;
  } catch {
    return false;
  }
}

export function clearAttempt() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

export function isAttemptKey(key) {
  return key === KEY;
}
