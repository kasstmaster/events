import { Buffer } from "node:buffer";
import { webcrypto } from "node:crypto";

export function firebaseSignatureVerifier() {
  const cache = new Map();
  return async (parts, keyId, project, fetcher, now) => {
    let keys = cache.get(project);
    if (!keys || keys.expires <= now()) {
      const response = await fetcher(
        "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
        { redirect: "error", signal: AbortSignal.timeout(10000) },
      );
      if (!response.ok) throw 0;
      const data = await response.json();
      if (!Array.isArray(data.keys) || data.keys.length > 20) throw 0;
      keys = { keys: data.keys, expires: now() + 300000 };
      cache.set(project, keys);
    }
    const jwk = keys.keys.find((k) => k.kid === keyId && k.kty === "RSA");
    if (!jwk) throw 0;
    const key = await webcrypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    if (
      !(await webcrypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        Buffer.from(parts[2], "base64url"),
        Buffer.from(parts[0] + "." + parts[1]),
      ))
    )
      throw 0;
  };
}

export async function firebaseTokenAccounts(raw, apiKey, fetcher) {
  const lookup = await fetcher(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
      encodeURIComponent(apiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: raw }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!lookup.ok) throw 0;
  return (await lookup.json()).users;
}

export function decodeFirebaseToken(raw) {
  if (typeof raw !== "string" || raw.length > 12000) throw 0;
  const parts = raw.split(".");
  if (parts.length !== 3) throw 0;
  const [header, claim] = parts
    .slice(0, 2)
    .map((part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")));
  return { parts, header, claim };
}
