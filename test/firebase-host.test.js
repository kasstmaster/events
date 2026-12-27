import {
  addressBookCheckpoint,
  isolateAddressBook,
} from "../server/recipient-isolation.js";
import { sha256Hex } from "../server/digests.js";
import { DEVICE_ROTATION_MS } from "../server/device-sessions.js";
import test from "node:test";
import { application, password } from "./helpers/application.js";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import {
  firebaseHostAccountStatus,
  validFirebaseHostSession,
} from "../server/firebase-host-admin.js";
import {
  hostFirebaseEnabled,
  hostFirebaseConfig,
  hostFirebaseKey,
  verifyHostFirebaseToken,
} from "../server/firebase-host.js";

const env = {
  HOST_ONLY_MODEL_ENABLED: "true",
  HOST_ONLY_MODEL_ACTIVATION_APPROVED: "true",
  HOST_FIREBASE_ENABLED: "true",
  HOST_FIREBASE_ACTIVATION_APPROVED: "true",
  FIREBASE_PROJECT_ID: "gather-58a79",
  FIREBASE_API_KEY: "AIza" + "a".repeat(35),
  FIREBASE_AUTH_DOMAIN: "gather-58a79.firebaseapp.com",
};
const now = 1800000000000;
const seconds = Math.floor(now / 1000);
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "host-test-key" };
function token(overrides = {}) {
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", kid: "host-test-key" }),
  ).toString("base64url");
  const claim = Buffer.from(
    JSON.stringify({
      aud: "gather-58a79",
      iss: "https://securetoken.google.com/gather-58a79",
      sub: "firebase-host-uid",
      email: "host@example.test",
      email_verified: true,
      iat: seconds - 30,
      exp: seconds + 3600,
      auth_time: seconds - 60,
      firebase: { sign_in_provider: "password" },
      ...overrides,
    }),
  ).toString("base64url");
  const data = header + "." + claim;
  const signature = createSign("RSA-SHA256")
    .update(data)
    .sign(privateKey)
    .toString("base64url");
  return data + "." + signature;
}
const fetcher = async (url, options = {}) => {
  if (url.includes("/jwk/"))
    return { ok: true, json: async () => ({ keys: [jwk] }) };
  assert.ok(url.includes("identitytoolkit.googleapis.com"));
  assert.equal(options.method, "POST");
  return {
    ok: true,
    json: async () => ({
      users: [
        {
          localId: "firebase-host-uid",
          email: "host@example.test",
          emailVerified: true,
          disabled: false,
          validSince: String(seconds - 3600),
        },
      ],
    }),
  };
};

test("shared sign-in keeps the Gather password path restricted to platform administrators", async (t) => {
  const f = await application(t, env);
  await f.host("Alpha");
  const signIn = (email) =>
    f.request("/api/host-auth/login", {
      method: "POST",
      data: { email, password, platformAdmin: true },
    });
  const admin = await signIn("admin@example.test");
  assert.equal(admin.status, 200);
  assert.equal(admin.body.role, "host");
  assert.equal((await signIn("alpha@example.test")).status, 401);
});

test("host Firebase stays off unless both the model and provider are approved", () => {
  assert.equal(
    hostFirebaseEnabled({ ...env, HOST_FIREBASE_ACTIVATION_APPROVED: "false" }),
    false,
  );
  assert.equal(
    hostFirebaseEnabled({ ...env, HOST_ONLY_MODEL_ENABLED: "false" }),
    false,
  );
  assert.equal(
    hostFirebaseConfig({ ...env, HOST_FIREBASE_ENABLED: "false" }),
    null,
  );
  assert.equal(hostFirebaseConfig(env).projectId, "gather-58a79");
  assert.notEqual(
    hostFirebaseKey("gather-58a79", "u1"),
    hostFirebaseKey("other", "u1"),
  );
});

test("accepts an approved, freshly signed Firebase email/password identity", async () => {
  const claim = await verifyHostFirebaseToken(token(), env, {
    fetcher,
    now: () => now,
  });
  assert.equal(claim.email, "host@example.test");
  assert.equal(claim.uid, "firebase-host-uid");
  assert.equal(claim.provider, "password");
});

test("rejects wrong project, unverified email, retired phone auth and stale sessions", async () => {
  for (const changes of [
    { aud: "other" },
    { email_verified: false },
    { firebase: { sign_in_provider: "phone" } },
    { auth_time: seconds - 700 },
  ]) {
    await assert.rejects(
      verifyHostFirebaseToken(token(changes), env, {
        fetcher,
        now: () => now,
      }),
      /Host identity verification failed/,
    );
  }
});

