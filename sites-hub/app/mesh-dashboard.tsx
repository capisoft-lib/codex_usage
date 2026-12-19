"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shortQuotaDisplay } from "../public/dashboard/quota-display.js";
import { fetchUsage } from "../public/dashboard/storage-fetch.js";

type Node = { id: string; alias: string; lastSeen: string | null; revokedAt: string | null; sessionCount: number; privacy: { projectMode: string; includeTitles: boolean } };
type Usage = { nodes: Node[]; totals: { sessions: number; calls: number; tokens: number }; weeklyQuota: { remainingPercent?: number | null; usedPercent?: number | null; resetsAt?: string; observedAt?: string } | null; generatedAt: string };
type Enrollment = { code: string; expiresAt: string; hubUrl: string };

async function enrollmentActive(code: string, signal?: AbortSignal): Promise<boolean> {
  const response = await fetch("/api/mesh/enrollments/status", {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("État du code indisponible.");
  return (await response.json() as { active: boolean }).active;
}

function relative(value: string | null): string {
  if (!value) return "jamais synchronisée";
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(value)) / 1000));
  if (seconds < 60) return `il y a ${seconds} s`;
  if (seconds < 3600) return `il y a ${Math.round(seconds / 60)} min`;
  return `il y a ${Math.round(seconds / 3600)} h`;
}

