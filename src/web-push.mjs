import { Buffer } from "node:buffer";

const subtle = globalThis.crypto.subtle;
const curve = { name: "ECDH", namedCurve: "P-256" };
const signing = { name: "ECDSA", namedCurve: "P-256" };

export async function createPushKey() {
  const pair = await subtle.generateKey(signing, true, ["sign", "verify"]);
  return subtle.exportKey("jwk", pair.privateKey);
}

export function publicKey(key) {
  return Buffer.concat([Buffer.from([4]), Buffer.from(key.x, "base64url"), Buffer.from(key.y, "base64url")]).toString("base64url");
}

export async function subscription(value) {
  const url = new URL(value.endpoint);
  const hosts = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
  const windows = /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
      (!hosts.includes(url.hostname) && !windows) || url.href.length > 2048) throw new Error("Unsupported push service");
  const { p256dh, auth } = value.keys;
  if (!/^[\w-]{87}$/.test(p256dh) || !/^[\w-]{22}$/.test(auth)) throw new Error("Invalid push keys");
  await subtle.importKey("raw", Buffer.from(p256dh, "base64url"), curve, false, []);
  return { endpoint: url.href, keys: { p256dh, auth } };
}

async function derive(secret, salt, info, bits) {
  const key = await subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bits);
}

// RFC 8291 (one aes128gcm record) and RFC 8292 (VAPID), on Node and Workers.
export async function pushRequest(target, key, subject, payload) {
  const { endpoint, keys } = await subscription(target);
  const user = Buffer.from(keys.p256dh, "base64url");
  const peer = await subtle.importKey("raw", user, curve, false, []);
  const pair = await subtle.generateKey(curve, true, ["deriveBits"]);
  const local = Buffer.from(await subtle.exportKey("raw", pair.publicKey));
  const shared = await subtle.deriveBits({ name: "ECDH", public: peer }, pair.privateKey, 256);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), user, local]);
  const ikm = await derive(shared, Buffer.from(keys.auth, "base64url"), info, 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const expand = (label, bits) => derive(ikm, salt, Buffer.from("Content-Encoding: " + label + "\0"), bits);
  const aes = await subtle.importKey("raw", await expand("aes128gcm", 128), "AES-GCM", false, ["encrypt"]);
  const encrypted = await subtle.encrypt({ name: "AES-GCM", iv: await expand("nonce", 96) },
    aes, Buffer.from(JSON.stringify(payload) + "\x02"));
  const body = Buffer.concat([salt, Buffer.from([0, 0, 16, 0, 65]), local, Buffer.from(encrypted)]);
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const jwt = encode({ typ: "JWT", alg: "ES256" }) + "." + encode({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: subject,
  });
  const signer = await subtle.importKey("jwk", key, signing, false, ["sign"]);
  const signature = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, Buffer.from(jwt));
  return { body, headers: { Authorization: "vapid t=" + jwt + "." + Buffer.from(signature).toString("base64url") + ", k=" + publicKey(key),
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "60", Urgency: "high" } };
}
