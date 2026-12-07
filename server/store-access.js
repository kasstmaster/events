// A scheduled deletion does not close access. A deletion in progress does.
export function householdDeletionStarted(store, household) {
  return !!store.one(
    "SELECT household FROM household_deletions WHERE household=? AND phase!='scheduled'",
    household,
  );
}

export function deleteSessionLinks(store, token) {
  store.run("DELETE FROM sessions WHERE token=?", token);
  store.run("DELETE FROM session_origins WHERE token=?", token);
  store.run("DELETE FROM guest_identity_sessions WHERE token=?", token);
}
