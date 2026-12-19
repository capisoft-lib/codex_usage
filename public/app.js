import { mountNotifications } from "./notification-ui.js";
import { conversationTitle } from "./conversation-title.js";
import { featuredRecapYear } from "./annual-recap-data.js";
import { createAnnualRecapDialog, createAnnualRecapView, RECAP_I18N } from "./annual-recap-ui.js";
import { fetchUsage } from './storage-fetch.js';
import { weeklyQuotaPeriods, quotaRemainingPercent, shortQuotaDisplay, quotaCountdownText, normalizeTimeFormat, timeFormatOptions } from "./quota-display.js";
import { quotaMetadata } from "./quota-data.js";
import { createPageData } from "./page-data.js";
import { SUBSCRIPTION_AMOUNTS_KEY, normalizeSubscriptionAmounts, subscriptionPlan } from "./project-allocation.js";
import { SUBSCRIPTION_BILLING_KEY, normalizeBillingDay, subscriptionAmount, subscriptionWeights } from "./subscription-cost.js";
import { quotaPlanSegment } from "./quota-plans.js";
import { sameQuotaReset } from "./quota-periods.js";
import { mergeCreditBalanceHistory } from "./credit-balance.js";
import { codexCreditsOfCalls as rawCreditsOfCalls, fastMultiplierFor, usageProfilesOfCalls as rawUsageProfilesOfCalls } from "./usage-pricing.js";
import { apiCostOfCalls, apiPriceFor, mergeApiPricing } from "./api-pricing.js";
import { PRICING_CATALOG } from "./pricing-catalog.js";
import { PRICING_I18N, createPricingReport, pricingCatalogLabel, pricingHistoryMarkup, pricingDiagnosticsMarkup, serviceTierBadge } from "./pricing-ui.js";
import { ADDITIONAL_I18N, LOCALE_TAGS, THEME_I18N, TIME_FORMAT_I18N, SETTINGS_LAYOUT_I18N, GROUP_I18N, MIGRATION_I18N, QUOTA_CHANGE_I18N, CREDIT_BALANCE_I18N, PROJECT_QUOTA_I18N, SUBSCRIPTION_COST_I18N, resolveLanguage } from "./translations.js";
import { chartDrilldownBuckets, chartDrilldownFilterRange, monthlyChartBuckets, nextChartGranularity, percentageOf, stackedChartSegments } from "./visualization.js";
import { latestTimestamp as rawLatestTimestamp, normalizeCustomRange, resolveDateRange, resolveWeeklyRange, timestampInRange, toDateTimeLocalValue } from "./date-range.js";
import { createForecastGoalsController, FORECAST_GOALS_I18N } from "./forecast-goals.js";
import { buildObservedQuotaForecast, interpolateForecastPercent, weeklyForecastTicks } from "./quota-forecast.js";
import { OVERVIEW_PROJECT_LIMIT, NO_PROJECT_KEY, projectIdentity, normalizeProjectGroups, automaticProjectGroups, collapseProjectCatalog } from "./project-identity.js";

// Summary arrays keep the renderer shared with the quota/detail paths.
function summaryCalls(summary) { const calls = []; calls.summary = summary; return calls; }
function hydratePage(data) {
  const hydrate = row => { if (row.summary) row.calls = summaryCalls(row.summary); return row; };
  if (data.pageData && !["detail", "pricing"].includes(data.pageData.view)) {
    data.sessions.forEach(hydrate);
    for (const group of data.pageData.projects || []) {
      group.calls = summaryCalls(group.summary); group.sessions.forEach(hydrate);
      group.models = group.models.map(m => ({...m, cost:m.summary.cost, tokens:m.summary.usage.totalTokens}));
    }
  }
  return data;
}
function codexCreditsOfCalls(calls) { return calls?.summary?.credits || rawCreditsOfCalls(calls); }
function usageProfilesOfCalls(calls) { return calls?.summary?.profiles || rawUsageProfilesOfCalls(calls); }
function latestTimestamp(calls) { return calls?.summary?.lastCall || rawLatestTimestamp(calls); }
function callCount(calls) { return calls?.summary?.count ?? calls.length; }

const POLL_INTERVAL_MS = 15_000;
const CUSTOM_RANGE_KEY = "codex-usage-custom-range";
const DATA_MODE_KEY = "codex-usage-data-mode";
const SETTINGS_TAB_KEY = "codex-usage-settings-tab";
const DASHBOARD_QUOTA_VISIBILITY_KEY = "codex-usage-dashboard-quota-visibility-v1";
const MINI_QUOTA_VISIBILITY_KEY = "codex-usage-mini-quota-visibility-v1";
const PRICE_VISIBILITY_KEY = "codex-usage-price-visibility-v1";
const TIME_FORMAT_KEY = "codex-usage-time-format";
const HOSTED_RUNTIME_HINT = location.pathname?.startsWith("/dashboard/") || new URLSearchParams(location.search).get("hosted") === "1";
let runtimeCapabilities = {
  apiVersion: 1,
  runtime: HOSTED_RUNTIME_HINT ? "hosted" : "local",
  sources: HOSTED_RUNTIME_HINT ? ["centralized"] : ["local", "centralized"],
  defaultSource: HOSTED_RUNTIME_HINT ? "centralized" : "local",
  canRefresh: true,
  desktopHelper: false,
  adminUrl: HOSTED_RUNTIME_HINT ? "/admin" : null,
};
const isHostedRuntime = () => ["hosted", "hub"].includes(runtimeCapabilities.runtime);

if (isHostedRuntime()) document.documentElement.dataset.hosted = "true";

const I18N = {
  fr: { "quota.loading": "Chargement des graphiques…",
    "app.title": "Local Usage — Coûts et activité", "brand.tagline": "pour Codex · local", "license.independent": "Projet libre et indépendant pour les données locales Codex.", "license.source": "Code source", "nav.period": "Période", "nav.main": "Navigation principale", "nav.overview": "Aperçu", "nav.projects": "Projets", "nav.quota": "Quota hebdomadaire", "nav.conversations": "Conversations", "nav.settings": "Réglages", "action.language": "Langue", "action.close": "Fermer", "summary.label": "Synthèse de la période", "summary.kpis": "Indicateurs principaux",
    "period.weeklyQuota": "WeeklyQuota", "period.weeklyQuotaLabel": "WeeklyQuota", "period.today": "Aujourd’hui", "period.7d": "7 jours", "period.30d": "30 jours", "period.12m": "12 mois", "period.all": "Tout", "period.custom": "Personnalisé", "period.customStart": "Début", "period.customEnd": "Fin", "period.now": "Maintenant",
    "period.todayLabel": "Aujourd’hui", "period.7dLabel": "7 derniers jours", "period.30dLabel": "30 derniers jours", "period.12mLabel": "12 derniers mois", "period.allLabel": "Tout l’historique local", "period.customLabel": "Du {start} au {end}",
    "action.refresh": "Actualiser", "action.pricing": "Configurer les tarifs", "hero.title": "Coûts et activité", "hero.privacy": "Données locales uniquement",
    "section.load": "ACTIVITÉ", "section.distribution": "RÉPARTITION", "section.rhythm": "RYTHME", "section.signal": "SIGNAL", "section.conversations": "DÉTAIL",
    "chart.tokens": "Tokens dans le temps", "chart.footprint": "Empreinte tokens", "chart.calls": "Appels modèle",
    "token.fresh": "Non cachés", "token.cache": "Cache", "token.output": "Sortie", "token.freshLong": "Entrée fraîche", "token.cacheLong": "Entrée cache",
    "insight.title": "À retenir", "table.title": "Conversations", "table.conversation": "Conversation", "table.project": "Projet", "table.model": "Configuration", "table.exchange": "échange", "table.exchanges": "Échanges", "table.calls": "Appels", "table.duration": "Durée", "table.cost": "Coût API", "table.hint": "Cliquez sur une ligne pour le détail",
    "search.placeholder": "Rechercher…", "search.aria": "Rechercher une conversation", "model.all": "Tous les modèles", "filter.model": "Filtrer par modèle", "filter.noFolder": "Sans dossier", "filter.folderAll": "Tous les dossiers", "filter.folderSelected": "Dossiers sélectionnés : {n}", "filter.folder": "Filtrer par projet ou dossier", "filter.usage": "Filtrer par consommation", "filter.usageAll": "Tous les volumes", "filter.usage100k": "≥ 100k tokens", "filter.usage1m": "≥ 1M tokens", "filter.usage10m": "≥ 10M tokens", "filter.reset": "Réinitialiser", "conversation.untitled": "Conversation sans titre", "conversation.none": "Aucune conversation pour ces filtres.",
    "kpi.credits": "Crédits Codex", "kpi.officialRates": "tarifs officiels par token", "kpi.fastPremium": "Prime Fast", "kpi.fastCalls": "{n} appels Fast détectés", "kpi.fastUsage": "{n} appels Fast · prime {premium}", "kpi.standardUsage": "tarification Codex Standard", "kpi.unrated": "{n} appels non tarifés", "kpi.cost": "Équivalent API", "kpi.prices": "tarifs API configurés", "kpi.referenceCalls": "{n} appels au tarif de référence", "kpi.tokens": "Tokens traités", "kpi.cacheRate": "{n} % des entrées en cache", "kpi.calls": "Appels modèle", "kpi.tokensPerCall": "{n} tokens / appel", "kpi.noCall": "aucun appel", "kpi.exchanges": "Échanges", "kpi.conversations": "Conversations : {n}", "kpi.projects": "Projets actifs", "kpi.median": "Durée médiane", "kpi.p95": "p95 {value}", "kpi.completed": "échanges terminés", "kpi.weeklyQuota": "Crédit hebdomadaire", "kpi.remaining": "{n} % restant", "kpi.weeklyReset": "Fin et reset : {date}", "kpi.resetsAvailable": "Resets disponibles : {n}", "kpi.resetsUnknown": "Resets disponibles : non communiqué", "kpi.weeklyUnavailable": "Quota non présent dans les sessions locales",
    "cost.estimate": "ESTIMATION API", "cost.officialCoverage": "{n} % des appels tarifés", "cost.referenceCoverage": "{n} appels au tarif de référence", "cost.fastUsage": "{n} appels Fast API · supplément {premium}", "cost.standardTier": "tarification API Standard", "cost.fastUnavailable": "{n} appels Fast sans tarif API Fast publié", "cost.longContext": "{n} appels > 272 k · majoration incluse", "cost.standardContext": "Aucun appel > 272 k tokens", "cost.disclaimer": "Hors frais d’outils et écritures de cache", "cost.fresh": "Entrée fraîche", "cost.cached": "Entrée cache", "cost.output": "Sortie", "cost.config": "Ajuster les tarifs",
    "projects.label": "PROJETS", "projects.title": "Coût par projet", "projects.hint": "Cliquez sur un projet pour filtrer", "projects.none": "Aucun projet sur cette période", "projects.unknown": "Sans projet", "projects.filter": "Filtrer sur {name}", "chart.cost": "Coût API dans le temps", "chart.costHint": "Ventilé par type de token", "chart.zoomBack": "Retour", "chart.zoomInto": "Afficher le détail de {label}",
    "calls.peak": "pic {label} · {n}", "calls.none": "aucun appel", "calls.count": "{n} appels", "calls.one": "1 appel",
    "insight.dominant": "Conversation dominante", "insight.dominantText": "{title} concentre {n} % des tokens.", "insight.cache": "Cache utile", "insight.cacheText": "{n} % des tokens d’entrée ont bénéficié du cache.", "insight.fast": "Prime Fast", "insight.fastText": "{n} appels Fast ajoutent {premium} au tarif Standard.", "insight.longest": "Échange le plus long", "insight.longestText": "{duration} avec {calls}.", "insight.noCompleted": "Aucun échange terminé sur la période.", "insight.quiet": "Période calme", "insight.quietText": "Aucun appel modèle trouvé sur cette période.",
    "table.count": "{n} conversation{s}", "table.range": "{start}–{end} sur {total}", "table.tokens": "Tokens", "table.lastCall": "Dernier appel", "pagination.label": "Pagination", "pagination.perPage": "Par page", "pagination.page": "Page {page} / {pages}", "pagination.previous": "Page précédente", "pagination.next": "Page suivante",
    "detail.label": "DÉTAIL CONVERSATION", "detail.unknownModel": "modèle inconnu", "detail.configuration": "Configuration détectée", "detail.credits": "Crédits Codex", "detail.cost": "Coût API théorique", "detail.calls": "Appels", "detail.exchanges": "Échanges", "detail.cache": "Cache input", "detail.duration": "Durée cumulée", "detail.periodExchanges": "Échanges de la période", "detail.noExchange": "Aucun échange.", "detail.cwd": "Dossier de travail", "detail.id": "Identifiant", "detail.unknown": "Non renseigné", "fast.badge": "Fast ×{n}", "mode.standard": "Standard", "effort.minimal": "Minimal", "effort.low": "Low", "effort.medium": "Medium", "effort.high": "High", "effort.xhigh": "Extra-high", "effort.max": "Maximum", "effort.ultra": "Ultra", "effort.unknown": "Effort inconnu", "profile.more": "Autres : {n}",
    "pricing.simulation": "ESTIMATION", "pricing.title": "Tarifs API", "pricing.copy": "Prix API Standard en dollars par million de tokens. Le tarif Fast observé et les majorations long contexte sont ensuite appliqués selon la grille officielle. Les frais d’outils et d’écriture de cache ne sont pas observables dans les sessions locales.", "pricing.reset": "Valeurs officielles", "pricing.save": "Enregistrer", "pricing.model": "Modèle", "pricing.input": "Entrée", "pricing.reference": "Référence (GPT-5.6 Sol)", "pricing.modelType": "modèle", "pricing.effortType": "raisonnement : {effort}", "pricing.saved": "Tarifs enregistrés",
    "freshness": "{n} sessions indexées · relevé {time}", "refresh.done": "Sessions actualisées", "load.loading": "Chargement des sessions locales…", "load.error": "Impossible de lire les sessions : {error}", "load.errorToast": "Erreur de chargement", "units.tokens": "tokens",
    "duration.seconds": "{n} s", "duration.minutes": "{m} min {s} s", "hero.privacyMesh": "Métadonnées minimisées · réseau privé", "node.all": "Toutes les machines", "filter.node": "Filtrer par machine", "table.node": "Machine", "detail.node": "Machine observée", "freshness.mesh": "{n} sessions · {nodes} machines · relevé {time}",
  },
  en: { "quota.currentPace": "Since quota start", "quota.historyPace": "Rolling 30-day average", "quota.currentHint": "Average pace since reset", "quota.historyHint": "Available history: {n} d · estimated credits", "quota.paceUnavailable": "Insufficient data", "quota.historyCaveat": "Average since the first recorded call in the last 30 days; missing periods cannot be identified.", "quota.loading": "Loading charts…",
    "app.title": "Local Usage — Costs and activity", "brand.tagline": "for Codex · local", "license.independent": "Independent free software for local Codex data.", "license.source": "Source code", "nav.period": "Period", "nav.main": "Main navigation", "nav.overview": "Overview", "nav.projects": "Projects", "nav.quota": "Weekly Quota", "nav.conversations": "Conversations", "nav.settings": "Settings", "action.language": "Language", "action.close": "Close", "summary.label": "Period summary", "summary.kpis": "Key indicators",
    "period.weeklyQuota": "WeeklyQuota", "period.weeklyQuotaLabel": "WeeklyQuota", "period.today": "Today", "period.7d": "7 days", "period.30d": "30 days", "period.12m": "12 months", "period.all": "All", "period.custom": "Custom", "period.customStart": "Start", "period.customEnd": "End", "period.now": "Now",
    "period.todayLabel": "Today", "period.7dLabel": "Last 7 days", "period.30dLabel": "Last 30 days", "period.12mLabel": "Last 12 months", "period.allLabel": "All local history", "period.customLabel": "From {start} to {end}",
    "action.refresh": "Refresh", "action.pricing": "Configure prices", "hero.title": "Costs and activity", "hero.privacy": "Local data only",
    "section.load": "ACTIVITY", "section.distribution": "DISTRIBUTION", "section.rhythm": "PACE", "section.signal": "SIGNAL", "section.conversations": "DETAIL",
    "chart.tokens": "Tokens over time", "chart.footprint": "Token footprint", "chart.calls": "Model calls",
    "token.fresh": "Uncached", "token.cache": "Cache", "token.output": "Output", "token.freshLong": "Fresh input", "token.cacheLong": "Cached input",
    "insight.title": "Key takeaways", "table.title": "Conversations", "table.conversation": "Conversation", "table.project": "Project", "table.model": "Configuration", "table.exchange": "turn", "table.exchanges": "Turns", "table.calls": "Calls", "table.duration": "Duration", "table.cost": "API cost", "table.hint": "Click a row for details",
    "search.placeholder": "Search…", "search.aria": "Search conversations", "model.all": "All models", "filter.model": "Filter by model", "filter.noFolder": "No folder", "filter.folderAll": "All folders", "filter.folderSelected": "Folders selected: {n}", "filter.folder": "Filter by project or folder", "filter.usage": "Filter by usage", "filter.usageAll": "All usage levels", "filter.usage100k": "≥ 100k tokens", "filter.usage1m": "≥ 1M tokens", "filter.usage10m": "≥ 10M tokens", "filter.reset": "Reset", "conversation.untitled": "Untitled conversation", "conversation.none": "No conversations match these filters.",
    "kpi.credits": "Codex credits", "kpi.officialRates": "official per-token rates", "kpi.fastPremium": "Fast premium", "kpi.fastCalls": "{n} Fast calls detected", "kpi.fastUsage": "{n} Fast calls · {premium} premium", "kpi.standardUsage": "Standard Codex pricing", "kpi.unrated": "{n} unrated calls", "kpi.cost": "API equivalent", "kpi.prices": "configured API prices", "kpi.referenceCalls": "{n} calls use reference pricing", "kpi.tokens": "Tokens processed", "kpi.cacheRate": "{n}% of input was cached", "kpi.calls": "Model calls", "kpi.tokensPerCall": "{n} tokens / call", "kpi.noCall": "no calls", "kpi.exchanges": "Turns", "kpi.conversations": "Conversations: {n}", "kpi.projects": "Active projects", "kpi.median": "Median duration", "kpi.p95": "p95 {value}", "kpi.completed": "completed turns", "kpi.weeklyQuota": "Weekly credit", "kpi.remaining": "{n}% remaining", "kpi.weeklyReset": "Ends and resets: {date}", "kpi.resetsAvailable": "Available resets: {n}", "kpi.resetsUnknown": "Available resets: not reported", "kpi.weeklyUnavailable": "Quota not present in local sessions",
    "quota.historyLabel": "Quota history", "quota.previous": "Previous period", "quota.next": "Next period", "quota.period": "Quota period", "quota.current": "Current", "quota.plan": "Plan: {plan}", "quota.planUnknown": "Tier not reported", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Observed {date}", "quota.estimatedCapacity": "Estimated capacity", "quota.capacityUnavailable": "Not enough usage to calibrate capacity", "quota.capacityMeta": "extrapolated from {n}% observed · {plan}", "quota.historicalForecast": "Completed period: forecasting is available only for the current quota.",
    "cost.estimate": "API ESTIMATE", "cost.officialCoverage": "{n}% of calls priced", "cost.referenceCoverage": "{n} calls use the reference rate", "cost.fastUsage": "{n} API Fast calls · {premium} premium", "cost.standardTier": "Standard API pricing", "cost.fastUnavailable": "{n} Fast calls have no published API Fast rate", "cost.longContext": "{n} calls > 272k · surcharge included", "cost.standardContext": "No calls above 272k tokens", "cost.disclaimer": "Excludes tool fees and cache writes", "cost.fresh": "Fresh input", "cost.cached": "Cached input", "cost.output": "Output", "cost.config": "Adjust rates",
    "projects.label": "PROJECTS", "projects.title": "Cost by project", "projects.hint": "Click a project to filter", "projects.none": "No project in this period", "projects.unknown": "No project", "projects.filter": "Filter on {name}", "chart.cost": "API cost over time", "chart.costHint": "Split by token type", "chart.zoomBack": "Back", "chart.zoomInto": "Show details for {label}",
    "calls.peak": "peak {label} · {n}", "calls.none": "no calls", "calls.count": "{n} calls", "calls.one": "1 call",
    "insight.dominant": "Dominant conversation", "insight.dominantText": "{title} accounts for {n}% of tokens.", "insight.cache": "Effective cache", "insight.cacheText": "{n}% of input tokens were served from cache.", "insight.fast": "Fast premium", "insight.fastText": "{n} Fast calls add {premium} over Standard pricing.", "insight.longest": "Longest turn", "insight.longestText": "{duration} with {calls}.", "insight.noCompleted": "No completed turns in this period.", "insight.quiet": "Quiet period", "insight.quietText": "No model calls found in this period.",
    "table.count": "{n} conversation{s}", "table.range": "{start}–{end} of {total}", "table.tokens": "Tokens", "table.lastCall": "Last call", "pagination.label": "Pagination", "pagination.perPage": "Per page", "pagination.page": "Page {page} / {pages}", "pagination.previous": "Previous page", "pagination.next": "Next page",
    "detail.label": "CONVERSATION DETAILS", "detail.unknownModel": "unknown model", "detail.configuration": "Detected configuration", "detail.credits": "Codex credits", "detail.cost": "Theoretical API cost", "detail.calls": "Calls", "detail.exchanges": "Turns", "detail.cache": "Input cache", "detail.duration": "Total duration", "detail.periodExchanges": "Turns in this period", "detail.noExchange": "No turns.", "detail.cwd": "Working directory", "detail.id": "Identifier", "detail.unknown": "Not available", "fast.badge": "Fast ×{n}", "mode.standard": "Standard", "effort.minimal": "Minimal", "effort.low": "Low", "effort.medium": "Medium", "effort.high": "High", "effort.xhigh": "Extra-high", "effort.max": "Maximum", "effort.ultra": "Ultra", "effort.unknown": "Unknown effort", "profile.more": "Other: {n}",
    "pricing.simulation": "ESTIMATE", "pricing.title": "API rates", "pricing.copy": "Standard API prices in US dollars per million tokens. The observed Fast tier and long-context surcharges are then applied from the official rate card. Tool and cache-write fees are not observable in local sessions.", "pricing.reset": "Official defaults", "pricing.save": "Save", "pricing.model": "Model", "pricing.input": "Input", "pricing.reference": "Reference (GPT-5.6 Sol)", "pricing.modelType": "model", "pricing.effortType": "reasoning: {effort}", "pricing.saved": "Prices saved",
    "freshness": "{n} sessions indexed · updated {time}", "refresh.done": "Sessions refreshed", "load.loading": "Loading local sessions…", "load.error": "Unable to read sessions: {error}", "load.errorToast": "Loading error", "units.tokens": "tokens",
    "duration.seconds": "{n}s", "duration.minutes": "{m}m {s}s", "hero.privacyMesh": "Minimized metadata · private network", "node.all": "All machines", "filter.node": "Filter by machine", "table.node": "Machine", "detail.node": "Observed machine", "freshness.mesh": "{n} sessions · {nodes} machines · updated {time}",
    "pwa.eyebrow": "APPLICATION", "pwa.title": "Install on this phone", "pwa.copy": "Add Codex Usage to your home screen and open it like an app.", "pwa.install": "Install app", "pwa.ready": "The app is ready to install.", "pwa.instructions": "On Android, open the browser menu and choose Install app or Add to Home screen if the button does not appear.", "pwa.installed": "Codex Usage is installed on this device.", "pwa.dismissed": "Installation was cancelled. You can try again from the browser menu.", "pwa.toastTitle": "Install Codex Usage", "pwa.toastCopy": "Add the dashboard to your home screen and open it like an app.", "pwa.howTo": "See how", "pwa.toastClose": "Hide install suggestion",
  },
  de: { "quota.loading": "Diagramme werden geladen…",
    "app.title": "Local Usage — Kosten und Aktivität", "brand.tagline": "für Codex · lokal", "license.independent": "Unabhängige freie Software für lokale Codex-Daten.", "license.source": "Quellcode", "nav.period": "Zeitraum", "nav.main": "Hauptnavigation", "nav.overview": "Übersicht", "nav.projects": "Projekte", "nav.quota": "Wochenkontingent", "nav.conversations": "Konversationen", "nav.settings": "Einstellungen", "action.language": "Sprache", "action.close": "Schließen", "summary.label": "Zusammenfassung des Zeitraums", "summary.kpis": "Wichtigste Kennzahlen",
    "period.weeklyQuota": "WeeklyQuota", "period.weeklyQuotaLabel": "WeeklyQuota", "period.today": "Heute", "period.7d": "7 Tage", "period.30d": "30 Tage", "period.12m": "12 Monate", "period.all": "Alle", "period.custom": "Benutzerdefiniert", "period.customStart": "Beginn", "period.customEnd": "Ende", "period.now": "Jetzt",
    "period.todayLabel": "Heute", "period.7dLabel": "Letzte 7 Tage", "period.30dLabel": "Letzte 30 Tage", "period.12mLabel": "Letzte 12 Monate", "period.allLabel": "Gesamter lokaler Verlauf", "period.customLabel": "Von {start} bis {end}",
    "action.refresh": "Aktualisieren", "action.pricing": "Preise konfigurieren", "hero.title": "Kosten und Aktivität", "hero.privacy": "Nur lokale Daten",
    "section.load": "AKTIVITÄT", "section.distribution": "VERTEILUNG", "section.rhythm": "RHYTHMUS", "section.signal": "SIGNAL", "section.conversations": "DETAIL",
    "chart.tokens": "Tokens im Zeitverlauf", "chart.footprint": "Token-Verteilung", "chart.calls": "Modellaufrufe",
    "token.fresh": "Nicht gecacht", "token.cache": "Cache", "token.output": "Ausgabe", "token.freshLong": "Frische Eingabe", "token.cacheLong": "Gecachte Eingabe",
    "insight.title": "Das Wichtigste", "table.title": "Konversationen", "table.conversation": "Konversation", "table.project": "Projekt", "table.model": "Konfiguration", "table.exchange": "Runde", "table.exchanges": "Runden", "table.calls": "Aufrufe", "table.duration": "Dauer", "table.cost": "API-Kosten", "table.hint": "Zeile anklicken für Details",
    "search.placeholder": "Suchen…", "search.aria": "Konversationen durchsuchen", "model.all": "Alle Modelle", "filter.model": "Nach Modell filtern", "filter.noFolder": "Ohne Ordner", "filter.folderAll": "Alle Ordner", "filter.folderSelected": "Ausgewählte Ordner: {n}", "filter.folder": "Nach Projekt oder Ordner filtern", "filter.usage": "Nach Nutzung filtern", "filter.usageAll": "Alle Nutzungsstufen", "filter.usage100k": "≥ 100k Tokens", "filter.usage1m": "≥ 1M Tokens", "filter.usage10m": "≥ 10M Tokens", "filter.reset": "Zurücksetzen", "conversation.untitled": "Unbenannte Konversation", "conversation.none": "Keine Konversationen für diese Filter.",
    "kpi.credits": "Codex-Credits", "kpi.officialRates": "offizielle Token-Tarife", "kpi.fastPremium": "Fast-Aufpreis", "kpi.fastCalls": "{n} Fast-Aufrufe erkannt", "kpi.fastUsage": "{n} Fast-Aufrufe · {premium} Aufpreis", "kpi.standardUsage": "Standard-Codex-Tarif", "kpi.unrated": "{n} Aufrufe ohne Tarif", "kpi.cost": "API-Äquivalent", "kpi.prices": "konfigurierte API-Preise", "kpi.referenceCalls": "{n} Aufrufe zum Referenzpreis", "kpi.tokens": "Verarbeitete Tokens", "kpi.cacheRate": "{n} % der Eingabe aus Cache", "kpi.calls": "Modellaufrufe", "kpi.tokensPerCall": "{n} Tokens / Aufruf", "kpi.noCall": "keine Aufrufe", "kpi.exchanges": "Runden", "kpi.conversations": "Konversationen: {n}", "kpi.projects": "Aktive Projekte", "kpi.median": "Median-Dauer", "kpi.p95": "p95 {value}", "kpi.completed": "abgeschlossene Runden", "kpi.weeklyQuota": "Wöchentliches Guthaben", "kpi.remaining": "{n} % verbleibend", "kpi.weeklyReset": "Ende und Reset: {date}", "kpi.resetsAvailable": "Verfügbare Resets: {n}", "kpi.resetsUnknown": "Verfügbare Resets: nicht gemeldet", "kpi.weeklyUnavailable": "Kontingent nicht in lokalen Sitzungen vorhanden",
    "cost.estimate": "API-SCHÄTZUNG", "cost.officialCoverage": "{n} % der Aufrufe tarifiert", "cost.referenceCoverage": "{n} Aufrufe zum Referenztarif", "cost.fastUsage": "{n} API-Fast-Aufrufe · {premium} Aufpreis", "cost.standardTier": "Standard-API-Tarif", "cost.fastUnavailable": "{n} Fast-Aufrufe ohne veröffentlichten API-Fast-Tarif", "cost.longContext": "{n} Aufrufe > 272k · Aufpreis enthalten", "cost.standardContext": "Keine Aufrufe über 272k Tokens", "cost.disclaimer": "Ohne Tool-Gebühren und Cache-Schreibvorgänge", "cost.fresh": "Frische Eingabe", "cost.cached": "Cache-Eingabe", "cost.output": "Ausgabe", "cost.config": "Tarife anpassen",
    "projects.label": "PROJEKTE", "projects.title": "Kosten nach Projekt", "projects.hint": "Projekt anklicken zum Filtern", "projects.none": "Kein Projekt in diesem Zeitraum", "projects.unknown": "Ohne Projekt", "projects.filter": "Nach {name} filtern", "chart.cost": "API-Kosten im Zeitverlauf", "chart.costHint": "Nach Token-Typ aufgeteilt", "chart.zoomBack": "Zurück", "chart.zoomInto": "Details für {label} anzeigen",
    "calls.peak": "Spitze {label} · {n}", "calls.none": "keine Aufrufe", "calls.count": "{n} Aufrufe", "calls.one": "1 Aufruf",
    "insight.dominant": "Dominante Konversation", "insight.dominantText": "{title} verursacht {n} % der Tokens.", "insight.cache": "Effektiver Cache", "insight.cacheText": "{n} % der Eingabe-Tokens kamen aus dem Cache.", "insight.fast": "Fast-Aufpreis", "insight.fastText": "{n} Fast-Aufrufe erhöhen den Standardtarif um {premium}.", "insight.longest": "Längste Runde", "insight.longestText": "{duration} mit {calls}.", "insight.noCompleted": "Keine abgeschlossene Runde in diesem Zeitraum.", "insight.quiet": "Ruhiger Zeitraum", "insight.quietText": "Keine Modellaufrufe in diesem Zeitraum.",
    "table.count": "{n} Konversation{s}", "table.range": "{start}–{end} von {total}", "table.tokens": "Tokens", "table.lastCall": "Letzter Aufruf", "pagination.label": "Seitennavigation", "pagination.perPage": "Pro Seite", "pagination.page": "Seite {page} / {pages}", "pagination.previous": "Vorherige Seite", "pagination.next": "Nächste Seite",
    "detail.label": "KONVERSATIONSDETAILS", "detail.unknownModel": "unbekanntes Modell", "detail.configuration": "Erkannte Konfiguration", "detail.credits": "Codex-Credits", "detail.cost": "Theoretische API-Kosten", "detail.calls": "Aufrufe", "detail.exchanges": "Runden", "detail.cache": "Eingabe-Cache", "detail.duration": "Gesamtdauer", "detail.periodExchanges": "Runden im Zeitraum", "detail.noExchange": "Keine Runden.", "detail.cwd": "Arbeitsverzeichnis", "detail.id": "Kennung", "detail.unknown": "Nicht verfügbar", "fast.badge": "Fast ×{n}", "mode.standard": "Standard", "effort.minimal": "Minimal", "effort.low": "Niedrig", "effort.medium": "Mittel", "effort.high": "Hoch", "effort.xhigh": "Sehr hoch", "effort.max": "Maximum", "effort.ultra": "Ultra", "effort.unknown": "Unbekannter Aufwand", "profile.more": "Weitere: {n}",
    "pricing.simulation": "SCHÄTZUNG", "pricing.title": "API-Tarife", "pricing.copy": "Standard-API-Preise in US-Dollar pro Million Tokens. Der beobachtete Fast-Tarif und Langkontext-Aufpreise werden anschließend gemäß offizieller Preisliste angewendet. Tool- und Cache-Schreibgebühren sind in lokalen Sitzungen nicht sichtbar.", "pricing.reset": "Offizielle Werte", "pricing.save": "Speichern", "pricing.model": "Modell", "pricing.input": "Eingabe", "pricing.reference": "Referenz (GPT-5.6 Sol)", "pricing.modelType": "Modell", "pricing.effortType": "Reasoning: {effort}", "pricing.saved": "Preise gespeichert",
    "freshness": "{n} Sitzungen indexiert · Stand {time}", "refresh.done": "Sitzungen aktualisiert", "load.loading": "Lokale Sitzungen werden geladen…", "load.error": "Sitzungen konnten nicht gelesen werden: {error}", "load.errorToast": "Ladefehler", "units.tokens": "Tokens",
    "duration.seconds": "{n} s", "duration.minutes": "{m} min {s} s", "hero.privacyMesh": "Minimierte Metadaten · privates Netzwerk", "node.all": "Alle Geräte", "filter.node": "Nach Gerät filtern", "table.node": "Gerät", "detail.node": "Beobachtetes Gerät", "freshness.mesh": "{n} Sitzungen · {nodes} Geräte · Stand {time}",
  },
};

