import { languages } from "./notification-rules.js";

// One column per supported dashboard locale, in languages order.
const strings = {
  testMessage: "{channel} test at {time}. Your quota alerts will appear here.|Test {channel} de {time}. Tes alertes de quota s’afficheront ici.|Test für {channel} um {time}. Hier erscheinen deine Kontingentwarnungen.|Prueba de {channel} a las {time}. Aquí verás tus alertas de cuota.|Test {channel} delle {time}. Qui vedrai gli avvisi sulla quota.|Teste de {channel} às {time}. Os teus alertas de quota aparecerão aqui.|{time} の{channel}テストです。利用上限の通知はここに表示されます。|Тест канала «{channel}» в {time}. Здесь будут появляться уведомления о квотах.|{time} 的{channel}测试。配额提醒将在这里显示。",
  pushAccepted: "Accepted by push service|Accepté par le service push|Vom Push-Dienst angenommen|Aceptado por el servicio push|Accettato dal servizio push|Aceite pelo serviço push|プッシュサービスが受理|Принято службой push|推送服务已接受",
  pushShown: "Display accepted by browser|Affichage accepté par le navigateur|Anzeige vom Browser akzeptiert|El navegador aceptó mostrarla|Visualizzazione accettata dal browser|Apresentação aceite pelo navegador|ブラウザが表示を受け付けました|Браузер принял запрос на показ|浏览器已接受显示请求",
  pushBlocked: "Received, browser display failed|Reçu, échec d’affichage dans le navigateur|Empfangen, Anzeige im Browser fehlgeschlagen|Recibido, error al mostrar en el navegador|Ricevuto, visualizzazione non riuscita|Recebida, falha ao mostrar no navegador|受信済み、ブラウザで表示できません|Получено, ошибка показа в браузере|已收到，浏览器显示失败",
  pushConnecting: "Connecting…|Connexion…|Verbinden…|Conectando…|Connessione…|A ligar…|接続中…|Подключение…|正在连接…",
  pushPermission: "Allow notifications for this site and your browser in device settings.|Autorise les notifications du site dans le navigateur et celles du navigateur sur ton appareil.|Erlaube Benachrichtigungen für die Website und den Browser auf deinem Gerät.|Permite las notificaciones del sitio y del navegador en el dispositivo.|Consenti le notifiche del sito e del browser sul dispositivo.|Autoriza as notificações do site e do navegador no dispositivo.|サイトと端末のブラウザの通知を許可してください。|Разрешите уведомления сайта и браузера на устройстве.|请允许此网站和设备上的浏览器发送通知。",
  pushWorker: "Background service unavailable. Reload the page and retry.|Service en arrière-plan indisponible. Recharge la page et réessaie.|Hintergrunddienst nicht verfügbar. Seite neu laden und erneut versuchen.|Servicio en segundo plano no disponible. Recarga la página y reintenta.|Servizio in background non disponibile. Ricarica e riprova.|Serviço em segundo plano indisponível. Recarrega e tenta novamente.|バックグラウンドサービスを利用できません。再読み込みしてください。|Фоновая служба недоступна. Обновите страницу и повторите попытку.|后台服务不可用，请刷新页面后重试。",
  pushSubscribe: "Browser could not subscribe. Check your connection and retry.|Le navigateur n’a pas pu créer l’abonnement. Vérifie ta connexion et réessaie.|Browser konnte das Abo nicht erstellen. Verbindung prüfen und erneut versuchen.|El navegador no pudo suscribirse. Revisa la conexión y reintenta.|Iscrizione non riuscita. Verifica la connessione e riprova.|Falha na subscrição. Verifica a ligação e tenta novamente.|ブラウザで登録できません。接続を確認して再試行してください。|Браузер не смог подписаться. Проверьте соединение и повторите попытку.|浏览器订阅失败，请检查连接后重试。",
  pushServer: "Server registration failed. Reload the page and retry.|Enregistrement sur le serveur impossible. Recharge la page et réessaie.|Registrierung beim Server fehlgeschlagen. Seite neu laden und erneut versuchen.|Error al registrar en el servidor. Recarga la página y reintenta.|Registrazione sul server non riuscita. Ricarica e riprova.|Registo no servidor falhou. Recarrega e tenta novamente.|サーバー登録に失敗しました。再読み込みしてください。|Ошибка регистрации на сервере. Обновите страницу и повторите попытку.|服务器注册失败，请刷新页面后重试。",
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
export const eventTitle = event => event.rule === "test" ? "Codex Usage Dashboard" : "Codex Usage";

export function eventText(event, lang, timeZone) {
  if (event.rule === "test") {
    const time = new Intl.DateTimeFormat(lang, { timeZone, timeStyle: "medium" }).format(event.at);
    return tr(lang, "testMessage").replace("{channel}", tr(lang, event.channels[0])).replace("{time}", time);
  }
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
