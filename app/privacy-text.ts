// What the app does and doesn't do with data, in plain words, for the join
// page and the privacy page.

import type { Lang } from "./i18n.ts";

export interface PrivacyText {
  shortTitle: string;
  does: string[];
  doesNot: string[];
  more: string;
  title: string;
  sections: { h: string; p: string[] }[];
}

export function privacyText(lang: Lang, owner: string): PrivacyText {
  if (lang === "fr") {
    return {
      shortTitle: "Ce que fait l'app, et ce qu'elle ne fait pas",
      does: [
        "Lit les e-mails de la classe reçus par un parent (la famille de " + owner + ") et en fait un résumé.",
        "Garde le prénom de votre enfant, votre langue, ce que vous cochez et, si vous activez les rappels, l'adresse technique pour les envoyer.",
      ],
      doesNot: [
        "Pas d'app officielle de l'école, pas de compte, pas d'e-mail ni de numéro de téléphone demandés.",
        "Ne lit pas vos e-mails, ne vous suit pas, pas de publicité, rien n'est vendu.",
      ],
      more: "Protection des données",
      title: "Protection des données",
      sections: [
        { h: "Qui fait tourner l'app", p: [`LFPH Digest est un outil non officiel, fait par un parent de la classe (la famille de ${owner}) pour les parents de la classe. L'école n'y est pas associée.`] },
        { h: "Ce qui est lu", p: ["Seulement les e-mails de l'école arrivés dans la boîte e-mail de ce parent, dans un dossier « School ». Ces e-mails peuvent contenir les prénoms d'autres enfants (anniversaires, mascotte de la classe)."] },
        { h: "Ce qui est envoyé ailleurs", p: [
          "Le texte de ces e-mails, avec leurs photos et PDF, est envoyé à Google (API Gemini) pour en faire le résumé et la traduction. L'app utilise l'offre payante de Google : selon les conditions de Google, ces données ne servent pas à améliorer ses produits ; Google les garde un temps limité pour détecter les abus.",
          "L'app et ses données sont hébergées chez Vercel (stockage « Blob »).",
          "Les rappels passent par le service de notifications de votre téléphone (Apple ou Google). Ils contiennent le programme du jour, sans votre nom.",
        ] },
        { h: "Ce qui est gardé sur vous", p: ["Le prénom de votre enfant tel que vous l'avez tapé, votre langue, la date d'inscription, ce que vous avez coché, le dernier jour où vous avez ouvert l'app et, si vous activez les rappels, l'adresse de notification de votre téléphone. Pas de nom de famille, d'e-mail, de numéro ni de mot de passe."] },
        { h: "Combien de temps", p: ["Les résumés des derniers jours sont gardés pour pouvoir les revoir. Les éléments passés sont oubliés ; ceux sans date après 3 semaines. Si une famille est retirée, ses données (coches, rappels, dernière visite) sont effacées."] },
        { h: "Vos choix", p: ["Vous pouvez désactiver les rappels à tout moment. Pour être retiré ou faire effacer vos données, demandez au parent qui fait tourner l'app."] },
        { h: "Ce que l'app ne fait pas", p: ["Pas de publicité, pas d'outil de statistiques, pas de suivi d'un site à l'autre, rien n'est vendu ni partagé à d'autres fins. L'app peut se tromper : en cas de doute, l'e-mail de l'enseignant fait foi (touchez ⓘ pour voir la phrase d'origine)."] },
      ],
    };
  }
  return {
    shortTitle: "What the app does, and what it doesn't",
    does: [
      `Reads the class emails one parent receives (${owner}'s family) and sums them up.`,
      "Keeps your child's first name, your language, what you tick and, if you turn on reminders, the technical address to send them.",
    ],
    doesNot: [
      "Not an official school app. No account, and it never asks for your email or phone number.",
      "Doesn't read your email, no ads, no tracking, nothing is sold.",
    ],
    more: "Data protection",
    title: "Data protection",
    sections: [
      { h: "Who runs it", p: [`LFPH Digest is an unofficial tool made by a parent in the class (${owner}'s family) for the class parents. The school is not involved.`] },
      { h: "What it reads", p: ["Only the school emails that arrive in that parent's mailbox, in a folder called \"School\". These emails can include other children's first names (birthdays, the class mascot)."] },
      { h: "Where it is sent", p: [
        "The text of those emails, with their photos and PDFs, is sent to Google (the Gemini API) to sum them up and translate them. The app uses Google's paid service: under Google's terms, this data is not used to improve its products; Google keeps it for a limited time to detect abuse.",
        "The app and its data are hosted by Vercel (Blob storage).",
        "Reminders go through your phone's own notification service (Apple or Google). They hold the day's plan, not your name.",
      ] },
      { h: "What is kept about you", p: ["Your child's first name as you typed it, your language, when you joined, what you ticked, the last day you opened the app and, if you turn on reminders, your phone's notification address. No surname, email, phone number or password."] },
      { h: "How long", p: ["Summaries of recent days are kept so you can look back. Past items are forgotten; items without a date after 3 weeks. When a family is removed, its data (ticks, reminders, last visit) is deleted."] },
      { h: "Your choices", p: ["You can turn reminders off at any time. To be removed or have your data deleted, ask the parent who runs the app."] },
      { h: "What it doesn't do", p: ["No ads, no analytics tools, no tracking across sites, nothing sold or shared for other purposes. The app can make mistakes: when in doubt, the teacher's email is what counts (tap ⓘ to see the original sentence)."] },
    ],
  };
}