for (const [language, messages] of Object.entries(ADDITIONAL_I18N)) {
  I18N[language] = { ...I18N.en, ...messages };
}

const MESH_I18N = {
  fr: { "hero.privacyMesh": "Métadonnées minimisées · réseau privé", "node.all": "Toutes les machines", "node.local": "Ce PC", "filter.node": "Filtrer par machine", "table.node": "Machine", "detail.node": "Machine observée", "freshness.mesh": "{n} sessions · {nodes} machines · relevé {time}" },
  en: { "hero.privacyMesh": "Minimized metadata · private network", "node.all": "All machines", "node.local": "This PC", "filter.node": "Filter by machine", "table.node": "Machine", "detail.node": "Observed machine", "freshness.mesh": "{n} sessions · {nodes} machines · updated {time}" },
  de: { "hero.privacyMesh": "Minimierte Metadaten · privates Netzwerk", "node.all": "Alle Geräte", "node.local": "Dieser PC", "filter.node": "Nach Gerät filtern", "table.node": "Gerät", "detail.node": "Beobachtetes Gerät", "freshness.mesh": "{n} Sitzungen · {nodes} Geräte · Stand {time}" },
  es: { "hero.privacyMesh": "Metadatos minimizados · red privada", "node.all": "Todos los equipos", "node.local": "Este PC", "filter.node": "Filtrar por equipo", "table.node": "Equipo", "detail.node": "Equipo observado", "freshness.mesh": "{n} sesiones · {nodes} equipos · actualizado {time}" },
  it: { "hero.privacyMesh": "Metadati minimizzati · rete privata", "node.all": "Tutti i computer", "node.local": "Questo PC", "filter.node": "Filtra per computer", "table.node": "Computer", "detail.node": "Computer osservato", "freshness.mesh": "{n} sessioni · {nodes} computer · aggiornato {time}" },
  pt: { "hero.privacyMesh": "Metadados minimizados · rede privada", "node.all": "Todos os computadores", "node.local": "Este PC", "filter.node": "Filtrar por computador", "table.node": "Computador", "detail.node": "Computador observado", "freshness.mesh": "{n} sessões · {nodes} computadores · atualizado às {time}" },
  ja: { "hero.privacyMesh": "最小化されたメタデータ · プライベートネットワーク", "node.all": "すべてのマシン", "node.local": "このPC", "filter.node": "マシンで絞り込む", "table.node": "マシン", "detail.node": "観測したマシン", "freshness.mesh": "{n}件のセッション · {nodes}台 · {time}更新" },
  ru: { "hero.privacyMesh": "Минимизированные метаданные · частная сеть", "node.all": "Все компьютеры", "node.local": "Этот ПК", "filter.node": "Фильтр по компьютеру", "table.node": "Компьютер", "detail.node": "Компьютер наблюдения", "freshness.mesh": "Сеансов: {n} · компьютеров: {nodes} · обновлено в {time}" },
  zh: { "hero.privacyMesh": "最小化元数据 · 私有网络", "node.all": "所有设备", "node.local": "此电脑", "filter.node": "按设备筛选", "table.node": "设备", "detail.node": "观测设备", "freshness.mesh": "{n} 个会话 · {nodes} 台设备 · {time} 更新" },
};
for (const [language, messages] of Object.entries(MESH_I18N)) Object.assign(I18N[language], messages);

const DATA_MODE_I18N = {
  fr: { "data.source": "Source des données", "data.local": "Local", "data.centralized": "Centralisé", "load.loadingCentralized": "Chargement des données centralisées…", "refresh.doneCentralized": "Données centralisées actualisées" },
  en: { "data.source": "Data source", "data.local": "Local", "data.centralized": "Centralized", "load.loadingCentralized": "Loading centralized data…", "refresh.doneCentralized": "Centralized data refreshed" },
  de: { "data.source": "Datenquelle", "data.local": "Lokal", "data.centralized": "Zentral", "load.loadingCentralized": "Zentrale Daten werden geladen…", "refresh.doneCentralized": "Zentrale Daten aktualisiert" },
  es: { "data.source": "Fuente de datos", "data.local": "Local", "data.centralized": "Centralizado", "load.loadingCentralized": "Cargando datos centralizados…", "refresh.doneCentralized": "Datos centralizados actualizados" },
  it: { "data.source": "Origine dati", "data.local": "Locale", "data.centralized": "Centralizzato", "load.loadingCentralized": "Caricamento dei dati centralizzati…", "refresh.doneCentralized": "Dati centralizzati aggiornati" },
  pt: { "data.source": "Fonte de dados", "data.local": "Local", "data.centralized": "Centralizado", "load.loadingCentralized": "A carregar dados centralizados…", "refresh.doneCentralized": "Dados centralizados atualizados" },
  ja: { "data.source": "データソース", "data.local": "ローカル", "data.centralized": "集中管理", "load.loadingCentralized": "集中データを読み込み中…", "refresh.doneCentralized": "集中データを更新しました" },
  ru: { "data.source": "Источник данных", "data.local": "Локально", "data.centralized": "Централизованно", "load.loadingCentralized": "Загрузка централизованных данных…", "refresh.doneCentralized": "Централизованные данные обновлены" },
  zh: { "data.source": "数据来源", "data.local": "本地", "data.centralized": "集中", "load.loadingCentralized": "正在加载集中数据…", "refresh.doneCentralized": "集中数据已刷新" },
};
for (const [language, messages] of Object.entries(DATA_MODE_I18N)) Object.assign(I18N[language], messages);

const PAGE_I18N = {
  fr: {
    "overview.recent": "Conversations récentes", "overview.viewAll": "Voir tout",
    "projects.viewAll": "Tous les projets", "projects.select": "Sélectionnez un projet pour voir son détail.", "projects.models": "Coût par modèle", "projects.openConversations": "Voir les conversations", "search.projects": "Rechercher un projet…",
    "quota.window": "Fenêtre hebdomadaire", "quota.weekCost": "Coût de la semaine", "quota.weekTokens": "Tokens de la semaine", "quota.weekCredits": "Crédits de la semaine",
    "quota.theoretical": "Semaine théorique", "quota.awaitingObservation": "En attente d’une première observation Codex",
    "quota.historyLabel": "Historique du quota", "quota.previous": "Période précédente", "quota.next": "Période suivante", "quota.period": "Période de quota", "quota.current": "En cours", "quota.plan": "Abonnement : {plan}", "quota.planUnknown": "Tier non communiqué", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Observé le {date}", "quota.estimatedCapacity": "Capacité estimée", "quota.capacityUnavailable": "Consommation insuffisante pour calibrer la capacité", "quota.capacityMeta": "extrapolée depuis {n} % observés · {plan}", "quota.historicalForecast": "Période terminée : la prévision est réservée au quota en cours.",
    "quota.forecastEyebrow": "CONSOMMATION", "quota.forecastTitle": "Évolution de la consommation du quota", "quota.forecastHint": "EMA 24 h · recalée sur le quota Codex", "quota.forecastAtReset": "Prévision au reset", "quota.emaHour": "Moyenne EMA / heure", "quota.emaDay": "Moyenne EMA / jour", "quota.margin": "{n} % de marge prévue", "quota.overrun": "{n} % au-dessus de la limite", "quota.actual": "Consommé", "quota.projected": "Prévision", "quota.limit": "Limite 100 %", "quota.renew": "Début", "quota.reset": "Reset", "quota.observed": "Observé", "quota.unavailable": "Prévision indisponible : le quota hebdomadaire et sa date de reset doivent être communiqués.", "quota.insufficient": "Pas encore assez de consommation observée pour calibrer la prévision.", "quota.forecastAria": "Consommation hebdomadaire observée et projetée du quota",
    "settings.source": "Source des données", "settings.sourceCopy": "Local lit les sessions de cette machine. Centralisé agrège les nœuds du réseau privé.", "settings.pricingHint": "Cette estimation reproduit les tarifs API Standard ou Fast observés et ne représente pas votre abonnement Codex.", "settings.machines": "Machines observées", "settings.noMachines": "Aucune machine mesh pour le moment. Le mode local n’affiche que ce PC.", "settings.openMachineAdmin": "Gérer les machines", "brand.taglineHosted": "pour Codex · centralisé privé", "license.independentHosted": "Dashboard privé et indépendant pour les métadonnées Codex agrégées.",
  },
  en: {
    "quota.currentPace": "Since quota start", "quota.historyPace": "Rolling 30-day average", "quota.currentHint": "Average pace since reset", "quota.historyHint": "Available history: {n} d · estimated credits", "quota.paceUnavailable": "Insufficient data", "quota.historyCaveat": "Average since the first recorded call in the last 30 days; missing periods cannot be identified.",
    "overview.recent": "Recent conversations", "overview.viewAll": "View all",
    "projects.viewAll": "All projects", "projects.select": "Select a project to see its details.", "projects.models": "Cost by model", "projects.openConversations": "View conversations", "search.projects": "Search projects…",
    "quota.window": "Weekly window", "quota.weekCost": "Cost this week", "quota.weekTokens": "Tokens this week", "quota.weekCredits": "Credits this week",
    "quota.theoretical": "Theoretical week", "quota.awaitingObservation": "Waiting for the first Codex observation",
    "quota.historyLabel": "Quota history", "quota.previous": "Previous period", "quota.next": "Next period", "quota.period": "Quota period", "quota.current": "Current", "quota.plan": "Plan: {plan}", "quota.planUnknown": "Tier not reported", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Observed {date}", "quota.estimatedCapacity": "Estimated capacity", "quota.capacityUnavailable": "Not enough usage to calibrate capacity", "quota.capacityMeta": "extrapolated from {n}% observed · {plan}", "quota.historicalForecast": "Completed period: forecasting is available only for the current quota.",
    "quota.forecastEyebrow": "FORECAST", "quota.forecastTitle": "End-of-window projection", "quota.forecastHint": "24h EMA · calibrated to the Codex quota", "quota.forecastAtReset": "Forecast at reset", "quota.emaHour": "EMA average / hour", "quota.emaDay": "EMA average / day", "quota.margin": "{n}% expected headroom", "quota.overrun": "{n}% above the limit", "quota.actual": "Consumed", "quota.projected": "Forecast", "quota.limit": "100% limit", "quota.renew": "Renew", "quota.reset": "Reset", "quota.observed": "Observed", "quota.unavailable": "Forecast unavailable: the weekly quota and its reset date must be reported.", "quota.insufficient": "Not enough observed consumption yet to calibrate the forecast.", "quota.forecastAria": "Observed and projected weekly quota consumption",
    "settings.source": "Data source", "settings.sourceCopy": "Local reads sessions from this machine. Centralized aggregates nodes on the private network.", "settings.pricingHint": "This estimate reproduces the observed Standard or Fast API rates and does not represent your Codex subscription.", "settings.machines": "Observed machines", "settings.noMachines": "No mesh machines yet. Local mode only shows this PC.", "settings.openMachineAdmin": "Manage machines", "brand.taglineHosted": "for Codex · private centralized", "license.independentHosted": "Private independent dashboard for aggregated Codex metadata.",
  },
  de: {
    "overview.recent": "Letzte Konversationen", "overview.viewAll": "Alle anzeigen",
    "projects.viewAll": "Alle Projekte", "projects.select": "Wählen Sie ein Projekt, um die Details zu sehen.", "projects.models": "Kosten nach Modell", "projects.openConversations": "Konversationen anzeigen", "search.projects": "Projekte suchen…",
    "quota.window": "Wochenfenster", "quota.weekCost": "Kosten dieser Woche", "quota.weekTokens": "Tokens dieser Woche", "quota.weekCredits": "Credits dieser Woche",
    "quota.theoretical": "Theoretische Woche", "quota.awaitingObservation": "Warten auf die erste Codex-Beobachtung",
    "quota.historyLabel": "Kontingentverlauf", "quota.previous": "Vorheriger Zeitraum", "quota.next": "Nächster Zeitraum", "quota.period": "Kontingentzeitraum", "quota.current": "Aktuell", "quota.plan": "Abo: {plan}", "quota.planUnknown": "Tarif nicht gemeldet", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Beobachtet am {date}", "quota.estimatedCapacity": "Geschätzte Kapazität", "quota.capacityUnavailable": "Nicht genug Nutzung zur Kalibrierung", "quota.capacityMeta": "aus {n} % beobachteter Nutzung extrapoliert · {plan}", "quota.historicalForecast": "Abgeschlossener Zeitraum: Prognosen sind nur für das aktuelle Kontingent verfügbar.",
    "quota.forecastEyebrow": "PROGNOSE", "quota.forecastTitle": "Projektion zum Fensterende", "quota.forecastHint": "24-h-EMA · am Codex-Kontingent kalibriert", "quota.forecastAtReset": "Prognose beim Reset", "quota.emaHour": "EMA-Mittel / Stunde", "quota.emaDay": "EMA-Mittel / Tag", "quota.margin": "{n} % erwartete Reserve", "quota.overrun": "{n} % über dem Limit", "quota.actual": "Verbraucht", "quota.projected": "Prognose", "quota.limit": "100-%-Limit", "quota.renew": "Beginn", "quota.reset": "Reset", "quota.observed": "Beobachtet", "quota.unavailable": "Prognose nicht verfügbar: Wochenkontingent und Reset-Datum müssen gemeldet sein.", "quota.insufficient": "Noch nicht genug Verbrauchsdaten zur Kalibrierung der Prognose.", "quota.forecastAria": "Beobachteter und prognostizierter Verbrauch des Wochenkontingents",
    "settings.source": "Datenquelle", "settings.sourceCopy": "Lokal liest Sitzungen dieser Maschine. Zentral aggregiert Knoten im privaten Netzwerk.", "settings.pricingHint": "Diese Schätzung bildet die beobachteten Standard- oder Fast-API-Tarife ab und entspricht nicht Ihrem Codex-Abo.", "settings.machines": "Beobachtete Geräte", "settings.noMachines": "Noch keine Mesh-Geräte. Der lokale Modus zeigt nur diesen PC.", "settings.openMachineAdmin": "Computer verwalten", "brand.taglineHosted": "für Codex · privat zentralisiert", "license.independentHosted": "Privates unabhängiges Dashboard für aggregierte Codex-Metadaten.",
  },
  es: {
    "overview.recent": "Conversaciones recientes", "overview.viewAll": "Ver todo",
    "projects.viewAll": "Todos los proyectos", "projects.select": "Selecciona un proyecto para ver su detalle.", "projects.models": "Coste por modelo", "projects.openConversations": "Ver conversaciones", "search.projects": "Buscar proyectos…",
    "quota.window": "Ventana semanal", "quota.weekCost": "Coste de la semana", "quota.weekTokens": "Tokens de la semana", "quota.weekCredits": "Créditos de la semana",
    "quota.theoretical": "Semana teórica", "quota.awaitingObservation": "Esperando la primera observación de Codex",
    "quota.historyLabel": "Historial de cuota", "quota.previous": "Período anterior", "quota.next": "Período siguiente", "quota.period": "Período de cuota", "quota.current": "Actual", "quota.plan": "Plan: {plan}", "quota.planUnknown": "Nivel no comunicado", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Observado el {date}", "quota.estimatedCapacity": "Capacidad estimada", "quota.capacityUnavailable": "Uso insuficiente para calibrar la capacidad", "quota.capacityMeta": "extrapolada desde el {n} % observado · {plan}", "quota.historicalForecast": "Período finalizado: la previsión solo está disponible para la cuota actual.",
    "quota.forecastEyebrow": "PREVISIÓN", "quota.forecastTitle": "Proyección al final de la ventana", "quota.forecastHint": "EMA de 24 h · calibrada con la cuota de Codex", "quota.forecastAtReset": "Previsión al reiniciar", "quota.emaHour": "Media EMA / hora", "quota.emaDay": "Media EMA / día", "quota.margin": "{n} % de margen previsto", "quota.overrun": "{n} % por encima del límite", "quota.actual": "Consumido", "quota.projected": "Previsión", "quota.limit": "Límite del 100 %", "quota.renew": "Renovación", "quota.reset": "Reinicio", "quota.observed": "Observado", "quota.unavailable": "Previsión no disponible: deben conocerse la cuota semanal y su fecha de reinicio.", "quota.insufficient": "Aún no hay suficiente consumo observado para calibrar la previsión.", "quota.forecastAria": "Consumo semanal de cuota observado y proyectado",
    "settings.source": "Fuente de datos", "settings.sourceCopy": "Local lee las sesiones de este equipo. Centralizado agrega los nodos de la red privada.", "settings.pricingHint": "Esta estimación reproduce las tarifas API Standard o Fast observadas y no representa tu suscripción Codex.", "settings.machines": "Equipos observados", "settings.noMachines": "Aún no hay equipos mesh. El modo local solo muestra este PC.",
  },
  it: {
    "overview.recent": "Conversazioni recenti", "overview.viewAll": "Vedi tutto",
    "projects.viewAll": "Tutti i progetti", "projects.select": "Seleziona un progetto per vederne i dettagli.", "projects.models": "Costo per modello", "projects.openConversations": "Vedi conversazioni", "search.projects": "Cerca progetti…",
    "quota.window": "Finestra settimanale", "quota.weekCost": "Costo della settimana", "quota.weekTokens": "Token della settimana", "quota.weekCredits": "Crediti della settimana",
    "quota.theoretical": "Settimana teorica", "quota.awaitingObservation": "In attesa della prima osservazione Codex",
    "quota.historyLabel": "Cronologia quota", "quota.previous": "Periodo precedente", "quota.next": "Periodo successivo", "quota.period": "Periodo quota", "quota.current": "Attuale", "quota.plan": "Piano: {plan}", "quota.planUnknown": "Livello non comunicato", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Osservato il {date}", "quota.estimatedCapacity": "Capacità stimata", "quota.capacityUnavailable": "Utilizzo insufficiente per calibrare la capacità", "quota.capacityMeta": "estrapolata dal {n} % osservato · {plan}", "quota.historicalForecast": "Periodo concluso: la previsione è disponibile solo per la quota attuale.",
    "quota.forecastEyebrow": "PREVISIONE", "quota.forecastTitle": "Proiezione a fine finestra", "quota.forecastHint": "EMA 24 h · calibrata sulla quota Codex", "quota.forecastAtReset": "Previsione al reset", "quota.emaHour": "Media EMA / ora", "quota.emaDay": "Media EMA / giorno", "quota.margin": "{n} % di margine previsto", "quota.overrun": "{n} % oltre il limite", "quota.actual": "Consumata", "quota.projected": "Previsione", "quota.limit": "Limite 100 %", "quota.renew": "Rinnovo", "quota.reset": "Reset", "quota.observed": "Osservato", "quota.unavailable": "Previsione non disponibile: devono essere indicati quota settimanale e data di reset.", "quota.insufficient": "Consumo osservato ancora insufficiente per calibrare la previsione.", "quota.forecastAria": "Consumo della quota settimanale osservato e previsto",
    "settings.source": "Origine dati", "settings.sourceCopy": "Locale legge le sessioni di questo computer. Centralizzato aggrega i nodi della rete privata.", "settings.pricingHint": "Questa stima riproduce le tariffe API Standard o Fast osservate e non rappresenta l’abbonamento Codex.", "settings.machines": "Computer osservati", "settings.noMachines": "Nessun computer mesh al momento. La modalità locale mostra solo questo PC.",
  },
  pt: {
    "overview.recent": "Conversas recentes", "overview.viewAll": "Ver tudo",
    "projects.viewAll": "Todos os projetos", "projects.select": "Selecione um projeto para ver os detalhes.", "projects.models": "Custo por modelo", "projects.openConversations": "Ver conversas", "search.projects": "Pesquisar projetos…",
    "quota.window": "Janela semanal", "quota.weekCost": "Custo da semana", "quota.weekTokens": "Tokens da semana", "quota.weekCredits": "Créditos da semana",
    "quota.theoretical": "Semana teórica", "quota.awaitingObservation": "A aguardar a primeira observação Codex",
    "quota.historyLabel": "Histórico da quota", "quota.previous": "Período anterior", "quota.next": "Período seguinte", "quota.period": "Período da quota", "quota.current": "Atual", "quota.plan": "Plano: {plan}", "quota.planUnknown": "Nível não comunicado", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Observado em {date}", "quota.estimatedCapacity": "Capacidade estimada", "quota.capacityUnavailable": "Utilização insuficiente para calibrar a capacidade", "quota.capacityMeta": "extrapolada de {n} % observados · {plan}", "quota.historicalForecast": "Período concluído: a previsão só está disponível para a quota atual.",
    "quota.forecastEyebrow": "PREVISÃO", "quota.forecastTitle": "Projeção no fim da janela", "quota.forecastHint": "EMA de 24 h · calibrada pela quota Codex", "quota.forecastAtReset": "Previsão no reset", "quota.emaHour": "Média EMA / hora", "quota.emaDay": "Média EMA / dia", "quota.margin": "{n} % de margem prevista", "quota.overrun": "{n} % acima do limite", "quota.actual": "Consumido", "quota.projected": "Previsão", "quota.limit": "Limite de 100 %", "quota.renew": "Renovação", "quota.reset": "Reset", "quota.observed": "Observado", "quota.unavailable": "Previsão indisponível: a quota semanal e a data de reset têm de ser comunicadas.", "quota.insufficient": "Ainda não há consumo observado suficiente para calibrar a previsão.", "quota.forecastAria": "Consumo semanal da quota observado e projetado",
    "settings.source": "Fonte de dados", "settings.sourceCopy": "Local lê as sessões desta máquina. Centralizado agrega os nós da rede privada.", "settings.pricingHint": "Esta estimativa reproduz as tarifas API Standard ou Fast observadas e não representa a sua subscrição Codex.", "settings.machines": "Computadores observados", "settings.noMachines": "Ainda não há máquinas mesh. O modo local mostra apenas este PC.",
  },
  ja: {
    "overview.recent": "最近の会話", "overview.viewAll": "すべて表示",
    "projects.viewAll": "すべてのプロジェクト", "projects.select": "プロジェクトを選ぶと詳細を表示します。", "projects.models": "モデル別コスト", "projects.openConversations": "会話を表示", "search.projects": "プロジェクトを検索…",
    "quota.window": "週間ウィンドウ", "quota.weekCost": "今週のコスト", "quota.weekTokens": "今週のトークン", "quota.weekCredits": "今週のクレジット",
    "quota.theoretical": "理論上の週", "quota.awaitingObservation": "最初の Codex 観測を待機中",
    "quota.historyLabel": "クォータ履歴", "quota.previous": "前の期間", "quota.next": "次の期間", "quota.period": "クォータ期間", "quota.current": "現在", "quota.plan": "プラン: {plan}", "quota.planUnknown": "ティア未報告", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "{date} に観測", "quota.estimatedCapacity": "推定容量", "quota.capacityUnavailable": "容量の較正に十分な利用量がありません", "quota.capacityMeta": "観測された {n}% から外挿 · {plan}", "quota.historicalForecast": "終了済み期間: 予測は現在のクォータでのみ利用できます。",
    "quota.forecastEyebrow": "予測", "quota.forecastTitle": "期間終了時の予測", "quota.forecastHint": "24時間EMA・Codexクォータで較正", "quota.forecastAtReset": "リセット時の予測", "quota.emaHour": "EMA平均 / 時間", "quota.emaDay": "EMA平均 / 日", "quota.margin": "予測余裕 {n}%", "quota.overrun": "上限を {n}% 超過", "quota.actual": "消費済み", "quota.projected": "予測", "quota.limit": "100% 上限", "quota.renew": "更新", "quota.reset": "リセット", "quota.observed": "観測時点", "quota.unavailable": "予測できません。週間クォータとリセット日時が必要です。", "quota.insufficient": "予測を較正するための観測消費量がまだ不足しています。", "quota.forecastAria": "週間クォータ消費量の実績と予測",
    "settings.source": "データソース", "settings.sourceCopy": "ローカルはこのマシンのセッションを読みます。集中管理はプライベートネットワーク上のノードを集約します。", "settings.pricingHint": "この見積もりは観測されたAPI StandardまたはFast料金を再現し、Codexサブスクリプションを表すものではありません。", "settings.machines": "観測したマシン", "settings.noMachines": "Meshマシンはまだありません。ローカルモードはこのPCのみを表示します。",
  },
  ru: {
    "overview.recent": "Недавние диалоги", "overview.viewAll": "Показать все",
    "projects.viewAll": "Все проекты", "projects.select": "Выберите проект, чтобы увидеть подробности.", "projects.models": "Стоимость по моделям", "projects.openConversations": "Показать диалоги", "search.projects": "Поиск проектов…",
    "quota.window": "Недельное окно", "quota.weekCost": "Стоимость за неделю", "quota.weekTokens": "Токены за неделю", "quota.weekCredits": "Кредиты за неделю",
    "quota.theoretical": "Теоретическая неделя", "quota.awaitingObservation": "Ожидание первого наблюдения Codex",
    "quota.historyLabel": "История квоты", "quota.previous": "Предыдущий период", "quota.next": "Следующий период", "quota.period": "Период квоты", "quota.current": "Текущий", "quota.plan": "Тариф: {plan}", "quota.planUnknown": "Уровень не указан", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "Наблюдение: {date}", "quota.estimatedCapacity": "Оценочная ёмкость", "quota.capacityUnavailable": "Недостаточно данных для калибровки", "quota.capacityMeta": "экстраполяция по {n} % наблюдений · {plan}", "quota.historicalForecast": "Период завершён: прогноз доступен только для текущей квоты.",
    "quota.forecastEyebrow": "ПРОГНОЗ", "quota.forecastTitle": "Прогноз к концу окна", "quota.forecastHint": "EMA за 24 ч · калибровка по квоте Codex", "quota.forecastAtReset": "Прогноз к сбросу", "quota.emaHour": "Среднее EMA / час", "quota.emaDay": "Среднее EMA / день", "quota.margin": "Ожидаемый запас {n} %", "quota.overrun": "На {n} % выше лимита", "quota.actual": "Израсходовано", "quota.projected": "Прогноз", "quota.limit": "Лимит 100 %", "quota.renew": "Начало", "quota.reset": "Сброс", "quota.observed": "Наблюдение", "quota.unavailable": "Прогноз недоступен: необходимы недельная квота и дата её сброса.", "quota.insufficient": "Пока недостаточно данных о расходе для калибровки прогноза.", "quota.forecastAria": "Наблюдаемый и прогнозируемый расход недельной квоты",
    "settings.source": "Источник данных", "settings.sourceCopy": "Локальный режим читает сеансы этого компьютера. Централизованный агрегирует узлы частной сети.", "settings.pricingHint": "Эта оценка воспроизводит наблюдаемые тарифы API Standard или Fast и не соответствует подписке Codex.", "settings.machines": "Наблюдаемые компьютеры", "settings.noMachines": "Пока нет компьютеров mesh. Локальный режим показывает только этот ПК.",
  },
  zh: {
    "overview.recent": "最近对话", "overview.viewAll": "查看全部",
    "projects.viewAll": "全部项目", "projects.select": "选择一个项目以查看详情。", "projects.models": "按模型成本", "projects.openConversations": "查看对话", "search.projects": "搜索项目…",
    "quota.window": "每周窗口", "quota.weekCost": "本周成本", "quota.weekTokens": "本周令牌", "quota.weekCredits": "本周点数",
    "quota.theoretical": "理论周", "quota.awaitingObservation": "等待首次 Codex 观测",
    "quota.historyLabel": "额度历史", "quota.previous": "上一周期", "quota.next": "下一周期", "quota.period": "额度周期", "quota.current": "当前", "quota.plan": "方案：{plan}", "quota.planUnknown": "未报告等级", "quota.plan.free": "Free", "quota.plan.plus": "Plus", "quota.plan.pro": "Pro", "quota.plan.prolite": "Pro (prolite)", "quota.observedAt": "观测于 {date}", "quota.estimatedCapacity": "估算容量", "quota.capacityUnavailable": "用量不足，无法校准容量", "quota.capacityMeta": "根据已观测的 {n}% 外推 · {plan}", "quota.historicalForecast": "该周期已结束：仅当前额度可使用预测。",
    "quota.forecastEyebrow": "预测", "quota.forecastTitle": "窗口结束时预测", "quota.forecastHint": "24 小时 EMA · 按 Codex 额度校准", "quota.forecastAtReset": "重置时预测", "quota.emaHour": "EMA 平均 / 小时", "quota.emaDay": "EMA 平均 / 天", "quota.margin": "预计剩余 {n}%", "quota.overrun": "超出上限 {n}%", "quota.actual": "已消耗", "quota.projected": "预测", "quota.limit": "100% 上限", "quota.renew": "续期", "quota.reset": "重置", "quota.observed": "观测", "quota.unavailable": "无法预测：必须提供每周额度及重置日期。", "quota.insufficient": "观测到的消耗量不足，暂时无法校准预测。", "quota.forecastAria": "每周额度的已观测和预测消耗",
    "settings.source": "数据来源", "settings.sourceCopy": "本地读取此电脑的会话。集中模式汇总私有网络中的节点。", "settings.pricingHint": "此估算会重现观测到的API Standard或Fast价格，并不代表你的Codex订阅。", "settings.machines": "观测设备", "settings.noMachines": "尚无 mesh 设备。本地模式只显示此电脑。",
  },
};
for (const [language, messages] of Object.entries(PAGE_I18N)) Object.assign(I18N[language], messages);

