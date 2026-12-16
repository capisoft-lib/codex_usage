import { languages } from "./notification-rules.js";

// One column per supported dashboard locale, in languages order.
const strings = {
  asOf: "Last reading|Dernier relevé|Letzter Stand|Última lectura|Ultimo rilevamento|Última leitura|最終取得|Последнее обновление|上次读取",
  background: "Web Push · even with the tab closed|Web Push · même onglet fermé|Web Push · auch bei geschlossenem Tab|Web Push · incluso con la pestaña cerrada|Web Push · anche a scheda chiusa|Web Push · mesmo com o separador fechado|Web Push · タブを閉じても通知|Web Push · даже при закрытой вкладке|Web Push · 关闭标签页后仍可接收",
  activate: "Enable Web Push on this device|Activer le Web Push sur cet appareil|Web Push auf diesem Gerät aktivieren|Activar Web Push en este dispositivo|Attiva Web Push su questo dispositivo|Ativar Web Push neste dispositivo|この端末で Web Push を有効化|Включить Web Push на этом устройстве|在此设备上启用 Web Push",
  title: "Notifications|Notifications|Benachrichtigungen|Notificaciones|Notifiche|Notificações|通知|Уведомления|通知",
  alerts: "Alerts|Alertes|Hinweise|Alertas|Avvisi|Alertas|アラート|Оповещения|提醒",
  channels: "Channels|Canaux|Kanäle|Canales|Canali|Canais|配信先|Каналы|渠道",
  prefs: "Preferences|Préférences|Optionen|Preferencias|Preferenze|Preferências|設定|Настройки|偏好",
  history: "History|Historique|Verlauf|Historial|Cronologia|Histórico|履歴|История|历史",
  manage: "Manage notifications|Gérer les notifications|Benachrichtigungen verwalten|Gestionar notificaciones|Gestisci notifiche|Gerir notificações|通知を管理|Настроить уведомления|管理通知",
  enabled: "Enable alerts|Activer les alertes|Hinweise aktivieren|Activar alertas|Attiva avvisi|Ativar alertas|通知を有効化|Включить оповещения|启用提醒",
  five: "5-hour quota|Quota de 5 h|5-Stunden-Kontingent|Cuota de 5 h|Quota di 5 ore|Cota de 5 h|5時間の上限|Лимит на 5 ч|5 小时额度",
  weekly: "Weekly quota|Quota hebdomadaire|Wochenkontingent|Cuota semanal|Quota settimanale|Cota semanal|週間上限|Недельный лимит|每周额度",
  bank: "Banked Resets",
  low: "Low balance|Quota faible|Wenig übrig|Cuota baja|Quota bassa|Cota baixa|残量低下|Мало осталось|额度不足",
  empty: "Quota exhausted|Quota épuisé|Kontingent aufgebraucht|Cuota agotada|Quota esaurita|Cota esgotada|上限に到達|Лимит исчерпан|额度已用尽",
  risk: "Early depletion forecast|Épuisement anticipé estimé|Voraussichtlich vorzeitig erschöpft|Agotamiento anticipado previsto|Esaurimento anticipato previsto|Esgotamento antecipado previsto|早期消費の予測|Риск досрочного исчерпания|预计提前用尽",
  before: "Upcoming renewal|Renouvellement imminent|Baldige Erneuerung|Próxima renovación|Rinnovo imminente|Renovação próxima|まもなく更新|Скорое обновление|即将重置",
  expires: "Upcoming expiry|Expiration imminente|Baldiger Ablauf|Próxima caducidad|Scadenza imminente|Expiração próxima|まもなく失効|Скорое истечение|即将到期",
  renewed: "Quota available again|Quota à nouveau disponible|Kontingent wieder verfügbar|Cuota disponible de nuevo|Quota di nuovo disponibile|Cota disponível novamente|再び利用可能|Лимит восстановлен|额度已恢复",
  started: "New period started|Nouvelle période commencée|Neuer Zeitraum begonnen|Nuevo periodo iniciado|Nuovo periodo iniziato|Novo período iniciado|新しい期間が開始|Начался новый период|新周期已开始",
  obtained: "Reset received|Reset obtenu|Reset erhalten|Reset recibido|Reset ricevuto|Reset recebido|リセットを獲得|Получен сброс|获得重置次数",
  used: "Reset used|Reset utilisé|Reset verwendet|Reset utilizado|Reset utilizzato|Reset utilizado|リセットを使用|Сброс использован|已使用重置",
  expired: "Reset expired|Reset expiré|Reset abgelaufen|Reset caducado|Reset scaduto|Reset expirado|リセットが失効|Срок сброса истёк|重置已过期",
  rescue: "Quota exhausted, reset available|Quota épuisé, reset disponible|Kontingent erschöpft, Reset verfügbar|Cuota agotada, reset disponible|Quota esaurita, reset disponibile|Cota esgotada, reset disponível|上限到達、リセット可能|Лимит исчерпан, доступен сброс|额度用尽，可重置",
  only: "Only if exhausted|Si épuisé uniquement|Nur wenn erschöpft|Solo si se agota|Solo se esaurita|Só se esgotada|使い切った場合のみ|Только при исчерпании|仅用尽时",
  remaining: "Remaining|Restant|Verbleibend|Restante|Residuo|Restante|残り|Остаток|剩余",
  reset: "Renewal|Renouvellement|Erneuerung|Renovación|Rinnovo|Renovação|更新|Обновление|重置",
  expiry: "Expiry|Expiration|Ablauf|Caducidad|Scadenza|Expiração|有効期限|Истечение|到期",
  minutes: "Minutes before|Minutes avant|Minuten vorher|Minutos antes|Minuti prima|Minutos antes|何分前|За сколько минут|提前分钟数",
  browser: "Browser|Navigateur|Browser|Navegador|Browser|Navegador|ブラウザ|Браузер|浏览器",
  desktop: "Desktop",
  push: "Web Push",
  telegram: "Telegram",
  email: "Email|E-mail|E-Mail|Correo|E-mail|E-mail|メール|Почта|电子邮件",
  connect: "Connect|Connecter|Verbinden|Conectar|Connetti|Ligar|接続|Подключить|连接",
  disconnect: "Disconnect|Déconnecter|Trennen|Desconectar|Disconnetti|Desligar|切断|Отключить|断开",
  ready: "Ready|Prêt|Bereit|Listo|Pronto|Pronto|準備完了|Готово|就绪",
  test: "Test|Tester|Testen|Probar|Prova|Testar|テスト|Тест|测试",
  missing: "Unavailable|Indisponible|Nicht verfügbar|No disponible|Non disponibile|Indisponível|利用不可|Недоступно|不可用",
  configure: "Server setup|Configuration serveur|Serverkonfiguration|Configuración del servidor|Configurazione server|Configuração do servidor|サーバー設定|Настройка сервера|服务器配置",
  permission: "Allow notifications|Autoriser les notifications|Benachrichtigungen erlauben|Permitir notificaciones|Consenti notifiche|Permitir notificações|通知を許可|Разрешить уведомления|允许通知",
  sound: "Notification sounds|Sons des notifications|Hinweistöne|Sonidos|Suoni|Sons|通知音|Звуки|通知声音",
  quiet: "Quiet hours|Heures silencieuses|Ruhezeiten|Horas de silencio|Ore silenziose|Horas de silêncio|通知を停止する時間|Тихие часы|静默时段",
  silent: "Silent|Silencieux|Lautlos|Silencio|Silenzioso|Silencioso|サイレント|Без звука|静默",
  noHistory: "No notifications yet|Aucune notification pour le moment|Noch keine Benachrichtigungen|Todavía no hay notificaciones|Nessuna notifica|Ainda sem notificações|通知はまだありません|Уведомлений пока нет|暂无通知",
  sent: "Sent|Envoyé|Gesendet|Enviado|Inviato|Enviado|送信済み|Отправлено|已发送",
  failed: "Failed|Échec|Fehler|Error|Errore|Falha|失敗|Ошибка|失败",
  pending: "Pending|En attente|Ausstehend|Pendiente|In attesa|Pendente|処理中|Ожидание|等待中",
  close: "Close|Fermer|Schließen|Cerrar|Chiudi|Fechar|閉じる|Закрыть|关闭",
  save: "Save|Enregistrer|Speichern|Guardar|Salva|Guardar|保存|Сохранить|保存",
  saved: "Saved|Enregistré|Gespeichert|Guardado|Salvato|Guardado|保存しました|Сохранено|已保存",
  invalid: "Check values and reload if settings changed|Vérifie les valeurs ou recharge si les réglages ont changé|Werte prüfen oder neu laden|Comprueba los valores o recarga|Verifica i valori o ricarica|Verifique os valores ou recarregue|値を確認するか再読み込み|Проверьте значения или обновите страницу|请检查数值或刷新页面",
  list: "Separate values with commas|Sépare les valeurs par des virgules|Werte mit Kommas trennen|Separa con comas|Separa con virgole|Separe com vírgulas|カンマで区切る|Разделяйте запятыми|用英文逗号分隔",
  tab: "Keep this tab open|Garde cet onglet ouvert|Tab geöffnet lassen|Mantén esta pestaña abierta|Tieni aperta questa scheda|Mantenha esta aba aberta|タブを開いたままにする|Оставьте вкладку открытой|保持此标签页打开",
  server: "Shared on this server|Partagé sur ce serveur|Auf diesem Server geteilt|Compartido en este servidor|Condiviso su questo server|Partilhado neste servidor|サーバー内で共有|Общие для сервера|在此服务器上共享",
  inbox: "History only|Historique seul|Nur Verlauf|Solo historial|Solo cronologia|Só histórico|履歴のみ|Только история|仅历史",
};
export const tr = (lang, key) => {
  const values = strings[key]?.split("|");
  return values?.[languages.indexOf(lang)] ?? values?.[0] ?? key;
};
export function ruleTitle(lang, rule) {
  const [group, kind] = rule.split(".");
  return tr(lang, group === "bank" && kind === "before" ? "expires" : kind);
}
export function eventText(event, lang, timeZone) {
  if (event.rule === "test") return "Codex Usage · " + tr(lang, "test");
  const group = event.rule.split(".")[0];
  const parts = [tr(lang, group), ruleTitle(lang, event.rule)];
  if (event.group) parts.push(tr(lang, event.group));
  if (event.count) parts.push("× " + event.count);
  if (event.remaining != null) parts.push(tr(lang, "remaining") + " " +
    new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(event.remaining / 100));
  if (event.minutes) parts.push(new Intl.NumberFormat(lang, { style: "unit", unit: "minute" }).format(event.minutes));
  if (event.end) parts.push(tr(lang, group === "bank" && !event.group ? "expiry" : "reset") + " " +
    new Intl.DateTimeFormat(lang, { timeZone, dateStyle: "short", timeStyle: "short" }).format(event.end));
  if (event.asOf) parts.push(tr(lang, "asOf") + " " +
    new Intl.DateTimeFormat(lang, { timeZone, dateStyle: "short", timeStyle: "short" }).format(event.asOf));
  return parts.join(" · ");
}
