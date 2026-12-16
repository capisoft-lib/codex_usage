import { createCipheriv, createECDH, generateKeyPairSync, hkdfSync, randomBytes, sign } from "node:crypto";

export function createPushKey() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return privateKey.export({ format: "jwk" });
}

export function publicKey(key) {
  return Buffer.concat([Buffer.from([4]), Buffer.from(key.x, "base64url"), Buffer.from(key.y, "base64url")]).toString("base64url");
}

export function subscription(value) {
  const url = new URL(value.endpoint);
  const hosts = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
      !hosts.includes(url.hostname) || url.href.length > 2048) throw new Error("Unsupported push service");
  const { p256dh, auth } = value.keys;
  if (Buffer.from(p256dh, "base64url").length !== 65 || Buffer.from(auth, "base64url").length !== 16)
    throw new Error("Invalid push keys");
  const probe = createECDH("prime256v1");
  probe.generateKeys();
  probe.computeSecret(Buffer.from(p256dh, "base64url"));
  return { endpoint: url.href, keys: { p256dh, auth } };
}

// RFC 8291 (one aes128gcm record) and RFC 8292 (VAPID). Never forward
// authorization or the encrypted message to a redirect target.
export function pushRequest(target, key, subject, payload) {
  const { endpoint, keys } = subscription(target);
  const user = Buffer.from(keys.p256dh, "base64url");
  const ecdh = createECDH("prime256v1");
  const local = ecdh.generateKeys();
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), user, local]);
  const ikm = hkdfSync("sha256", ecdh.computeSecret(user), Buffer.from(keys.auth, "base64url"), info, 32);
  const salt = randomBytes(16);
  const expand = (label, size) => hkdfSync("sha256", ikm, salt, "Content-Encoding: " + label + "\0", size);
  const cipher = createCipheriv("aes-128-gcm", Buffer.from(expand("aes128gcm", 16)), Buffer.from(expand("nonce", 12)));
  const body = Buffer.concat([salt, Buffer.from([0, 0, 16, 0, 65]), local,
    cipher.update(JSON.stringify(payload) + "\x02"), cipher.final(), cipher.getAuthTag()]);
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const jwt = encode({ typ: "JWT", alg: "ES256" }) + "." + encode({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: subject,
  });
  const signature = sign("sha256", Buffer.from(jwt), { key, format: "jwk", dsaEncoding: "ieee-p1363" });
  return { body, headers: { Authorization: "vapid t=" + jwt + "." + signature.toString("base64url") + ", k=" + publicKey(key),
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "60", Urgency: "high" } };
}

export function delivery({ env = process.env, fetchImpl = fetch, desktop } = {}) {
  const { NOTIFY_TELEGRAM_TOKEN: token, NOTIFY_TELEGRAM_CHAT: chat, NOTIFY_RESEND_KEY: apiKey,
    NOTIFY_EMAIL_FROM: from, NOTIFY_EMAIL_TO: to, NOTIFY_PUSH_CONTACT: contact } = env;
  const ready = { telegram: Boolean(token && chat), email: Boolean(apiKey && from && to),
    desktop: Boolean(desktop), push: /^(mailto:[^\s]+@[^\s]+|https:\/\/[^\s]+)$/.test(contact || "") };
  const post = (url, opts) => fetchImpl(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(8000), ...opts });
  const json = (body, headers) => ({ body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } });
  async function send(channel, payload, state) {
    if (!ready[channel]) return false;
    if (channel === "desktop") return desktop(payload);
    if (channel === "telegram") {
      const result = await post("https://api.telegram.org/bot" + token + "/sendMessage",
        json({ chat_id: chat, text: payload.body, disable_notification: payload.silent }));
      return result.ok && (await result.json()).ok === true;
    }
    if (channel === "email") {
      const response = await post("https://api.resend.com/emails", json({
        from, to: [to], subject: "Codex Usage · " + payload.body.split(" · ")[0], text: payload.body,
      }, { Authorization: "Bearer " + apiKey }));
      return response.ok;
    }
    const results = await Promise.allSettled(state.devices.map(async device => {
      const result = await post(device.endpoint, pushRequest(device, state.key, contact, payload));
      if ([404, 410].includes(result.status)) state.devices = state.devices.filter(d => d !== device);
      return result.ok;
    }));
    return results.length > 0 && results.every(r => r.value === true);
  }
  return { ready, send };
}
