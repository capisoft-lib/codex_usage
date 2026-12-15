// Vendored from web-share-polyfill 0.2.0. Use its module API without patching navigator.
import { canShare, nativeShare, share } from "./web-share-polyfill.js";

const terms = [
  "nav.statistics", "recap.year", "recap.title", "recap.coverage", "recap.empty", "recap.activity",
  "recap.models", "recap.peak", "recap.summary", "recap.activityTitle", "recap.activeDays", "recap.streak",
  "recap.rhythm", "recap.dailyAverage", "recap.daysBetween", "recap.noCalls", "recap.outside", "recap.weekdays",
  "recap.projectTitle", "recap.part", "recap.allProjects", "recap.modelTitle", "recap.allModels", "recap.peakTitle",
  "recap.byMonth", "recap.month", "recap.partial", "recap.yearShare", "recap.shareTitle", "recap.share",
  "recap.download", "recap.full", "recap.cachedShare", "recap.previous", "recap.next", "recap.progress", "recap.restart",
];
const messages = {
  fr: ["Statistiques", "Année", "Mon année avec Codex", "Appels enregistrés du {start} au {end} (UTC)", "Aucun appel enregistré pour cette année.",
    "Activité", "Modèles", "Mois record", "Récap", "Ton année en un chiffre", "Jours actifs", "{n} jours d’affilée pour ta meilleure série.",
    "Voir mon rythme", "Appels par jour actif", "Jours du premier au dernier appel", "Sans appel", "Hors période", "Jours actifs par jour de la semaine",
    "Ton projet de l’année", "Part des appels", "Voir tous les projets", "Ton modèle de prédilection", "Voir tous les modèles", "Ton mois le plus intense",
    "Voir mois par mois", "Mois", "Mois partiel", "{n} des appels enregistrés cette année", "Ton récap à partager", "Partager",
    "Télécharger l’image", "Voir le bilan complet", "Part des tokens d’entrée en cache", "Précédent", "Suivant", "Carte {n} sur {total}", "Revoir"],
  en: ["Statistics", "Year", "My year with Codex", "Calls recorded from {start} to {end} (UTC)", "No calls were recorded for this year.",
    "Activity", "Models", "Peak month", "Recap", "Your year in one number", "Active days", "{n} days in your longest streak.",
    "See my activity", "Calls per active day", "Days from first to last call", "No calls", "Outside range", "Active days by weekday",
    "Your top project", "Share of calls", "See all projects", "Your most-used model", "See all models", "Your busiest month",
    "See month by month", "Month", "Partial month", "{n} of recorded calls this year", "Your recap to share", "Share",
    "Download image", "See full summary", "Share of input tokens read from cache", "Previous", "Next", "Card {n} of {total}", "Start again"],
  de: ["Statistiken", "Jahr", "Mein Jahr mit Codex", "Erfasste Aufrufe vom {start} bis {end} (UTC)", "Für dieses Jahr wurden keine Aufrufe erfasst.",
    "Aktivität", "Modelle", "Rekordmonat", "Rückblick", "Dein Jahr in einer Zahl", "Aktive Tage", "{n} Tage in Folge in deiner längsten Serie.",
    "Meine Aktivität ansehen", "Aufrufe pro aktivem Tag", "Tage vom ersten bis zum letzten Aufruf", "Keine Aufrufe", "Außerhalb des Zeitraums", "Aktive Tage nach Wochentag",
    "Dein meistgenutztes Projekt", "Anteil der Aufrufe", "Alle Projekte anzeigen", "Dein meistgenutztes Modell", "Alle Modelle anzeigen", "Dein aktivster Monat",
    "Monate anzeigen", "Monat", "Unvollständiger Monat", "{n} der erfassten Aufrufe in diesem Jahr", "Dein Rückblick zum Teilen", "Teilen",
    "Bild herunterladen", "Gesamte Übersicht anzeigen", "Anteil der Eingabetokens aus dem Cache", "Zurück", "Weiter", "Karte {n} von {total}", "Erneut ansehen"],
  es: ["Estadísticas", "Año", "Mi año con Codex", "Llamadas registradas del {start} al {end} (UTC)", "No se registraron llamadas este año.",
    "Actividad", "Modelos", "Mes récord", "Resumen", "Tu año en una cifra", "Días activos", "{n} días seguidos en tu mejor racha.",
    "Ver mi actividad", "Llamadas por día activo", "Días entre la primera y la última llamada", "Sin llamadas", "Fuera del periodo", "Días activos por día de la semana",
    "Tu proyecto más usado", "Porcentaje de llamadas", "Ver todos los proyectos", "Tu modelo más usado", "Ver todos los modelos", "Tu mes más activo",
    "Ver mes a mes", "Mes", "Mes parcial", "{n} de las llamadas registradas este año", "Tu resumen para compartir", "Compartir",
    "Descargar imagen", "Ver resumen completo", "Porcentaje de tokens de entrada en caché", "Anterior", "Siguiente", "Tarjeta {n} de {total}", "Volver a ver"],
  it: ["Statistiche", "Anno", "Il mio anno con Codex", "Chiamate registrate dal {start} al {end} (UTC)", "Nessuna chiamata registrata per quest’anno.",
    "Attività", "Modelli", "Mese record", "Riepilogo", "Il tuo anno in un numero", "Giorni attivi", "{n} giorni consecutivi nella tua serie migliore.",
    "Vedi la mia attività", "Chiamate per giorno attivo", "Giorni dalla prima all’ultima chiamata", "Nessuna chiamata", "Fuori periodo", "Giorni attivi per giorno della settimana",
    "Il tuo progetto più usato", "Percentuale di chiamate", "Vedi tutti i progetti", "Il tuo modello più usato", "Vedi tutti i modelli", "Il tuo mese più attivo",
    "Vedi mese per mese", "Mese", "Mese parziale", "{n} delle chiamate registrate quest’anno", "Il tuo riepilogo da condividere", "Condividi",
    "Scarica immagine", "Vedi il riepilogo completo", "Percentuale di token di input in cache", "Indietro", "Avanti", "Scheda {n} di {total}", "Ricomincia"],
  pt: ["Estatísticas", "Ano", "O meu ano com o Codex", "Chamadas registadas de {start} a {end} (UTC)", "Não há chamadas registadas neste ano.",
    "Atividade", "Modelos", "Mês recorde", "Resumo", "O teu ano num número", "Dias ativos", "{n} dias consecutivos na tua melhor série.",
    "Ver a minha atividade", "Chamadas por dia ativo", "Dias entre a primeira e a última chamada", "Sem chamadas", "Fora do período", "Dias ativos por dia da semana",
    "O teu projeto mais utilizado", "Percentagem de chamadas", "Ver todos os projetos", "O teu modelo mais utilizado", "Ver todos os modelos", "O teu mês mais ativo",
    "Ver mês a mês", "Mês", "Mês parcial", "{n} das chamadas registadas neste ano", "O teu resumo para partilhar", "Partilhar",
    "Descarregar imagem", "Ver resumo completo", "Percentagem de tokens de entrada em cache", "Anterior", "Seguinte", "Cartão {n} de {total}", "Rever"],
  ja: ["統計", "年", "Codex と過ごした一年", "{start} から {end} までに記録された呼び出し（UTC）", "この年に記録された呼び出しはありません。",
    "アクティビティ", "モデル", "最多の月", "まとめ", "数字で見る一年", "利用日数", "最長連続利用は {n} 日。",
    "利用状況を見る", "利用日あたりの呼び出し数", "最初から最後の呼び出しまでの日数", "呼び出しなし", "期間外", "曜日別の利用日数",
    "最も利用したプロジェクト", "呼び出しの割合", "全プロジェクトを見る", "最も利用したモデル", "全モデルを見る", "最も利用した月",
    "月別の詳細を見る", "月", "月の一部", "今年の記録済み呼び出しの {n}", "共有用のまとめ", "共有",
    "画像をダウンロード", "詳細を見る", "キャッシュから読み込まれた入力トークンの割合", "前へ", "次へ", "{total} 枚中 {n} 枚目", "最初から見る"],
  ru: ["Статистика", "Год", "Мой год с Codex", "Вызовы с {start} по {end} (UTC)", "За этот год вызовы не зарегистрированы.",
    "Активность", "Модели", "Месяц-рекорд", "Итоги", "Твой год в одном числе", "Активные дни", "{n} дней подряд в самой длинной серии.",
    "Моя активность", "Вызовов на активный день", "Дней с первого до последнего вызова", "Нет вызовов", "Вне периода", "Активные дни по дням недели",
    "Твой главный проект", "Доля вызовов", "Все проекты", "Твоя самая популярная модель", "Все модели", "Твой самый активный месяц",
    "Посмотреть по месяцам", "Месяц", "Неполный месяц", "{n} всех вызовов за этот год", "Твои итоги для публикации", "Поделиться",
    "Скачать изображение", "Все итоги", "Доля входных токенов из кэша", "Назад", "Далее", "Карточка {n} из {total}", "Посмотреть снова"],
  zh: ["统计", "年份", "我的 Codex 年度回顾", "{start} 至 {end} 记录的调用（UTC）", "这一年没有记录到调用。",
    "活动", "模型", "高峰月份", "回顾", "用一个数字回顾这一年", "活跃天数", "最长连续活跃 {n} 天。",
    "查看我的活动", "每个活跃日的调用数", "从首次到末次调用的天数", "没有调用", "不在统计期间", "各星期几的活跃天数",
    "你最常用的项目", "调用占比", "查看所有项目", "你最常用的模型", "查看所有模型", "你最活跃的月份",
    "查看逐月统计", "月份", "部分月份", "占今年已记录调用的 {n}", "分享你的年度回顾", "分享",
    "下载图片", "查看完整统计", "从缓存读取的输入令牌占比", "上一张", "下一张", "第 {n} 张，共 {total} 张", "重新查看"],
};
const shortNav = { fr: "Stats", en: "Stats", de: "Statistik", es: "Estadíst.", it: "Statistiche", pt: "Estatíst.", ja: "統計", ru: "Стат.", zh: "统计" };
const introTerms = [
  "recap.privacyTitle", "recap.privacyCopy", "recap.newYear", "recap.thanks", "recap.open", "recap.replay",
  "recap.loading", "recap.ready", "recap.retry", "recap.introStep",
];
const resetLabels = {
  fr: ["Réinitialiser l’introduction", "L’introduction réapparaîtra à la prochaine ouverture."],
  en: ["Reset the introduction", "The introduction will appear the next time you open the dashboard."],
  de: ["Einführung zurücksetzen", "Die Einführung erscheint beim nächsten Öffnen des Dashboards."],
  es: ["Restablecer la introducción", "La introducción aparecerá cuando vuelvas a abrir el panel."],
  it: ["Ripristina l’introduzione", "L’introduzione apparirà alla prossima apertura della dashboard."],
  pt: ["Repor a introdução", "A introdução aparecerá quando voltares a abrir o painel."],
  ja: ["紹介をリセット", "次にダッシュボードを開くと紹介が表示されます。"],
  ru: ["Сбросить вступление", "Вступление появится при следующем открытии панели."],
  zh: ["重置介绍", "下次打开仪表板时会再次显示介绍。"],
};
const introMessages = {
  fr: ["Vos statistiques restent privées", "Nous avons préparé un récapitulatif de votre utilisation de Codex. Il est accessible dans votre tableau de bord privé.",
    "Bonne année !", "Merci d’utiliser Codex Usage. Votre confiance nous touche et nous sommes heureux de vous accompagner dans votre travail avec Codex.",
    "Voir les statistiques", "Revoir l’introduction", "Préparation des statistiques…", "Statistiques prêtes", "Réessayer", "Étape {n} sur 2"],
  en: ["Your stats stay private", "We prepared a recap of how you used Codex. You can find it in your private dashboard.",
    "Happy New Year!", "Thank you for using Codex Usage. We’re grateful for your trust and glad to be part of how you work with Codex.",
    "See my stats", "Replay the introduction", "Preparing your stats…", "Your stats are ready", "Try again", "Step {n} of 2"],
  de: ["Deine Statistiken bleiben privat", "Wir haben deine Codex-Nutzung zusammengefasst. Den Rückblick findest du in deinem privaten Dashboard.",
    "Frohes neues Jahr!", "Danke, dass du Codex Usage nutzt. Dein Vertrauen bedeutet uns viel und wir freuen uns, dich bei der Arbeit mit Codex zu begleiten.",
    "Statistiken ansehen", "Einführung erneut ansehen", "Statistiken werden vorbereitet…", "Statistiken sind bereit", "Erneut versuchen", "Schritt {n} von 2"],
  es: ["Tus estadísticas son privadas", "Hemos preparado un resumen de tu uso de Codex. Puedes consultarlo en tu panel privado.",
    "¡Feliz Año Nuevo!", "Gracias por usar Codex Usage. Agradecemos tu confianza y nos alegra acompañarte en tu trabajo con Codex.",
    "Ver estadísticas", "Volver a ver la introducción", "Preparando tus estadísticas…", "Estadísticas listas", "Reintentar", "Paso {n} de 2"],
  it: ["Le tue statistiche restano private", "Abbiamo preparato un riepilogo di come usi Codex. Lo trovi nella tua dashboard privata.",
    "Buon anno!", "Grazie per usare Codex Usage. Apprezziamo la tua fiducia e siamo felici di accompagnarti nel lavoro con Codex.",
    "Vedi le statistiche", "Rivedi l’introduzione", "Preparazione delle statistiche…", "Statistiche pronte", "Riprova", "Passaggio {n} di 2"],
  pt: ["As tuas estatísticas continuam privadas", "Preparámos um resumo da tua utilização do Codex. Podes consultá-lo no teu painel privado.",
    "Feliz Ano Novo!", "Obrigado por utilizares o Codex Usage. Agradecemos a tua confiança e é um prazer acompanhar o teu trabalho com o Codex.",
    "Ver estatísticas", "Rever a introdução", "A preparar as tuas estatísticas…", "Estatísticas prontas", "Tentar novamente", "Passo {n} de 2"],
  ja: ["統計情報は非公開です", "Codex の利用状況をまとめました。ご自身の非公開ダッシュボードでご覧いただけます。",
    "明けましておめでとうございます！", "Codex Usage をご利用いただきありがとうございます。ご信頼に感謝し、Codex でのお仕事をお手伝いできることをうれしく思います。",
    "統計を見る", "紹介をもう一度見る", "統計を準備しています…", "統計の準備ができました", "再試行", "ステップ {n}/2"],
  ru: ["Твоя статистика остаётся приватной", "Мы подготовили итоги твоей работы с Codex. Они доступны в твоей приватной панели.",
    "С Новым годом!", "Спасибо, что пользуешься Codex Usage. Мы ценим твоё доверие и рады помогать тебе в работе с Codex.",
    "Посмотреть статистику", "Повторить вступление", "Готовим статистику…", "Статистика готова", "Попробовать снова", "Шаг {n} из 2"],
  zh: ["你的统计数据始终私密", "我们为你准备了 Codex 使用情况回顾。你可以在自己的私人仪表板中查看。",
    "新年快乐！", "感谢你使用 Codex Usage。感谢你的信任，也很高兴能陪伴你使用 Codex 工作。",
    "查看统计", "重看介绍", "正在准备统计数据…", "统计数据已准备好", "重试", "第 {n} 步，共 2 步"],
};
const shareTerms = ["recap.shareNative", "recap.shareCopy", "recap.shareCopied", "recap.shareError"];
const shareMessages = {
  fr: ["Partager le PNG via une application…", "Copier l’image", "Image copiée.", "Impossible de terminer cette action."],
  en: ["Share the PNG via an app…", "Copy image", "Image copied.", "Could not complete this action."],
  de: ["PNG über eine App teilen…", "Bild kopieren", "Bild kopiert.", "Die Aktion konnte nicht abgeschlossen werden."],
  es: ["Compartir el PNG mediante una aplicación…", "Copiar imagen", "Imagen copiada.", "No se pudo completar esta acción."],
  it: ["Condividi il PNG tramite un’app…", "Copia immagine", "Immagine copiata.", "Impossibile completare questa azione."],
  pt: ["Partilhar o PNG através de uma aplicação…", "Copiar imagem", "Imagem copiada.", "Não foi possível concluir esta ação."],
  ja: ["PNG をアプリで共有…", "画像をコピー", "画像をコピーしました。", "この操作を完了できませんでした。"],
  ru: ["Поделиться PNG через приложение…", "Копировать изображение", "Изображение скопировано.", "Не удалось выполнить действие."],
  zh: ["通过应用分享 PNG…", "复制图片", "已复制图片。", "无法完成此操作。"],
};
const socialShareTerms = ["recap.sharePaste", "recap.shareAttach", "recap.shareOpenNetwork"];
const socialShareMessages = {
  fr: ["Image copiée. Colle-la dans ton message ou ta publication.", "Télécharge l’image puis ajoute-la à ton message ou à ta publication.", "Ouvrir {network}"],
  en: ["Image copied. Paste it into your message or post.", "Download the image, then attach it to your message or post.", "Open {network}"],
  de: ["Bild kopiert. Füge es in deine Nachricht oder deinen Beitrag ein.", "Lade das Bild herunter und hänge es an deine Nachricht oder deinen Beitrag an.", "{network} öffnen"],
  es: ["Imagen copiada. Pégala en tu mensaje o publicación.", "Descarga la imagen y adjúntala a tu mensaje o publicación.", "Abrir {network}"],
  it: ["Immagine copiata. Incollala nel messaggio o nel post.", "Scarica l’immagine e allegala al messaggio o al post.", "Apri {network}"],
  pt: ["Imagem copiada. Cola-a na tua mensagem ou publicação.", "Descarrega a imagem e anexa-a à tua mensagem ou publicação.", "Abrir {network}"],
  ja: ["画像をコピーしました。メッセージや投稿に貼り付けてください。", "画像をダウンロードし、メッセージや投稿に添付してください。", "{network}を開く"],
  ru: ["Изображение скопировано. Вставьте его в сообщение или публикацию.", "Скачайте изображение и прикрепите его к сообщению или публикации.", "Открыть {network}"],
  zh: ["已复制图片。请粘贴到消息或帖子中。", "请下载图片，再添加到消息或帖子中。", "打开 {network}"],
};
const nativeShareFeedback = {
  fr: ["Choisis une application dans le menu de partage du système.", "Le partage système n’a pas abouti. Télécharge l’image pour l’ajouter depuis ton application."],
  en: ["Choose an app in your device’s share menu.", "System sharing did not complete. Download the image to attach it in your app."],
  de: ["Wähle eine App im Teilen-Menü deines Geräts.", "Das Teilen wurde nicht abgeschlossen. Lade das Bild herunter und füge es in deiner App hinzu."],
  es: ["Elige una aplicación en el menú de compartir del dispositivo.", "No se completó el envío. Descarga la imagen para adjuntarla desde la aplicación."],
  it: ["Scegli un’app nel menu di condivisione del dispositivo.", "La condivisione non è riuscita. Scarica l’immagine per allegarla dall’app."],
  pt: ["Escolhe uma aplicação no menu de partilha do dispositivo.", "A partilha não foi concluída. Descarrega a imagem para a anexar na aplicação."],
  ja: ["端末の共有メニューでアプリを選んでください。", "共有が完了しませんでした。画像をダウンロードしてアプリから添付してください。"],
  ru: ["Выберите приложение в системном меню «Поделиться».", "Системная отправка не завершилась. Скачайте изображение и прикрепите его в приложении."],
  zh: ["请在设备的分享菜单中选择应用。", "系统分享未完成。请下载图片，再从应用中添加。"],
};
const shareOptionsLabels = {
  fr: "Options de partage", en: "Sharing options", de: "Freigabeoptionen",
  es: "Opciones para compartir", it: "Opzioni di condivisione", pt: "Opções de partilha",
  ja: "共有オプション", ru: "Варианты отправки", zh: "分享选项",
};
export const RECAP_I18N = Object.fromEntries(Object.entries(messages).map(([language, labels]) => [
  language, {
    ...Object.fromEntries(terms.map((key, i) => [key, labels[i]])),
    ...Object.fromEntries(introTerms.map((key, i) => [key, introMessages[language][i]])),
    ...Object.fromEntries(shareTerms.map((key, i) => [key, shareMessages[language][i]])),
    ...Object.fromEntries(socialShareTerms.map((key, i) => [key, socialShareMessages[language][i]])),
    "recap.shareWaiting": nativeShareFeedback[language][0],
    "recap.shareIncomplete": nativeShareFeedback[language][1],
    "recap.shareOptions": shareOptionsLabels[language],
    "recap.reset": resetLabels[language][0],
    "recap.resetDone": resetLabels[language][1],
    "nav.statisticsShort": shortNav[language],
  },
]));