const QUOTA_HEADER_I18N = {
  fr: { "quota.awaitingShort": "En attente", "quota.headerLabel": "Quotas Codex", "quota.fiveHour": "5 heures", "quota.fiveHourShort": "5h", "quota.weekly": "Hebdomadaire", "quota.weeklyShort": "Hebdo" },
  en: { "quota.awaitingShort": "Awaiting data", "quota.headerLabel": "Codex quotas", "quota.fiveHour": "5 hours", "quota.fiveHourShort": "5h", "quota.weekly": "Weekly", "quota.weeklyShort": "Weekly" },
  de: { "quota.awaitingShort": "Daten ausstehend", "quota.headerLabel": "Codex-Kontingente", "quota.fiveHour": "5 Stunden", "quota.fiveHourShort": "5h", "quota.weekly": "Wöchentlich", "quota.weeklyShort": "Wöchentlich" },
  es: { "quota.awaitingShort": "En espera", "quota.headerLabel": "Cuotas de Codex", "quota.fiveHour": "5 horas", "quota.fiveHourShort": "5h", "quota.weekly": "Semanal", "quota.weeklyShort": "Semanal" },
  it: { "quota.awaitingShort": "In attesa", "quota.headerLabel": "Quote Codex", "quota.fiveHour": "5 ore", "quota.fiveHourShort": "5h", "quota.weekly": "Settimanale", "quota.weeklyShort": "Settimanale" },
  pt: { "quota.awaitingShort": "A aguardar", "quota.headerLabel": "Quotas Codex", "quota.fiveHour": "5 horas", "quota.fiveHourShort": "5h", "quota.weekly": "Semanal", "quota.weeklyShort": "Semanal" },
  ja: { "quota.awaitingShort": "観測待ち", "quota.headerLabel": "Codex クォータ", "quota.fiveHour": "5時間", "quota.fiveHourShort": "5h", "quota.weekly": "週間", "quota.weeklyShort": "週間" },
  ru: { "quota.awaitingShort": "Ожидание данных", "quota.headerLabel": "Квоты Codex", "quota.fiveHour": "5 часов", "quota.fiveHourShort": "5h", "quota.weekly": "Недельная", "quota.weeklyShort": "Недельная" },
  zh: { "quota.awaitingShort": "等待数据", "quota.headerLabel": "Codex 额度", "quota.fiveHour": "5 小时", "quota.fiveHourShort": "5h", "quota.weekly": "每周", "quota.weeklyShort": "每周" },
};
for (const [language, messages] of Object.entries(QUOTA_HEADER_I18N)) Object.assign(I18N[language], messages);

for (const [language, messages] of Object.entries(QUOTA_CHANGE_I18N)) Object.assign(I18N[language], messages);

for (const [language, messages] of Object.entries(CREDIT_BALANCE_I18N)) Object.assign(I18N[language], messages);
for (const [language, messages] of Object.entries(PROJECT_QUOTA_I18N)) Object.assign(I18N[language], messages);

const MINI_QUOTA_I18N = {
  fr: { "settings.miniQuotaTitle": "Fenêtre de quotas miniature", "settings.miniQuotaDesktopHint": "Pour garder la miniature au premier plan, lancez cette commande sur votre ordinateur.", "settings.miniQuotaGuide": "Guide d’installation", "settings.miniQuotaOptions": "Limites de quota visibles", "settings.showFiveHour": "Afficher l’utilisation sur 5 heures", "settings.showWeekly": "Afficher l’utilisation hebdomadaire", "settings.openMiniQuota": "Ouvrir la fenêtre de quotas", "settings.oneQuotaRequired": "Au moins une limite doit rester visible." },
  en: { "settings.miniQuotaTitle": "Mini quota window", "settings.miniQuotaDesktopHint": "To keep the mini window on top, run this command on your computer.", "settings.miniQuotaGuide": "Setup guide", "settings.miniQuotaOptions": "Visible quota limits", "settings.showFiveHour": "Show 5-hour usage", "settings.showWeekly": "Show weekly usage", "settings.openMiniQuota": "Open mini quota window", "settings.oneQuotaRequired": "At least one usage limit must remain visible." },
  de: { "settings.miniQuotaTitle": "Mini-Kontingentfenster", "settings.miniQuotaDesktopHint": "Mit diesem Befehl auf Ihrem Computer bleibt das Mini-Fenster im Vordergrund.", "settings.miniQuotaGuide": "Installationsanleitung", "settings.miniQuotaOptions": "Sichtbare Nutzungslimits", "settings.showFiveHour": "5-Stunden-Nutzung anzeigen", "settings.showWeekly": "Wöchentliche Nutzung anzeigen", "settings.openMiniQuota": "Mini-Kontingentfenster öffnen", "settings.oneQuotaRequired": "Mindestens ein Nutzungslimit muss sichtbar bleiben." },
};
for (const [language, messages] of Object.entries(MINI_QUOTA_I18N)) Object.assign(I18N[language], messages);

const PWA_I18N = {
  fr: { "pwa.eyebrow": "APPLICATION", "pwa.title": "Installer sur ce téléphone", "pwa.copy": "Ajoutez Codex Usage à votre écran d’accueil pour l’ouvrir comme une application.", "pwa.install": "Installer l’application", "pwa.ready": "L’application est prête à être installée.", "pwa.instructions": "Sur Android, ouvrez le menu du navigateur puis choisissez Installer l’application ou Ajouter à l’écran d’accueil si le bouton ne s’affiche pas.", "pwa.installed": "Codex Usage est installée sur cet appareil.", "pwa.dismissed": "L’installation a été annulée. Vous pouvez réessayer depuis le menu du navigateur.", "pwa.toastTitle": "Installer Codex Usage", "pwa.toastCopy": "Ajoutez le tableau de bord à votre écran d’accueil pour l’ouvrir comme une application.", "pwa.howTo": "Voir comment", "pwa.toastClose": "Masquer la proposition" },
  de: { "pwa.eyebrow": "ANWENDUNG", "pwa.title": "Auf diesem Telefon installieren", "pwa.copy": "Fügen Sie Codex Usage zum Startbildschirm hinzu und öffnen Sie es wie eine App.", "pwa.install": "App installieren", "pwa.ready": "Die App kann jetzt installiert werden.", "pwa.instructions": "Öffnen Sie unter Android das Browsermenü und wählen Sie App installieren oder Zum Startbildschirm hinzufügen, falls die Schaltfläche nicht erscheint.", "pwa.installed": "Codex Usage ist auf diesem Gerät installiert.", "pwa.dismissed": "Die Installation wurde abgebrochen. Sie können es über das Browsermenü erneut versuchen.", "pwa.toastTitle": "Codex Usage installieren", "pwa.toastCopy": "Fügen Sie das Dashboard zum Startbildschirm hinzu und öffnen Sie es wie eine App.", "pwa.howTo": "Anleitung", "pwa.toastClose": "Installationshinweis ausblenden" },
};
for (const [language, messages] of Object.entries(PWA_I18N)) Object.assign(I18N[language], messages);

for (const [language, messages] of Object.entries(THEME_I18N)) Object.assign(I18N[language], messages);
for (const [language, messages] of Object.entries(TIME_FORMAT_I18N)) Object.assign(I18N[language], messages);
for (const [language, messages] of Object.entries(SETTINGS_LAYOUT_I18N)) Object.assign(I18N[language], messages);
for (const [language, messages] of Object.entries(MIGRATION_I18N)) Object.assign(I18N[language], messages);

for (const [language, messages] of Object.entries(GROUP_I18N)) Object.assign(I18N[language], messages);
const PROJECT_SETTINGS_I18N = {
  es: {"projects.apiShare":"{n}% del coste API","subscription.title":"Suscripción mensual","subscription.amount":"Importe mensual (USD)","subscription.saved":"Importe guardado","subscription.storage":"El importe se aplica en esta pestaña; no está disponible el almacenamiento del navegador."},
  it: {"projects.apiShare":"{n}% del costo API","subscription.title":"Abbonamento mensile","subscription.amount":"Importo mensile (USD)","subscription.saved":"Importo salvato","subscription.storage":"L’importo vale per questa scheda; la memoria del browser non è disponibile."},
  pt: {"projects.apiShare":"{n}% do custo API","subscription.title":"Subscrição mensal","subscription.amount":"Montante mensal (USD)","subscription.saved":"Montante guardado","subscription.storage":"O montante aplica-se neste separador; o armazenamento do navegador está indisponível."},
  ja: {"projects.apiShare":"API費用の {n}%","subscription.title":"月額サブスクリプション","subscription.amount":"月額（USD）","subscription.saved":"金額を保存しました","subscription.storage":"このタブに金額を適用しました。ブラウザーには保存できません。"},
  ru: {"projects.apiShare":"{n}% стоимости API","subscription.title":"Месячная подписка","subscription.amount":"Месячная сумма (USD)","subscription.saved":"Сумма сохранена","subscription.storage":"Сумма действует в этой вкладке; хранилище браузера недоступно."},
  zh: {"projects.apiShare":"API费用占 {n}%","subscription.title":"月度订阅","subscription.amount":"月度金额（USD）","subscription.saved":"金额已保存","subscription.storage":"金额在此标签页生效，浏览器存储不可用。"},
  fr: {"projects.apiShare":"{n} % part API","subscription.title":"Abonnement mensuel","subscription.amount":"Montant mensuel (USD)","subscription.saved":"Montant enregistré","subscription.storage":"Le montant est appliqué pour cet onglet ; l’enregistrement dans ce navigateur est indisponible."},
  en: {"projects.apiShare":"{n}% API share","subscription.title":"Monthly subscription","subscription.amount":"Monthly amount (USD)","subscription.saved":"Amount saved","subscription.storage":"The amount applies in this tab; browser storage is unavailable."},
  de: {"projects.apiShare":"{n} % API-Anteil","subscription.title":"Monatliches Abonnement","subscription.amount":"Monatsbetrag (USD)","subscription.saved":"Betrag gespeichert","subscription.storage":"Betrag gilt für diesen Tab; Browserspeicher nicht verfügbar."},
};
for (const language of Object.keys(I18N)) Object.assign(I18N[language], PROJECT_SETTINGS_I18N[language] || PROJECT_SETTINGS_I18N.en);

for (const [language, messages] of Object.entries(SUBSCRIPTION_COST_I18N)) Object.assign(I18N[language], messages);

const PROJECT_ROW_I18N = {
  fr: { "projects.sessionCount.one": "{n} session", "projects.sessionCount": "{n} sessions", "projects.apiCost": "Coût API" },
  en: { "projects.sessionCount.one": "{n} session", "projects.sessionCount": "{n} sessions", "projects.apiCost": "API Cost" },
  de: { "projects.sessionCount.one": "{n} Sitzung", "projects.sessionCount": "{n} Sitzungen", "projects.apiCost": "API-Kosten" },
  es: { "projects.sessionCount.one": "{n} sesión", "projects.sessionCount": "{n} sesiones", "projects.apiCost": "Coste API" },
  it: { "projects.sessionCount.one": "{n} sessione", "projects.sessionCount": "{n} sessioni", "projects.apiCost": "Costo API" },
  pt: { "projects.sessionCount.one": "{n} sessão", "projects.sessionCount": "{n} sessões", "projects.apiCost": "Custo API" },
  ja: { "projects.sessionCount": "{n} セッション", "projects.apiCost": "API費用" },
  ru: { "projects.sessionCount.one": "{n} сеанс", "projects.sessionCount.few": "{n} сеанса", "projects.sessionCount": "{n} сеансов", "projects.apiCost": "Стоимость API" },
  zh: { "projects.sessionCount": "{n} 个会话", "projects.apiCost": "API费用" },
};
for (const [language, messages] of Object.entries(PROJECT_ROW_I18N)) Object.assign(I18N[language], messages);

function loadProjectGroups() {
  try { return normalizeProjectGroups(JSON.parse(localStorage.getItem("codex-usage-project-groups") || "[]")); }
  catch { return []; }
}
function loadAutomaticGrouping() {
  try { return localStorage.getItem("codex-usage-auto-project-groups") !== "false"; } catch { return true; }
}
const projectCatalogCache = new Map(), projectCatalogRequests = new Map();
function automaticGroups(catalog = projectCatalogCache.get(state.dataMode)?.projects || []) {
  return state.automaticGrouping ? automaticProjectGroups(catalog, state.projectGroups) : [];
}
function effectiveProjectGroups() { return [...state.projectGroups, ...automaticGroups()]; }
async function ensureProjectCatalog(source) {
  const cached = projectCatalogCache.get(source);
  if (cached && Date.now() - cached.at < 60000) return true;
  if (!projectCatalogRequests.has(source)) {
    const request = (async () => {
      try {
        const query = {view:"project-groups", unknownProject:t("projects.unknown")};
        const response = await fetchDashboardUsage(`/api/page?${new URLSearchParams({source,query:JSON.stringify(query)})}`, {signal:AbortSignal.timeout(15000)});
        const data = await readUsageResponse(response);
        projectCatalogCache.set(source, {projects:data.pageData.projectCatalog, at:Date.now()});
        return true;
      } catch (error) {
        $("#freshness").textContent = t("load.error", {error:error.message});
        setPageLoading(false);
        return true;
      } finally { projectCatalogRequests.delete(source); }
    })();
    projectCatalogRequests.set(source, request);
  }
  return projectCatalogRequests.get(source);
}
let editingGroup = null, groupEditorSignature = null;
function saveProjectGroups(groups) {
  try {
    const normalized = normalizeProjectGroups(groups);
    localStorage.setItem("codex-usage-project-groups", JSON.stringify(normalized));
    state.projectGroups = normalized;
  } catch {
    $("#groupStatus").textContent = t("groups.storage");
    return;
  }
  state.selectedProject = null;
  state.projectFilter = null;
  editingGroup = null;
  groupEditorSignature = null;
  renderGroupEditor();
}
function renderGroupEditor() {
  const rawProjects = state.data?.pageData?.projectCatalog || projectCatalogCache.get(state.dataMode)?.projects || (() => {
    const originals = new Map();
    for (const session of (state.data?.pageOnly ? [] : state.data?.sessions) || []) { const p = projectIdentity(session, t("projects.unknown")); originals.set(p.key, p); }
    return [...originals.values()];
  })();
  const detectedGroups = automaticProjectGroups(rawProjects, state.projectGroups);
  const projects = collapseProjectCatalog(rawProjects, state.automaticGrouping ? detectedGroups : []);
  const catalogReady = state.data?.pageData?.view === "project-groups" || (state.data && !state.data.pageOnly);
  const signature = JSON.stringify([state.automaticGrouping, Boolean(catalogReady), projects.map(p => [p.key,p.name]), state.projectGroups, state.language, editingGroup]);
  if (signature === groupEditorSignature) return;
  const automaticOptionsOpen = $("#groupEditor details")?.open;
  const draftName = $("#groupName")?.value;
  const draftMembers = $$("#groupForm input[name=member]:checked").flatMap(input => JSON.parse(input.dataset.members || "[]"));
  const preserveDraft = Boolean(groupEditorSignature && editingGroup === JSON.parse(groupEditorSignature).at(-1));
  groupEditorSignature = signature;
  const current = state.projectGroups.find(g => g.id === editingGroup);
  const occupied = new Set(state.projectGroups.filter(g => g.id !== editingGroup).flatMap(g => g.members));
  const available = new Map(projects.map(p => [p.key, p]));
  for (const key of current?.members || []) if (!available.has(key)) available.set(key, {key, name: t("groups.missing")});
  $("#groupEditor").innerHTML = `<p class="dialog-copy">${escapeHtml(t("groups.copy"))}</p>
    <details><summary>${t("groups.autoOptions")}</summary><label class="folder-filter-option"><input id="automaticGrouping" type="checkbox" ${state.automaticGrouping ? "checked" : ""}><span>${t("groups.autoEnable")}</span></label><p class="dialog-copy">${t("groups.autoCopy")}</p><ul>${detectedGroups.map(g=>`<li>${escapeHtml(g.name)}<small> ${escapeHtml(g.members.join(" + "))}</small></li>`).join("") || `<li>${t("groups.autoNone")}</li>`}</ul></details>
    <div class="group-list">${state.projectGroups.map(g => `<article class="group-item"><div><strong>${escapeHtml(g.name)}</strong><p>${g.members.length} ${escapeHtml(t("nav.projects"))}</p></div><button type="button" class="primary-button" data-edit-group="${escapeHtml(g.id)}">${t("groups.edit")}</button><button type="button" class="primary-button" data-remove-group="${escapeHtml(g.id)}">${t("groups.remove")}</button></article>`).join('') || `<p>${t("groups.empty")}</p>`}</div>
    <form id="groupForm"><h3>${escapeHtml(current?.name || t("groups.new"))}</h3><label for="groupName">${t("groups.name")}</label><input id="groupName" maxlength="120" required value="${escapeHtml(current?.name || '')}">
    <fieldset><legend>${t("groups.members")}</legend><div class="group-options">${[...available.values()].sort((a,b) => a.name.localeCompare(b.name)).map(p => `<label class="folder-filter-option"><input type="checkbox" name="member" data-members="${escapeHtml(JSON.stringify(p.members || [p.key]))}" value="${escapeHtml(p.key)}" ${(p.members || [p.key]).some(key=>current?.members.includes(key)) ? 'checked' : ''} ${(p.members || [p.key]).some(key=>occupied.has(key)) ? 'disabled' : ''}><span>${escapeHtml(p.name)}<small>${escapeHtml(p.key)}</small></span></label>`).join('')}</div></fieldset>
    <div class="group-actions"><button class="primary-button" type="submit">${t("groups.save")}</button><button class="primary-button" id="cancelGroup" type="button">${t("groups.cancel")}</button></div></form><p id="groupStatus" role="status">${catalogReady ? "" : escapeHtml(t("load.loading"))}</p>`;
  $("#groupEditor details").open = Boolean(automaticOptionsOpen);
  if (preserveDraft) {
    $("#groupName").value = draftName || "";
    $$("#groupForm input[name=member]").forEach(input => { input.checked = JSON.parse(input.dataset.members || "[]").some(key => draftMembers.includes(key)); });
  }
  $("#automaticGrouping").onchange = event => {
    const enabled = event.target.checked;
    try { localStorage.setItem("codex-usage-auto-project-groups", String(enabled)); }
    catch { event.target.checked = state.automaticGrouping; $("#groupStatus").textContent = t("groups.storage"); return; }
    state.automaticGrouping = enabled;
    state.selectedProject = null;
    state.projectFilter = null;
    renderGroupEditor();
  };
  $$("[data-edit-group]").forEach(b => b.onclick = () => { editingGroup = b.dataset.editGroup; renderGroupEditor(); $("#groupName").focus(); });
  $$("[data-remove-group]").forEach(b => b.onclick = () => saveProjectGroups(state.projectGroups.filter(g => g.id !== b.dataset.removeGroup)));
  $("#cancelGroup").onclick = () => { editingGroup = null; groupEditorSignature = null; renderGroupEditor(); };
  $("#groupForm").onsubmit = event => {
    event.preventDefault();
    const name = $("#groupName").value.trim(), members = [...new Set([...new FormData(event.currentTarget).getAll('member')].flatMap(key => available.get(key)?.members || [key]))];
    if (!name || members.length < 2) { $("#groupStatus").textContent = t("groups.error"); return; }
    saveProjectGroups([...state.projectGroups.filter(g => g.id !== editingGroup), {id: editingGroup || crypto.randomUUID(), name, members}]);
  };
}

for (const [language, messages] of Object.entries(FORECAST_GOALS_I18N)) Object.assign(I18N[language], messages);
for (const [language, messages] of Object.entries(RECAP_I18N)) Object.assign(I18N[language], messages);
const PAGES = ["project-groups", "overview", "projects", "quota", "conversations", "statistics", "settings"];
for (const [language, messages] of Object.entries(PRICING_I18N)) Object.assign(I18N[language], messages);
const PAGE_TITLE_KEYS = {
  "project-groups": "groups.title",
  overview: "hero.title",
  projects: "projects.title",
  quota: "kpi.weeklyQuota",
  conversations: "table.title",
  statistics: "nav.statistics",
  settings: "nav.settings",
};
const VIEW_KEY = "codex-usage-view";

function loadView() {
  const hash = location.hash.replace(/^#/, "").split("/")[0];
  if (PAGES.includes(hash)) return hash;
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    if (PAGES.includes(stored)) return stored;
  } catch { /* Hash routing still works without storage. */ }
  return "overview";
}

function loadTimeFormat() {
  try { return normalizeTimeFormat(localStorage.getItem(TIME_FORMAT_KEY)); }
  catch { return "system"; }
}

const state = {
  projectGroups: loadProjectGroups(),
  automaticGrouping: loadAutomaticGrouping(),
  data: null,
  dataMode: loadDataMode(),
  view: loadView(),
  recapYear: featuredRecapYear(),
  period: "today",
  customRange: loadCustomRange(),
  query: "",
  projectQuery: "",
  selectedProject: null,
  projectFilter: null,
  selectedQuotaReset: null,
  renderedQuotaReset: null,
  model: "all",
  node: "all",
  folders: new Set(),
  usageThreshold: 0,
  page: 1,
  pageSize: 25,
  sortKey: "lastCall",
  sortDirection: "desc",
  language: preferredLanguage(),
  timeFormat: loadTimeFormat(),
  pricing: loadPricing(),
  subscriptionAmounts: loadSubscriptionAmounts(),
  billingDay: loadBillingDay(),
  priceVisibility: loadVisibility(PRICE_VISIBILITY_KEY, ["api", "subscription"]),
  chartZoom: {},
  chartZoomBasePeriods: {},
  transientRange: null,
};

const $ = (selector) => document.querySelector(selector);
let migrationRequests = 0;
function migrationChanged(active) {
  migrationRequests += active ? 1 : -1;
  const dialog = $('#migrationDialog');
  if (!dialog) return;
  if (migrationRequests > 0) {
    $('#migrationTitle').textContent = t('migration.title');
    $('#migrationCopy').textContent = t('migration.copy');
    dialog.oncancel = (event) => event.preventDefault();
    if (!dialog.open) dialog.showModal();
  } else if (dialog.open) dialog.close();
}
function fetchDashboardUsage(url, options) {
  return fetchUsage(url, options, { onMigration: migrationChanged });
}
const $$ = (selector) => [...document.querySelectorAll(selector)];
const locale = () => LOCALE_TAGS[state.language] || LOCALE_TAGS.fr;
const clockOptions = (options = {}) => ({ ...options, ...timeFormatOptions(state.timeFormat) });
Object.assign(I18N.fr, { "quota.currentPace": "Depuis le début du quota", "quota.historyPace": "Moyenne glissante 30 j", "quota.currentHint": "Rythme moyen depuis le reset", "quota.historyHint": "Historique disponible : {n} j · crédits estimés", "quota.paceUnavailable": "Données insuffisantes", "quota.historyCaveat": "Moyenne calculée depuis le premier appel enregistré sur les 30 derniers jours ; les périodes manquantes ne sont pas identifiables.", "quota.observedPaceHint": "Observations valides : {n} j", "quota.observedPaceCaveat": "Moyenne des intervalles observés sur 30 jours, sans les coupures et périodes saturées.", "quota.goalPace": "Prévision depuis le reset" });
Object.assign(I18N.en, { "quota.currentPace": "Since quota start", "quota.historyPace": "Rolling 30-day average", "quota.currentHint": "Average pace since reset", "quota.historyHint": "Available history: {n} d · estimated credits", "quota.paceUnavailable": "Insufficient data", "quota.historyCaveat": "Average since the first recorded call in the last 30 days; missing periods cannot be identified.", "quota.observedPaceHint": "Observed intervals: {n} d", "quota.observedPaceCaveat": "Average of observed intervals over 30 days, excluding gaps and saturated periods.", "quota.goalPace": "Forecast since reset" });
const t = (key, values = {}) => (I18N[state.language]?.[key] || I18N.fr[key] || key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
const formatInt = (value) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(value);
const formatCompact = (value) => new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 2 }).format(value);
const formatDate = (value) => new Intl.DateTimeFormat(locale(), clockOptions({ day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })).format(value);

