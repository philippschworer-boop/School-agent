// The app's own words in English and French. The school items themselves are
// translated after each run (src/translate.ts).

export type Lang = "en" | "fr";

const en = {
  schoolOf: (child: string) => `${child}'s school`,
  updatedDaily: "Updated by itself at 6 PM on school days",
  logout: "Log out",
  welcomeTitle: "Welcome 👋",
  welcomeText:
    "This page shows what's happening at school tomorrow and what to pack, read from the class emails. Add it to your home screen and turn on reminders below to get it on your phone.",
  nothingYet: "Nothing here yet. The first update comes in this evening at 6 PM.",
  tomorrow: "Tomorrow",
  normalDay: "A normal school day. Nothing special planned.",
  packPrepare: "Pack and prepare",
  needsAnswer: "Needs your answer",
  actOn: "Things to act on",
  allDone: "all done",
  comingUp: "Coming up",
  toDo: "To do: ",
  news: "News from school today",
  open: "Open ↗",
  readEmails: (n: number, when: string) => `Read ${n} new email${n === 1 ? "" : "s"} on ${when}`,
  earlierDay: "Earlier days and log out",
  updateOrEarlier: "Update now or see an earlier day",
  inviteTitle: "Invite the class",
  inviteText: "Share this link in the class parents' group. Parents type their child's first name and they're in. Two parents typing the same name share one family.",
  families: (n: number) => `${n} famil${n === 1 ? "y" : "ies"}`,
  you: "you",
  remove: "Remove",
  newLink: "Make a new link (the old one stops working)",
  share: "Share link",
  copied: "Copied",
  shareText: "Tomorrow's school plan and what to pack, from the class emails:",
  language: "Français",
  remindersTitle: "🔔 Reminders on this phone",
  remindersIos: "On iPhone, open this page in Safari, tap Share, then Add to Home Screen. Open School from your home screen and turn reminders on there.",
  remindersUnsupported: "This browser can't show reminders. Try Chrome on Android, or Safari after adding the app to your home screen.",
  remindersBlocked: "Notifications are blocked for this site. Allow them in your phone's settings, then reload.",
  remindersOffText: "Get tomorrow's plan at 6 PM and a nudge at 7 AM, only on days with something special.",
  remindersTurnOn: "Turn on reminders",
  remindersTurningOn: "Turning on…",
  remindersOn: "On for this phone: 6 PM plan and 7 AM nudge.",
  remindersOff: "Turn off",
  remindersTestSent: "Sent a test reminder to this phone.",
  remindersTestFailed: "Turned on, but the test reminder didn't go out.",
  remindersError: "Couldn't turn reminders on. Try again in a moment.",
  joinTitle: "Tomorrow's plan, from the class emails",
  joinText: "What's happening at school tomorrow and what to pack, with a reminder on your phone. Type your child's first name to start.",
  joinPlaceholder: "Your child's first name",
  join: "Join",
  joining: "Joining…",
};

export type Words = typeof en;

const fr: Words = {
  schoolOf: (child) => `L'école de ${child}`,
  updatedDaily: "Mis à jour automatiquement à 18 h les jours d'école",
  logout: "Se déconnecter",
  welcomeTitle: "Bienvenue 👋",
  welcomeText:
    "Cette page montre ce qui se passe à l'école demain et ce qu'il faut préparer, à partir des e-mails de la classe. Ajoutez-la à votre écran d'accueil et activez les rappels ci-dessous pour la recevoir sur votre téléphone.",
  nothingYet: "Rien pour l'instant. La première mise à jour arrive ce soir à 18 h.",
  tomorrow: "Demain",
  normalDay: "Une journée d'école normale. Rien de particulier.",
  packPrepare: "À préparer",
  needsAnswer: "À vérifier",
  actOn: "À faire",
  allDone: "tout est fait",
  comingUp: "À venir",
  toDo: "À faire : ",
  news: "Nouvelles de l'école aujourd'hui",
  open: "Ouvrir ↗",
  readEmails: (n, when) => `${n} nouvel${n === 1 ? "" : "s"} e-mail${n === 1 ? "" : "s"} lu${n === 1 ? "" : "s"} le ${when}`,
  earlierDay: "Autres jours et déconnexion",
  updateOrEarlier: "Mettre à jour ou voir un autre jour",
  inviteTitle: "Inviter la classe",
  inviteText:
    "Partagez ce lien dans le groupe des parents. Chaque parent tape le prénom de son enfant et c'est tout. Deux parents qui tapent le même prénom partagent la même famille.",
  families: (n) => `${n} famille${n === 1 ? "" : "s"}`,
  you: "vous",
  remove: "Retirer",
  newLink: "Créer un nouveau lien (l'ancien ne marchera plus)",
  share: "Partager le lien",
  copied: "Copié",
  shareText: "Le programme de l'école pour demain et ce qu'il faut préparer, à partir des e-mails de la classe :",
  language: "English",
  remindersTitle: "🔔 Rappels sur ce téléphone",
  remindersIos:
    "Sur iPhone, ouvrez cette page dans Safari, touchez Partager, puis Sur l'écran d'accueil. Ouvrez School depuis l'écran d'accueil et activez les rappels là.",
  remindersUnsupported: "Ce navigateur ne peut pas afficher de rappels. Essayez Chrome sur Android, ou Safari après avoir ajouté l'app à l'écran d'accueil.",
  remindersBlocked: "Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du téléphone, puis rechargez.",
  remindersOffText: "Recevez le programme de demain à 18 h et un rappel à 7 h, seulement les jours où il se passe quelque chose.",
  remindersTurnOn: "Activer les rappels",
  remindersTurningOn: "Activation…",
  remindersOn: "Activés sur ce téléphone : programme à 18 h, rappel à 7 h.",
  remindersOff: "Désactiver",
  remindersTestSent: "Un rappel de test a été envoyé sur ce téléphone.",
  remindersTestFailed: "Activés, mais le rappel de test n'est pas parti.",
  remindersError: "Impossible d'activer les rappels. Réessayez dans un instant.",
  joinTitle: "Le programme de demain, à partir des e-mails de la classe",
  joinText: "Ce qui se passe à l'école demain et ce qu'il faut préparer, avec un rappel sur votre téléphone. Tapez le prénom de votre enfant pour commencer.",
  joinPlaceholder: "Prénom de votre enfant",
  join: "Rejoindre",
  joining: "Un instant…",
};

export function words(lang: Lang | undefined): Words {
  return lang === "fr" ? fr : en;
}

export const locale = (lang: Lang | undefined) => (lang === "fr" ? "fr-FR" : "en-GB");
