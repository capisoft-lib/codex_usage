import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createNotificationEngine } from "./notification-engine.mjs";

export function allowedOrigin(request, external) {
  const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress);
  const { host, origin } = request.headers;
  if (request.headers["x-codex-notifications"] !== "1") return false;
  if (external && external.startsWith("https://") && external === "https://" + host)
    return origin === external || (!origin && request.method === "GET");
  return local && /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
    && (origin === "http://" + host || (!origin && request.method === "GET"));
}

export async function notificationService({ file, ...options }) {
  let initial;
  try { initial = JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  async function persist(state) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
    await rename(file + ".tmp", file);
  }
  return createNotificationEngine({ ...options, initial, persist });
}