const PWA_INSTALL_TOAST_DISMISSED_KEY = "codex-usage-pwa-install-toast-dismissed-v1";
const PWA_INSTALLED_KEY = "codex-usage-pwa-installed";

function loadVisibility(key, fields) {
  let stored;
  try { stored = JSON.parse(localStorage.getItem(key)); }
  catch { /* Defaults also apply when browser storage is unavailable. */ }
  return Object.fromEntries(fields.map(field => [field, stored?.[field] !== false]));
}

const dashboardQuotaVisibility = loadVisibility(DASHBOARD_QUOTA_VISIBILITY_KEY, ["fiveHour", "weekly"]);
const miniQuotaVisibility = loadVisibility(MINI_QUOTA_VISIBILITY_KEY, ["fiveHour", "weekly"]);
if (!miniQuotaVisibility.fiveHour && !miniQuotaVisibility.weekly) miniQuotaVisibility.fiveHour = true;

function syncDashboardQuotaVisibilityUi() {
  for (const input of $$("[data-dashboard-quota-setting]")) {
    input.checked = dashboardQuotaVisibility[input.dataset.dashboardQuotaSetting];
  }
  for (const element of $$("[data-dashboard-quota]")) {
    element.hidden = !dashboardQuotaVisibility[element.dataset.dashboardQuota];
  }
  const anyVisible = dashboardQuotaVisibility.fiveHour || dashboardQuotaVisibility.weekly;
  for (const link of $$("[data-dashboard-quota-link]")) link.hidden = anyVisible;
}

function saveMiniQuotaVisibility() {
  try { localStorage.setItem(MINI_QUOTA_VISIBILITY_KEY, JSON.stringify(miniQuotaVisibility)); }
  catch { /* The choices remain active for this tab. */ }
}

function syncMiniQuotaVisibilityUi(message = "") {
  const fiveHour = $("#miniQuotaFiveHour");
  const weekly = $("#miniQuotaWeekly");
  if (fiveHour) fiveHour.checked = miniQuotaVisibility.fiveHour;
  if (weekly) weekly.checked = miniQuotaVisibility.weekly;
  const status = $("#miniQuotaOptionStatus");
  if (status) status.textContent = message;
}

function pwaPreference(key) {
  try { return localStorage.getItem(key) === "1"; }
  catch { return false; }
}

const pwaInstallState = {
  prompt: null,
  installed: window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true || pwaPreference(PWA_INSTALLED_KEY),
  toastDismissed: pwaPreference(PWA_INSTALL_TOAST_DISMISSED_KEY),
  toastReady: false,
  mobile: /Android/i.test(navigator.userAgent) || navigator.userAgentData?.mobile === true,
  messageKey: "pwa.instructions",
};

function rememberPwaPreference(key) {
  try { localStorage.setItem(key, "1"); }
  catch { /* The current page still reflects the user's choice. */ }
}

function syncPwaInstallUi() {
  const button = $("#pwaInstallButton");
  const status = $("#pwaInstallStatus");
  if (button && status) {
    button.hidden = pwaInstallState.installed || !pwaInstallState.prompt;
    const messageKey = pwaInstallState.installed
      ? "pwa.installed"
      : pwaInstallState.prompt
        ? "pwa.ready"
        : pwaInstallState.messageKey;
    status.textContent = t(messageKey);
  }

  const installToast = $("#pwaInstallToast");
  const toastAction = $("#pwaInstallToastAction");
  if (installToast && toastAction) {
    installToast.hidden = pwaInstallState.installed || pwaInstallState.toastDismissed || !pwaInstallState.toastReady;
    toastAction.textContent = t(pwaInstallState.prompt ? "pwa.install" : "pwa.howTo");
  }
}

function dismissPwaInstallToast() {
  pwaInstallState.toastDismissed = true;
  rememberPwaPreference(PWA_INSTALL_TOAST_DISMISSED_KEY);
  syncPwaInstallUi();
}

async function requestPwaInstall() {
  const prompt = pwaInstallState.prompt;
  if (!prompt) {
    selectSettingsTab($("#settingsInterfaceTab"));
    showPage("settings");
    setTimeout(() => {
      $("#pwaInstallCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
      $("#pwaInstallCard")?.focus({ preventScroll: true });
    }, 0);
    return;
  }

  pwaInstallState.prompt = null;
  prompt.prompt();
  const choice = await prompt.userChoice;
  pwaInstallState.installed = choice.outcome === "accepted";
  pwaInstallState.messageKey = choice.outcome === "accepted" ? "pwa.installed" : "pwa.dismissed";
  if (pwaInstallState.installed) rememberPwaPreference(PWA_INSTALLED_KEY);
  else dismissPwaInstallToast();
  syncPwaInstallUi();
}

function initializePwa() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pwaInstallState.prompt = event;
    pwaInstallState.toastReady = true;
    pwaInstallState.messageKey = "pwa.ready";
    syncPwaInstallUi();
  });

  window.addEventListener("appinstalled", () => {
    pwaInstallState.installed = true;
    pwaInstallState.prompt = null;
    rememberPwaPreference(PWA_INSTALLED_KEY);
    syncPwaInstallUi();
  });

  $("#pwaInstallButton")?.addEventListener("click", requestPwaInstall);
  $("#pwaInstallToastAction")?.addEventListener("click", requestPwaInstall);
  $("#pwaInstallToastClose")?.addEventListener("click", dismissPwaInstallToast);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
      pwaInstallState.messageKey = "pwa.instructions";
      syncPwaInstallUi();
    });
  }
  setTimeout(() => {
    if (pwaInstallState.mobile && !pwaInstallState.installed) {
      pwaInstallState.toastReady = true;
      syncPwaInstallUi();
    }
  }, 1_200);
  syncPwaInstallUi();
}

function loadPricing() {
  try {
    const saved = JSON.parse(localStorage.getItem("codex-usage-pricing")) || {};
    const pricing = mergeApiPricing(saved);
    pricing.asOf = new Date().toISOString();
    return pricing;
  }
  catch { return mergeApiPricing(); }
}

function loadSubscriptionAmounts() {
  try { return normalizeSubscriptionAmounts(JSON.parse(localStorage.getItem(SUBSCRIPTION_AMOUNTS_KEY))); }
  catch { return normalizeSubscriptionAmounts(null); }
}

function loadBillingDay() {
  try { return normalizeBillingDay(Number(localStorage.getItem(SUBSCRIPTION_BILLING_KEY))); }
  catch { return 1; }
}

function renderSubscriptionSettings() {
  const plan = subscriptionPlan(quotaPeriods()[0]);
  $("#subscriptionPlan").textContent = quotaPlanLabel(plan === "unknown" ? null : plan);
  const input = $("#subscriptionAmount");
  if (document.activeElement !== input) input.value = state.subscriptionAmounts[plan] ?? "";
  input.dataset.plan = plan;
  const day = $("#subscriptionBillingDay");
  if (document.activeElement !== day) day.value = state.billingDay;
}

function currentProjectAllocations() {
  if (state.data?.pageOnly) {
    const allocations = state.data.pageData || {};
    const query = deferredProjectCostQuery(pageQuery());
    if (!query || !state.priceVisibility.subscription) return allocations;
    const key = `${state.dataMode}:${query}`;
    return { ...allocations, subscription: pageCache.get(key)?.data.pageData.subscription,
      subscriptionStatus: projectCostFailure === key ? "error" : pageCache.has(key) ? null : "loading" };
  }
  if (!state.data) return {};
  const builder = createPageData(state.data, pageQuery(state.view));
  for (const session of state.data.sessions) {
    builder.addWeekly(session);
    builder.addSubscription(session);
  }
  return builder.finish().pageData;
}

function projectQuotaMarkup(quota, key) {
  const reading = Date.parse(quota?.resetsAt) > Date.now() ? quota.projects?.[key] : null;
  if (!reading) return `<span class="project-allocation project-subscription">${escapeHtml(t("projects.quotaUnavailable"))}</span>`;
  const attributed = Number.isFinite(reading.attributedPercent);
  if (!attributed && !reading.belowResolution) return "";
  const label = reading.belowResolution ? t("projects.quotaBelowResolution")
    : t("projects.quotaAttributed", { n: new Intl.NumberFormat(locale(), {maximumFractionDigits:4}).format(reading.attributedPercent) });
  const formatPercent = n => new Intl.NumberFormat(locale(), {style:"percent", maximumFractionDigits:4}).format(n / 100);
  const range = t("projects.quotaReadings", { before:formatPercent(reading.beforePercent), after:formatPercent(reading.afterPercent), start:formatDate(new Date(reading.beforeAt)), end:formatDate(new Date(reading.afterAt)) });
  const scope = attributed ? t("projects.quotaAttributionScope") : "";
  const details = escapeHtml([range, scope].filter(Boolean).join(" · "));
  return `<span class="project-allocation" title="${details}"><span class="project-weekly">${escapeHtml(label)}</span><span class="project-subscription">${details}</span></span>`;
}

function loadCustomRange() {
  try { return normalizeCustomRange(JSON.parse(localStorage.getItem(CUSTOM_RANGE_KEY))); }
  catch { return normalizeCustomRange(null); }
}

function saveCustomRange() {
  try { localStorage.setItem(CUSTOM_RANGE_KEY, JSON.stringify(state.customRange)); }
  catch { /* Custom filtering remains available for the current tab. */ }
}

function preferredLanguage() {
  let stored = null;
  try { stored = localStorage.getItem("codex-usage-language"); }
  catch { /* Browser language detection remains available without storage. */ }
  const browserLanguages = navigator.languages || [navigator.language];
  return resolveLanguage(stored ? [stored, ...browserLanguages] : browserLanguages);
}

function loadDataMode() {
  if (isHostedRuntime()) return runtimeCapabilities.defaultSource;
  try { return localStorage.getItem(DATA_MODE_KEY) === "centralized" ? "centralized" : "local"; }
  catch { return "local"; }
}

function dateRange(now = new Date()) {
  if (state.transientRange) {
    return { start: new Date(state.transientRange.start), end: new Date(state.transientRange.end) };
  }
  return resolveDateRange(state.period, state.customRange, now, quotaPeriods(now)[0]);
}

function inRange(timestamp, range = dateRange()) {
  return timestampInRange(timestamp, range);
}

function zeroUsage() { return { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 0 }; }
function sumUsage(items) { if (items.summary) return items.summary.usage; return items.reduce((sum, item) => { for (const key of Object.keys(sum)) sum[key] += item.usage?.[key] || 0; return sum; }, zeroUsage()); }

function effortPriceKey(model, effort) { return `${model}::${effort}`; }

function costOfCalls(calls) {
  return calls?.summary?.cost || apiCostOfCalls(calls, state.pricing);
}

function formatCost(value) {
  const digits = value < 0.01 ? 4 : value < 1 ? 3 : 2;
  return new Intl.NumberFormat(locale(), { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function formatCredits(value) {
  return `${new Intl.NumberFormat(locale(), { minimumFractionDigits: value < 1 ? 3 : 2, maximumFractionDigits: value < 1 ? 3 : 2 }).format(value)} cr`;
}

function formatApiSummary(summary) {
  return summary.totalCalls && !summary.ratedCalls ? "—" : formatCost(summary.cost) + (summary.unratedCalls ? " *" : "");
}

function formatCreditSummary(summary) {
  return summary.totalCalls && !summary.ratedCalls ? "—" : formatCredits(summary.credits) + (summary.unratedCalls ? " *" : "");
}

function creditSummaryMeta(summary) {
  const parts = [];
  if (summary.fastCalls) parts.push(t("kpi.fastUsage", { n: formatInt(summary.fastCalls), premium: formatCredits(summary.fastPremiumCredits) }));
  if (summary.ultrafastCalls) parts.push(`Ultrafast · ${t("calls.count", { n: formatInt(summary.ultrafastCalls) })} · +${formatCredits(summary.ultrafastPremiumCredits)}`);
  if (summary.ratedCalls && !summary.fastCalls && !summary.ultrafastCalls) parts.push(t("kpi.standardUsage"));
  if (summary.unratedCalls) parts.push(t("kpi.unrated", { n: formatInt(summary.unratedCalls) }));
  if (summary.estimatedCalls) parts.push(t("dated.estimated", { n: formatInt(summary.estimatedCalls) }));
  return parts.join(" · ");
}

function apiCostSummaryMeta(summary, { includeContext = false, includeCoverage = false } = {}) {
  const parts = [t(`dated.${summary.mode || "historical"}`)];
  if (summary.fastCalls) parts.push(t("cost.fastUsage", { n: formatInt(summary.fastCalls), premium: formatCost(summary.fastPremiumCost) }));
  if (summary.ultrafastCalls) parts.push(`Ultrafast · ${t("calls.count", { n: formatInt(summary.ultrafastCalls) })} · +${formatCost(summary.ultrafastPremiumCost)}`);
  if (summary.discountedCalls) parts.push(`Batch / Flex · ${t("calls.count", { n: formatInt(summary.discountedCalls) })}`);
  if (summary.ratedCalls && !summary.fastCalls && !summary.ultrafastCalls && !summary.discountedCalls) parts.push(t("cost.standardTier"));
  if (summary.unsupportedFastCalls) parts.push(t("cost.fastUnavailable", { n: formatInt(summary.unsupportedFastCalls) }));
  if (summary.unratedCalls) parts.push(t("dated.unrated", { n: formatInt(summary.unratedCalls) }));
  if (summary.unobservedCacheWriteCalls) parts.push(t("dated.unobservedWrites", { n: formatInt(summary.unobservedCacheWriteCalls) }));
  if ((includeCoverage || summary.estimatedCalls) && summary.estimatedCalls) parts.push(t("dated.estimated", { n: formatInt(summary.estimatedCalls) }));
  if (includeContext) {
    parts.push(summary.longContextCalls
      ? t("cost.longContext", { n: formatInt(summary.longContextCalls) })
      : t("cost.standardContext"));
  }
  return parts.join(" · ");
}

function effortLabel(effort) {
  const normalized = String(effort || "").toLowerCase();
  if (!normalized) return t("effort.unknown");
  const key = `effort.${normalized}`;
  const translated = t(key);
  return translated === key ? normalized : translated;
}

function usageProfileMarkup(profile, { showCalls = true } = {}) {
  const modeBadge = serviceTierBadge(t, profile.tier, profile.multiplier);
  const calls = profile.calls === 1 ? t("calls.one") : t("calls.count", { n: formatInt(profile.calls) });
  return `<div class="usage-profile${profile.fast ? " is-fast" : ""}"><span class="model-pill">${escapeHtml(profile.model)}</span><span class="effort-badge">${escapeHtml(effortLabel(profile.effort))}</span>${modeBadge}${showCalls ? `<span class="profile-calls">${calls}</span>` : ""}</div>`;
}

function usageProfilesMarkup(calls, { limit = Infinity, compact = false } = {}) {
  const profiles = usageProfilesOfCalls(calls);
  const visible = profiles.slice(0, limit);
  const remaining = profiles.length - visible.length;
  const more = remaining > 0 ? `<span class="profile-more">${t("profile.more", { n: remaining })}</span>` : "";
  return `<div class="usage-profiles${compact ? " compact" : ""}">${visible.map((profile) => usageProfileMarkup(profile)).join("")}${more}</div>`;
}

function formatDuration(ms) {
  if (!ms) return "—";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return t("duration.seconds", { n: seconds });
  const minutes = Math.floor(seconds / 60);
  return t("duration.minutes", { m: minutes, s: seconds % 60 });
}

function sessionTitle(session) { return conversationTitle(session); }
function projectName(session) { return projectIdentity(session, t("projects.unknown"), effectiveProjectGroups()).name; }

function projectGroups(sessions) {
  if (state.data?.pageData?.projects) return state.data.pageData.projects;
  const groups = new Map();
  for (const session of sessions) {
    const identity = projectIdentity(session, t("projects.unknown"), effectiveProjectGroups());
    const group = groups.get(identity.key) || { ...identity, paths: new Set(), sessions: [], calls: [] };
    group.paths.add(session.cwd || "");
    group.sessions.push(session);
    group.calls.push(...session.calls);
    groups.set(identity.key, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, paths: [...group.paths], cost: costOfCalls(group.calls) }))
    .sort((left, right) => right.cost.cost - left.cost.cost);
}

function sessionsInRange({ node = "all", folders = new Set(), project = null, model = "all", range = dateRange() } = {}) {
  if (!state.data) return [];
  if (state.data.pageOnly) return state.data.sessions;
  return state.data.sessions.filter((session) => node === "all" || session.nodeId === node).map((session) => {
    if (folders.size && !folders.has(session.cwd || "")) return null;
    if (project && projectIdentity(session, t("projects.unknown"), effectiveProjectGroups()).key !== project.key) return null;
    const calls = session.calls.filter((call) => inRange(call.timestamp, range) && (model === "all" || call.model === model));
    const turns = session.turns.filter((turn) => inRange(turn.startedAt, range) && (model === "all" || turn.model === model));
    return { ...session, calls, turns, usage: sumUsage(calls), modelCalls: calls.length, exchanges: turns.length, durationMs: turns.reduce((sum, turn) => sum + (turn.durationMs || 0), 0) };
  }).filter((session) => session?.calls.length);
}

function scopedSessions() {
  return sessionsInRange({ node: state.node, folders: state.folders, project: state.projectFilter, model: state.model });
}

function overviewSessions() {
  return sessionsInRange();
}

function quotaPeriods(now = new Date()) {
  return weeklyQuotaPeriods(state.data, now);
}

function selectedQuota() {
  const periods = quotaPeriods();
  const selected = periods.find((quota) => sameQuotaReset(quota.resetsAt, state.selectedQuotaReset)) || periods[0] || null;
  state.selectedQuotaReset = selected?.resetsAt || null;
  return selected;
}

function isCurrentQuotaSelection() {
  const periods = quotaPeriods();
  return Boolean(periods.length && selectedQuota()?.resetsAt === periods[0].resetsAt);
}

function weeklyRange(now = new Date()) {
  const quota = selectedQuota();
  const startsAt = Date.parse(quota?.startsAt);
  const endsAt = Date.parse(quota?.endsAt || quota?.resetsAt);
  if (Number.isFinite(startsAt) && Number.isFinite(endsAt)) {
    return { start: new Date(startsAt), end: isCurrentQuotaSelection() ? new Date(now) : new Date(endsAt), resetsAt: new Date(endsAt) };
  }
  return resolveWeeklyRange(quota, now);
}

function allScopedCalls(sessions = scopedSessions()) { if (state.data?.pageData?.totals) return summaryCalls(state.data.pageData.totals); return sessions.flatMap((session) => session.calls); }

function modelGroups(calls) {
  const groups = new Map();
  for (const call of calls) {
    const model = call.model || t("detail.unknown");
    const group = groups.get(model) || { model, calls: [] };
    group.calls.push(call);
    groups.set(model, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, cost: costOfCalls(group.calls), tokens: sumUsage(group.calls).totalTokens }))
    .sort((left, right) => right.cost.cost - left.cost.cost);
}

const loadingRegions = new Map();
function setPageLoading(active, error = null) {
  for (const [element, {overlay, wrapper}] of loadingRegions) {
    overlay.remove(); element.removeAttribute('aria-busy'); wrapper.classList.remove('region-loading'); wrapper.classList.remove('metric-loading');
  }
  loadingRegions.clear();
  if (state.view === "statistics" && (active || error)) renderAnnualRecap(error);
  if (!active) return;
  if (state.view === 'overview') {
    if (!$('#costSummary')?.children.length) renderCostSummary([]);
    if (!$('#kpis')?.children.length) renderKpis([],[],sumUsage([]));
  }
  const selectors = {
    overview: ['#costSummary .cost-value','#costSummary .cost-coverage','#costSummary .cost-part strong','#kpis .kpi-value','#costChart','#overviewProjects','#recentConversations'],
    projects: ['#projectList','#projectDetail'],
    conversations: ['#conversationRows'],
    quota: ['#quotaHero','#quotaKpis','#quotaChart','#quotaForecastSummary','#quotaForecastChart'],
    settings: ['#settingsNodes'],
  };
  for (const element of (selectors[state.view] || []).flatMap(selector => $$(selector))) {
    if (!element) continue;
    const table = element.tagName === 'TBODY';
    const metric = element.matches('.cost-value,.cost-coverage,.cost-part strong,.kpi-value');
    let wrapper = metric ? element : table ? element.closest('.table-wrap') : element.parentElement;
    if (!table && !metric && !wrapper.classList.contains('data-region')) {
      wrapper = document.createElement('div'); wrapper.className = 'data-region';
      element.before(wrapper); wrapper.append(element);
    }
    const overlay = document.createElement(table ? 'tr' : 'div'); overlay.className = table ? 'region-loader-row' : 'region-loader';
    let content = overlay;
    if (table) {
      const cell = document.createElement('td'); cell.colSpan = element.closest('table').querySelectorAll('thead th').length;
      content = document.createElement('div'); content.className = 'region-loader'; cell.append(content); overlay.append(cell);
    }
    content.setAttribute('role', error ? 'alert' : 'status');
    const spinner = document.createElement('span'); spinner.className = 'page-loader-spinner'; spinner.setAttribute('aria-hidden','true');
    spinner.hidden = Boolean(error);
    const label = document.createElement('span'); label.textContent = error || t(state.dataMode === 'centralized' ? 'load.loadingCentralized' : 'load.loading');
    content.append(spinner,label);
    element.setAttribute('aria-busy','true'); wrapper.classList.add(metric ? 'metric-loading' : 'region-loading');
    (table ? element : wrapper).append(overlay);
    loadingRegions.set(element,{overlay,wrapper});
  }
}

function render() {
  syncPageChrome();
  if (state.view !== "quota" && state.data?.pageOnly && state.data.requestKey !== pageRequestKey()) { schedulePageLoad(); return; }
  renderQuotaNav();
  if (state.view === "overview") {
    const overview = overviewSessions();
    const overviewCalls = allScopedCalls(overview);
    renderCostSummary(overviewCalls);
    renderKpis(overview, overviewCalls, sumUsage(overviewCalls));
    renderCostChart(overviewCalls, "#costChart");
    const groups = projectGroups(overview);
    const { subscription, subscriptionStatus } = currentProjectAllocations();
    renderProjectRows("#overviewProjects", groups.slice(0, OVERVIEW_PROJECT_LIMIT), { navigate:true, totalCost:state.data?.pageData?.totals?.cost?.cost ?? groups.reduce((sum, group) => sum + group.cost.cost, 0), subscription, subscriptionStatus });
    renderRecentConversations(overview);
  } else if (state.view === "projects") renderProjectsPage(overviewSessions());
  else if (state.view === "quota") renderQuotaPage();
  else if (state.view === "conversations") renderTable(scopedSessions());
  else if (state.view === "statistics") renderAnnualRecap();
  else if (state.view === "settings") { renderSettingsNodes(); renderSubscriptionSettings(); }
  else if (state.view === "project-groups") renderGroupEditor();
  renderFreshness();
}

function renderCostSummary(calls) {
  const cost = costOfCalls(calls);
  const coverage = Math.round(cost.officialCoverage * 100);
  const coverageText = cost.unratedCalls
    ? t("dated.unrated", { n: formatInt(cost.unratedCalls) })
    : cost.estimatedCalls ? t("dated.estimated", { n: formatInt(cost.estimatedCalls) })
    : t("cost.officialCoverage", { n: coverage });
  const parts = [
    { key: "fresh", label: t("cost.fresh"), value: cost.freshInputCost },
    { key: "cached", label: t("cost.cached"), value: cost.cachedInputCost },
    { key: "writes", label: t("dated.cacheWrites"), value: cost.cacheWriteCost },
    { key: "output", label: t("cost.output"), value: cost.outputCost },
  ];
  $("#costSummary").innerHTML = `
    <div class="cost-topline"><p class="eyebrow">${t(state.pricing.mode === "historical" ? "dated.historicalTitle" : `dated.${state.pricing.mode}`)}</p><span class="cost-coverage">${escapeHtml(coverageText)}</span></div>
    <strong class="cost-value">${formatApiSummary(cost)}</strong>
    <p class="cost-caption">${escapeHtml(apiCostSummaryMeta(cost, { includeContext: true }))}</p>
    <div class="cost-breakdown">${parts.map((part) => {
      const share = percentageOf(part.value, cost.cost);
      const shareLabel = `${new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(share)} %`;
      return `<div class="cost-part"><span>${escapeHtml(part.label)}</span><strong>${formatCost(part.value)}</strong><progress class="cost-share ${part.key}" max="100" value="${share}" aria-label="${escapeHtml(`${part.label} · ${shareLabel}`)}"></progress></div>`;
    }).join("")}</div>
    <p class="cost-caption">${escapeHtml(pricingCatalogLabel(t))}</p>
    <div class="cost-footnote"><span>${t("dated.disclaimer")}</span><button class="cost-config" type="button">${t("cost.config")}</button></div>`;
  $("#costSummary .cost-config").addEventListener("click", openPricing);
}

function renderKpis(sessions, calls, usage) {
  const credits = codexCreditsOfCalls(calls);
  const cacheRate = usage.inputTokens ? usage.cachedInputTokens / usage.inputTokens : 0;
  const projects = projectGroups(sessions);
  const cards = [
    [t("kpi.projects"), formatInt(state.data?.pageData?.projectCount ?? projects.length), t("kpi.conversations", { n: state.data?.pageData?.matched ?? sessions.length }), "P"],
    [t("kpi.credits"), formatCreditSummary(credits), creditSummaryMeta(credits), "◇"],
    [t("kpi.tokens"), formatCompact(usage.totalTokens), `${formatInt(usage.totalTokens)} · ${t("kpi.cacheRate", { n: Math.round(cacheRate * 100) })}`, "T"],
    [t("kpi.calls"), formatInt(callCount(calls)), callCount(calls) ? t("kpi.tokensPerCall", { n: formatCompact(usage.totalTokens / callCount(calls)) }) : t("kpi.noCall"), "↗"],
  ];
  $("#kpis").innerHTML = cards.map(([label, value, meta, icon]) => `<article class="kpi"><span class="kpi-label">${label}<b class="kpi-icon">${icon}</b></span><strong class="kpi-value">${value}</strong><span class="kpi-meta" title="${escapeHtml(meta)}">${escapeHtml(meta)}</span></article>`).join("");
}

function renderQuota() {
  renderQuotaNav();
  renderQuotaHistoryNavigation();
  const target = $("#quotaHero");
  if (!target) return;
  const quota = selectedQuota();
  const current = isCurrentQuotaSelection();
  const { creditBalanceObservations = [] } = current
    ? mergeCreditBalanceHistory(quotaPeriods().map(period => ({ creditBalanceObservations: period.creditBalanceObservations?.slice(-1) })))
    : mergeCreditBalanceHistory([quota], Date.parse(quota?.startsAt), Date.parse(quota?.endsAt || quota?.resetsAt));
  const balance = creditBalanceObservations.at(-1);
  const creditMarkup = balance ? `<div class="quota-credit-balance"><div><span class="kpi-label">${escapeHtml(t(current ? "credit.available" : "credit.lastBalance"))}</span><strong>${formatCredits(balance.balance)}</strong></div><small>${escapeHtml(t("quota.observedAt", { date: forecastDateTimeLabel(Date.parse(balance.observedAt)) }))}</small></div>` : "";
  const label = `<span class="kpi-label">${t("kpi.weeklyQuota")}<b class="kpi-icon">%</b></span>`;
  if (quota?.theoretical) {
    const resetAt = weeklyRange().resetsAt;
    const resetText = resetAt
      ? t("kpi.weeklyReset", { date: resetAt.toLocaleString(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })) })
      : t("kpi.weeklyReset", { date: "—" });
    target.innerHTML = `${label}<strong class="kpi-value">—</strong><div class="weekly-quota-meta"><span class="quota-badge">${escapeHtml(t("quota.awaitingObservation"))}</span><span class="quota-badge">${escapeHtml(resetText)}</span><span class="quota-badge">${escapeHtml(t("quota.theoretical"))}</span></div>${creditMarkup}`;
    return;
  }
  const remaining = quotaRemainingPercent(quota);
  const available = quota && Number.isFinite(remaining);
  if (!available) {
    target.innerHTML = `${label}<strong class="kpi-value">—</strong><span class="kpi-meta">${t("kpi.weeklyUnavailable")}</span>${creditMarkup}`;
    return;
  }
  const resetAt = weeklyRange().resetsAt;
  const resetText = resetAt
    ? t("kpi.weeklyReset", { date: resetAt.toLocaleString(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })) })
    : t("kpi.weeklyReset", { date: "—" });
  const resetsText = Number.isFinite(quota.resetsAvailable)
    ? t("kpi.resetsAvailable", { n: formatInt(quota.resetsAvailable) })
    : t("kpi.resetsUnknown");
  const planText = quotaPlanSummary(quota);
  const observationText = quota.observedAt ? t("quota.observedAt", { date: new Date(quota.observedAt).toLocaleString(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })) }) : t("quota.planUnknown");
  target.innerHTML = `${label}<strong class="kpi-value">${t("kpi.remaining", { n:reportedQuotaPercent(remaining) })}</strong><progress class="weekly-quota-bar${remaining < 20 ? " is-low" : ""}" max="100" value="${remaining}" aria-label="${escapeHtml(t("kpi.remaining", { n:reportedQuotaPercent(remaining) }))}"></progress><div class="weekly-quota-meta"><span class="quota-badge">${escapeHtml(resetText)}</span><span class="quota-badge">${escapeHtml(resetsText)}</span><span class="quota-badge">${escapeHtml(t("quota.plan", { plan: planText }))}</span><span class="quota-badge">${escapeHtml(observationText)}</span></div>`;
  target.insertAdjacentHTML("beforeend", creditMarkup);
}