test("rejects forged JWT signatures even when the account lookup would accept", async () => {
  const forged = token().split(".");
  forged[2] = Buffer.from("fake").toString("base64url");
  await assert.rejects(
    verifyHostFirebaseToken(forged.join("."), env, {
      fetcher,
      now: () => now,
    }),
    /Host identity verification failed/,
  );
});

const privileged = {
  ...env,
  HOST_FIREBASE_ADMIN_CLIENT_EMAIL:
    "firebase-lookup@gather-58a79.iam.gserviceaccount.com",
  HOST_FIREBASE_ADMIN_PRIVATE_KEY: privateKey.export({
    type: "pkcs8",
    format: "pem",
  }),
};
const identity = {
  project: "gather-58a79",
  uid: "firebase-host-uid",
  email: "host@example.test",
  authTime: seconds - 60,
};
function adminFetcher(account = {}) {
  return async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      const params = new URLSearchParams(options.body);
      assert.equal(
        params.get("grant_type"),
        "urn:ietf:params:oauth:grant-type:jwt-bearer",
      );
      assert.equal(params.get("assertion").split(".").length, 3);
      return {
        ok: true,
        json: async () => ({
          access_token: "synthetic-only",
          token_type: "Bearer",
          expires_in: 3600,
        }),
      };
    }
    assert.equal(
      url,
      "https://identitytoolkit.googleapis.com/v1/projects/gather-58a79/accounts:lookup",
    );
    assert.equal(options.headers.Authorization, "Bearer synthetic-only");
    assert.deepEqual(JSON.parse(options.body), {
      localId: ["firebase-host-uid"],
    });
    return {
      ok: true,
      json: async () => ({
        users: account.deleted
          ? []
          : [
              {
                localId: "firebase-host-uid",
                email: "host@example.test",
                emailVerified: true,
                disabled: false,
                validSince: String(seconds - 3600),
                ...account,
              },
            ],
      }),
    };
  };
}
test("Firebase host sessions are checked against active account status", async () => {
  assert.equal(
    await firebaseHostAccountStatus(privileged, identity, {
      fetcher: adminFetcher(),
      now: () => now,
    }),
    true,
  );
});
test("cold concurrent host checks share only the service token, never account authorization", async () => {
  const coldEnv = {
    ...privileged,
    HOST_FIREBASE_ADMIN_CLIENT_EMAIL:
      "firebase-cold-start@gather-58a79.iam.gserviceaccount.com",
  };
  let tokenReads = 0;
  let accountReads = 0;
  let unblock;
  const gate = new Promise((resolve) => {
    unblock = resolve;
  });
  let disabled = false;
  const coldFetcher = async (url) => {
    if (url === "https://oauth2.googleapis.com/token") {
      tokenReads++;
      await gate;
      return {
        ok: true,
        json: async () => ({
          access_token: "cold-synthetic-only",
          token_type: "Bearer",
          expires_in: 3600,
        }),
      };
    }
    accountReads++;
    assert.equal(
      url,
      "https://identitytoolkit.googleapis.com/v1/projects/gather-58a79/accounts:lookup",
    );
    return {
      ok: true,
      json: async () => ({
        users: [
          {
            localId: identity.uid,
            email: identity.email,
            emailVerified: true,
            disabled,
            validSince: String(seconds - 3600),
          },
        ],
      }),
    };
  };
  const check = () =>
    firebaseHostAccountStatus(coldEnv, identity, {
      fetcher: coldFetcher,
      now: () => now,
    });
  const first = check();
  const second = check();
  unblock();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(tokenReads, 1, "only the OAuth token exchange is shared");
  assert.equal(accountReads, 2, "every request rechecks Firebase status");
  disabled = true;
  assert.equal(await check(), false, "revocation is never cached");
  assert.equal(tokenReads, 1);
  assert.equal(accountReads, 3);
});