const DAY = 86_400_000;
const date = day => new Date(day + "T00:00:00Z");
const themes = ["activity", "project", "model", "month", "share"];
const spinner = () => '<span class="page-loader-spinner" aria-hidden="true"></span>';

const sharePalettes = [
  ["#202c20", "#d5ffa0"], ["#302017", "#ffbd91"], ["#272138", "#d6c2ff"],
  ["#2b2717", "#ffe497"], ["#1d2821", "#d9f6ac"],
];

function createShareImage({ title, lines, year, period }, chapter) {
  const canvas = document.createElement("canvas");
  canvas.width = 940;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  const [ink, paper] = sharePalettes[chapter];
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 940, 720);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(38, 38, 864, 644, 24);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = "700 23px system-ui";
  ctx.fillText("CODEX USAGE", 85, 110);
  ctx.textAlign = "right";
  ctx.fillText(year, 855, 110);
  ctx.textAlign = "left";
  ctx.font = "800 54px system-ui";
  ctx.fillText(title, 85, 195, 770);
  lines.forEach(([label, value], index) => {
    const y = 290 + index * 90;
    ctx.strokeStyle = `${ink}40`;
    ctx.beginPath();
    ctx.moveTo(85, y + 20);
    ctx.lineTo(855, y + 20);
    ctx.stroke();
    ctx.font = "600 29px system-ui";
    ctx.fillText(label, 85, y, 550);
    ctx.font = "800 43px system-ui";
    ctx.textAlign = "right";
    ctx.fillText(value, 855, y, 220);
    ctx.textAlign = "left";
  });
  ctx.font = "600 24px system-ui";
  ctx.fillText(period, 85, 625, 770);
  const encoded = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(encoded.split(",")[1]), character => character.charCodeAt(0));
  return new File([bytes], `codex-${year}-${themes[chapter]}.png`, { type: "image/png" });
}