function quotaPlanLabel(value) {
  const normalized = String(value || "").toLowerCase();
  const key = `quota.plan.${normalized}`;
  const translated = t(key);
  return translated === key ? (value || t("quota.planUnknown")) : translated;
}

function quotaPlanSummary(quota) {
  const plans = Array.isArray(quota?.planTypes) && quota.planTypes.length ? quota.planTypes : [quota?.planType].filter(Boolean);
  return plans.length ? plans.map(quotaPlanLabel).join(" → ") : t("quota.planUnknown");
}

function quotaPeriodLabel(quota, index) {
  const start = new Date(quota.startsAt || Date.parse(quota.resetsAt) - Number(quota.windowMinutes || 10080) * 60_000);
  const reset = new Date(quota.endsAt || quota.resetsAt);
  const startLabel = start.toLocaleString(locale(), clockOptions({ day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }));
  const resetLabel = reset.toLocaleString(locale(), clockOptions({ day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }));
  const dates = `${startLabel} → ${resetLabel}`;
  const status = quota.theoretical ? t("quota.theoretical") : quotaPlanSummary(quota);
  return `${index === 0 ? `${t("quota.current")} · ` : ""}${dates} · ${status}`;
}

function renderQuotaHistoryNavigation() {
  const periods = quotaPeriods();
  const select = $("#quotaPeriodSelect");
  if (!select) return;
  const quota = selectedQuota();
  const index = Math.max(0, periods.findIndex((period) => period.resetsAt === quota?.resetsAt));
  const options = periods.length
    ? periods.map((period, position) => `<option value="${escapeHtml(period.resetsAt)}"${position === index ? " selected" : ""}>${escapeHtml(quotaPeriodLabel(period, position))}</option>`).join("")
    : `<option value="">${t("kpi.weeklyUnavailable")}</option>`;
  if (select.dataset.quotaOptions !== options) {
    select.innerHTML = options;
    select.dataset.quotaOptions = options;
  }
  select.disabled = periods.length < 2;
  $("#quotaPrevious").disabled = !periods.length || index >= periods.length - 1;
  $("#quotaNext").disabled = index <= 0;
}

function currentQuotaResetAt() {
  const quota = quotaPeriods()[0];
  if (quota?.theoretical && quota.resetsAt) return new Date(quota.resetsAt);
  return resolveWeeklyRange(quota).resetsAt || (quota?.resetsAt ? new Date(quota.resetsAt) : null);
}

function formatQuotaCountdown(resetAt, now = new Date()) {
  const countdown = quotaCountdownText(resetAt, locale(), now);
  return countdown ? `${t("quota.reset")} · ${countdown}` : "";
}

function renderQuotaNav() {
  const weeklyQuota = quotaPeriods()[0] || null;
  const remaining = quotaRemainingPercent(weeklyQuota);
  const remainingText = weeklyQuota?.theoretical
    ? t("quota.awaitingObservation")
    : remaining !== null
      ? t("kpi.remaining", { n:reportedQuotaPercent(remaining) })
      : "—";
  const resetAt = weeklyQuota ? currentQuotaResetAt() : null;
  const resetText = resetAt ? resetAt.toLocaleString(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })) : "";
  const countdownText = resetAt ? formatQuotaCountdown(resetAt) : "";
  $$("[data-quota-nav-remaining]").forEach((element) => { element.textContent = remainingText; });
  $$("[data-weekly-header-remaining]").forEach((element) => { element.textContent = remainingText; });
  $$("[data-weekly-header-reset]").forEach((element) => { element.textContent = resetText || "—"; });
  $$("[data-weekly-header-countdown]").forEach((element) => { element.textContent = countdownText || "—"; });
  const fiveHourQuota = state.data?.fiveHourQuota || null;
  const shortQuota = shortQuotaDisplay(fiveHourQuota);
  const fiveHourExpired = shortQuota.expired;
  const fiveHourRemaining = Number.isFinite(shortQuota.remainingPercent)
    ? t("kpi.remaining", { n:reportedQuotaPercent(shortQuota.remainingPercent) })
    : "—";
  const fiveHourResetAt = shortQuota.resetsAt;
  const fiveHourResetText = fiveHourResetAt ? fiveHourResetAt.toLocaleString(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })) : "—";
  const fiveHourCountdown = fiveHourExpired ? t("quota.awaitingShort") : fiveHourResetAt ? formatQuotaCountdown(fiveHourResetAt) : "—";
  $$("[data-five-hour-remaining]").forEach((element) => { element.textContent = fiveHourRemaining; });
  $$("[data-five-hour-mobile-remaining]").forEach((element) => { element.textContent = fiveHourRemaining; });
  $$("[data-five-hour-reset]").forEach((element) => { element.textContent = fiveHourResetText; });
  $$("[data-five-hour-countdown]").forEach((element) => { element.textContent = fiveHourCountdown; });
  const fiveHourAria = [t("quota.fiveHour"), fiveHourExpired ? t("quota.awaitingObservation") : fiveHourRemaining];
  if (fiveHourResetAt) fiveHourAria.push(fiveHourResetText, fiveHourCountdown);
  $$('[data-header-quota="five-hour"]').forEach((link) => { link.setAttribute("aria-label", fiveHourAria.join(", ")); });
  $$('[data-nav-section="quota"]').forEach((link) => {
    const parts = [t("nav.quota")];
    if (dashboardQuotaVisibility.weekly && weeklyQuota) parts.push(remainingText, ...[resetText, countdownText].filter(Boolean));
    if (dashboardQuotaVisibility.fiveHour) parts.push(...fiveHourAria);
    link.setAttribute("aria-label", parts.join(", "));
  });
  state.renderedQuotaReset = weeklyQuota?.resetsAt || null;
}

function renderQuotaPage() {
  renderQuota();
  const quota = selectedQuota();
  if (state.data?.quotaOnly && (!state.data.quotaDetail || !sameQuotaReset(state.data.quotaDetail.reset, quota?.resetsAt || null))) {
    $("#quotaKpis").innerHTML = "";
    $("#quotaChart").innerHTML = `<p role="status">${escapeHtml(t("quota.loading"))}</p>`;
    renderQuotaForecast();
    return;
  }
  const sessions = sessionsInRange({ range: weeklyRange() });
  const calls = allScopedCalls(sessions);
  const usage = sumUsage(calls);
  const cost = costOfCalls(calls);
  const credits = codexCreditsOfCalls(calls);
  const segment = quotaPlanSegment(quota || {});
  const calibrationAt = Date.parse(segment.changed ? quota?.observedAt : quota?.peakObservedAt || quota?.observedAt);
  const calibrationCalls = Number.isFinite(calibrationAt) ? calls.filter((call) => Date.parse(call.timestamp) <= calibrationAt && (!segment.changed || Date.parse(call.timestamp) > Date.parse(segment.startsAt))) : [];
  const calibrationCredits = rawCreditsOfCalls(calibrationCalls, { billing: "subscription" });
  const observedPercent = Number(segment.changed ? quota?.usedPercent : quota?.peakUsedPercent ?? quota?.usedPercent) - Number(segment.baselinePercent);
  const estimatedCapacity = observedPercent > 0 && calibrationCredits.credits > 0 ? calibrationCredits.credits * 100 / observedPercent : null;
  const capacityPartial = calibrationCredits.unratedCalls > 0;
  const capacityValue = estimatedCapacity === null ? "—" : `${capacityPartial ? "≥ " : ""}${formatCredits(estimatedCapacity)}`;
  const capacityMeta = estimatedCapacity === null
    ? t("quota.capacityUnavailable")
    : [
        t("quota.capacityMeta", { n: new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(observedPercent), plan: quotaPlanLabel(quota?.planType) }),
        capacityPartial ? t("kpi.unrated", { n: formatInt(calibrationCredits.unratedCalls) }) : null,
      ].filter(Boolean).join(" · ");
  const cards = [
    [t("quota.weekCost"), formatApiSummary(cost), apiCostSummaryMeta(cost, { includeCoverage: true }), "$"],
    [t("quota.weekCredits"), formatCreditSummary(credits), creditSummaryMeta(credits), "◇"],
    [t("quota.weekTokens"), formatCompact(usage.totalTokens), `${formatInt(usage.totalTokens)} · ${t("kpi.cacheRate", { n: usage.inputTokens ? Math.round(usage.cachedInputTokens / usage.inputTokens * 100) : 0 })}`, "T"],
    [t("quota.estimatedCapacity"), capacityValue, capacityMeta, "≈"],
  ];
  $("#quotaKpis").innerHTML = cards.map(([label, value, meta, icon]) => `<article class="kpi"><span class="kpi-label">${label}<b class="kpi-icon">${icon}</b></span><strong class="kpi-value">${value}</strong><span class="kpi-meta" title="${escapeHtml(meta)}">${escapeHtml(meta)}</span></article>`).join("");
  renderCostChart(calls, "#quotaChart", "quota-hourly");
  renderQuotaForecast();
}

function forecastPercent(value) {
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
}

function reportedQuotaPercent(value) {
  return new Intl.NumberFormat(locale(), {maximumFractionDigits:4}).format(value);
}

function renderQuotaCreditChart(quota, start, end) {
  const chart = $("#quotaCreditChart");
  const { creditBalanceObservations: points = [] } = mergeCreditBalanceHistory([quota], start, end);
  chart.hidden = !points.length || !(end > start);
  if (chart.hidden) { chart.innerHTML = ""; return; }

  const width = Math.max(320, Math.round($("#quotaForecastChart").clientWidth || 760));
  const height = 144;
  const plot = { left: 62, right: width - 22, top: 12, bottom: height - 30 };
  const maxBalance = Math.max(1, ...points.map(point => point.balance));
  const step = 10 ** Math.floor(Math.log10(maxBalance)) / 2;
  const maximum = Math.ceil(maxBalance / step) * step;
  const x = (time) => plot.left + (time - start) / (end - start) * (plot.right - plot.left);
  const y = (balance) => plot.bottom - balance / maximum * (plot.bottom - plot.top);
  const first = points[0];
  const last = points.at(-1);
  const ticks = weeklyForecastTicks(start, end);
  const grid = [0, maximum / 2, maximum].map(value => `<g class="quota-axis-grid"><line x1="${plot.left}" x2="${plot.right}" y1="${y(value)}" y2="${y(value)}"></line><text x="${plot.left - 10}" y="${y(value) + 4}" text-anchor="end">${escapeHtml(formatCompact(value))}</text></g>`).join("");
  const dates = ticks.filter((_, index) => width > 480 || index % 2 === (ticks.length - 1) % 2).map(time => `<text x="${x(time)}" y="${height - 12}" text-anchor="middle">${escapeHtml(forecastDateLabel(time))}</text>`).join("");
  const positions = points.map(point => x(Date.parse(point.observedAt)));
  const markerRadius = 5;
  const path = points.map((point, index) =>
    `${index === 0 ? "M" : "L"}${positions[index].toFixed(2)},${y(point.balance).toFixed(2)}`
  ).join(" ");
  const dot = `<circle cx="${positions.at(-1)}" cy="${y(last.balance)}" r="4"></circle>`;
  const delta = new Intl.NumberFormat(locale(), { signDisplay: "exceptZero", maximumFractionDigits: 2 }).format(last.balance - first.balance);
  const summary = points.length > 1 ? t("credit.change", { amount: delta, date: forecastDateLabel(Date.parse(first.observedAt)) }) : forecastDateTimeLabel(Date.parse(last.observedAt));
  chart.innerHTML = `<div class="quota-credit-heading"><h3 id="quotaCreditTitle">${escapeHtml(t("credit.chart"))}</h3><p id="quotaCreditSummary">${escapeHtml(summary)}</p></div>
    <svg viewBox="0 0 ${width} ${height}" role="group" aria-labelledby="quotaCreditTitle" aria-describedby="quotaCreditSummary">
      ${grid}${dates}<path d="${path}"></path>${dot}
      ${quotaHoverSvg(plot, t("credit.chart"), { padding: markerRadius })}
    </svg>`;
  bindQuotaHover(chart, plot, {
    initial: points.length - 1, max: points.length - 1, step: 1,
    fromX(pointerX) {
      // Include the endpoint markers, but never extend the balance into the future.
      if (pointerX < positions[0] - markerRadius || pointerX > positions.at(-1) + markerRadius) return null;
      return positions.reduce((best, px, i) => Math.abs(px - pointerX) < Math.abs(positions[best] - pointerX) ? i : best, 0);
    },
    readingAt(index) {
      const { observedAt, balance } = points[index];
      return {
        x: positions[index], y: y(balance), kind: "credit",
        dateText: forecastDateTimeLabel(Date.parse(observedAt)), valueText: formatCredits(balance),
      };
    },
  });
}

function forecastDateLabel(value) {
  return new Intl.DateTimeFormat(locale(), clockOptions({ weekday: "short", day: "2-digit", hour: "2-digit" })).format(new Date(value));
}

function forecastDateTimeLabel(value) {
  return new Intl.DateTimeFormat(locale(), clockOptions({ dateStyle: "medium", timeStyle: "short" })).format(new Date(value));
}

let forecastGoalsController;
function forecastGoals() {
  return forecastGoalsController ??= createForecastGoalsController({
    root: $("#quotaForecastGoals"), t, formatPercent: forecastPercent,
    formatDate: value => new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC", hourCycle: "h23" }).format(new Date(value)) + " UTC",
    onChange: renderQuotaForecast,
  });
}

function quotaForecastSvg(forecast) {
  const width = Math.max(320, Math.round($("#quotaForecastChart")?.clientWidth || 760));
  const height = 260;
  const plot = { left: 62, right: 22, top: 18, bottom: 42 };
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const startTime = Date.parse(forecast.rangeStart);
  const endTime = Date.parse(forecast.rangeEnd);
  const maximumPercent = Math.max(100, forecast.expectedFinalPercent, forecast.forecasts?.historical?.expectedFinalPercent || 0, ...forecast.actual.map((point) => point.percent));
  const yMaximum = Math.max(125, Math.ceil(maximumPercent * 1.08 / 25) * 25);
  const x = (timestamp) => plot.left + (Date.parse(timestamp) - startTime) / (endTime - startTime) * plotWidth;
  const y = (percent) => plot.top + (1 - percent / yMaximum) * plotHeight;
  const polyline = (points) => points.map((point) => `${x(point.timestamp).toFixed(2)},${y(point.percent).toFixed(2)}`).join(" ");
  const yTicks = Array.from({ length: 6 }, (_, index) => index * yMaximum / 5);
  const xTicks = weeklyForecastTicks(startTime, endTime);
  const limitY = y(100);
  const observedX = x(forecast.observedAt);
  const actualPoint = forecast.actual.at(-1);
  const projectedPoint = forecast.projected.at(-1) || null;
  const endpoint = projectedPoint || actualPoint;
  const dangerClass = projectedPoint && forecast.expectedFinalPercent > 100 ? " is-over" : "";
  const grid = yTicks.map((tick) => `<g class="quota-axis-grid"><line x1="${plot.left}" y1="${y(tick)}" x2="${width - plot.right}" y2="${y(tick)}"></line><text x="${plot.left - 10}" y="${y(tick) + 4}" text-anchor="end">${escapeHtml(forecastPercent(tick))} %</text></g>`).join("");
  const timeTicks = xTicks.map((tick, index) => `<g class="quota-axis-time${index > 0 && index < xTicks.length - 1 ? " is-minor" : ""}"><line x1="${x(new Date(tick).toISOString())}" y1="${plot.top}" x2="${x(new Date(tick).toISOString())}" y2="${height - plot.bottom}"></line><text x="${x(new Date(tick).toISOString())}" y="${height - 14}" text-anchor="middle">${escapeHtml(forecastDateLabel(tick))}</text></g>`).join("");
  const description = !forecast.projected.length
    ? `${t("quota.actual")} · ${reportedQuotaPercent(actualPoint.percent)} %`
    : t(forecast.marginPercent >= 0 ? "quota.margin" : "quota.overrun", { n: forecastPercent(Math.abs(forecast.marginPercent)) });
  const observedNearEdge = observedX > width - plot.right - 70;
  const observedMarker = `<line class="quota-observed-line" x1="${observedX}" y1="${plot.top}" x2="${observedX}" y2="${height - plot.bottom}"></line>
    <text class="quota-observed-label" x="${observedX + (observedNearEdge ? -7 : 7)}" y="${plot.top + 13}" text-anchor="${observedNearEdge ? "end" : "start"}">${escapeHtml(t("quota.observed"))}</text>`;
  const projectedLine = projectedPoint ? `<polyline class="quota-projected-line${dangerClass}" points="${polyline(forecast.projected)}"></polyline>` : "";
  return `<svg class="quota-forecast-svg" data-history-source="${forecast.historySource}" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escapeHtml(t("quota.forecastAria"))}" aria-describedby="quotaForecastSvgDescription">
    <desc id="quotaForecastSvgDescription">${escapeHtml(description)}</desc>
    ${grid}${timeTicks}
    <line class="quota-limit-line" x1="${plot.left}" y1="${limitY}" x2="${width - plot.right}" y2="${limitY}"></line>
    <text class="quota-limit-label" x="${width - plot.right - 4}" y="${limitY - 7}" text-anchor="end">${escapeHtml(t("quota.limit"))}</text>
    ${observedMarker}
    ${forecast.actual.length > 1 ? `<polyline class="quota-actual-line" points="${polyline(forecast.actual)}"></polyline>` : ""}
    ${projectedLine}
    ${forecast.forecasts?.historical ? `<polyline class="quota-history-line" points="${polyline(forecast.forecasts.historical.projected)}"><title>${escapeHtml(t("quota.historyPace"))}</title></polyline>` : ""}
    <circle class="quota-actual-point" cx="${x(actualPoint.timestamp)}" cy="${y(actualPoint.percent)}" r="4"><title>${escapeHtml(`${t("quota.actual")} · ${reportedQuotaPercent(actualPoint.percent)} %`)}</title></circle>
    ${projectedPoint ? `<circle class="quota-projected-point${dangerClass}" cx="${x(projectedPoint.timestamp)}" cy="${y(projectedPoint.percent)}" r="5"><title>${escapeHtml(`${t("quota.forecastAtReset")} · ${forecastPercent(projectedPoint.percent)} %`)}</title></circle>` : ""}
    <text class="quota-endpoint-label${dangerClass}" x="${x(endpoint.timestamp) - 8}" y="${Math.max(plot.top + 14, y(endpoint.percent) + (Math.abs(y(endpoint.percent) - limitY) < 14 ? 16 : -10))}" text-anchor="end">${escapeHtml(`${projectedPoint ? `≈ ${forecastPercent(endpoint.percent)}` : reportedQuotaPercent(endpoint.percent)} %`)}</text>
    ${forecastGoals().markers(forecast, { x, y, top: plot.top, bottom: height - plot.bottom })}
    <text class="quota-window-label" x="${plot.left}" y="${height - 28}" text-anchor="start">${escapeHtml(t("quota.renew"))}</text>
    <text class="quota-window-label" x="${width - plot.right}" y="${height - 28}" text-anchor="end">${escapeHtml(t("quota.reset"))}</text>
    ${quotaHoverSvg({ ...plot, right: width - plot.right, bottom: height - plot.bottom }, t("quota.forecastAria"), { withHistory: true })}
  </svg>`;
}

function quotaHoverSvg(plot, label, { withHistory = false, padding = 0 }) {
  return `<g class="quota-hover-layer" aria-hidden="true">
      <line class="quota-hover-line" x1="0" y1="${plot.top}" x2="0" y2="${plot.bottom}"></line>
      <circle class="quota-hover-point" cx="0" cy="0" r="5"></circle>
      <g class="quota-hover-tooltip">
        <rect width="${withHistory ? 210 : 160}" height="${withHistory ? 62 : 46}" rx="7"></rect>
        <text class="quota-hover-date" x="10" y="17"></text>
        <text class="quota-hover-value" x="10" y="35"></text>
        ${withHistory ? '<text class="quota-hover-history" x="10" y="52"></text>' : ""}
      </g>
    </g>
    <rect class="quota-hover-target" x="${plot.left - padding}" y="${plot.top - padding}" width="${plot.right - plot.left + padding * 2}" height="${plot.bottom - plot.top + padding * 2}" tabindex="0" role="slider" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="${escapeHtml(label)}"></rect>`;
}

function bindQuotaForecastHover(chart, forecast) {
  const viewBox = chart.querySelector(".quota-forecast-svg").viewBox.baseVal;
  const plot = { left: 62, right: viewBox.width - 22, top: 18, bottom: viewBox.height - 42 };
  const startTime = Date.parse(forecast.rangeStart);
  const endTime = Date.parse(forecast.rangeEnd);
  const actualEndTime = Date.parse(forecast.actual.at(-1).timestamp);
  const maximumPercent = Math.max(100, forecast.expectedFinalPercent, forecast.forecasts?.historical?.expectedFinalPercent || 0, ...forecast.actual.map((point) => point.percent));
  const yMaximum = Math.max(125, Math.ceil(maximumPercent * 1.08 / 25) * 25);
  const readingAt = (activeTime) => {
    const projected = activeTime > actualEndTime && (forecast.projected.length > 0 || forecast.forecasts?.historical);
    const series = projected ? (forecast.projected.length ? forecast.projected : forecast.forecasts.historical.projected) : forecast.actual;
    const firstReading = Date.parse(forecast.actual[0].timestamp);
    const sample = !projected && activeTime >= firstReading && activeTime <= actualEndTime
      ? forecast.actual.reduce((closest, reading) => Math.abs(Date.parse(reading.timestamp) - activeTime) < Math.abs(Date.parse(closest.timestamp) - activeTime) ? reading : closest)
      : null;
    const displayTime = sample ? Date.parse(sample.timestamp) : activeTime;
    const percent = projected ? interpolateForecastPercent(series, activeTime, { clamp: false }) : sample?.percent;
    if (!Number.isFinite(percent)) return { dateText: forecastDateTimeLabel(activeTime), valueText: t("dated.unknown") };

    const ratio = (displayTime - startTime) / (endTime - startTime);
    const x = plot.left + ratio * (plot.right - plot.left);
    const y = plot.top + (1 - percent / yMaximum) * (plot.bottom - plot.top);
    const isOver = percent > 100;
    const kind = projected ? "projected" : "actual";
    const label = t(projected ? (forecast.projected.length ? "quota.currentPace" : "quota.historyPace") : "dated.measuredHistory");
    const dateText = forecastDateTimeLabel(displayTime);
    const historicalPercent = projected && forecast.projected.length && forecast.forecasts?.historical ? interpolateForecastPercent(forecast.forecasts.historical.projected, activeTime, { clamp: false }) : null;
    const valueText = `${label} · ${projected ? `≈ ${forecastPercent(percent)}` : reportedQuotaPercent(percent)} %`;
    const historyText = historicalPercent === null ? "" : `${t("quota.historyPace")} · ≈ ${forecastPercent(historicalPercent)} %`;
    return { x, y, isOver, kind, dateText, valueText, historyText };
  };
  bindQuotaHover(chart, plot, {
    initial: Date.parse(forecast.observedAt), min: startTime, max: endTime, step: (endTime - startTime) / (7 * 24),
    fromX: x => startTime + (x - plot.left) / (plot.right - plot.left) * (endTime - startTime),
    readingAt,
  });
}

function bindQuotaHover(chart, plot, { initial, min = 0, max, step, fromX, readingAt }) {
  const svg = chart.querySelector("svg");
  const target = svg.querySelector(".quota-hover-target");
  const layer = svg.querySelector(".quota-hover-layer");
  const { right: plotRight, bottom: plotBottom } = plot;
  const line = layer.querySelector(".quota-hover-line");
  const point = layer.querySelector(".quota-hover-point");
  const tooltip = layer.querySelector(".quota-hover-tooltip");
  const date = layer.querySelector(".quota-hover-date");
  const value = layer.querySelector(".quota-hover-value");
  const historyValue = layer.querySelector(".quota-hover-history");
  const box = tooltip.querySelector("rect");
  const tooltipWidth = box.width.baseVal.value;
  const tooltipHeight = box.height.baseVal.value;
  let active = initial;

  const hide = () => {
    layer.classList.remove("is-visible");
    layer.setAttribute("aria-hidden", "true");
  };

  const positionAt = (position) => {
    if (position === null) return hide();
    active = Math.min(max, Math.max(min, position));
    const { x, y, kind, isOver, dateText, valueText, historyText } = readingAt(active);
    const ratio = Number.isFinite(x) ? (x - plot.left) / (plotRight - plot.left) : (active - min) / (max - min);
    target.setAttribute("aria-valuenow", Math.round(ratio * 100));
    target.setAttribute("aria-valuetext", `${dateText} · ${valueText}${historyText ? ` · ${historyText}` : ""}`);
    if (!Number.isFinite(x)) return hide();
    const safeY = Math.min(plotBottom, Math.max(plot.top, y));
    let tooltipX = x + 12;
    if (tooltipX + tooltipWidth > plotRight) tooltipX = x - tooltipWidth - 12;
    tooltipX = Math.min(plotRight - tooltipWidth, Math.max(plot.left, tooltipX));
    let tooltipY = safeY - tooltipHeight - 12;
    if (tooltipY < plot.top) tooltipY = safeY + 12;
    tooltipY = Math.min(plotBottom - tooltipHeight, Math.max(plot.top, tooltipY));

    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
    point.setAttribute("cx", x);
    point.setAttribute("cy", safeY);
    point.setAttribute("class", `quota-hover-point is-${kind}${isOver ? " is-over" : ""}`);
    tooltip.setAttribute("transform", `translate(${tooltipX} ${tooltipY})`);
    date.textContent = dateText;
    value.textContent = valueText;
    if (historyValue) historyValue.textContent = historyText;
    value.setAttribute("class", `quota-hover-value is-${kind}${isOver ? " is-over" : ""}`);
    layer.classList.add("is-visible");
    layer.setAttribute("aria-hidden", "false");
  };

  const positionFromPointer = (event) => {
    const screenPoint = svg.createSVGPoint();
    screenPoint.x = event.clientX;
    screenPoint.y = event.clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const svgPoint = screenPoint.matrixTransform(matrix.inverse());
    positionAt(fromX(svgPoint.x));
  };

  target.addEventListener("pointerenter", positionFromPointer);
  target.addEventListener("pointermove", positionFromPointer);
  target.addEventListener("pointerleave", () => {
    if (document.activeElement !== target) hide();
  });
  target.addEventListener("focus", () => positionAt(active));
  target.addEventListener("blur", hide);
  target.addEventListener("keydown", (event) => {
    if (event.key === "Home") active = min;
    else if (event.key === "End") active = max;
    else if (event.key === "ArrowLeft") active -= step;
    else if (event.key === "ArrowRight") active += step;
    else return;
    event.preventDefault();
    positionAt(active);
  });
}