test("revoked, disabled, deleted, changed or unverified Firebase accounts cannot retain Gather sessions", async () => {
  for (const account of [
    { disabled: true },
    { deleted: true },
    { validSince: String(seconds - 30) },
    { email: "other@example.test" },
    { emailVerified: false },
    { localId: "wrong-user" },
  ]) {
    assert.equal(
      await firebaseHostAccountStatus(privileged, identity, {
        fetcher: adminFetcher(account),
        now: () => now,
      }),
      false,
    );
  }
});
test("Firebase host session account verification fails closed on missing admin credentials", async () => {
  await assert.rejects(
    firebaseHostAccountStatus(env, identity, {
      fetcher: adminFetcher(),
      now: () => now,
    }),
    /not configured/,
  );
});
test("Firebase host session account verification fails closed on provider errors", async () => {
  await assert.rejects(
    firebaseHostAccountStatus(privileged, identity, {
      fetcher: async () => {
        throw Error("offline");
      },
      now: () => now,
    }),
    /unavailable/,
  );
});
test("Firebase Gather sessions require the exact approved user, mapping and Firebase proof", async () => {
  const mapping = {
    user: "approved-host",
    household: "home",
    project: identity.project,
    email: identity.email,
  };
  const proof = {
    provider: "host-account",
    user: "approved-host",
    firebase: {
      ...identity,
      ...mapping,
      key: hostFirebaseKey(identity.project, identity.uid),
    },
  };
  const store = {
    get(kind, key) {
      if (kind === "passwordless-session")
        return { ...proof, firebase: { ...proof.firebase } };
      if (kind === "host-firebase-account") return mapping;
    },
  };
  const session = {
    token: "sess",
    user: "approved-host",
    household: "home",
    role: "host",
  };
  assert.equal(
    await validFirebaseHostSession(store, session, privileged, {
      fetcher: adminFetcher(),
      now: () => now,
    }),
    true,
  );
  assert.equal(
    await validFirebaseHostSession(
      store,
      { ...session, user: "wrong" },
      privileged,
      {
        fetcher: adminFetcher(),
        now: () => now,
      },
    ),
    false,
  );
  assert.equal(
    await validFirebaseHostSession({ get: () => null }, session, privileged, {
      fetcher: adminFetcher(),
      now: () => now,
    }),
    false,
  );
});

test("existing household host connects Firebase and loses every Gather session when disabled", async (t) => {
  const liveNow = Math.floor(Date.now() / 1000);
  const actual = { disabled: false };
  const provider = async (url, options = {}) => {
    if (url.includes("/jwk/"))
      return { ok: true, json: async () => ({ keys: [jwk] }) };
    if (url === "https://oauth2.googleapis.com/token")
      return {
        ok: true,
        json: async () => ({
          access_token: "integration-only",
          token_type: "Bearer",
          expires_in: 3600,
        }),
      };
    if (url.includes("/v1/projects/gather-58a79/accounts:lookup"))
      return {
        ok: true,
        json: async () => ({
          users: [
            {
              localId: "firebase-host-uid",
              email: "alpha@example.test",
              emailVerified: true,
              disabled: actual.disabled,
              validSince: String(liveNow - 3600),
            },
          ],
        }),
      };
    if (url.includes("/v1/accounts:lookup?key="))
      return {
        ok: true,
        json: async () => ({
          users: [
            {
              localId: "firebase-host-uid",
              email: "alpha@example.test",
              emailVerified: true,
              disabled: false,
              validSince: String(liveNow - 3600),
            },
          ],
        }),
      };
    throw Error("Unexpected identity provider endpoint: " + url);
  };
  const f = await application(t, privileged, { firebaseFetcher: provider });
  const original = await f.host("Alpha");
  isolateAddressBook(
    f.store,
    original.household.id,
    addressBookCheckpoint(f.store, original.household.id).fingerprint,
    "synthetic",
  );

  const result = await f.request("/api/host-auth/firebase", {
    method: "POST",
    data: {
      intent: "connect",
      idToken: token({
        email: "alpha@example.test",
        iat: liveNow - 20,
        exp: liveNow + 3600,
        auth_time: liveNow - 30,
      }),
      currentPassword: password,
    },
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.ok(result.cookie);
  assert.equal(
    (await f.request("/api/session", { cookie: result.cookie })).body.role,
    "host",
  );
  assert.equal(
    f.store.household(original.household.id).id,
    original.household.id,
  );
  const sessionHash = sha256Hex(result.cookie.split("=")[1]);
  const proof = f.store.get("passwordless-session", sessionHash, "platform");
  f.store.put(
    "passwordless-session",
    sessionHash,
    "platform",
    {
      ...proof,
      rotatedAt: Date.now() - DEVICE_ROTATION_MS - 1,
    },
    proof.version,
  );
  for (const path of ["/", "/api/startup?view=home", "/api/app/manifest"]) {
    const reopened = await f.request(path, { cookie: result.cookie });
    assert.equal(
      reopened.status,
      200,
      path + " " + JSON.stringify(reopened.body).slice(0, 250),
    );
    assert.equal(
      reopened.cookie,
      undefined,
      "closing during a read cannot lose a replacement cookie",
    );
  }
  const renewed = await f.request("/api/session", { cookie: result.cookie });
  assert.equal(renewed.body.role, "host");
  assert.ok(renewed.cookie && renewed.cookie !== result.cookie);
  actual.disabled = true;
  const blocked = await f.request("/api/host", { cookie: renewed.cookie });
  assert.notEqual(
    blocked.status,
    200,
    "a disabled Firebase host must not retain Gather authorization",
  );
  assert.equal(
    (await f.request("/api/session", { cookie: result.cookie })).body.role,
    null,
  );
  assert.ok(
    f.store.household(original.household.id),
    "household data survives disabled sign-in",
  );
});
