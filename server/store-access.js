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

export const familyOwner = (store, household) =>
  store.one("SELECT owner FROM family_owners WHERE household=?", household)
    ?.owner;

export const passwordRecord = (store, user) =>
  store.one("SELECT password FROM users WHERE id=?", user);

export const userRecord = (store, user) =>
  store.one("SELECT * FROM users WHERE id=?", user);

export const userByEmail = (store, email) =>
  store.one("SELECT * FROM users WHERE email=?", email);