function renderQuotaForecast() {
  const summary = $("#quotaForecastSummary");
  const chart = $("#quotaForecastChart");
  if (!summary || !chart) return;
  forecastGoals().render(null);
  const quota = selectedQuota();
  const range = weeklyRange();
  renderQuotaCreditChart(quota, +range.start, +range.resetsAt);
  const current = isCurrentQuotaSelection();
  const remaining = quotaRemainingPercent(quota);
  const usedPercent = remaining === null ? Number.NaN : 100 - remaining;
  const exhaustedWithBalance = current && usedPercent >= 100 && quota?.creditBalanceObservations?.length;
  const projectedLegend = $(".forecast-key.projected");
  const historicalLegend = $(".forecast-key.history");
  if (historicalLegend) { historicalLegend.hidden = true; historicalLegend.nextElementSibling.hidden = true; }
  if (projectedLegend) {
    projectedLegend.hidden = !current;
    if (projectedLegend.nextElementSibling) projectedLegend.nextElementSibling.hidden = !current;
  }
  if (quota?.theoretical) {
    forecastGoals().render({status:"unavailable"}, null);
    summary.innerHTML = "";
    chart.innerHTML = `<p class="quota-forecast-empty">${t("quota.awaitingObservation")}</p>`;
    return;
  }
  if (!quota || !Number.isFinite(usedPercent) || !range.resetsAt) {
    forecastGoals().render({status:"unavailable"}, null);
    summary.innerHTML = "";
    chart.innerHTML = `<p class="quota-forecast-empty">${t("quota.unavailable")}</p>`;
    return;
  }
  const forecast = buildObservedQuotaForecast({quota, periods:quotaPeriods(), rangeStart:range.start, rangeEnd:range.resetsAt, current});
  forecastGoals().render(forecast, current ? quota : null);
  if (forecast.status !== "ready") {
    summary.innerHTML = "";
    chart.innerHTML = `<p class="quota-forecast-empty">${t(forecast.status === "unavailable" ? "quota.unavailable" : forecast.reason ? "dated.blocked." + forecast.reason : "quota.insufficient")}</p>`;
    return;
  }
  if (historicalLegend) { historicalLegend.hidden = !forecast.forecasts?.historical; historicalLegend.nextElementSibling.hidden = !forecast.forecasts?.historical; }
  const actualLegend = $(".forecast-key.actual")?.nextElementSibling;
  if (actualLegend) actualLegend.textContent = t("dated.measuredHistory");
  if (projectedLegend) {
    projectedLegend.hidden = !forecast.projected.length;
    if (projectedLegend.nextElementSibling) projectedLegend.nextElementSibling.hidden = !forecast.projected.length;
  }
  const segment = quotaPlanSegment(quota);
  const planNote = segment.changed ? `<p class="quota-forecast-history-note">${escapeHtml(t("quota.planChanged", {date:new Date(segment.startsAt).toLocaleString(locale())}))}${forecast.provisional ? ` · ${escapeHtml(t("quota.provisional"))}` : ""}</p>` : "";
  const historyNote = planNote + `<p class="quota-forecast-history-note">${escapeHtml(t("quota.reportedNote"))}</p>`;
  if (!current || forecast.projectionUnavailable) {
    summary.innerHTML = historyNote + (forecast.projectionUnavailable ? `<p class="quota-forecast-history-note">${escapeHtml(t(exhaustedWithBalance ? "credit.quotaExhausted" : forecast.reason ? "dated.blocked." + forecast.reason : "quota.insufficient"))}</p>` : "");
    chart.innerHTML = quotaForecastSvg(forecast);
    bindQuotaForecastHover(chart, forecast);
    return;
  }
  const currentPace = forecast.forecasts?.current;
  const historicalPace = forecast.forecasts?.historical;
  const card = (title, pace, hint) => `<article class="forecast-stat forecast-outcome${pace && pace.expectedFinalPercent > 100 ? " is-over" : ""}"><span>${escapeHtml(title)}</span><strong>${pace ? `≈ ${forecastPercent(pace.expectedFinalPercent)} %` : "—"}</strong><small>${escapeHtml(pace ? hint : t("quota.paceUnavailable"))}</small></article>`;
  summary.innerHTML = card(t(segment.changed ? "quota.sincePlanChange" : "quota.currentPace"), currentPace, t("quota.windowAveragePace"))
    + card(t("quota.historyPace"), historicalPace, t("quota.observedHistoricalPace")) + historyNote;
  chart.innerHTML = quotaForecastSvg(forecast);
  bindQuotaForecastHover(chart, forecast);
}

function isSelectedProject(group) {
  return Boolean(state.selectedProject && state.selectedProject.key === group.key);
}

function selectProject(group) {
  state.selectedProject = isSelectedProject(group) ? null : { key: group.key, name: group.name, paths: group.paths };
}

function subscriptionDisplay(allocation) {
  const amount = subscriptionAmount(allocation, state.subscriptionAmounts, subscriptionPlan(state.data?.weeklyQuota));
  if (amount === null) return { text:"—", title:t("projects.subscriptionUnavailable") };
  const format = new Intl.NumberFormat(locale(), {style:"currency", currency:"USD"});
  const text = amount > 0 && amount < 0.01 ? `< ${format.format(0.01)}` : `≈ ${format.format(amount)}`;
  return { text, title:t(allocation.provisional ? "projects.subscriptionProvisional" : "projects.subscriptionEstimate") };
}

function renderProjectRows(selector, groups, { navigate = false, totalCost = null, subscription = null, subscriptionStatus = null } = {}) {
  const target = $(selector);
  if (!target) return;
  const total = totalCost ?? state.data?.pageData?.totals?.cost?.cost ?? groups.reduce((sum, group) => sum + group.cost.cost, 0);
  const max = Math.max(0.0001, ...groups.map((group) => group.cost.cost));
  if (!groups.length) {
    target.innerHTML = `<div class="project-empty">${t("projects.none")}</div>`;
    return;
  }
  const pluralRules = new Intl.PluralRules(locale());
  const { api:showApi, subscription:showSubscription } = state.priceVisibility;
  const pendingPrice = subscriptionStatus === "loading" ? { text:"…", title:t("quota.loading") }
    : subscriptionStatus === "error" ? { text:"—", title:t("load.errorToast") } : null;
  target.innerHTML = groups.map((group, index) => {
    const active = isSelectedProject(group);
    const share = total ? group.cost.cost / total * 100 : 0;
    const tokens = sumUsage(group.calls).totalTokens;
    const sessionCount = group.sessionCount ?? group.sessions.length;
    const pluralKey = `projects.sessionCount.${pluralRules.select(sessionCount)}`;
    const sessionLabel = t(I18N[state.language]?.[pluralKey] ? pluralKey : "projects.sessionCount", { n:formatInt(sessionCount) });
    const meta = [sessionLabel, `${formatCompact(tokens)}\u00a0${t("units.tokens")}`];
    if (showApi) meta.splice(1, 0, t("projects.apiShare", { n:new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(share) }));
    const subscriptionId = `${target.id}-subscription-${index}`;
    const price = showSubscription ? pendingPrice || subscriptionDisplay(subscription?.projects?.[group.key]) : null;
    const apiMarkup = showApi ? `<span class="project-value"><span class="project-value-label">${escapeHtml(t("projects.apiCost"))}</span> ${formatApiSummary(group.cost)}</span>` : "";
    const subscriptionMarkup = price ? `<span class="project-value project-subscription" id="${subscriptionId}" title="${escapeHtml(price.title)}"><span class="project-value-label">${escapeHtml(t("projects.subscriptionPrice"))}</span> ${escapeHtml(price.text)}</span>` : "";
    return `<button class="project-row${active ? " active" : ""}" type="button" data-project-index="${index}" aria-pressed="${active}" aria-label="${escapeHtml(t("projects.filter", { name: group.name }))}"${price ? ` aria-describedby="${subscriptionId}"` : ""}>
      <span class="project-name">${escapeHtml(group.name)}</span>
      ${showApi || showSubscription ? `<span class="project-prices">${apiMarkup}${subscriptionMarkup}</span>` : ""}
      <span class="project-meta">${escapeHtml(meta.join(" · "))}</span>
      ${showApi ? `<progress class="project-bar" max="${max}" value="${group.cost.cost}" aria-label="${escapeHtml(group.name)}"></progress>` : ""}
    </button>`;
  }).join("");
  $$(`${selector} .project-row`).forEach((row) => row.addEventListener("click", () => {
    selectProject(groups[Number(row.dataset.projectIndex)]);
    if (navigate) showPage("projects");
    else render();
  }));
}

function renderProjectsPage(periodSessions) {
  const query = normalizeSearch(state.projectQuery);
  const allGroups = projectGroups(periodSessions);
  const groups = allGroups.filter((group) => !query || normalizeSearch(group.name).includes(query));
  const { projectQuota, subscription, subscriptionStatus } = currentProjectAllocations();
  renderProjectRows("#projectList", groups, {totalCost:allGroups.reduce((sum, group) => sum + group.cost.cost, 0), subscription, subscriptionStatus});
  renderProjectDetail(groups.find((group) => isSelectedProject(group)), projectQuota);
}

function renderProjectDetail(group, projectQuota) {
  const target = $("#projectDetail");
  if (!group) {
    target.innerHTML = `<div class="project-detail-empty">${t("projects.select")}</div>`;
    return;
  }
  const usage = sumUsage(group.calls);
  const credits = codexCreditsOfCalls(group.calls);
  const models = group.models || modelGroups(group.calls);
  const maxCost = Math.max(0.0001, ...models.map((item) => item.cost.cost));
  const recent = [...group.sessions].sort((left, right) => Date.parse(latestTimestamp(right.calls)) - Date.parse(latestTimestamp(left.calls))).slice(0, 6);
  const modelMarkup = models.map((item) => `<div class="model-row"><div class="model-row-head"><strong>${escapeHtml(item.model)}</strong><span>${formatApiSummary(item.cost)} · ${formatCompact(item.tokens)}</span></div><progress class="project-bar" max="${maxCost}" value="${item.cost.cost}" aria-label="${escapeHtml(item.model)}"></progress></div>`).join("") || `<p class="kpi-meta">${t("projects.none")}</p>`;
  target.innerHTML = `
    <div><p class="eyebrow">${t("projects.label")}</p><h2>${escapeHtml(group.name)}</h2></div>
    ${projectQuotaMarkup(projectQuota, group.key)}
    <div class="project-detail-kpis">
      <div class="detail-kpi"><span>${t("kpi.cost")}</span><strong class="cost">${formatApiSummary(group.cost)}</strong></div>
      <div class="detail-kpi"><span>${t("projects.creditEquivalent")}</span><strong class="credits">${formatCreditSummary(credits)}</strong></div>
      <div class="detail-kpi"><span>${t("table.tokens")}</span><strong>${formatCompact(usage.totalTokens)}</strong></div>
    </div>
    <section><h3 class="eyebrow">${t("projects.models")}</h3><div class="model-breakdown">${modelMarkup}</div></section>
    <section><h3 class="eyebrow">${t("overview.recent")}</h3><div class="recent-list">${recentConversationMarkup(recent)}</div></section>
    <button type="button" class="primary-button" id="openProjectConversations">${t("projects.openConversations")}</button>`;
  bindRecentConversationClicks(target);
  $("#openProjectConversations")?.addEventListener("click", () => {
    state.projectFilter = { key: group.key, name: group.name };
    state.folders.clear();
    state.page = 1;
    $$("#folderFilterOptions input").forEach((input) => { input.checked = state.folders.has(input.value); });
    updateFolderFilterSummary();
    showPage("conversations");
  });
}

function recentConversationMarkup(sessions) {
  if (!sessions.length) return `<p class="project-empty">${t("conversation.none")}</p>`;
  return sessions.map((session) => {
    const lastCall = latestTimestamp(session.calls);
    const cost = costOfCalls(session.calls);
    return `<button class="recent-item" type="button" data-session-id="${escapeHtml(session.id)}"><div class="recent-item-top"><span class="recent-title">${escapeHtml(sessionTitle(session))}</span><span class="cost">${formatApiSummary(cost)}</span></div><div class="recent-meta">${escapeHtml(session.nodeAlias || t("node.local"))} · ${formatDate(new Date(lastCall))} · ${formatCompact(session.usage.totalTokens)}</div></button>`;
  }).join("");
}

function bindRecentConversationClicks(root = document) {
  root.querySelectorAll(".recent-item[data-session-id]").forEach((row) => {
    row.addEventListener("click", () => openDrawer(row.dataset.sessionId));
  });
}

function renderRecentConversations(sessions) {
  const recent = [...sessions].sort((left, right) => Date.parse(latestTimestamp(right.calls)) - Date.parse(latestTimestamp(left.calls))).slice(0, 6);
  $("#recentConversations").innerHTML = recentConversationMarkup(recent);
  bindRecentConversationClicks($("#recentConversations"));
}

function renderSettingsNodes() {
  const nodes = (state.data?.nodes || []).filter((node) => !node.revokedAt);
  const target = $("#settingsNodes");
  if (!nodes.length) {
    target.innerHTML = `<p class="dialog-copy">${escapeHtml(t("settings.noMachines"))}</p>`;
    return;
  }
  target.innerHTML = `<ul class="node-list" role="list">${nodes.map((node) => `<li class="node-pill">${escapeHtml(node.alias)}</li>`).join("")}</ul>`;
}

function bucketsFor(calls, period = state.period, now = new Date(), range = null) {
  if (period === "quota-hourly") return hourlyBucketsFor(calls, weeklyRange());
  if (period === "custom" || period === "weeklyQuota" || period === "week") return customBucketsFor(calls, period === "week" ? weeklyRange(now) : (range || dateRange(now)));
  if (period === "12m" || period === "all") return monthlyChartBuckets(calls, period, locale(), now);
  const byHour = period === "today";
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const hour = 60 * 60 * 1_000;
  const count = byHour ? Math.ceil((dayEnd - dayStart) / hour) : period === "7d" ? 7 : 30;
  const buckets = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = byHour ? new Date(dayStart.getTime() + (count - 1 - i) * hour) : new Date(now);
    if (!byHour) { start.setDate(now.getDate() - i); start.setHours(0, 0, 0, 0); }
    const end = byHour ? new Date(Math.min(dayEnd.getTime(), start.getTime() + hour)) : new Date(start);
    if (!byHour) end.setDate(end.getDate() + 1);
    buckets.push({ start, end, label: byHour ? start.toLocaleTimeString(locale(), clockOptions({ hour: "2-digit" })) : start.toLocaleDateString(locale(), { day: "2-digit", month: count > 7 ? "2-digit" : "short" }), granularity: byHour ? "hour" : "day", calls: [] });
  }
  if (byHour) {
    const labelCounts = new Map();
    for (const bucket of buckets) labelCounts.set(bucket.label, (labelCounts.get(bucket.label) || 0) + 1);
    for (const bucket of buckets) {
      if (labelCounts.get(bucket.label) > 1) bucket.label = bucket.start.toLocaleTimeString(locale(), clockOptions({ hour: "2-digit", timeZoneName: "shortOffset" }));
    }
  }
  for (const call of calls) {
    const time = Date.parse(call.timestamp); const bucket = buckets.find((item) => time >= item.start && time < item.end); if (bucket) bucket.calls.push(call);
  }
  return buckets;
}

function hourlyBucketsFor(calls, range) {
  const hour = 60 * 60 * 1_000;
  const rangeEnd = range.end || new Date();
  const count = Math.max(1, Math.ceil((rangeEnd.getTime() - range.start.getTime()) / hour));
  const buckets = Array.from({ length: count }, (_, index) => {
    const start = new Date(range.start.getTime() + index * hour);
    const end = new Date(Math.min(rangeEnd.getTime(), start.getTime() + hour));
    return {
      start,
      end,
      label: start.toLocaleString(locale(), clockOptions({ day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })),
      calls: [],
    };
  });
  for (const call of calls) {
    const time = Date.parse(call.timestamp);
    const index = Math.floor((time - range.start.getTime()) / hour);
    if (index >= 0 && index < buckets.length && time <= rangeEnd.getTime()) buckets[index].calls.push(call);
  }
  return buckets;
}

function customBucketsFor(calls, range = dateRange()) {
  const rangeEnd = range.end || new Date();
  // An inclusive single instant still needs a nonempty interval for the chart.
  const chartEnd = new Date(Math.max(range.start.getTime() + 1, rangeEnd.getTime()));
  const span = chartEnd.getTime() - range.start.getTime();
  const hour = 60 * 60 * 1_000;
  const day = 24 * hour;
  const count = span <= 48 * hour ? Math.min(48, Math.max(1, Math.ceil(span / hour)))
    : span <= 45 * day ? Math.min(45, Math.max(1, Math.ceil(span / day)))
      : 12;
  const interval = span / count;
  const buckets = Array.from({ length: count }, (_, index) => {
    const start = new Date(range.start.getTime() + interval * index);
    const end = new Date(index === count - 1 ? chartEnd : range.start.getTime() + interval * (index + 1));
    const label = span <= 48 * hour
      ? start.toLocaleTimeString(locale(), clockOptions({ hour: "2-digit", minute: "2-digit" }))
      : start.toLocaleDateString(locale(), { day: "2-digit", month: span <= 370 * day ? "short" : "2-digit", year: span > 370 * day ? "2-digit" : undefined });
    return { start, end, label, granularity: span <= 48 * hour ? "hour" : span <= 45 * day ? "day" : null, calls: [] };
  });
  for (const call of calls) {
    const time = Date.parse(call.timestamp);
    if (time > rangeEnd.getTime()) continue;
    const bucket = buckets.find((item, index) => time >= item.start && (time < item.end || (index === buckets.length - 1 && time <= item.end)));
    if (bucket) bucket.calls.push(call);
  }
  return buckets;
}

function renderCostChart(calls, target = "#costChart", period = state.period) {
  const host = $(target);
  if (!host) return;
  host.classList.toggle("is-hourly", period === "quota-hourly");
  const zoomStack = state.chartZoom[target] || [];
  const zoom = zoomStack.at(-1);
  const sourceBuckets = target === "#costChart" && state.data?.pageData?.buckets ? state.data.pageData.buckets.map(b => ({ ...b, start:new Date(b.start), end:new Date(b.end), calls:summaryCalls(b.summary) })) : zoom
    ? chartDrilldownBuckets(calls, zoom, zoom.granularity, locale(), timeFormatOptions(state.timeFormat))
    : bucketsFor(calls, period);
  const monthly = sourceBuckets.length > 0 && sourceBuckets.every((bucket) => bucket.granularity === "month");
  host.classList.toggle("is-monthly", monthly);
  const buckets = sourceBuckets.map((bucket) => ({ ...bucket, cost: costOfCalls(bucket.calls) }));
  const max = Math.max(0.0001, ...buckets.map((bucket) => bucket.cost.cost));
  const labelTarget = period === "quota-hourly"
    ? Math.max(2, Math.min(8, Math.floor(host.clientWidth / 140)))
    : monthly ? Math.max(2, Math.min(8, Math.floor(host.clientWidth / 80))) : 8;
  const monthlyLabelCount = Math.min(buckets.length, labelTarget);
  const monthlyLabels = new Set(Array.from({ length: monthlyLabelCount }, (_, index) => Math.round(index * (buckets.length - 1) / Math.max(1, monthlyLabelCount - 1))));
  const context = zoom ? chartZoomContext(zoom) : "";
  const toolbar = zoom ? `<div class="chart-zoom-toolbar"><button type="button" class="chart-zoom-back">← ${escapeHtml(t("chart.zoomBack"))}</button><strong>${escapeHtml(context)}</strong></div>` : "";
  host.innerHTML = toolbar + buckets.map((bucket, index) => {
    const segments = stackedChartSegments([
      { key: "fresh", value: bucket.cost.freshInputCost },
      { key: "cached", value: bucket.cost.cachedInputCost },
      { key: "writes", value: bucket.cost.cacheWriteCost },
      { key: "output", value: bucket.cost.outputCost },
    ], max);
    const showLabel = monthly ? monthlyLabels.has(index) : buckets.length <= 12 || index % Math.ceil(buckets.length / labelTarget) === 0;
    const detail = `${bucket.label} · ${formatApiSummary(bucket.cost)}`;
    const drillable = Boolean(nextChartGranularity(bucket.granularity));
    const drillLabel = t("chart.zoomInto", { label: bucket.label });
    const rectangles = segments
      .filter((segment) => segment.height > 0)
      .map((segment) => `<rect class="chart-segment ${segment.key}" x="0" y="${segment.y}" width="30" height="${segment.height}"></rect>`)
      .join("");
    return `<div class="chart-column${drillable ? " is-drillable" : ""}" data-bucket-index="${index}" data-tip="${escapeHtml(detail)}" aria-label="${escapeHtml(drillable ? `${detail}. ${drillLabel}` : detail)}"${drillable ? ' role="button"' : ""} tabindex="0"><svg class="chart-stack" viewBox="0 0 30 205" preserveAspectRatio="none" aria-hidden="true" focusable="false">${rectangles}</svg><label>${showLabel ? escapeHtml(bucket.label) : ""}</label></div>`;
  }).join("");

  const drillInto = (column) => {
    const bucket = buckets[Number(column.dataset.bucketIndex)];
    const granularity = nextChartGranularity(bucket?.granularity);
    if (!bucket || !granularity) return;
    const nextZoom = { start: bucket.start, end: bucket.end, granularity };
    state.chartZoom[target] = [...zoomStack, nextZoom];
    if (target === "#costChart") {
      if (!Object.hasOwn(state.chartZoomBasePeriods, target)) state.chartZoomBasePeriods[target] = state.period;
      state.period = "custom";
      state.transientRange = chartDrilldownFilterRange(nextZoom);
      state.page = 1;
      render();
    } else {
      renderCostChart(calls, target, period);
    }
  };
  host.querySelectorAll(".chart-column.is-drillable").forEach((column) => {
    column.addEventListener("click", () => drillInto(column));
    column.addEventListener("keydown", (event) => {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      drillInto(column);
    });
  });
  host.querySelector(".chart-zoom-back")?.addEventListener("click", () => {
    const nextStack = zoomStack.slice(0, -1);
    if (nextStack.length) state.chartZoom[target] = nextStack;
    else delete state.chartZoom[target];
    if (target === "#costChart") {
      if (nextStack.length) {
        state.period = "custom";
        state.transientRange = chartDrilldownFilterRange(nextStack.at(-1));
      } else {
        state.period = state.chartZoomBasePeriods[target] || "today";
        delete state.chartZoomBasePeriods[target];
        state.transientRange = null;
      }
      state.page = 1;
      render();
    } else {
      renderCostChart(calls, target, period);
    }
  });
}

function bindChartTooltip(host) {
  const tooltip = document.createElement("span");
  tooltip.className = "chart-tooltip";
  tooltip.setAttribute("aria-hidden", "true");
  const place = () => {
    if (!tooltip.isConnected) return;
    tooltip.removeAttribute("data-edge");
    const bounds = host.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    if (box.left < bounds.left + 8) tooltip.dataset.edge = "left";
    else if (box.right > bounds.right - 8) tooltip.dataset.edge = "right";
  };
  const show = ({ target }) => {
    if (!target.matches(".chart-column")) return;
    tooltip.textContent = target.dataset.tip;
    target.append(tooltip);
    place();
  };
  const hide = ({ target }) => {
    if (tooltip.parentElement === target && !target.matches(":focus-visible, :hover")) tooltip.remove();
  };
  // Capture events on the chart so replacing its columns never duplicates listeners.
  host.addEventListener("pointerenter", show, true);
  host.addEventListener("pointerleave", hide, true);
  host.addEventListener("focusin", show);
  host.addEventListener("focusout", hide);
  new ResizeObserver(place).observe(host);
}

function chartZoomContext(zoom) {
  const start = new Date(zoom.start);
  return zoom.granularity === "day"
    ? start.toLocaleDateString(locale(), { month: "long", year: "numeric" })
    : start.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function renderTable(sessions) {
  if (state.data?.pageOnly && state.data.requestKey !== pageRequestKey()) { schedulePageLoad(); return; }
  const pagination = state.data?.pageData?.view === "conversations" ? state.data.pageData : null;
  const query = normalizeSearch(state.query);
  const prepared = sessions.map((session) => ({
    ...session,
    tableNode: session.nodeAlias || t("node.local"),
    tableProject: projectName(session),
    tableModel: [...new Set(session.calls.map((call) => call.model))].join(", ") || session.models.join(", ") || "unknown",
    tableProfiles: usageProfilesOfCalls(session.calls),
    tableCost: costOfCalls(session.calls),
    tableCredits: codexCreditsOfCalls(session.calls),
    tableLastCall: latestTimestamp(session.calls),
  }));
  const filtered = pagination ? prepared : prepared.filter((session) => {
    const profileSearch = session.tableProfiles.map((profile) => `${profile.model} ${effortLabel(profile.effort)} ${profile.tier}`).join(" ");
    const haystack = normalizeSearch(`${sessionTitle(session)} ${session.tableNode} ${session.tableProject} ${session.tableModel} ${profileSearch} ${session.cwd || ""}`);
    return session.usage.totalTokens >= state.usageThreshold && (!query || haystack.includes(query));
  });
  if (!pagination) {
    for (const row of filtered) row.sortValue = sessionSortValue(row);
    filtered.sort(compareSessions);
  }

  const totalPages = Math.max(1, Math.ceil((pagination?.total ?? filtered.length) / state.pageSize));
  state.page = Math.min(Math.max(1, state.page), totalPages);
  const startIndex = (state.page - 1) * state.pageSize;
  const visible = pagination ? filtered : filtered.slice(startIndex, startIndex + state.pageSize);
  const { api:showApi, subscription:showSubscription } = state.priceVisibility;
  const columnCount = 7 + Number(showApi) + Number(showSubscription);
  $("#conversationRows").innerHTML = visible.length ? visible.map((session) => {
    const price = showSubscription ? subscriptionDisplay(session.subscription) : null;
    return `<tr data-session-id="${escapeHtml(session.id)}" tabindex="0">
      <td><div class="conversation-name">${escapeHtml(sessionTitle(session))}</div><div class="conversation-date">${formatInt(session.exchanges)} ${session.exchanges === 1 ? t("table.exchange") : t("table.exchanges").toLocaleLowerCase(locale())} · ${formatDuration(session.durationMs)}</div></td>
      <td><span class="node-pill">${escapeHtml(session.tableNode)}</span></td>
      <td><span class="project-pill" title="${escapeHtml(session.cwd || session.tableProject)}">${escapeHtml(session.tableProject)}</span></td>
      <td>${usageProfilesMarkup(session.calls, { limit: 2, compact: true })}</td>
      <td class="last-call"><time datetime="${escapeHtml(session.tableLastCall)}">${formatDate(new Date(session.tableLastCall))}</time></td>
      <td>${formatInt(session.modelCalls)}</td>
      <td title="${formatInt(session.usage.totalTokens)} ${t("units.tokens")}">${formatCompact(session.usage.totalTokens)}</td>
      ${showApi ? `<td><div class="cost-stack"><strong>${formatApiSummary(session.tableCost)}${session.tableCost.estimatedCalls ? " ≈" : ""}</strong><span>${formatCreditSummary(session.tableCredits)} Codex</span></div></td>` : ""}
      ${price ? `<td class="conversation-subscription" title="${escapeHtml(price.title)}">${escapeHtml(price.text)}</td>` : ""}
    </tr>`;
  }).join("") : `<tr><td colspan="${columnCount}" class="empty">${t("conversation.none")}</td></tr>`;
  const rangeStart = filtered.length ? startIndex + 1 : 0;
  const rangeEnd = Math.min(startIndex + visible.length, pagination?.total ?? filtered.length);
  $("#tableCount").textContent = t("table.range", { start: rangeStart, end: rangeEnd, total: pagination?.total ?? filtered.length });
  $("#pageIndicator").textContent = t("pagination.page", { page: state.page, pages: totalPages });
  $("#previousPage").disabled = state.page <= 1;
  $("#nextPage").disabled = state.page >= totalPages;
  $$(".sort-button").forEach((button) => {
    const active = button.dataset.sort === state.sortKey;
    button.classList.toggle("active", active);
    button.dataset.direction = active ? state.sortDirection : "";
    button.closest("th").setAttribute("aria-sort", active ? (state.sortDirection === "asc" ? "ascending" : "descending") : "none");
  });
  $$("#conversationRows tr[data-session-id]").forEach((row) => {
    row.addEventListener("click", () => openDrawer(row.dataset.sessionId));
    row.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openDrawer(row.dataset.sessionId);
    });
  });
}

function normalizeSearch(value) {
  return String(value || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale()).trim();
}

function sessionSortValue(row) {
  switch (state.sortKey) {
    case "title": return sessionTitle(row);
    case "node": return row.tableNode;
    case "project": return row.tableProject;
    case "model": return row.tableModel;
    case "lastCall": return Date.parse(row.tableLastCall) || 0;
    case "exchanges": return row.exchanges;
    case "calls": return row.modelCalls;
    case "duration": return row.durationMs;
    case "cost": return row.tableCost.ratedCalls ? row.tableCost.cost : null;
    case "subscription": return subscriptionAmount(row.subscription, state.subscriptionAmounts, subscriptionPlan(state.data?.weeklyQuota));
    default: return row.usage.totalTokens;
  }
}

