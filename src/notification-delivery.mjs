import { pushRequest } from "./web-push.mjs";

export function delivery({ env = process.env, fetchImpl = fetch, desktop } = {}) {
  const { NOTIFY_TELEGRAM_TOKEN: token, NOTIFY_TELEGRAM_CHAT: chat, NOTIFY_RESEND_KEY: apiKey,
    NOTIFY_EMAIL_FROM: from, NOTIFY_EMAIL_TO: to, NOTIFY_PUSH_CONTACT: contact } = env;
  const ready = { telegram: Boolean(token && chat), email: Boolean(apiKey && from && to),
    desktop: Boolean(desktop), push: /^(mailto:[^\s]+@[^\s]+|https:\/\/[^\s]+)$/.test(contact || "") };
  const post = (url, opts) => fetchImpl(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000), ...opts });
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
        from, to: [to], subject: (payload.title || "Codex Usage") + " · " + payload.body.split(" · ")[0], text: payload.body,
      }, { Authorization: "Bearer " + apiKey }));
      return response.ok;
    }
    const results = await Promise.allSettled(state.devices.map(async device => {
      const result = await post(device.endpoint, await pushRequest(device, state.key, contact, payload));
      if ([404, 410].includes(result.status)) state.devices = state.devices.filter(d => d !== device);
      return result.ok;
    }));
    return results.length > 0 && results.every(r => r.value === true);
  }
  return { ready, send };
}