function downloadShareImage(image) {
  const url = URL.createObjectURL(image);
  const link = document.createElement("a");
  link.href = url;
  link.download = image.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function copyShareImage(image) {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
}

function openSocialDestination(href) {
  const popup = window.open("about:blank", "_blank");
  if (!popup) return false;
  popup.opener = null;
  popup.location.replace(href);
  return true;
}

function canShareRecapImage(data) {
  return Boolean(data && nativeShare && canShare(data));
}

async function shareRecapImage(data, openOptions) {
  if (canShareRecapImage(data)) {
    try {
      await share(data);
      return;
    } catch {
      openOptions(data, "recap.shareIncomplete");
      return;
    }
  }
  openOptions(data);
}

function createShareDialog(dialog, t) {
  const native = dialog.querySelector('[data-share-action="native"]');
  const copy = dialog.querySelector('[data-share-action="copy"]');
  const download = dialog.querySelector('[data-share-action="download"]');
  const feedback = dialog.querySelector('[role="status"]');
  const continueLink = dialog.querySelector('[data-share-continue]');
  const socials = dialog.querySelectorAll('button[data-share-social]');
  const destinations = {
    whatsapp: () => `https://wa.me/?text=${encodeURIComponent(t("recap.title"))}`,
    linkedin: () => "https://www.linkedin.com/feed/?shareActive=true",
    x: () => "https://x.com/intent/tweet",
    discord: () => "https://discord.com/channels/@me",
    facebook: () => "https://www.facebook.com/",
    instagram: () => "https://www.instagram.com/",
  };
  let current;

  dialog.addEventListener("close", () => { if (!dialog.open) current = null; });
  dialog.addEventListener("click", async event => {
    const button = event.target.closest("button[data-share-action], button[data-share-social]");
    if (!button || !current?.image) return;
    const { shareAction: action, shareSocial: social } = button.dataset;
    const session = current;
    const operation = action || social;
    if (session.pending.has(operation)) return;
    session.pending.add(operation);
    session.latest = operation;
    const stillOpen = () => current === session && dialog.open;
    const report = key => {
      if (stillOpen() && session.latest === operation) feedback.textContent = key ? t(key) : "";
    };

    try {
      if (action === "download") {
        downloadShareImage(session.image);
        if (continueLink.hidden) dialog.close();
        return;
      }
      if (action === "native") {
        // Some apps pick text and discard the image when the payload mixes types.
        report("recap.shareWaiting");
        await share(session.shareData);
        report("");
        return;
      }
      report("");
      if (social) {
        const href = destinations[social]();
        continueLink.href = href;
        continueLink.textContent = t("recap.shareOpenNetwork", { network: button.textContent.trim() });
        continueLink.hidden = false;
        let copied = false;
        if (session.canCopy) {
          try {
            await copyShareImage(session.image);
            copied = true;
          } catch { /* The PNG download remains available. */ }
        }
        if (!stillOpen()) return;
        report(copied ? "recap.sharePaste" : "recap.shareAttach");
        if (session.latest === operation && copied && openSocialDestination(href)) continueLink.hidden = true;
        return;
      }
      await copyShareImage(session.image);
      report("recap.shareCopied");
    } catch {
      report(action === "native" ? "recap.shareIncomplete" : "recap.shareError");
    } finally {
      session.pending.delete(operation);
    }
  });

  return (shareData, notice) => {
    if (dialog.open) return;
    const image = shareData?.files[0];
    const canCopy = Boolean(image && typeof ClipboardItem === "function" && navigator.clipboard?.write);
    current = { image, shareData, canCopy, pending: new Set() };
    native.hidden = !canShareRecapImage(shareData);
    copy.disabled = !canCopy;
    download.disabled = !image;
    for (const button of socials) button.disabled = !image;
    continueLink.hidden = true;
    feedback.textContent = notice ? t(notice) : image ? "" : t("recap.shareError");
    dialog.showModal();
  };
}

let openShareDialog;

export function createAnnualRecapView(root, { t, escapeHtml: e, onYearChange, onReplay = null, onReset = null, controls = null }) {
  const preferSystemShare = Boolean(navigator.userAgentData?.mobile || matchMedia("(hover: none) and (pointer: coarse)").matches);
  let sharing = false;
  let input;
  let chapter = 0;
  let shown;
  const expanded = new Set();
  let shareCard;
  const storyLabels = ["recap.activity", "nav.projects", "recap.models", "recap.peak", "recap.summary"];
  const part = (value, total) => total ? value / total : 0;
  const detailId = `${root.id}Detail`;
  let layoutWidth = 0;
  const resize = new ResizeObserver(([entry]) => {
    const width = entry.target.clientWidth;
    if (layoutWidth !== width) fitProjectTitle(entry.target);
  });

  function fitProjectTitle(title = root.querySelector(".recap-project .recap-headline")) {
    if (!title?.clientWidth) return;
    title.style.removeProperty("font-size");
    const available = title.clientWidth;
    layoutWidth = available;
    const measure = document.createElement("span");
    measure.className = "recap-title-measure";
    measure.setAttribute("aria-hidden", "true");
    measure.textContent = title.textContent;
    title.append(measure);
    const textWidth = measure.getBoundingClientRect().width;
    measure.remove();
    if (textWidth <= available) return;
    const preferred = parseFloat(getComputedStyle(title).fontSize);
    const minimum = Math.min(preferred, 1.25 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    // Keep a readable size for unusually long names, with breaks at word and case boundaries.
    title.style.fontSize = `${Math.max(minimum, Math.floor(preferred * (available - 1) / textWidth))}px`;
  }

  root.addEventListener("change", event => {
    if (event.target.matches("[data-recap-year]")) onYearChange(Number(event.target.value));
  });
  function handleClick(event) {
    const button = event.target.closest("button[data-recap-action]");
    if (!button) return;
    const { recapAction: action, index } = button.dataset;
    if (action === "chapter") chapter = Number(index);
    if (action === "replay") {
      onReplay?.(input.year, button);
      return;
    }
    if (action === "reset") {
      onReset?.(input.year, button);
      return;
    }
    if (action === "detail") {
      const panel = root.querySelector(`#${detailId}`);
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
      if (panel.hidden) expanded.delete(chapter);
      else expanded.add(chapter);
      fitProjectTitle();
      return;
    }
    if (action === "close-detail") {
      root.querySelector('[data-recap-action="detail"]').click();
      root.querySelector('[data-recap-action="detail"]').focus();
      return;
    }
    if (action === "share" || action === "share-options") {
      const direct = action === "share" && preferSystemShare;
      if (direct && sharing) return;
      openShareDialog ??= createShareDialog(document.querySelector("#annualRecapShareDialog"), t);
      let data;
      try {
        data = { files: [createShareImage(shareCard, chapter)] };
      } catch { /* The options menu can display the export error. */ }
      if (!direct) {
        openShareDialog(data);
        return;
      }
      sharing = true;
      shareRecapImage(data, openShareDialog).finally(() => { sharing = false; });
      return;
    }
    render();
    root.querySelector(`[data-recap-action="chapter"][data-index="${chapter}"]:not(.recap-step-button)`)?.focus();
  }
  root.addEventListener("click", handleClick);
  controls?.addEventListener("click", handleClick);

  function coveredPeriod(recap, locale) {
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
    return t("recap.coverage", { start: format.format(date(recap.firstDay)), end: format.format(date(recap.lastDay)) });
  }

  function shareLines(recap, number) {
    return [
      [t("recap.activeDays"), number.format(recap.days.length)],
      [t("table.title"), number.format(recap.conversations)],
      [t("nav.projects"), number.format(recap.projects.length)],
    ];
  }

  function heading(label, value, explanation = "", context = "") {
    return `<div><h3 class="recap-label">${e(t(label))}</h3><p class="recap-headline">${value}</p>
      ${explanation ? `<p class="recap-explanation">${explanation}</p>` : ""}${context ? `<p class="recap-context">${context}</p>` : ""}</div>`;
  }

  function table(labels, rows) {
    return `<table class="recap-table"><thead><tr>${labels.map(label => `<th scope="col">${e(t(label))}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([title, detail, ...cells]) => `<tr><th scope="row">${e(title)}${detail ? `<small>${e(detail)}</small>` : ""}</th>${cells.map(value => `<td>${e(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function metrics(entries) {
    return `<dl class="recap-metrics">${entries.map(([key, value]) => `<div><dt>${e(t(key))}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>`;
  }

  function story(recap, locale) {
    const number = new Intl.NumberFormat(locale);
    const percent = new Intl.NumberFormat(locale, { style: "percent" });
    const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
    const monthName = (month, style = "long") => new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" })
      .format(Date.UTC(recap.year, month, 1));
    const callShare = count => percent.format(part(count, recap.calls));
    const knownModel = model => model || t("detail.unknown");
    const breakProjectName = name => name.split(/(?<=[a-z])(?=[A-Z])/).map(e).join("<wbr>");
    const project = recap.projects[0];
    const model = recap.models[0];
    const peak = recap.months.reduce((best, month) => month.calls > best.calls ? month : best);
    if (chapter === 0) {
      const active = new Set(recap.days.map(day => day.date));
      const calendar = recap.months.map(({ month }) => {
        const start = Date.UTC(recap.year, month, 1), end = Date.UTC(recap.year, month + 1, 1);
        const offset = (new Date(start).getUTCDay() + 6) % 7;
        const cells = Array(offset).fill("<i></i>");
        for (let timestamp = start; timestamp < end; timestamp += DAY) {
          const value = new Date(timestamp).toISOString().slice(0, 10);
          const state = active.has(value) ? "active" : value < recap.firstDay || value > recap.lastDay ? "outside" : "idle";
          cells.push(`<i class="recap-day is-${state}"></i>`);
        }
        return `<div><span>${e(monthName(month, "short"))}</span><div class="recap-days">${cells.join("")}</div></div>`;
      }).join("");
      const average = number.format(Math.round(recap.calls / recap.days.length));
      const span = (date(recap.lastDay) - date(recap.firstDay)) / DAY + 1;
      const weekdays = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
      const weekdayRows = recap.weekdayDays.map((count, index) => [weekdays.format(Date.UTC(2026, 0, 5 + index)), "", number.format(count)]);
      return {
        share: { title: t("recap.activityTitle"), lines: [
          [t("recap.activeDays"), number.format(recap.days.length)],
          [t("table.calls"), number.format(recap.calls)],
          [t("recap.dailyAverage"), average],
        ] },
        lead: heading("recap.activityTitle", `<strong class="recap-giant">${number.format(recap.days.length)}</strong> ${e(t("recap.activeDays"))}`,
          e(t("recap.streak", { n: number.format(recap.longestStreak) }))),
        graphic: `<div class="recap-calendar" aria-hidden="true">${calendar}</div><div class="recap-key" aria-hidden="true">
          <span>${e(t("recap.activeDays"))}</span><span>${e(t("recap.noCalls"))}</span><span>${e(t("recap.outside"))}</span></div>`,
        detailLabel: "recap.rhythm",
        detail: metrics([["recap.daysBetween", number.format(span)], ["recap.noCalls", number.format(span - recap.days.length)], ["recap.dailyAverage", average]])
          + table(["recap.weekdays", "recap.activeDays"], weekdayRows),
      };
    }
    if (chapter === 1) {
      const rank = recap.projects.slice(0, 3).map(entry => `<li>
        <div><strong>${e(entry.name)}</strong><span>${e(callShare(entry.calls))}</span></div>
        <div class="recap-track" aria-hidden="true"><i data-recap-width="${part(entry.calls, recap.calls) * 100}"></i></div>
      </li>`).join("");
      return {
        share: { title: t("recap.projectTitle"), lines: [
          [t("recap.part"), callShare(project.calls)],
          [t("table.calls"), number.format(project.calls)],
          [t("table.title"), number.format(project.conversations)],
        ] },
        lead: heading("recap.projectTitle", breakProjectName(project.name),
          `<strong>${e(callShare(project.calls))}</strong> ${e(t("recap.part"))}`, e(t("kpi.conversations", { n: number.format(project.conversations) }))),
        graphic: `<ol class="recap-rank">${rank}</ol>`,
        detailLabel: "recap.allProjects",
        detailCount: number.format(recap.projects.length),
        detailTitle: "nav.projects",
        detail: table(["table.project", "table.calls", "recap.part"], recap.projects.map(entry =>
          [entry.name, t("kpi.conversations", { n: number.format(entry.conversations) }), number.format(entry.calls), callShare(entry.calls)])),
      };
    }
    if (chapter === 2) {
      const colored = Math.round(part(model.calls, recap.calls) * 100);
      return {
        share: { title: knownModel(model.name), lines: [
          [t("recap.part"), callShare(model.calls)],
          [t("table.calls"), number.format(model.calls)],
        ] },
        lead: heading("recap.modelTitle", e(knownModel(model.name)),
          `<strong>${e(callShare(model.calls))}</strong> ${e(t("recap.part"))}`, e(t("calls.count", { n: number.format(model.calls) }))),
        graphic: `<div class="recap-waffle" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<i${i < colored ? ' class="is-active"' : ""}></i>`).join("")}</div>`,
        detailLabel: "recap.allModels",
        detailTitle: "recap.models",
        detail: table(["table.model", "table.calls", "recap.part"], recap.models.map(entry =>
          [knownModel(entry.name), "", number.format(entry.calls), callShare(entry.calls)])),
      };
    }
    if (chapter === 3) {
      return {
        share: { title: monthName(peak.month), lines: [
          [t("table.calls"), number.format(peak.calls)],
          [t("recap.part"), callShare(peak.calls)],
          [t("recap.activeDays"), number.format(peak.activeDays)],
        ] },
        lead: heading("recap.peakTitle", e(monthName(peak.month)),
          `<strong>${number.format(peak.calls)}</strong> ${e(t("table.calls"))}`, e(t("recap.yearShare", { n: callShare(peak.calls) }))),
        graphic: `<div class="recap-bars" aria-hidden="true">${recap.months.map(entry => `<div${entry === peak ? ' class="is-peak"' : ""}>
          <div><i data-recap-height="${part(entry.calls, peak.calls) * 100}"></i></div><span>${e(monthName(entry.month, "narrow"))}</span></div>`).join("")}</div>`,
        detailLabel: "recap.byMonth",
        detail: table(["recap.month", "table.calls", "recap.activeDays"], recap.months.map(entry => [
          monthName(entry.month), entry.status === "outside" ? t("recap.outside") : entry.status === "partial" ? t("recap.partial") : "",
          entry.status === "outside" ? "—" : number.format(entry.calls), entry.status === "outside" ? "—" : number.format(entry.activeDays),
        ])),
      };
    }
    return {
      share: { title: t("recap.title"), lines: shareLines(recap, number) },
      lead: heading("recap.shareTitle", recap.year),
      graphic: `<figure class="recap-share-art"><div class="recap-share-brand">CODEX USAGE <span>${recap.year}</span></div>
        <p>${e(t("recap.title"))}</p><dl>${shareLines(recap, number).map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>
        <small>${e(coveredPeriod(recap, locale))}</small></figure>`,
      detailLabel: "recap.full",
      detail: metrics([
        ["table.calls", number.format(recap.calls)], ["kpi.tokens", compact.format(recap.usage.totalTokens)],
        ["recap.cachedShare", recap.usage.inputTokens ? percent.format(part(recap.usage.cachedInputTokens, recap.usage.inputTokens)) : "—"],
        ["pricing.input", compact.format(recap.usage.inputTokens)], ["token.output", compact.format(recap.usage.outputTokens)],
        ["token.cache", compact.format(recap.usage.cachedInputTokens)],
      ]),
    };
  }

  function render() {
    resize.disconnect();
    const { recap, year, minYear, maxYear, locale, loading, error, showPicker = true } = input;
    const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => maxYear - i);
    const period = recap?.calls ? coveredPeriod(recap, locale) : "";
    const picker = showPicker ? `<label>${e(t("recap.year"))}<select data-recap-year>${years.map(item => `<option${item === year ? " selected" : ""}>${item}</option>`).join("")}</select></label>` : "";
    const replay = onReplay ? `<button class="recap-button" type="button" data-recap-action="replay">${e(t("recap.replay"))}</button>` : "";
    const reset = onReset ? `<button class="recap-button" type="button" data-recap-action="reset">${e(t("recap.reset"))}</button>` : "";
    let content = `<div class="recap-header"><div><h2>${e(t("recap.title"))}</h2>${period ? `<p>${e(period)}</p>` : ""}</div>
      <div class="recap-header-actions">${picker}${replay}${reset}</div></div>`;
    if (loading || error || !recap?.calls) {
      if (controls) controls.hidden = true;
      content += `<p class="recap-status panel" role="${error ? "alert" : "status"}">${loading ? spinner() : ""}${e(error || t(loading ? "recap.loading" : "recap.empty"))}</p>`;
      root.innerHTML = content;
      return;
    }
    const { lead, graphic, detailLabel, detailTitle = detailLabel, detailCount, detail, share } = story(recap, locale);
    shareCard = { ...share, year, period };
    const count = detailCount ? ` <span class="recap-count">${e(detailCount)}</span>` : "";
    const detailOpen = expanded.has(chapter);
    const step = (index, label) => `<button type="button" class="recap-button recap-step-button" data-recap-action="chapter" data-index="${index}">${e(t(label))}</button>`;
    content += `<nav class="recap-progress" aria-label="${e(t("recap.title"))}">${storyLabels.map((label, index) =>
      `<button type="button" data-recap-action="chapter" data-index="${index}"${index === chapter ? ' aria-current="step"' : ""}>${e(t(label))}</button>`).join("")}</nav>
      <article class="recap-story recap-${themes[chapter]}">${lead}
        <div class="recap-graphic">${graphic}<div class="recap-card-actions">
          <button class="recap-button recap-details-button${count ? " has-count" : ""}" type="button" data-recap-action="detail"
            aria-controls="${detailId}" aria-expanded="${detailOpen}">${e(t(detailLabel))}${count}</button>
          <div class="recap-share-buttons">
            <button class="recap-button" type="button" data-recap-action="share" aria-haspopup="dialog">${e(t("recap.share"))}</button>
            ${preferSystemShare ? `<button class="recap-button recap-share-options" type="button" data-recap-action="share-options" aria-haspopup="dialog" aria-label="${e(t("recap.shareOptions"))}">…</button>` : ""}
          </div>
        </div></div>
        <section class="recap-detail" id="${detailId}"${detailOpen ? "" : " hidden"}><h4>${e(t(detailTitle))}</h4>${detail}
          <button class="recap-button" type="button" data-recap-action="close-detail">${e(t("action.close"))}</button></section>
      </article>`;
    const navigation = `${chapter ? step(chapter - 1, "recap.previous") : "<span></span>"}
      <span>${e(t("recap.progress", { n: chapter + 1, total: storyLabels.length }))}</span>
      ${chapter < storyLabels.length - 1 ? step(chapter + 1, "recap.next") : step(0, "recap.restart")}`;
    if (controls) {
      controls.innerHTML = navigation;
      controls.hidden = false;
    } else content += `<div class="recap-controls">${navigation}</div>`;
    root.innerHTML = content;
    const projectTitle = root.querySelector(".recap-project .recap-headline");
    if (projectTitle) {
      fitProjectTitle(projectTitle);
      resize.observe(projectTitle);
    }
    for (const mark of root.querySelectorAll("[data-recap-width]")) mark.style.width = `${mark.dataset.recapWidth}%`;
    for (const mark of root.querySelectorAll("[data-recap-height]")) mark.style.height = `${mark.dataset.recapHeight}%`;
  }

  return {
    update(next) {
      const focus = document.activeElement;
      const action = root.contains(focus) ? focus?.dataset.recapAction : null;
      const focusYear = root.contains(focus) && focus?.matches("[data-recap-year]");
      const index = focus?.dataset.index;
      const identity = `${next.source}:${next.year}:${next.presentation ?? ""}`;
      if (shown !== identity) {
        chapter = 0;
        expanded.clear();
        shown = identity;
      }
      input = next;
      render();
      if (focusYear) root.querySelector("[data-recap-year]")?.focus();
      if (action) {
        const replacement = [...root.querySelectorAll("[data-recap-action]")].find(button =>
          button.dataset.recapAction === action && button.dataset.index === index && button.className === focus.className);
        replacement?.focus();
      }
    },
  };
}

export function createAnnualRecapDialog(dialog, { t, escapeHtml: e, prepare, onPresented }) {
  const body = dialog.querySelector(".recap-dialog-body");
  const title = dialog.querySelector(".recap-dialog-label");
  const intro = dialog.querySelector(".recap-intro");
  const introText = dialog.querySelector(".recap-intro-text");
  const stats = dialog.querySelector("#annualRecapDialogStats");
  const controls = dialog.querySelector(".recap-controls");
  const introActions = dialog.querySelector(".recap-intro-actions");
  const status = dialog.querySelector(".recap-dialog-status");
  const primary = dialog.querySelector(".recap-dialog-primary");
  const retry = dialog.querySelector(".recap-dialog-retry");
  let view;
  let current;
  let presentation = 0;

  dialog.querySelector("[data-recap-dismiss]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    // The browser can deliver an older close event after a new opening.
    if (dialog.open) return;
    current?.controller.abort();
    current = null;
  });
  primary.addEventListener("click", () => {
    if (!current || current.step >= 2) return;
    current.step++;
    body.scrollTop = 0;
    render();
    if (current.step === 2) title.focus({ preventScroll: true });
  });
  retry.addEventListener("click", () => { if (current?.error) void fetchRecap(current); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) presented(); });

  function presented() {
    if (!dialog.open || document.hidden || !current || current.presented) return;
    current.presented = true;
    onPresented(current);
  }

  async function fetchRecap(session) {
    session.loading = true;
    session.error = null;
    render();
    try {
      const data = await prepare(session, session.controller.signal);
      if (!session.controller.signal.aborted) session.recap = data;
    } catch (error) {
      if (!session.controller.signal.aborted) session.error = t("load.error", { error: error.message });
    } finally {
      session.loading = false;
      if (current === session && dialog.open) render();
    }
  }

  function render() {
    const { step, year, source, locale, recap, error, loading } = current;
    const displayingStats = step === 2;
    intro.hidden = displayingStats;
    introActions.hidden = displayingStats;
    stats.hidden = !displayingStats;
    retry.hidden = !displayingStats || !error;
    if (displayingStats) {
      view ??= createAnnualRecapView(stats, { t, escapeHtml: e, controls });
      view.update({ recap, error, loading, year, source, locale, minYear: year, maxYear: year, showPicker: false, presentation });
    } else {
      controls.hidden = true;
      const privacy = step === 0;
      const title = privacy ? "recap.privacyCopy" : "recap.newYear";
      const copy = privacy ? `(${t("recap.privacyTitle")})` : t("recap.thanks");
      intro.classList.toggle("is-privacy", privacy);
      introText.innerHTML = `<p class="recap-intro-step">${e(t("recap.introStep", { n: step + 1 }))}</p>
        <h3>${e(t(title))}</h3><p class="${privacy ? "recap-intro-note" : "recap-intro-copy"}">${e(copy)}</p>`;
    }
    status.innerHTML = displayingStats ? "" : loading
      ? `${spinner()}<span>${e(t("recap.loading"))}</span>`
      : e(t(error ? "load.errorToast" : recap?.calls ? "recap.ready" : "recap.empty"));
    primary.textContent = t(step === 0 ? "recap.next" : "recap.open");
  }

  return {
    isOpen: () => dialog.open,
    open({ source, year, locale }) {
      if (dialog.open) return;
      current?.controller.abort();
      presentation++;
      current = { source, year, locale, step: 0, loading: true, controller: new AbortController() };
      body.scrollTop = 0;
      dialog.showModal();
      void fetchRecap(current);
      primary.focus();
      requestAnimationFrame(() => requestAnimationFrame(presented));
    },
  };
}
