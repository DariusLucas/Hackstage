import type { Lang, L10n, QueueLevel } from "./types";

const minuteWord = (lang: Lang, n: number) => lang === "ro"
  ? n === 1 ? "minut" : n < 20 ? "minute" : "de minute"
  : lang === "en"
    ? n === 1 ? "minute" : "minutes"
    : lang === "bg"
      ? n === 1 ? "\u043c\u0438\u043d\u0443\u0442\u0430" : "\u043c\u0438\u043d\u0443\u0442\u0438"
      : "perc";

const personWord = (lang: Lang, n: number) => lang === "ro"
  ? n === 1 ? "persoan\u0103" : n < 20 ? "persoane" : "de persoane"
  : lang === "en"
    ? n === 1 ? "person" : "people"
    : lang === "bg"
      ? n === 1 ? "\u0447\u043e\u0432\u0435\u043a" : "\u0434\u0443\u0448\u0438"
      : "ember";

export const copy = {
  question: (artist: string, landmark: L10n): L10n => ({
    ro: `Setul ${artist} s-a terminat. E coad\u0103 la baia ${landmark.ro}?`,
    en: `${artist}'s set has ended. Is there a queue at the toilets ${landmark.en}?`,
    bg: `\u0421\u0435\u0442\u044a\u0442 \u043d\u0430 ${artist} \u043f\u0440\u0438\u043a\u043b\u044e\u0447\u0438. \u0418\u043c\u0430 \u043b\u0438 \u043e\u043f\u0430\u0448\u043a\u0430 \u043f\u0440\u0438 \u0442\u043e\u0430\u043b\u0435\u0442\u043d\u0438\u0442\u0435 ${landmark.bg}?`,
    hu: `V\u00e9get \u00e9rt ${artist} m\u0171sora. Van sor a mosd\u00f3kn\u00e1l ${landmark.hu}?`,
  }),
  questionAsk: (landmark: L10n): L10n => ({
    ro: `E coad\u0103 la baia ${landmark.ro}?`,
    en: `Is there a queue at the toilets ${landmark.en}?`,
    bg: `\u0418\u043c\u0430 \u043b\u0438 \u043e\u043f\u0430\u0448\u043a\u0430 \u043f\u0440\u0438 \u0442\u043e\u0430\u043b\u0435\u0442\u043d\u0438\u0442\u0435 ${landmark.bg}?`,
    hu: `Van sor a mosd\u00f3kn\u00e1l ${landmark.hu}?`,
  }),
  generic: (landmark: L10n): L10n => ({
    ro: `Mai e coad\u0103 ${landmark.ro}?`,
    en: `Is there still a queue ${landmark.en}?`,
    bg: `\u0418\u043c\u0430 \u043b\u0438 \u043e\u0449\u0435 \u043e\u043f\u0430\u0448\u043a\u0430 ${landmark.bg}?`,
    hu: `Van m\u00e9g sor ${landmark.hu}?`,
  }),
  thanks: (n: number): L10n => ({
    ro: `Mersi! ${n} ${personWord("ro", n)} au confirmat.`,
    en: `Thanks! ${n} ${personWord("en", n)} confirmed.`,
    bg: `\u0411\u043b\u0430\u0433\u043e\u0434\u0430\u0440\u0438\u043c! ${n} ${personWord("bg", n)} \u043f\u043e\u0442\u0432\u044a\u0440\u0434\u0438\u0445\u0430.`,
    hu: `K\u00f6sz\u00f6nj\u00fck! ${n} ${personWord("hu", n)} er\u0151s\u00edtette meg.`,
  }),
  loop: (landmark: L10n, m: number): L10n => ({
    ro: `Ai raportat coada ${landmark.ro} \u2014 rezolvat\u0103 \u00een ${m} ${minuteWord("ro", m)}.`,
    en: `You reported the queue ${landmark.en} \u2014 resolved in ${m} ${minuteWord("en", m)}.`,
    bg: `\u0414\u043e\u043a\u043b\u0430\u0434\u0432\u0430 \u043e\u043f\u0430\u0448\u043a\u0430\u0442\u0430 ${landmark.bg} \u2014 \u0440\u0435\u0448\u0435\u043d\u0430 \u0437\u0430 ${m} ${minuteWord("bg", m)}.`,
    hu: `Jelentetted a sort ${landmark.hu} \u2014 ${m} ${minuteWord("hu", m)} alatt megoldva.`,
  }),
  recommendation: (name: string, w: number): L10n => ({
    ro: `${name}: ~${w} min. Merit\u0103 drumul.`,
    en: `${name}: ~${w} min. Worth the walk.`,
    bg: `${name}: ~${w} \u043c\u0438\u043d. \u0417\u0430\u0441\u043b\u0443\u0436\u0430\u0432\u0430 \u0441\u0438 \u0434\u0430 \u043e\u0442\u0438\u0434\u0435\u0448.`,
    hu: `${name}: ~${w} perc. Meg\u00e9ri odas\u00e9t\u00e1lni.`,
  }),
  criticalGate: (name: string): L10n => ({
    ro: `Accesul s-a mutat la ${name}. Urmeaz\u0103 indicatoarele \u0219i instruc\u021biunile echipei.`,
    en: `Access has moved to ${name}. Follow signs and staff instructions.`,
    bg: `\u0412\u0445\u043e\u0434\u044a\u0442 \u0435 \u043f\u0440\u0435\u043c\u0435\u0441\u0442\u0435\u043d \u043f\u0440\u0438 ${name}. \u0421\u043b\u0435\u0434\u0432\u0430\u0439\u0442\u0435 \u0442\u0430\u0431\u0435\u043b\u0438\u0442\u0435 \u0438 \u0443\u043a\u0430\u0437\u0430\u043d\u0438\u044f\u0442\u0430 \u043d\u0430 \u0435\u043a\u0438\u043f\u0430.`,
    hu: `A bel\u00e9ptet\u00e9s \u00e1tker\u00fclt ide: ${name}. K\u00f6vesd a t\u00e1bl\u00e1kat \u00e9s a szem\u00e9lyzet utas\u00edt\u00e1sait.`,
  }),
  criticalRain: (duration: number): L10n => ({
    ro: `Ploaie ${duration} min. Caut\u0103 ad\u0103post \u0219i urmeaz\u0103 instruc\u021biunile echipei.`,
    en: `Rain for ${duration} min. Seek shelter and follow staff instructions.`,
    bg: `\u0414\u044a\u0436\u0434 \u0437\u0430 ${duration} \u043c\u0438\u043d. \u041f\u043e\u0442\u044a\u0440\u0441\u0435\u0442\u0435 \u0443\u043a\u0440\u0438\u0442\u0438\u0435 \u0438 \u0441\u043b\u0435\u0434\u0432\u0430\u0439\u0442\u0435 \u0435\u043a\u0438\u043f\u0430.`,
    hu: `Es\u0151 v\u00e1rhat\u00f3 ${duration} percig. Keress mened\u00e9ket, \u00e9s k\u00f6vesd a szem\u00e9lyzet utas\u00edt\u00e1sait.`,
  }),
};

export const levelLabel: Record<Lang, Record<QueueLevel, string>> = {
  ro: { S: "Mic\u0103", M: "Medie", L: "Mare" },
  en: { S: "Small", M: "Medium", L: "Large" },
  bg: { S: "\u041c\u0430\u043b\u043a\u0430", M: "\u0421\u0440\u0435\u0434\u043d\u0430", L: "\u0413\u043e\u043b\u044f\u043c\u0430" },
  hu: { S: "Kicsi", M: "K\u00f6zepes", L: "Nagy" },
};