function compareSessions(left, right) {
  const values = [left.sortValue,right.sortValue];
  if ((values[0] == null) !== (values[1] == null)) return values[0] == null ? 1 : -1;
  const order = typeof values[0] === "string" ? values[0].localeCompare(values[1], locale(), { sensitivity: "base" }) : values[0] - values[1];
  return (order || left.id.localeCompare(right.id)) * (state.sortDirection === "asc" ? 1 : -1);
}

async function openDrawer(id) {
  const session = state.data?.pageOnly ? await loadSessionDetail(id) : overviewSessions().find((item) => item.id === id) || scopedSessions().find((item) => item.id === id); if (!session) return;
  const cost = costOfCalls(session.calls); const credits = codexCreditsOfCalls(session.calls); const usage = session.usage;
  const turns = session.turns.map((turn, index) => {
    const effort = `<span class="effort-badge">${escapeHtml(effortLabel(turn.effort))}</span>`;
    const mode = serviceTierBadge(t, turn.serviceTier, fastMultiplierFor(turn.model, turn.serviceTier, turn.startedAt));
    const calls = turn.calls === 1 ? t("calls.one") : t("calls.count", { n: turn.calls });
    return `<div class="turn-row"><div class="turn-identity"><strong>#${index + 1}</strong><span class="model-pill">${escapeHtml(turn.model)}</span>${effort}</div><span>${mode}</span><span>${calls}</span><span>${formatDuration(turn.durationMs)}</span></div>`;
  }).join("") || `<p class="drawer-subtitle">${t("detail.noExchange")}</p>`;
  $("#drawerContent").innerHTML = `
    <p class="eyebrow">${t("detail.label")}</p>
    <h2 id="drawerTitle" class="drawer-title">${escapeHtml(sessionTitle(session))}</h2>
    <p class="drawer-subtitle">${formatDate(new Date(session.startedAt))}</p>
    <section class="configuration-summary" aria-label="${escapeHtml(t("detail.configuration"))}">
      <span class="configuration-label">${t("detail.configuration")}</span>
      ${usageProfilesMarkup(session.calls)}
    </section>
    <div class="detail-kpis">
      <div class="detail-kpi"><span>${t("detail.cost")}</span><strong class="cost">${formatApiSummary(cost)}</strong><small>${apiCostSummaryMeta(cost, { includeCoverage: true })}</small></div>
      <div class="detail-kpi"><span>${t("detail.credits")}</span><strong class="credits">${formatCreditSummary(credits)}</strong><small>${creditSummaryMeta(credits)}</small></div>
      <div class="detail-kpi"><span>${t("table.tokens")}</span><strong>${formatCompact(usage.totalTokens)}</strong><small>${formatInt(usage.totalTokens)}</small></div>
      <div class="detail-kpi"><span>${t("detail.calls")}</span><strong>${session.modelCalls}</strong></div>
      <div class="detail-kpi"><span>${t("detail.exchanges")}</span><strong>${session.exchanges}</strong></div>
      <div class="detail-kpi"><span>${t("detail.cache")}</span><strong>${usage.inputTokens ? Math.round(usage.cachedInputTokens / usage.inputTokens * 100) : 0} %</strong></div>
      <div class="detail-kpi"><span>${t("detail.duration")}</span><strong>${formatDuration(session.durationMs)}</strong></div>
    </div>
    <div class="detail-section"><h3>${t("detail.periodExchanges")}</h3>${turns}</div>
    <div class="detail-section"><h3>${t("detail.node")}</h3><div class="path-box">${escapeHtml(session.nodeAlias || t("node.local"))}</div></div>
    <div class="detail-section"><h3>${t("detail.cwd")}</h3><div class="path-box">${escapeHtml(session.cwd || t("detail.unknown"))}</div></div>
    <div class="detail-section"><h3>${t("detail.id")}</h3><div class="path-box">${escapeHtml(session.id)}</div></div>`;
  $("#detailDrawer").setAttribute("aria-hidden", "false"); document.body.classList.add("drawer-open");
}

