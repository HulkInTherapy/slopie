/**
 * Everything slopie says on the Wrapped page, in one table so the voice is easy to edit.
 *
 * The voice: lowercase, short, warm, a little roasty, specific, first person ("i noticed…"). Never
 * corporate. Every slide has at most two short lines plus its number, and each line is picked from a few
 * variants by the data.
 *
 * Markup in a template (templates are trusted, values are not):
 *   *text*   the accent colour
 *   ~text~   a hand-drawn underline squiggle
 *   {key}    a value; substituted AFTER the markup is parsed, so a typed phrase can never become markup.
 * The page renders each part with textContent.
 */

/** A rendered line: [text, style] parts; style '' plain, 'em' accent, 'sq' squiggle. */
export type Part = [string, '' | 'em' | 'sq'];
export type Line = Part[];

export const COPY = {
  hello: {
    greet: 'hey {name}.',
    watching: ["i've been watching you and your agents all year.", "i've been watching you and your agents for a while."],
    ask: 'wanna see what i saw?',
    go: "let's go",
    /** Opened 2–5am local: the page swaps the greeting line for this (it knows the time; the model does not). */
    lateNight: "it's {time}. of course you're here.",
    logsStart: 'my notes start {day}.',
    covers: 'covers {range}.',
  },
  first: {
    kicker: 'first words',
    hangover: "{when}. you couldn't even wait for the hangover to wear off.",
    newYear: '{when}. new year, same you.',
    smallHours: '{when}. the year began after midnight. of course it did.',
    dawn: '{when}. up before the coffee.',
    midday: '{when}. a calm start. suspicious.',
    evening: '{when}. an evening start. no rush.',
    lateJan: '{when}. took you a while to miss me.',
    said: 'you said:',
    fallback: "first thing you typed that wasn't a file path:",
    none: "i couldn't quote it. it was all secrets. respect.",
  },
  tokens: {
    kicker: 'tokens',
    pre: 'you burned through',
    post: 'tokens.',
    tier: {
      tourist: 'a light year. i barely got to know you.',
      regular: 'steady. you used me like a power tool.',
      billionaire: 'a billion-token year. it shows.',
      tycoon: "you didn't use ai this year. you employed it.",
      boss: 'there is no next level. you are the next level.',
      singularity: "you weren't supposed to see this. nobody burns 50 billion tokens.",
    } as Record<string, string>,
    locked: '???',
    unlocked: 'THE SINGULARITY',
  },
  bill: {
    kicker: 'the bill',
    pre: "your total at api prices",
    plans: "that's {m} max plans. anthropic says thanks.",
    onePlan: "about one max plan's worth. sensible.",
    covered: 'a max plan would have covered it. barely.',
    total: 'total',
  },
  days: {
    kicker: 'showed up',
    head: ['you showed up *{n}* days.', 'you showed up *{n}* days lately.'],
    gym: 'your gym wishes.',
    job: 'more than most jobs ask.',
    regular: 'a regular. i like that.',
    rare: 'quality over quantity. sure.',
    note: 'longest streak: {streak} days. busiest: {busiest}.',
    noteNoStreak: 'busiest: {busiest}.',
  },
  clock: {
    kicker: 'the clock',
    owlHead: '*{pct}%* of your days ended after 1am.',
    owlHeadLate: '*{pct}%* of your prompts landed after 10pm.',
    owl: 'night owl. confirmed. go to sleep.',
    birdHead: '*{pct}%* of your prompts landed before 9am.',
    bird: 'early bird. who hurt you?',
    dayHead: 'you kept office hours. peak: *{hour}*.',
    day: 'a 9-to-5er. suspiciously healthy.',
  },
  models: {
    kicker: 'top model',
    head: 'your ride-or-die: *{model}*.',
    loyal: '{pct}% of everything. loyal.',
    mostly: '{pct}% of everything. mostly loyal.',
    roams: 'only {pct}% of everything. you get around.',
  },
  manners: {
    kicker: 'manners',
    salty: ['*{r}* f-bombs for every thank-you.', 'your agent has thick skin.'],
    sweet: ['*{r}* thank-yous for every f-bomb.', 'a sweetheart.'],
    even: ['*{f}* f-bombs. *{t}* thank-yous.', 'perfectly balanced. as all things should be.'],
    angel: ['*0* f-bombs. *{t}* thank-yous.', 'who raised you? (well done)'],
    rude: ['*{f}* f-bombs. not one thank-you.', "your agent files that under 'feedback'."],
    business: ['not one f-bomb. not one thank-you.', 'strictly business.'],
    fbombs: 'f-bombs',
    thanks: 'thank-yous',
  },
  talk: {
    kicker: 'catchphrase',
    head: "you said *'{phrase}'* {n} times.",
    nudgeHead: "you typed *'{phrase}'* {n} times.",
    punch: 'i hear it in my sleep.',
    nudge: 'why use many word when few do trick.',
  },
  nickname: {
    kicker: 'what you call it',
    name: 'you called it *{term}* {n} {times}.',
    nameQuip: 'it answered every single time. good bot.',
    pet: 'you called your agent *{term}* {n} {times}.',
    petQuip: 'it called you nothing. rude.',
    insult: 'you called it *{term}* {n} {times}.',
    insultQuip: "it still said 'you're absolutely right.'",
  },
  length: {
    kicker: 'longer prompts',
    longer: 'your prompts got *{r}×* longer.',
    shorter: 'your prompts got *{r}×* shorter.',
    essays: '{m0} you: {a} words. {m1} you: {b}. you started writing essays.',
    grew: '{m0} you: {a} words. {m1} you: {b}. you found your words.',
    shrank: '{m0} you: {a} words. {m1} you: {b}. we have a shorthand now.',
  },
  priciest: {
    kicker: 'priciest prompt',
    pre: 'one prompt, at api prices',
    worth: '{x}× your usual. hope it was worth it.',
    splurge: '{x}× your usual. a little splurge.',
    reveal: 'show me',
    hide: 'hide it',
  },
  projects: {
    kicker: 'projects',
    head: '*{n}* projects.',
    many: 'finishing them is a {next} problem.',
    some: 'a healthy amount of unfinished business.',
    few: 'focused. who are you?',
    away: 'the one that got away: {name}.',
  },
  team: {
    kicker: 'mission control',
    head: 'you launched *{n}* subagents.',
    quip: 'and i thought we were pair programming.',
    peak: '{n} in {month} alone.',
  },
  last: {
    kicker: 'last words',
    head: 'and the last thing you said to them this year:',
    soFar: 'and the last thing you said to them (so far):',
    fallback: 'the last thing you typed that was words:',
  },
  personality: {
    kicker: 'who you are',
    drumroll: 'i have a theory about you.',
  },
  share: {
    title: 'that was your year.',
    sub: 'post it and your card is copied for you. then just paste.',
    story: 'story',
    wide: 'wide',
    post: 'copy text',
    replay: 'replay',
    x: 'post on x',
    linkedin: 'linkedin',
    native: 'share',
  },
  eggs: {
    dizzy: 'stop it',
  },
} as const;

/* ── rendering ────────────────────────────────────────────────────────── */

/** Parses a trusted template's markup, then substitutes values (which are never parsed). */
export function line(template: string, vars: Readonly<Record<string, string | number>> = {}): Line {
  const out: Line = [];
  const re = /\*([^*]+)\*|~([^~]+)~|([^*~]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    const [text, style] = m[1] !== undefined ? [m[1], 'em' as const] : m[2] !== undefined ? [m[2], 'sq' as const] : [m[3]!, '' as const];
    const filled = text.replace(/\{(\w+)\}/g, (_x, k: string) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
    const prev = out.at(-1);
    if (prev && prev[1] === style) prev[0] += filled; else out.push([filled, style]);
  }
  return out;
}

/** The plain text of a line (tests, the terminal). */
export const plain = (l: Line) => l.map(p => p[0]).join('');
