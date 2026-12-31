// =====================================================================
// Offensive language filter
// ---------------------------------------------------------------------
// Used in the browser for instant feedback. The same pattern is enforced
// by the database (supabase/security.sql), so it cannot be bypassed.
//
// After editing these lists run:  node scripts/sync-language.mjs
// and then run supabase/security.sql's language section in Supabase.
//
// Whole words only, so ordinary words are never caught by accident.
// Deliberately NOT listed, because alumni use them legitimately:
//   rape (the vegetable), prick (pastry), cocktail, breast, Dick (a name),
//   cum laude, Wankie (old name of Hwange), shiitake.
// =====================================================================

const GENERAL = [
  '(mother ?)?fuck[a-z]*', 'fck(ing|ed|er)?', 'fuk(ing|er|ed)', 'phuck[a-z]*', 'stfu', 'wtf',
  '(bull|horse|dip)?shit(s|ty|ting|ted|hole|holes|head|heads|bag|bags)?',
  'cunt[a-z]*', 'bitch[a-z]*', 'bastard(s|y)?', '(dumb|jack|smart)?ass(es)?', '(ass|arse)hole(s)?', 'arse(s)?',
  'dickhead(s)?', 'cocksuck[a-z]*', 'pussy', 'pussies', 'twat(s)?', 'wank(s|er|ers|ing)?', 'bollocks', 'tits',
  'piss(ed|ing)?', 'whore(s)?', 'slut(s|ty)?', 'dildo(s)?', 'blowjob(s)?', 'porn(o|ography|ographic)?',
  'nigg(er|ers|a|as|az)', 'kafir(s)?(?! lime)', 'faggot(s)?', 'retard(s|ed)?', 'paki(s)?',
  'idiot(s|ic)?', 'moron(s|ic)?', 'imbecile(s)?',
];

// Shona, Ndebele and Afrikaans. Not applied to people's names.
const LOCAL = [
  'mboro', 'mhata', 'beche(?! ?-?de)', '(ma)?hure', '(ma)?(du|tu)zvi', '(ku)?svira', 'ngochani',
  '(u)?msunu', '(u)?mnqundu', '(u)?mgodoyi', 'poes', 'kak',
];

// Also caught when every letter is separated: "f u c k", "s.h.i.t".
const SPACED = ['fuck', 'shit', 'cunt', 'bitch', 'nigger', 'nigga', 'whore', 'slut', 'pussy', 'mboro', 'mhata'];

// Let every letter repeat ("shiiit"), without touching [a-z] or ")?" syntax.
const stretch = (p) => p.replace(/\[a-z\]|[a-z]/g, (m) => (m.length === 1 ? `${m}+` : m));
const spaced = (w) => w.split('').map((c) => `${c}+`).join('[^a-z0-9]{1,3}');
const build = (words) => `(^|[^a-z])(${words.join('|')})([^a-z]|$)`;

export const NAME_PATTERN = build(GENERAL.map(stretch));
export const BLOCKED_PATTERN = build([...GENERAL, ...LOCAL].map(stretch).concat(SPACED.map(spaced)));

const TEXT_RE = new RegExp(BLOCKED_PATTERN);
const NAME_RE = new RegExp(NAME_PATTERN);

/** Lower-case, drop accents and invisible characters, undo sh1t / f@ck / a$$. */
export const normaliseText = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff\u00ad]/g, '')
    .toLowerCase()
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    // (No lookbehind here: older iPhones cannot parse it.)
    // Digits only count as letters between letters, so "Galaxy A55" is fine.
    .replace(/([a-z])0(?=[a-z])/g, '$1o')
    .replace(/([a-z])[1!](?=[a-z])/g, '$1i')
    .replace(/([a-z])3(?=[a-z])/g, '$1e')
    .replace(/([a-z])4(?=[a-z])/g, '$1a')
    .replace(/([a-z])5(?=[a-z])/g, '$1s');

export const isOffensive = (text) => TEXT_RE.test(normaliseText(text));
export const isOffensiveName = (name) => NAME_RE.test(normaliseText(name));

export const LANGUAGE_MESSAGE =
  'Please keep it professional. Your text contains language that is not allowed here.';

/** Throws when any of the given texts is offensive. */
export const assertProfessional = (...texts) => {
  if (texts.some(isOffensive)) throw new Error(LANGUAGE_MESSAGE);
};
export const assertProfessionalName = (name) => {
  if (isOffensiveName(name)) throw new Error('Please enter your real name.');
};