export default function MeshDashboard({ displayName, signOutPath }: { displayName: string; signOutPath: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const mountedControllerRef = useRef<AbortController | null>(null);
  const load = useCallback(async (signal = mountedControllerRef.current?.signal) => {
    try {
      const response = await fetchUsage("/api/mesh/summary", { cache: "no-store", signal });
      if (!response.ok) throw new Error("Les données Mesh ne sont pas disponibles. Réessayez.");
      const body = await response.json() as Usage;
      if (!signal?.aborted) { setUsage(body); setError(""); }
    } catch {
      if (!signal?.aborted) setError("Les données Mesh ne sont pas disponibles. Réessayez.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  const reload = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);
  useEffect(() => {
    const controller = new AbortController();
    mountedControllerRef.current = controller;
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (!enrollment) return;
    const code = enrollment.code;
    const controller = new AbortController();
    const clear = () => { setEnrollment(null); setCopied(false); };
    const expiresIn = Math.max(0, Date.parse(enrollment.expiresAt) - Date.now());
    const expiry = setTimeout(clear, expiresIn);
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        if (!(await enrollmentActive(code, controller.signal)) && !controller.signal.aborted) {
          clear();
          await reload();
        }
      } catch { /* The expiry timer still clears the command while offline. */ }
      finally { checking = false; }
    }
    const interval = setInterval(() => { void check(); }, 2000);
    void check();
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { controller.abort(); clearTimeout(expiry); clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, [enrollment, reload]);
  const active = useMemo(() => usage?.nodes.filter((node) => !node.revokedAt) || [], [usage]);
  const weeklyQuota = usage?.weeklyQuota;
  const remaining = shortQuotaDisplay(weeklyQuota).remainingPercent;
  const observed = Date.parse(weeklyQuota?.observedAt || "");

  async function createEnrollment() {
    setError("");
    setCopied(false);
    setCreating(true);
    try {
      const response = await fetch("/api/mesh/enrollments", { method: "POST", signal: AbortSignal.timeout(15000) });
      const body = await response.json() as Enrollment & { error?: string };
      if (!response.ok) { setError(body.error || "Création impossible. Réessayez."); return; }
      setEnrollment(body);
    } catch {
      setError("Création impossible. Vérifiez la connexion puis réessayez.");
    } finally { setCreating(false); }
  }

  async function copyAssociationCommand() {
    if (!enrollment || Date.parse(enrollment.expiresAt) <= Date.now()) { setEnrollment(null); return; }
    setCopied(false);
    try {
      if (!(await enrollmentActive(enrollment.code, mountedControllerRef.current?.signal)) || Date.parse(enrollment.expiresAt) <= Date.now()) {
        setEnrollment(null);
        setError("Le code est utilisé ou expiré. Créez une nouvelle commande.");
        return;
      }
    } catch { setError("Vérification du code impossible. Vérifiez la connexion puis réessayez."); return; }
    const command = `npm run start:agent -- --hub-url "${enrollment.hubUrl}" --associate "${enrollment.code}"`;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      setError("La copie automatique a échoué. Sélectionnez la commande manuellement.");
    }
  }

  async function revoke(node: Node) {
    if (!confirm(`Révoquer « ${node.alias} » ? Cette machine ne pourra plus synchroniser.`)) return;
    setError("");
    setRevoking(node.id);
    try {
      const response = await fetch(`/api/mesh/nodes/${encodeURIComponent(node.id)}`, { method: "DELETE", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("Révocation impossible.");
      await reload();
    } catch { setError("Révocation impossible. Vérifiez la connexion puis réessayez."); }
    finally { setRevoking(null); }
  }

  return (
    <main className="mesh-shell">
      <header className="mesh-header">
        <div><p className="eyebrow">CODEX USAGE MESH</p><h1>Activité agrégée, machine par machine</h1><p className="subtitle">Métadonnées minimisées, transport signé, quota jamais additionné.</p></div>
        <div className="account"><span className="secure-pill"><i />{displayName}</span><a href="/dashboard/index.html?hosted=1">Retour au dashboard</a><a href={signOutPath}>Déconnexion</a></div>
      </header>
      {error && <p className="error" role="alert">{error} {!usage && <button type="button" onClick={() => { void reload(); }} disabled={loading}>Réessayer</button>}</p>}
      <section className="metrics" aria-label="Aperçu global">
        <article><span>Machines actives</span><strong>{usage ? active.length : "—"}</strong><small>{usage ? `${usage.nodes.filter((node) => node.revokedAt).length} révoquée(s)` : loading ? "Chargement…" : "Indisponible"}</small></article>
        <article><span>Sessions observées</span><strong>{usage ? usage.totals.sessions.toLocaleString("fr-FR") : "—"}</strong><small>Filtrables par machine dans le dashboard</small></article>
        <article><span>Appels modèle</span><strong>{usage ? usage.totals.calls.toLocaleString("fr-FR") : "—"}</strong><small>{usage ? `${usage.totals.tokens.toLocaleString("fr-FR")} tokens` : loading ? "Chargement…" : "Indisponible"}</small></article>
        <article><span>Quota hebdomadaire restant</span><strong>{remaining === null ? "—" : `${remaining.toLocaleString("fr-FR", {maximumFractionDigits:4})} %`}</strong><small>{remaining !== null && Number.isFinite(observed) ? `Relevé du ${new Date(observed).toLocaleString("fr-FR", {dateStyle:"short", timeStyle:"short"})}` : "Dernier relevé du compte"}</small></article>
      </section>
      <section className="mesh-panel">
        <div className="panel-heading"><div><p className="eyebrow">RÉSEAU</p><h2>Machines enrôlées</h2></div><button type="button" onClick={createEnrollment} disabled={creating}>Ajouter une machine</button></div>
        {enrollment && <div className="enrollment" role="status">
          <div className="enrollment-copy">
            <strong>Commande d’association à usage unique</strong>
            <code>{`npm run start:agent -- --hub-url "${enrollment.hubUrl}" --associate "${enrollment.code}"`}</code>
            <small>À exécuter dans le dossier du projet sur la nouvelle machine. Le code expire à {new Date(enrollment.expiresAt).toLocaleTimeString("fr-FR")} et disparaît après sa première utilisation.</small>
          </div>
          <button type="button" onClick={copyAssociationCommand}>{copied ? "Copiée" : "Copier la commande"}</button>
        </div>}
        <div className="node-list">
          {!usage && loading && <p className="loading">Chargement du réseau…</p>}
          {usage && usage.nodes.length === 0 && <p className="loading">Aucune machine. Créez un code pour enrôler votre premier PC.</p>}
          {usage?.nodes.map((node) => <article className={`node-row ${node.revokedAt ? "revoked" : ""}`} key={node.id}>
            <span className="node-icon">PC</span><div><strong>{node.alias}</strong><small>{node.revokedAt ? `Révoquée ${relative(node.revokedAt)}` : `${node.sessionCount.toLocaleString("fr-FR")} sessions · synchronisée ${relative(node.lastSeen)} · projets ${node.privacy.projectMode}`}</small></div>
            {node.revokedAt ? <span className="node-status">Révoquée</span> : <button className="danger" type="button" onClick={() => { void revoke(node); }} disabled={revoking !== null}>Révoquer</button>}
          </article>)}
        </div>
      </section>
    </main>
  );
}