function renderFreshness() {
  if (state.view === "quota") {
    const range = weeklyRange();
    const options = clockOptions({ day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    $("#periodLabel").textContent = t("period.customLabel", {
      start: range.start.toLocaleString(locale(), options),
      end: range.resetsAt ? range.resetsAt.toLocaleString(locale(), options) : t("period.now"),
    });
  } else if (state.view === "statistics") {
    $("#periodLabel").textContent = String(state.recapYear);
  } else if (state.view === "project-groups") {
    $("#periodLabel").textContent = t("period.all");
  } else if (state.view === "settings") {
    $("#periodLabel").textContent = t("nav.settings");
  } else if (state.period === "custom") {
    const range = dateRange();
    const options = clockOptions({ day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    $("#periodLabel").textContent = t("period.customLabel", {
      start: range.start.toLocaleString(locale(), options),
      end: range.end ? range.end.toLocaleString(locale(), options) : t("period.now"),
    });
  } else {
    $("#periodLabel").textContent = t(`period.${state.period}Label`);
  }
  if (state.data) {
    const time = new Date(state.data.generatedAt).toLocaleTimeString(locale(), clockOptions({ hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const mesh = state.data.source?.mode === "mesh";
    $("#freshness").textContent = mesh
      ? t("freshness.mesh", { n: state.data.sessionCount ?? state.data.sessions.length, nodes: (state.data.nodes || []).filter((node) => !node.revokedAt).length, time })
      : t("freshness", { n: state.data.sessionCount ?? state.data.sessions.length, time });
    if (state.data.stale) $("#freshness").textContent = t("load.stale",{time:new Date(state.data.generatedAt).toLocaleString(locale())});
    const status = $("#dataStatus");
    if (status) { status.hidden = !state.data.stale; status.textContent = state.data.stale ? t('load.stale',{time:new Date(state.data.generatedAt).toLocaleString(locale())}) : ''; }
  }
}

function populateNodes() {
  const nodes = (state.data.nodes || []).filter((node) => !node.revokedAt).sort((left, right) => left.alias.localeCompare(right.alias, locale(), { sensitivity: "base" }));
  if (state.node !== "all" && !nodes.some((node) => node.id === state.node)) state.node = "all";
  $("#nodeFilter").innerHTML = `<option value="all">${t("node.all")}</option>${nodes.map((node) => `<option value="${escapeHtml(node.id)}">${escapeHtml(node.alias)}</option>`).join("")}`;
  $("#nodeFilter").value = state.node;
  $("#nodeFilter").hidden = nodes.length === 0;
}

function populateModels() {
  const models = state.data.pageData?.filters?.models || [...new Set(state.data.sessions.flatMap((session) => session.models))].sort();
  $("#modelFilter").innerHTML = `<option value="all">${t("model.all")}</option>${models.map((model) => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join("")}`;
  $("#modelFilter").value = state.model;
}

function populateFolders() {
  const folders = [...new Set(state.data.pageData?.filters?.folders || state.data.sessions.map((session) => session.cwd || ""))].sort((left, right) => left.localeCompare(right, locale(), { sensitivity: "base" }));
  // Preserve filters when switching to a page that does not load filter options.
  $("#folderFilterOptions").innerHTML = folders.map((folder) => {
    const label = escapeHtml(folder || t("filter.noFolder"));
    return `<label class="folder-filter-option" title="${label}"><input type="checkbox" value="${escapeHtml(folder)}" ${state.folders.has(folder) ? "checked" : ""}><span>${label}</span></label>`;
  }).join("");
  updateFolderFilterSummary();
}

function updateFolderFilterSummary() {
  const selected = state.folders.size;
  const summary = $("#folderFilterSummary");
  const projectLabel = state.projectFilter?.key === NO_PROJECT_KEY ? t("projects.unknown") : state.projectFilter?.name;
  summary.textContent = projectLabel || (selected ? t("filter.folderSelected", { n: selected }) : t("filter.folderAll"));
  summary.setAttribute("aria-label", t("filter.folder"));
}

function pricingSelection(pricingData) {
  const range = state.view === "quota" ? weeklyRange() : dateRange();
  if (state.data?.pageOnly && pricingData) {
    const calls = pricingData.sessions.flatMap(s=>s.calls);
    if (pricingData.pageData?.pricingReport) calls.pricingReport = pricingData.pageData.pricingReport;
    return { range, calls };
  }
  return { range, calls: allScopedCalls(state.view === "quota" ? sessionsInRange({ range }) : scopedSessions()) };
}

async function openPricing() {
  if (!state.data) return;
  const sourceData = state.data.pageOnly ? await loadPricingReport() : state.data;
  if (!sourceData) return;
  const models = sourceData.pageData?.pricingModels || [...new Set(sourceData.sessions.flatMap((session) => session.models || session.calls.map(call=>call.model)).filter(Boolean))].sort();
  const effortCalls = sourceData.pageData?.pricingEfforts || [...new Map(sourceData.sessions.flatMap((session) => session.calls)
    .filter((call) => call.effort)
    .map((call) => [effortPriceKey(call.model, call.effort), call])).values()];
  const custom = { ...state.pricing, mode: "custom" };
  const rows = [
    { type: "reference", key: "reference", label: t("pricing.reference"), values: state.pricing.reference },
    ...models.map((model) => ({ type: "model", key: model, label: `${model} (${t("pricing.modelType")})`, values: apiPriceFor(custom, model) })),
    ...effortCalls.map((call) => ({ type: "effort", key: effortPriceKey(call.model, call.effort), label: `${call.model} (${t("pricing.effortType", { effort: effortLabel(call.effort) })})`, values: apiPriceFor(custom, call.model, call.effort) })),
  ];
  $("#pricingRows").innerHTML = `<div class="pricing-row pricing-labels"><span>${t("pricing.model")}</span><span>${t("pricing.input")}</span><span>${t("token.cache")}</span><span>${t("token.output")}</span></div>${rows.map((row) => `<div class="pricing-row" data-price-type="${row.type}" data-price-key="${escapeHtml(row.key)}" data-original-price="${escapeHtml(JSON.stringify([row.values.input ?? null, row.values.cached ?? null, row.values.output ?? null]))}"><label title="${escapeHtml(row.label)}">${escapeHtml(row.label)}${row.type === "effort" && !state.pricing.effortOverrides?.[row.key] ? " ≈" : ""}</label><input type="number" min="0" step="0.001" value="${row.values.input ?? ""}" aria-label="${escapeHtml(row.label + " · " + t("pricing.input"))}"><input type="number" min="0" step="0.001" value="${row.values.cached ?? ""}" aria-label="${escapeHtml(row.label + " · " + t("token.cache"))}"><input type="number" min="0" step="0.001" value="${row.values.output ?? ""}" aria-label="${escapeHtml(row.label + " · " + t("token.output"))}"></div>`).join("")}`;
  $("#pricingMode").value = state.pricing.mode;
  $("#pricingRows").hidden = state.pricing.mode !== "custom";
  $("#pricingCatalog").textContent = pricingCatalogLabel(t);
  $("#pricingLegacy").hidden = !state.pricing.legacyCustom;
  $("#pricingHistoryModel").innerHTML = `<option value="all">${t("dated.allModels")}</option>${[...new Set(PRICING_CATALOG.map((rate) => rate.model))].sort().map((model) => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join("")}`;
  $("#pricingHistory").innerHTML = pricingHistoryMarkup(t);
  $("#pricingDiagnostics").innerHTML = pricingDiagnosticsMarkup(t, pricingSelection(sourceData).calls, state.pricing);
  $("#pricingDialog").showModal();
}

function savePricing() {
  const pricing = structuredClone(state.pricing);
  pricing.effortOverrides ||= {};
  pricing.mode = $("#pricingMode").value;
  pricing.asOf = new Date().toISOString();
  if (pricing.mode === "custom") {
  $$(".pricing-row[data-price-key]").forEach((row) => {
    const [input, cached, output] = [...row.querySelectorAll("input")].map((field) => field.value === "" ? null : Math.max(0, Number(field.value) || 0));
    if (row.dataset.priceType === "reference") pricing.reference = { ...pricing.reference, input, cached, output };
    else if (row.dataset.priceType === "effort") {
      // Untouched inherited rows must continue following their model price.
      if (Object.hasOwn(pricing.effortOverrides, row.dataset.priceKey) || JSON.stringify([input, cached, output]) !== row.dataset.originalPrice) {
        pricing.effortOverrides[row.dataset.priceKey] = { input, cached, output };
      }
    }
    else pricing.models[row.dataset.priceKey] = { input, cached, output };
  });
  }
  state.pricing = pricing;
  try { localStorage.setItem("codex-usage-pricing", JSON.stringify(pricing)); }
  catch { /* Prices remain active in this tab when storage is unavailable. */ }
  render();
  toast(t("pricing.saved"));
}

function applyUsageData(data) {
  if (data.pageData?.projectCatalog) projectCatalogCache.set(state.dataMode, {projects:data.pageData.projectCatalog, at:Date.now()});
  const changed = (state.data?.revision || state.data?.generatedAt) !== (data.revision || data.generatedAt) || state.data?.quotaOnly !== data.quotaOnly || state.data?.requestKey !== data.requestKey || state.data?.stale !== data.stale;
  state.data = hydratePage(data);
  if (!changed) return;
  populateNodes();
  populateModels();
  populateFolders();
  render();
}

let dataRequest = null;
let dataRequestKey = null;
let dataController = null;
let dataModeRequest = Promise.resolve();
let fullUsageData = null;
let pageLoadTimer = null;
const pageCache = new Map();
let projectCostRequest = null;
let projectCostFailure = null;
const annualPageRequests = new Map();
const knownRecapYears = new Map();
const recordedRecaps = new Set();
const pendingRecaps = new Map();
let recapAutoCheck;
let recapAwaitingVisibility = false;
let recapReplayPending = false;
let recapDialog;
let recapView;

function annualRecapQuery(year) {
  return { view: "statistics", year, projectGroups: effectiveProjectGroups(), unknownProject: t("projects.unknown") };
}

function renderAnnualRecap(error = null) {
  if (state.view !== "statistics") return;
  recapView ??= createAnnualRecapView($("#annualRecap"), {
    t, escapeHtml,
    onYearChange(year) {
      if (year === state.recapYear) return;
      state.recapYear = year;
      schedulePageLoad();
    },
    onReplay: (year, button) => resetAnnualRecap(year, button, true),
    onReset: (year, button) => resetAnnualRecap(year, button, false),
  });
  const annual = state.data?.requestKey === pageRequestKey() ? state.data : null;
  const first = new Date(annual?.firstSessionAt || NaN).getUTCFullYear();
  const previous = knownRecapYears.get(state.dataMode);
  if (first >= 1970) knownRecapYears.set(state.dataMode, first);
  const maxYear = new Date().getUTCFullYear();
  recapView.update({
    recap: annual?.pageData?.recap, source: state.dataMode, locale: locale(), year: state.recapYear,
    minYear: Math.min(state.recapYear, first || previous || maxYear - 1), maxYear,
    loading: !annual && !error, error,
  });
}

function openAnnualRecap(year, source) {
  recapDialog ??= createAnnualRecapDialog($("#annualRecapDialog"), {
    t, escapeHtml, prepare: prepareAnnualRecap, onPresented: recordAnnualRecap,
  });
  recapDialog.open({ year, source, locale: locale() });
}

async function prepareAnnualRecap({ year, source }, signal) {
  if (state.automaticGrouping && !(await ensureProjectCatalog(source))) throw new Error(t("load.errorToast"));
  signal.throwIfAborted();
  const annual = await requestAnnualPage(source, JSON.stringify(annualRecapQuery(year)), { reuse: true });
  signal.throwIfAborted();
  return annual.pageData?.recap;
}

async function fetchPage(source, query, cached, force, signal) {
  const parameters = new URLSearchParams({ source, query });
  if (force) parameters.set("refresh", "1");
  const response = await fetchDashboardUsage(`/api/page?${parameters}`, {
    signal, headers: !force && cached?.etag ? { "If-None-Match": cached.etag } : {},
  });
  signal.throwIfAborted();
  const data = response.status === 304 && cached ? cached.data : await readUsageResponse(response);
  return { data, etag: response.headers?.get("etag") || (response.status === 304 ? cached?.etag : null) };
}

function cachePage(key, result) {
  pageCache.delete(key);
  pageCache.set(key, { ...result, receivedAt: Date.now() });
  while (pageCache.size > 4) pageCache.delete(pageCache.keys().next().value);
}

function deferredProjectCostQuery(page) {
  if (page.projectSubscription !== "omit") return null;
  const { start, end, billingDay, billingTimeZone, projectGroups, unknownProject } = page;
  return JSON.stringify({ view:"projects", projectSubscription:"only", start, end, billingDay, billingTimeZone, projectGroups, unknownProject });
}

async function loadDeferredProjectCost(source, page, force) {
  const query = deferredProjectCostQuery(page);
  const key = `${source}:${query}`;
  if (projectCostRequest?.key === key) return;
  projectCostRequest?.controller.abort();
  if (!query || !state.priceVisibility.subscription) return;
  const controller = new AbortController();
  projectCostRequest = { key, controller };
  const cached = pageCache.get(key);
  try {
    const result = await fetchPage(source, query, cached, force, AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]));
    cachePage(key, result);
    if (projectCostFailure === key) projectCostFailure = null;
    if (result.data === cached?.data) return;
  } catch {
    if (controller.signal.aborted) return;
    if (!pageCache.has(key)) projectCostFailure = key;
  } finally {
    if (projectCostRequest?.controller === controller) projectCostRequest = null;
  }
  if (state.data?.requestKey === pageRequestKey() && `${state.dataMode}:${deferredProjectCostQuery(pageQuery())}` === key) render();
}

async function requestAnnualPage(source, query, { reuse = false, force = false } = {}) {
  const key = `${source}:${query}`;
  const pending = annualPageRequests.get(key);
  if (pending) return pending;
  const cached = pageCache.get(key);
  if (reuse && cached?.data?.pageData?.recap && !cached.data.stale && Date.now() - cached.receivedAt < POLL_INTERVAL_MS) return cached.data;
  // The dialog and page can stop waiting independently without canceling a shared read.
  const request = fetchPage(source, query, cached, force, AbortSignal.timeout(60000)).then(result => {
    result.data.requestKey = key;
    result.data.requestSource = source;
    cachePage(key, result);
    return result.data;
  }).finally(() => annualPageRequests.delete(key));
  annualPageRequests.set(key, request);
  return request;
}

function recordAnnualRecap({ source, year }) {
  const key = `${source}:${year}`;
  if (recordedRecaps.has(key) || pendingRecaps.has(key)) return;
  const request = (async () => {
    try {
      if (runtimeCapabilities.runtime === "hosted") {
        const response = await fetchDashboardUsage(`/api/statistics/seen?year=${year}`, { method: "PUT", keepalive: true });
        if (!response.ok) return;
      } else {
        try { localStorage.setItem(`codex-usage-recap-seen:${key}`, "1"); } catch { /* This tab still remembers the view. */ }
      }
      recordedRecaps.add(key);
    } catch { /* A future visit can present the intro again if the write failed. */ }
  })();
  pendingRecaps.set(key, request);
  void request.finally(() => pendingRecaps.delete(key));
}

const RECAP_NEXT_YEAR_KEY = "codex-usage-recap-next-year";

async function resetAnnualRecap(year, button, replay) {
  if (recapReplayPending || recapDialog?.isOpen()) return;
  const source = state.dataMode;
  const key = `${source}:${year}`;
  recapReplayPending = button.disabled = true;
  try {
    await pendingRecaps.get(key);
    if (runtimeCapabilities.runtime === "hosted") {
      const response = await fetchDashboardUsage(`/api/statistics/seen?year=${year}`, { method: "DELETE", cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } else {
      try { localStorage.removeItem(`codex-usage-recap-seen:${key}`); } catch { /* A blocked browser store cannot persist the reset. */ }
    }
    recordedRecaps.delete(key);
    if (replay) {
      try { localStorage.removeItem(RECAP_NEXT_YEAR_KEY); } catch { /* Replay still opens in the current tab. */ }
      if (state.dataMode === source && state.view === "statistics") openAnnualRecap(year, source);
    } else {
      try { localStorage.setItem(RECAP_NEXT_YEAR_KEY, String(year)); } catch { /* The featured edition still follows the saved account state. */ }
      toast(t("recap.resetDone"));
    }
  } catch (error) {
    toast(t("load.error", { error: error.message }));
  } finally { recapReplayPending = button.disabled = false; }
}

function maybeOpenAnnualRecap() {
  if (recapAutoCheck || recapDialog?.isOpen() || recapReplayPending) return;
  recapAwaitingVisibility = document.hidden;
  if (recapAwaitingVisibility) return;
  const initialView = state.view;
  let year = featuredRecapYear();
  try {
    const nextYear = Number(localStorage.getItem(RECAP_NEXT_YEAR_KEY));
    if (Number.isInteger(nextYear) && nextYear >= 1970 && nextYear <= new Date().getUTCFullYear()) year = nextYear;
  } catch { /* The featured year is available without local preferences. */ }
  const source = state.dataMode;
  const key = `${source}:${year}`;
  if (recordedRecaps.has(key)) return;
  recapAutoCheck = (async () => {
    try {
      if (runtimeCapabilities.runtime === "hosted") {
        const response = await fetchDashboardUsage(`/api/statistics/seen?year=${year}`, { cache: "no-store" });
        if (!response.ok) return;
        const { seen, available } = await response.json();
        if (seen) { recordedRecaps.add(key); return; }
        if (!available) return;
      } else {
        if (!state.data?.sessionCount) return;
        try {
          if (localStorage.getItem(`codex-usage-recap-seen:${key}`)) return;
        } catch { /* The recap is still available when browser storage is disabled. */ }
      }
      recapAwaitingVisibility = document.hidden;
      if (!recapAwaitingVisibility && state.dataMode === source && state.view === initialView && !recapReplayPending
        && !document.querySelector("dialog[open]")) {
        try { localStorage.removeItem(RECAP_NEXT_YEAR_KEY); } catch { /* The account-level marker still prevents another presentation. */ }
        openAnnualRecap(year, source);
      }
    } catch { /* The sidebar remains available if the intro check fails. */ }
  })();
  void recapAutoCheck.finally(() => { recapAutoCheck = null; });
}

let pricingRequest = null;
let detailController = null;
const quotaResponses = new Map();
const quotaMetadataResponses = new Map();

async function readUsageResponse(response) {
  if (!response.ok) {
    let details = null;
    try { details = await response.json(); } catch { /* Fall back to HTTP status. */ }
    throw new Error(details?.error || `HTTP ${response.status}`);
  }
  return response.json();
}

async function loadQuotaData(force, source, signal) {
  const parameters = new URLSearchParams({ source });
  if (force) parameters.set("refresh", "1");
  const previousMetadata = quotaMetadataResponses.get(source);
  const metadataResponse = await fetchDashboardUsage(`/api/quota?${parameters}`, { signal, cache: "no-store", headers: !force && previousMetadata?.etag ? { "If-None-Match": previousMetadata.etag } : {} });
  const metadata = metadataResponse.status === 304 && previousMetadata ? previousMetadata.data : await readUsageResponse(metadataResponse);
  if (signal.aborted) return;
  setPageLoading(false);
  quotaMetadataResponses.set(source, { data: metadata, etag: metadataResponse.headers.get("etag") || previousMetadata?.etag });
  const periods = weeklyQuotaPeriods(metadata);
  const reset = (periods.find((period) => sameQuotaReset(period.resetsAt, state.selectedQuotaReset)) || periods[0])?.resetsAt || null;
  state.selectedQuotaReset = reset;
  dataRequestKey = `${source}:quota:${reset || "current"}`;
  const key = `${source}:${reset}`;
  const cached = quotaResponses.get(key) || [...quotaResponses.entries()].find(([entry, response]) => entry.startsWith(`${source}:`) && sameQuotaReset(response.data.quotaDetail?.reset, reset))?.[1];
  if (!force && cached?.data.revision === metadata.revision) {
    const alreadyRendered = state.data?.quotaDetail === cached.data.quotaDetail;
    state.data = { ...cached.data, ...metadata, sessions: cached.data.sessions, quotaDetail: cached.data.quotaDetail, stale:false };
    if (alreadyRendered) { renderQuotaNav(); renderFreshness(); }
    else render();
    return;
  }
  // Retain a coherent graph while refreshing the same window. Only an initial
  // visit or a user-selected different window needs an empty loading state.
  const displayed = state.data?.quotaDetail && sameQuotaReset(state.data.quotaDetail.reset, reset) ? state.data : cached?.data;
  if (!displayed) { state.data = metadata; render(); }
  else if (displayed !== state.data) { state.data = displayed; render(); }
  parameters.delete("refresh");
  parameters.set("detail", "1");
  parameters.set("forecast", "0");
  if (reset) parameters.set("period", reset);
  const response = await fetchDashboardUsage(`/api/quota?${parameters}`, { signal, cache: "no-store", headers: !force && cached?.etag ? { "If-None-Match": cached.etag } : {} });
  const data = response.status === 304 && cached ? cached.data : await readUsageResponse(response);
  if (signal.aborted) return;
  // A reset timestamp may be corrected between the metadata and detail reads.
  // Accept that correction for the same window, but never switch the selection
  // to a different week's response behind the user's back.
  if (!sameQuotaReset(data.quotaDetail?.reset, reset)) {
    quotaMetadataResponses.delete(source);
    throw new Error(t("load.errorToast"));
  }
  quotaResponses.delete(key);
  quotaResponses.set(key, { data, etag: response.headers.get("etag") || (response.status === 304 ? cached?.etag : null) });
  while (quotaResponses.size > 3) quotaResponses.delete(quotaResponses.keys().next().value);
  state.data = data;
  state.data.stale = false;
  render();
}

async function loadData(force = false, silent = false) {
  if (state.automaticGrouping && !["project-groups", "settings", "quota"].includes(state.view)) {
    if (!(await ensureProjectCatalog(state.dataMode))) return;
  }
  clearTimeout(pageLoadTimer);
  const quotaView = state.view === "quota";
  const statisticsView = state.view === "statistics";
  const source = state.dataMode;
  const page = quotaView ? null : pageQuery();
  const query = page && JSON.stringify(page);
  const key = quotaView ? `${source}:quota:${state.selectedQuotaReset || "current"}` : `${source}:${query}`;
  const quotaPrefix = `${source}:quota:`;
  if (dataRequest && !dataController?.signal.aborted && (dataRequestKey === key || (quotaView && dataRequestKey?.startsWith(quotaPrefix) && sameQuotaReset(dataRequestKey.slice(quotaPrefix.length), state.selectedQuotaReset)))) return dataRequest;
  dataController?.abort();
  const controller = new AbortController();
  dataController = controller;
  dataRequestKey = key;
  const missingPage = !quotaView && (!state.data || (state.data.pageOnly && state.data.requestKey !== key));
  const cachedProjects = missingPage && !force && page?.projectSubscription === "omit" ? pageCache.get(key) : null;
  let pageError = null;
  if (cachedProjects) {
    applyUsageData({...cachedProjects.data, stale:true});
    setPageLoading(false);
  } else if (!state.data || missingPage) setPageLoading(true);

  if (!silent) $("#refreshButton").classList.add("loading");
  dataRequest = (async () => {
    try {
      if (quotaView) await loadQuotaData(force, source, controller.signal);
      else if (statisticsView) {
        const data = await requestAnnualPage(source, query, { force, reuse: missingPage && !force });
        if (!controller.signal.aborted) applyUsageData(data);
      } else {
        const loading = fetchPage(source, query, pageCache.get(key), force, controller.signal);
        // Keep the list independent of pricing, but overlap both network trips.
        const parallelCosts = page.view === "projects" && page.projectSubscription === "omit" && !page.project;
        if (parallelCosts) void loadDeferredProjectCost(source, page, force);
        const result = await loading;
        const { data } = result;
        if (controller.signal.aborted) return;
        data.requestKey = key;
        data.requestSource = source;
        if (data.pageData?.view === "conversations") { state.page = data.pageData.page; data.requestKey = pageRequestKey(); }
        cachePage(key, result);
        applyUsageData(data);
        if (!parallelCosts) void loadDeferredProjectCost(source, page, force);
      }
      if (force && !controller.signal.aborted) toast(t(source === "centralized" ? "refresh.doneCentralized" : "refresh.done"));
    } catch (error) {
      if (controller.signal.aborted) return;
      const fallback = quotaView ? [...quotaResponses.entries()].find(([entry,value])=>entry.startsWith(`${source}:`) && sameQuotaReset(value.data.quotaDetail?.reset,state.selectedQuotaReset))?.[1]
        : pageCache.get(key);
      if (fallback && !quotaView) applyUsageData({...fallback.data,stale:true});
      if (fallback && quotaView) {
        if (state.data?.quotaDetail === fallback.data.quotaDetail) { state.data.stale = true; renderFreshness(); }
        else { state.data = {...fallback.data,stale:true}; render(); }
      }
      if (missingPage && !fallback) pageError = t("load.error", { error: error.message });
      if (quotaView && state.data?.quotaOnly && (!state.data.quotaDetail || !sameQuotaReset(state.data.quotaDetail.reset, state.selectedQuotaReset))) {
        $("#quotaChart").innerHTML = `<p role="alert">${escapeHtml(t("load.error", { error: error.message }))}</p>`;
      }
      if (state.view === "project-groups") {
        $("#groupStatus").textContent = t("load.error", { error: error.message });
      }
      if (!silent || !state.data || missingPage || state.view === "project-groups") {
        $("#freshness").textContent = state.data && (!missingPage || fallback) ? t('load.stale', {time:new Date(state.data.generatedAt).toLocaleString(locale())}) : t("load.error", { error: error.message });
        toast(t("load.errorToast"));
      }
    } finally {
      if (dataController === controller) {
        setPageLoading(Boolean(pageError), pageError);
        $("#refreshButton").classList.remove("loading");
        dataRequest = null;
        dataRequestKey = null;
      }
    }
  })();
  return dataRequest;
}

function pageQuery(view = state.view, id = null) {
  if (view === "statistics") return annualRecapQuery(state.recapYear);
  const requestNow = new Date(Math.floor(Date.now() / 60000) * 60000);
  const range = dateRange(requestNow);
  const fixedEnd = state.transientRange || (state.period === "custom" && state.customRange.end);
  const zoom = state.chartZoom["#costChart"]?.at(-1);
  const clearTableFilters = ["detail", "pricing"].includes(view) && state.view !== "conversations";
  const projectView = ["overview", "projects"].includes(view);
  const longRange = !range.start || +(range.end || requestNow) - +range.start >= 60 * 86400000;
  let buckets = [];
  if (view === "overview") {
    const seed = state.period === "all" && state.data?.firstSessionAt ? [{timestamp:state.data.firstSessionAt}] : [];
    buckets = zoom ? chartDrilldownBuckets([], zoom, zoom.granularity, locale(), timeFormatOptions(state.timeFormat)) : bucketsFor(seed, state.period, requestNow, {...range,end:range.end || requestNow});
    const last = buckets.at(-1);
    if (!fixedEnd && last && last.end.getTime() <= requestNow.getTime() + 1) last.end = new Date(requestNow.getTime() + 60000);
  }
  return { view, id, pricingCompact:view === "pricing", projectGroups: view === "project-groups" ? [] : effectiveProjectGroups(), start:view === "project-groups" ? null : range.start?.toISOString() || null, end:view === "project-groups" ? null : fixedEnd ? range.end?.toISOString() : null,
    ...(view === "projects" && !state.selectedProject ? {includeProjectQuota:false} : {}),
    ...(runtimeCapabilities.runtime === "hosted" && projectView && longRange ? {projectSubscription:"omit"} : {}),
    ...(projectView || (view === "conversations" && state.priceVisibility.subscription)
      ? { billingDay:state.billingDay, billingTimeZone:Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } : {}),
    ...(view === "conversations" ? { conversationSubscription:state.priceVisibility.subscription } : {}),
    ...(view === "conversations" && state.sortKey === "subscription" && state.priceVisibility.subscription
      ? { subscriptionWeights:subscriptionWeights(state.subscriptionAmounts) } : {}),
    node:clearTableFilters ? "all" : state.node, model:clearTableFilters ? "all" : state.model, folders:clearTableFilters ? [] : [...state.folders].sort(), search:clearTableFilters ? "" : state.query, usageThreshold:clearTableFilters ? 0 : state.usageThreshold,
    page:state.page, pageSize:state.pageSize, sortKey:state.sortKey, sortDirection:state.sortDirection,
    project:state.selectedProject?.key, locale:locale(), unknownProject:t("projects.unknown"), untitled:t("conversation.untitled"), localNode:t("node.local"),
    projectFilter:clearTableFilters ? null : state.projectFilter?.key,
    effortLabels:Object.fromEntries(["low","medium","high","xhigh","max","ultra"].map(e=>[e,effortLabel(e)])), pricing:state.pricing,
    buckets:buckets.map(b=>({start:b.start.toISOString(),end:b.end.toISOString(),label:b.label,granularity:b.granularity,inclusiveEnd:state.period==="custom" && b === buckets.at(-1)})) };
}
function pageRequestKey() { return `${state.dataMode}:${JSON.stringify(pageQuery())}`; }
function schedulePageLoad() {
  clearTimeout(pageLoadTimer);
  dataController?.abort();
  dataController = null; dataRequest = null; dataRequestKey = null;
  setPageLoading(true);
  $("#freshness").textContent = t("quota.loading");
  // Keep the typing debounce, but start explicit pagination and sorting immediately.
  pageLoadTimer = setTimeout(()=>void loadData(false,true),
    state.view === "conversations" && document.activeElement !== $("#searchInput") ? 0 : 180);
}
let cachedPricing = null;

function pricingRequestUrl() {
  const params = new URLSearchParams({source:state.dataMode, query:JSON.stringify(pageQuery("pricing"))});
  return `/api/page?${params}`;
}

async function loadPricingReport() {
  const page = state.data;
  const report = page?.pageData?.pricingReport;
  if (state.view === "overview" && page.pageData?.view === "overview" && report && !page.stale && page.requestSource === state.dataMode) {
    const query = pageQuery("pricing");
    if (query.start === report.selection.start && query.end === report.selection.end &&
        JSON.stringify(mergeApiPricing(query.pricing)) === JSON.stringify(report.pricing)) return page;
  }
  const url = pricingRequestUrl();
  const view = state.view;
  if (pricingRequest?.url !== url) {
    const cached = cachedPricing?.url === url ? cachedPricing : null;
    const promise = (async () => {
      const response = await fetchDashboardUsage(url, {cache:"no-store", headers:cached ? {"If-None-Match":cached.etag} : {}});
      if (response.status === 304 && cached) return cached.data;
      const data = await readUsageResponse(response);
      if (pricingRequest?.promise === promise) {
        const etag = response.headers.get("etag");
        cachedPricing = etag && !/\bno-store\b/i.test(response.headers.get("cache-control") || "") ? {url, etag, data} : null;
      }
      return data;
    })();
    pricingRequest = {url, promise};
  }
  const request = pricingRequest;
  const current = () => state.view === view && state.data?.pageOnly && pricingRequestUrl() === url;
  try {
    const data = await request.promise;
    return current() ? data : null;
  } catch {
    if (current()) toast(t("load.errorToast"));
    return null;
  } finally {
    if (pricingRequest === request) pricingRequest = null;
  }
}

async function loadPageExtras(view, id = null, signal) {
  try {
    const params = new URLSearchParams({source:state.dataMode, query:JSON.stringify(pageQuery(view,id))});
    const response = await fetchDashboardUsage(`/api/page?${params}`, {signal});
    return await readUsageResponse(response);
  } catch { if (!signal?.aborted) toast(t("load.errorToast")); return null; }
}
async function loadSessionDetail(id) {
  detailController?.abort(); detailController = new AbortController();
  const controller = detailController;
  const data = await loadPageExtras("detail",id,controller.signal);
  if (controller.signal.aborted) return null;
  return data?.sessions.find(s=>s.id===id) || null;
}

function escapeHtml(value) { return String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]); }
function toast(message) { const element = $("#toast"); element.textContent = message; element.classList.add("show"); setTimeout(() => element.classList.remove("show"), 1800); }

function applyTranslations() {
  document.documentElement.lang = state.language;
  document.title = isHostedRuntime() ? "Codex Usage Mesh" : t("app.title");
  if (isHostedRuntime()) {
    $(".brand strong").textContent = "Codex Usage Mesh";
    $(".brand [data-i18n]").dataset.i18n = "brand.taglineHosted";
    $(".site-footer [data-i18n]").dataset.i18n = "license.independentHosted";
  }
  $("#languageSelect").value = state.language;
  $("#timeFormatSelect").value = state.timeFormat;
  initThemePicker();
  $$('[data-i18n]').forEach((element) => { element.textContent = t(element.dataset.i18n); });
  $$('[data-i18n-placeholder]').forEach((element) => { element.placeholder = t(element.dataset.i18nPlaceholder); });
  $$('[data-i18n-aria]').forEach((element) => { element.setAttribute("aria-label", t(element.dataset.i18nAria)); });
  syncPwaInstallUi();
  $("#pricingButton").title = t("action.pricing");
  $("#pricingButton").setAttribute("aria-label", t("action.pricing"));
  $("#modelFilter").setAttribute("aria-label", t("filter.model"));
  $("#nodeFilter").setAttribute("aria-label", t("filter.node"));
  $("#usageFilter").setAttribute("aria-label", t("filter.usage"));
  syncDataModeControls();
  globalThis.CodexUsageThemeSync?.renderStatus(t);
  updateFolderFilterSummary();
  $("#searchInput").setAttribute("aria-label", t("search.aria"));
  $("#projectSearch")?.setAttribute("aria-label", t("search.projects"));
  if (!state.data && state.dataMode === "centralized") $("#freshness").textContent = t("load.loadingCentralized");
  syncPageChrome();
  renderQuota();
}

function initThemePicker() {
  const target = $("#themeOptions");
  const manager = globalThis.CodexUsageThemes;
  if (!target || !manager || target.childElementCount) return;
  target.innerHTML = manager.themes.map(({ id }) => `
    <label class="theme-option">
      <input type="radio" name="dashboard-theme" value="${id}">
      <span class="theme-preview" data-theme="${id}" aria-hidden="true"><i></i><i></i><i></i></span>
      <span data-i18n="theme.${id}">${t(`theme.${id}`)}</span>
    </label>`).join("");
  const sync = () => target.querySelectorAll("input").forEach((input) => {
    input.checked = input.value === manager.getTheme();
  });
  target.addEventListener("change", (event) => {
    if (event.target.matches('input[name="dashboard-theme"]')) manager.setTheme(event.target.value);
  });
  document.addEventListener("dashboardthemechange", sync);
  sync();
}

function syncDataModeControls() {
  const privacy = t(state.dataMode === "centralized" ? "hero.privacyMesh" : "hero.privacy");
  $$(".privacy-copy").forEach((element) => { element.textContent = privacy; });
  $$('[data-data-mode]').forEach((button) => {
    const supported = runtimeCapabilities.sources.includes(button.dataset.dataMode);
    const active = button.dataset.dataMode === state.dataMode;
    button.hidden = !supported;
    button.disabled = !supported;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function setDataMode(mode) {
  dataModeRequest = dataModeRequest.then(() => runSetDataMode(mode));
  return dataModeRequest;
}

async function runSetDataMode(mode) {
  if (!runtimeCapabilities.sources.includes(mode) || mode === state.dataMode) return;
  if (dataRequest) await dataRequest;
  state.dataMode = mode;
  try { localStorage.setItem(DATA_MODE_KEY, mode); } catch { /* The selection remains active for this tab. */ }
  state.data = null;
  state.node = "all";
  state.page = 1;
  syncDataModeControls();
  $("#freshness").textContent = t(mode === "centralized" ? "load.loadingCentralized" : "load.loading");
  await loadData();
}

function syncCustomRangeControls() {
  $("#customStart").value = state.customRange.start;
  $("#customEndNow").checked = state.customRange.end === null;
  $("#customEnd").disabled = state.customRange.end === null;
  $("#customEnd").value = state.customRange.end || "";
  $("#customEnd").min = state.customRange.start;
}

function setCustomPanel(open) {
  $("#customRangePanel").hidden = !open;
  $("#customPeriodButton").setAttribute("aria-expanded", String(open));
}

function commitCustomRange() {
  const start = $("#customStart").value;
  if (!start) return;
  const end = $("#customEndNow").checked ? null : $("#customEnd").value || toDateTimeLocalValue(new Date());
  state.customRange = normalizeCustomRange({ start, end });
  saveCustomRange();
  syncCustomRangeControls();
  if (state.period === "custom") { state.page = 1; render(); }
}

$$('[data-period]').forEach((button) => button.addEventListener("click", () => {
  const period = button.dataset.period;
  const togglePanel = period === "custom" && state.period === "custom" && !state.transientRange && !$("#customRangePanel").hidden;
  state.period = period;
  state.chartZoom = {};
  state.chartZoomBasePeriods = {};
  state.transientRange = null;
  state.page = 1;
  if (period === "custom") syncCustomRangeControls();
  setCustomPanel(period === "custom" && !togglePanel);
  render();
}));
$$('[data-data-mode]').forEach((button) => button.addEventListener("click", () => { void setDataMode(button.dataset.dataMode); }));
$("#customStart").addEventListener("change", commitCustomRange);
$("#customEnd").addEventListener("change", commitCustomRange);
$("#customEndNow").addEventListener("change", () => {
  if (!$("#customEndNow").checked && !$("#customEnd").value) $("#customEnd").value = toDateTimeLocalValue(new Date());
  commitCustomRange();
});
$("#modelFilter").addEventListener("change", (event) => { state.model = event.target.value; state.page = 1; render(); });
$("#nodeFilter").addEventListener("change", (event) => { state.node = event.target.value; state.page = 1; render(); });
$("#folderFilterOptions").addEventListener("change", (event) => {
  const folder = event.target.value;
  if (!event.target.matches('input[type="checkbox"]')) return;
  state.projectFilter = null;
  if (event.target.checked) state.folders.add(folder); else state.folders.delete(folder);
  state.page = 1;
  updateFolderFilterSummary();
  render();
});
$("#usageFilter").addEventListener("change", (event) => { state.usageThreshold = Number(event.target.value); state.page = 1; renderTable(scopedSessions()); });
$("#searchInput").addEventListener("input", (event) => { state.query = event.target.value; state.page = 1; renderTable(scopedSessions()); });
$("#pageSizeSelect").addEventListener("change", (event) => { state.pageSize = Number(event.target.value); state.page = 1; renderTable(scopedSessions()); });
$("#previousPage").addEventListener("click", () => { state.page -= 1; renderTable(scopedSessions()); });
$("#nextPage").addEventListener("click", () => { state.page += 1; renderTable(scopedSessions()); });
$$(".sort-button").forEach((button) => button.addEventListener("click", () => {
  const key = button.dataset.sort;
  if (state.sortKey === key) state.sortDirection = state.sortDirection === "asc" ? "desc" : "asc";
  else { state.sortKey = key; state.sortDirection = ["title", "node", "project", "model"].includes(key) ? "asc" : "desc"; }
  state.page = 1;
  renderTable(scopedSessions());
}));
$("#resetTableFilters").addEventListener("click", () => {
  state.query = "";
  state.model = "all";
  state.node = "all";
  state.folders.clear();
  state.projectFilter = null;
  state.usageThreshold = 0;
  state.sortKey = "lastCall";
  state.sortDirection = "desc";
  state.page = 1;
  $("#searchInput").value = "";
  $("#modelFilter").value = "all";
  $("#nodeFilter").value = "all";
  $("#usageFilter").value = "0";
  $$("#folderFilterOptions input").forEach((input) => { input.checked = false; });
  updateFolderFilterSummary();
  render();
});
$("#languageSelect").addEventListener("change", (event) => {
  state.language = event.target.value;
  localStorage.setItem("codex-usage-language", state.language);
  applyTranslations();
  if (state.data) { populateNodes(); populateModels(); populateFolders(); render(); }
});
$("#refreshButton").addEventListener("click", async () => {
  if (dataRequest) await dataRequest;
  await loadData(true);
});
$("#pricingButton").addEventListener("click", openPricing);
$("#savePricing").addEventListener("click", savePricing);
$("#resetPricing").addEventListener("click", () => {
  state.pricing = mergeApiPricing();
  try { localStorage.setItem("codex-usage-pricing", JSON.stringify(state.pricing)); } catch { /* Tab-local settings remain usable. */ }
  $("#pricingDialog").close(); openPricing(); render();
});
$("#pricingMode").addEventListener("change", () => { $("#pricingRows").hidden = $("#pricingMode").value !== "custom"; });
$("#pricingHistoryModel").addEventListener("change", () => { $("#pricingHistory").innerHTML = pricingHistoryMarkup(t, $("#pricingHistoryModel").value); });
$("#exportPricing").addEventListener("click", async () => {
  const data = state.data?.pageOnly ? await loadPricingReport() : state.data;
  if (!data) return;
  const { range, calls } = pricingSelection(data);
  const report = calls.pricingReport || createPricingReport(calls, state.pricing, { start: range.start?.toISOString() || null, end: range.end?.toISOString() || null });
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = `codex-pricing-${report.catalogVersion}.json`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast(t("dated.exported"));
});
$$('[data-close-drawer]').forEach((element) => element.addEventListener("click", () => { $("#detailDrawer").setAttribute("aria-hidden", "true"); document.body.classList.remove("drawer-open"); detailController?.abort(); }));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") { $("#detailDrawer").setAttribute("aria-hidden", "true"); document.body.classList.remove("drawer-open"); detailController?.abort(); } });
$("#subscriptionForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("#subscriptionAmount");
  const amount = input.value === "" ? null : input.valueAsNumber;
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return;
  state.subscriptionAmounts = normalizeSubscriptionAmounts({...state.subscriptionAmounts, [input.dataset.plan]:amount});
  state.billingDay = normalizeBillingDay($("#subscriptionBillingDay").valueAsNumber);
  let message = "subscription.saved";
  try {
    localStorage.setItem(SUBSCRIPTION_AMOUNTS_KEY, JSON.stringify(state.subscriptionAmounts));
    localStorage.setItem(SUBSCRIPTION_BILLING_KEY, String(state.billingDay));
  }
  catch { message = "subscription.storage"; }
  $("#subscriptionStatus").textContent = t(message);
  render();
});
$$("[data-price-setting]").forEach(input => input.addEventListener("change", () => {
  state.priceVisibility[input.dataset.priceSetting] = input.checked;
  if ((!state.priceVisibility.api && state.sortKey === "cost") ||
      (!state.priceVisibility.subscription && state.sortKey === "subscription")) {
    state.sortKey = "lastCall";
    state.sortDirection = "desc";
    state.page = 1;
  }
  try { localStorage.setItem(PRICE_VISIBILITY_KEY, JSON.stringify(state.priceVisibility)); }
  catch { /* The preference remains active in this tab. */ }
  render();
}));
$("#projectSearch").addEventListener("input", (event) => { state.projectQuery = event.target.value; if (state.data) renderProjectsPage(overviewSessions()); });
$("#settingsPricingButton").addEventListener("click", openPricing);
$("#timeFormatSelect")?.addEventListener("change", (event) => {
  state.timeFormat = normalizeTimeFormat(event.target.value);
  try { localStorage.setItem(TIME_FORMAT_KEY, state.timeFormat); }
  catch { /* The selection remains active for this tab. */ }
  render();
});
for (const input of $$("[data-dashboard-quota-setting]")) {
  input.addEventListener("change", () => {
    dashboardQuotaVisibility[input.dataset.dashboardQuotaSetting] = input.checked;
    try { localStorage.setItem(DASHBOARD_QUOTA_VISIBILITY_KEY, JSON.stringify(dashboardQuotaVisibility)); }
    catch { /* The choices remain active for this tab. */ }
    syncDashboardQuotaVisibilityUi();
    renderQuotaNav();
  });
}
syncDashboardQuotaVisibilityUi();
for (const [selector, key] of [["#miniQuotaFiveHour", "fiveHour"], ["#miniQuotaWeekly", "weekly"]]) {
  $(selector)?.addEventListener("change", (event) => {
    const otherKey = key === "fiveHour" ? "weekly" : "fiveHour";
    if (!event.target.checked && !miniQuotaVisibility[otherKey]) {
      event.target.checked = true;
      syncMiniQuotaVisibilityUi(t("settings.oneQuotaRequired"));
      return;
    }
    miniQuotaVisibility[key] = event.target.checked;
    saveMiniQuotaVisibility();
    syncMiniQuotaVisibilityUi();
  });
}
syncMiniQuotaVisibilityUi();
$("#miniQuotaButton")?.addEventListener("click", () => {
  const query = new URLSearchParams({
    fiveHour: miniQuotaVisibility.fiveHour ? "1" : "0",
    weekly: miniQuotaVisibility.weekly ? "1" : "0",
    source: state.dataMode, language: state.language, theme: globalThis.CodexUsageThemes.getTheme(),
    timeFormat: state.timeFormat,
  });
  const width = miniQuotaVisibility.fiveHour && miniQuotaVisibility.weekly ? 480 : 280;
  if (runtimeCapabilities.desktopHelper) {
    void fetch(`/api/desktop/mini?${query}`, { method: "POST", cache: "no-store", headers: { "X-Codex-Desktop": "1" }, signal: AbortSignal.timeout(5000) })
      .then((response) => { if (!response.ok) throw new Error(); })
      .catch(() => { $("#miniQuotaOptionStatus").textContent = t("load.errorToast"); });
    return;
  }
  const popup = window.open(`./mini.html?${query}`, "codexQuotaMini", `popup=yes,width=${width},height=250,resizable=yes`);
  if (popup) { popup.resizeTo(width, 250); popup.focus(); }
});
$("#quotaPeriodSelect").addEventListener("change", (event) => { state.selectedQuotaReset = event.target.value || null; render(); void loadData(false, true); });
$("#quotaPrevious").addEventListener("click", () => {
  const periods = quotaPeriods();
  const index = periods.findIndex((period) => period.resetsAt === selectedQuota()?.resetsAt);
  if (index >= 0 && index < periods.length - 1) { state.selectedQuotaReset = periods[index + 1].resetsAt; render(); void loadData(false, true); }
});
$("#quotaNext").addEventListener("click", () => {
  const periods = quotaPeriods();
  const index = periods.findIndex((period) => period.resetsAt === selectedQuota()?.resetsAt);
  if (index > 0) { state.selectedQuotaReset = periods[index - 1].resetsAt; render(); void loadData(false, true); }
});

function selectSettingsTab(selected, remember = true) {
  for (const tab of $$(".settings-tabs [role=tab]")) {
    const active = tab === selected;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
  }
  if (remember) {
    try { localStorage.setItem(SETTINGS_TAB_KEY, selected.id); }
    catch { /* The tab remains selected for this visit. */ }
  }
}

function initializeSettingsTabs() {
  const tabs = $$(".settings-tabs [role=tab]");
  if (!tabs.length) return;
  let saved;
  try { saved = localStorage.getItem(SETTINGS_TAB_KEY); }
  catch { /* The first tab is the default. */ }
  selectSettingsTab(tabs.find((tab) => tab.id === saved) || tabs[0], false);

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectSettingsTab(tab));
    tab.addEventListener("keydown", (event) => {
      let next;
      switch (event.key) {
        case "ArrowLeft": next = tabs.at(index - 1); break;
        case "ArrowRight": next = tabs[(index + 1) % tabs.length]; break;
        case "Home": next = tabs[0]; break;
        case "End": next = tabs.at(-1); break;
        default: return;
      }
      event.preventDefault();
      selectSettingsTab(next);
      next.focus();
    });
  });
}

function setActiveNav(section) {
  $$("[data-nav-section]").forEach((item) => {
    item.classList.toggle("active", item.dataset.navSection === section);
  });
}

function syncPageChrome() {
  const page = state.view;
  if (page === "project-groups") renderGroupEditor();
  document.body.dataset.page = page;
  $$(".page").forEach((section) => { section.hidden = section.dataset.page !== page; });
  $$('[data-period]').forEach((button) => button.classList.toggle("active", button.dataset.period === state.period));
  for (const input of $$("[data-price-setting]")) input.checked = state.priceVisibility[input.dataset.priceSetting];
  for (const header of $$("[data-conversation-price]")) header.hidden = !state.priceVisibility[header.dataset.conversationPrice];
  setActiveNav(page);
  const title = $("#pageTitle");
  if (title) title.textContent = t(PAGE_TITLE_KEYS[page]);
}

function showPage(page, { updateHash = true } = {}) {
  if (!PAGES.includes(page)) page = "overview";
  const switchedQuota = (state.view === "quota") !== (page === "quota");
  const switchedPage = state.view !== page;
  detailController?.abort();
  state.view = page;
  if (switchedQuota) {
    if (page === "quota" && state.data) state.data = quotaMetadata(state.data);
    else if (state.data?.quotaOnly) state.data = fullUsageData?.source === state.dataMode ? fullUsageData.data : null;
  }
  try { localStorage.setItem(VIEW_KEY, page); } catch { /* Hash routing remains available. */ }
  if (updateHash) {
    const hash = `#${page}`;
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  if (state.data) render();
  else { syncPageChrome(); renderFreshness(); }
  if (switchedPage || !state.data) { setPageLoading(true); void loadData(false, true); }
}

window.addEventListener("hashchange", () => {
  const page = PAGES.includes(location.hash.replace(/^#/, "")) ? location.hash.replace(/^#/, "") : "overview";
  if (page === state.view) {
    syncPageChrome();
    return;
  }
  showPage(page, { updateHash: false });
});

let quotaResizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(quotaResizeTimer);
  quotaResizeTimer = setTimeout(() => {
    if (state.data && state.view === "quota" && (!state.data.quotaOnly || state.data.quotaDetail?.reset === selectedQuota()?.resetsAt)) {
      renderCostChart(allScopedCalls(sessionsInRange({ range: weeklyRange() })), "#quotaChart", "quota-hourly");
      renderQuotaForecast();
    }
  }, 120);
});

async function loadRuntimeCapabilities() {
  try {
    const response = await fetch("/api/capabilities", { cache: "no-store" });
    if (!response.ok) return;
    const capabilities = await response.json();
    if (capabilities?.apiVersion !== 1
      || !Array.isArray(capabilities.sources)
      || !capabilities.sources.includes(capabilities.defaultSource)) return;
    runtimeCapabilities = capabilities;
  } catch { /* Keep the URL-derived compatibility mode with an older server. */ }

  if (!runtimeCapabilities.sources.includes(state.dataMode) || isHostedRuntime()) {
    state.dataMode = runtimeCapabilities.defaultSource;
  }
  if (isHostedRuntime()) document.documentElement.dataset.hosted = "true";
  else delete document.documentElement.dataset.hosted;
}

async function initializeDashboard() {
  await loadRuntimeCapabilities();
  if (!runtimeCapabilities.desktopHelper) {
    const hint = $("#miniQuotaDesktopHint");
    if (isHostedRuntime()) hint.querySelector("code").textContent += ` -- --url ${location.origin}/`;
    hint.hidden = false;
    $("#miniQuotaButton").setAttribute("aria-describedby", hint.id);
  }
  mountNotifications(state, runtimeCapabilities, t);
  applyTranslations();
  syncCustomRangeControls();
  if (location.hash.replace(/^#/, "") !== state.view) history.replaceState(null, "", `#${state.view}`);
  syncPageChrome();
  if (runtimeCapabilities.runtime === "hosted") maybeOpenAnnualRecap();
  await loadData();
  if (runtimeCapabilities.runtime !== "hosted") maybeOpenAnnualRecap();
}

$$(".cost-chart").forEach(bindChartTooltip);
initializeSettingsTabs();
initializePwa();
void initializeDashboard();

function syncQuotaClock() {
  if (!state.data) return;
  const currentReset = quotaPeriods()[0]?.resetsAt || null;
  const rolledOver = Boolean(state.renderedQuotaReset && currentReset && !sameQuotaReset(currentReset, state.renderedQuotaReset));
  if (rolledOver && sameQuotaReset(state.selectedQuotaReset, state.renderedQuotaReset)) state.selectedQuotaReset = null;
  if (rolledOver && state.period === "weeklyQuota") {
    render();
    return;
  }
  if (rolledOver && state.view === "quota") {
    renderQuotaPage();
    renderFreshness();
    if (state.data.quotaOnly) void loadData(false, true);
    return;
  }
  renderQuotaNav();
}

setInterval(() => {
  if (!document.hidden) syncQuotaClock();
}, 1_000);
setInterval(() => {
  if (!document.hidden) void pollForNewData();
}, POLL_INTERVAL_MS);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (recapAwaitingVisibility) maybeOpenAnnualRecap();
    syncQuotaClock();
    void pollForNewData();
  }
});

let pollRequest = null;

async function pollForNewData() {
  if (pricingRequest) return;
  if (pollRequest) return pollRequest;
  pollRequest = (async () => {
    try {
      if (!state.data || state.view === "quota" || state.dataMode === "centralized") {
        await loadData(false, true);
        return;
      }
      const response = await fetch("/api/health");
      if (!response.ok) return;
      const status = await response.json();
      if (status.generatedAt && status.generatedAt !== state.data.generatedAt) {
        await loadData(false, true);
      }
    } catch { /* Keep displaying the last snapshot during a transient failure. */ }
  })().finally(() => { pollRequest = null; });
  return pollRequest;
}
