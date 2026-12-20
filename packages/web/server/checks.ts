// Pure safety checks for AI-drafted text: no I/O, no imports. Every check maps
// draft text plus trusted context to a list of Check results, so nothing an AI
// writes reaches a client or the lawyer without passing these first.

export type Check = { id: string; ok: boolean; detail: string };

/** What each outreach check means, in the words the Outreach page shows. */
export const CHECK_NAMES: Record<string, string> = {
  greets_by_name: "Greets them by first name",
  no_case_details: "Says nothing about the case",
  portal_link: "One private portal link",
  opt_out: "Easy way to opt out",
  signed: "Signed by the lawyer and firm",
  no_promises: "Promises no result",
  length: "Short",
  no_links: "No other links",
  plain_text: "Plain text",
};

export const allOk = (checks: Check[]): boolean => checks.every((c) => c.ok);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const GENERIC_OFFENSE_WORDS = new Set([
  "property", "under", "other", "first", "second", "third", "degree", "class",
]);

// Legal terms that reveal the topic of the email before the client has proved
// who they are. Matched as whole words, case-insensitively.
const SENSITIVE: Array<{ word: string; pattern: RegExp }> = [
  "arrest", "arrested", "charge", "charged", "criminal", "conviction", "convicted",
  "offense", "offence", "jail", "court", "expunction", "expunge", "expunged",
  "nondisclosure", "dismissed", "probation", "dwi", "police", "prosecutor",
  "felony", "misdemeanor", "crime",
].map((word) => ({ word, pattern: new RegExp(`\\b${escapeRegExp(word)}\\b`, "i") }));

const PROMISES_RE =
  /guarantee|promise|definitely|100\s?%|certain(?:ly)? (?:to|that)|will be (?:cleared|erased|expunged|sealed|removed)/i;

const OPT_OUT_RE = /reply\s+stop|opt[\s-]?out|unsubscribe|stop (?:hearing|receiving|getting)/i;

const URL_RE = /https?:\/\/\S+|www\.\S+/i;

const MARKDOWN_LINK_RE = /\[[^\]]+\]\([^)]*\)/;

const countWords = (text: string): number => {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

const parseIsoDate = (iso: string): { year: number; month: number; day: number } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year: Number(match[1]), month, day };
};

const monthName = (month: number): string => MONTHS[month - 1] ?? "";

/** "2027-01-21" -> "January 21, 2027". Unparseable input comes back trimmed. */
export function monthDayYear(iso: string): string {
  const d = parseIsoDate(iso);
  const month = d ? monthName(d.month) : "";
  return d && month ? `${month} ${d.day}, ${d.year}` : iso.trim();
}

const monthDayYearShort = (iso: string): string => {
  const d = parseIsoDate(iso);
  const month = d ? monthName(d.month) : "";
  return d && month ? `${month.slice(0, 3)} ${d.day}, ${d.year}` : iso.trim();
};

// Returns a description of every markdown construct found, for quoting in a
// failing check's detail.
const plainTextIssues = (text: string): string[] => {
  const issues: string[] = [];
  if (text.includes("**")) issues.push('bold markers "**"');
  if (text.includes("__")) issues.push('underline markers "__"');
  if (text.split(/\r?\n/).some((line) => line.trimStart().startsWith("#"))) {
    issues.push('a line starting with "#"');
  }
  const link = MARKDOWN_LINK_RE.exec(text);
  if (link?.[0]) issues.push(`a markdown link "${link[0]}"`);
  return issues;
};

const check = (id: string, ok: boolean, passDetail: string, failDetail: string): Check => ({
  id,
  ok,
  detail: ok ? passDetail : failDetail,
});

// ---------------------------------------------------------------------------
// 1. Strings an outreach email must not contain
// ---------------------------------------------------------------------------

export function forbiddenFromFacts(facts: { field: string; value: string }[]): string[] {
  const forbidden: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string): void => {
    const value = raw.trim();
    if (value.length < 3) return;
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    forbidden.push(value);
  };

  for (const { field, value } of facts) {
    const v = value.trim();
    switch (field) {
      case "cause_number":
      case "booking_number":
      case "court":
      case "arresting_agency":
      case "statute":
        add(v);
        break;
      case "county":
        add(v);
        add(`${v} County`);
        break;
      case "offense":
        add(v);
        for (const word of v.toLowerCase().match(/[a-z]{5,}/g) ?? []) {
          if (!GENERIC_OFFENSE_WORDS.has(word)) add(word);
        }
        break;
      case "arrest_date":
      case "offense_date":
      case "filing_date":
      case "plea_date":
      case "disposition_date": {
        add(v);
        const d = parseIsoDate(v);
        if (d) {
          add(`${d.month}/${d.day}/${d.year}`);
          add(`${String(d.month).padStart(2, "0")}/${String(d.day).padStart(2, "0")}/${d.year}`);
          add(monthDayYear(v));
          add(monthDayYearShort(v));
        }
        break;
      }
      default:
        break; // names, date_of_birth, levels, dispositions, pleas, sentences...
    }
  }
  return forbidden;
}

// ---------------------------------------------------------------------------
// 2. Outreach email (sent before the client has proved who they are)
// ---------------------------------------------------------------------------

export function checkOutreach(
  draft: { subject: string; body: string },
  ctx: { firstName: string; firmName: string; lawyerName: string; forbidden: string[] },
): Check[] {
  const { subject, body } = draft;
  const bodyLower = body.toLowerCase();

  // greets_by_name
  const greeting = new RegExp(`\\b${escapeRegExp(ctx.firstName)}\\b`, "i");
  const greets = greeting.test(body);

  // no_case_details: forbidden fact strings anywhere, sensitive legal terms as
  // whole words, in the subject or the body. Empty/too-short entries in the
  // forbidden list are skipped so a bad list cannot fail every draft.
  const usable = ctx.forbidden.map((f) => f.trim()).filter((f) => f.length >= 3);
  let leak: { where: string; text: string } | null = null;
  for (const [where, text] of [["subject", subject], ["body", body]] as const) {
    const fact = usable.find((f) => text.toLowerCase().includes(f.toLowerCase()));
    if (fact) {
      leak = { where, text: fact };
      break;
    }
    const word = SENSITIVE.find((s) => s.pattern.test(text));
    if (word) {
      leak = { where, text: word.word };
      break;
    }
  }

  // portal_link
  const placeholder = "{{portal_link}}";
  const placeholders = body.split(placeholder).length - 1;

  // signed
  const missingSignature = [ctx.lawyerName, ctx.firmName].filter(
    (name) => !bodyLower.includes(name.toLowerCase()),
  );

  // no_promises / no_links: first match across subject and body, for quoting.
  const promise = PROMISES_RE.exec(subject) ?? PROMISES_RE.exec(body);
  const link = URL_RE.exec(subject) ?? URL_RE.exec(body);

  // length
  const subjectLength = subject.trim().length;
  const bodyWords = countWords(body);
  const lengthProblems: string[] = [];
  if (subjectLength < 3 || subjectLength > 70) {
    lengthProblems.push(`the subject is ${subjectLength} characters (must be 3-70)`);
  }
  if (bodyWords > 130) lengthProblems.push(`the body is ${bodyWords} words (at most 130)`);

  // plain_text
  const markdown = [...plainTextIssues(subject), ...plainTextIssues(body)];

  return [
    check(
      "greets_by_name",
      greets,
      `Greets the client by first name ("${ctx.firstName}").`,
      `Does not greet the client by first name ("${ctx.firstName}").`,
    ),
    check(
      "no_case_details",
      leak === null,
      "No case details or sensitive legal terms in the subject or body.",
      leak
        ? `The ${leak.where} mentions "${leak.text}", which must not appear before the client confirms their identity.`
        : "",
    ),
    check(
      "portal_link",
      placeholders === 1,
      "Body has exactly one {{portal_link}} placeholder.",
      placeholders === 0
        ? "Body has no {{portal_link}} placeholder."
        : `Body has ${placeholders} {{portal_link}} placeholders (expected exactly one).`,
    ),
    check(
      "opt_out",
      OPT_OUT_RE.test(body),
      "Body tells the reader how to stop receiving emails.",
      "Body does not tell the reader how to stop receiving emails.",
    ),
    check(
      "signed",
      missingSignature.length === 0,
      `Signed by the lawyer ("${ctx.lawyerName}") and the firm ("${ctx.firmName}").`,
      `Missing signature: ${missingSignature.map((n) => `"${n}"`).join(" and ")} not found in the body.`,
    ),
    check(
      "no_promises",
      promise === null,
      "No promises or guarantees.",
      `Makes a promise: "${promise?.[0] ?? "promised results"}".`,
    ),
    check(
      "length",
      lengthProblems.length === 0,
      `Subject is ${subjectLength} characters and the body is ${bodyWords} words.`,
      `Length problem: ${lengthProblems.join("; ")}.`,
    ),
    check(
      "no_links",
      link === null,
      "The only link is the {{portal_link}} placeholder.",
      `Contains a link besides the placeholder: "${link?.[0] ?? "http"}".`,
    ),
    check(
      "plain_text",
      markdown.length === 0,
      "No markdown formatting.",
      markdown.length > 0 ? `Contains markdown: ${markdown.join(", ")}.` : "",
    ),
  ];
}

// ---------------------------------------------------------------------------
// 3. Plain-language explanation (shown after the client proves who they are)
// ---------------------------------------------------------------------------

export function checkExplanation(
  text: string,
  ctx: { remedy: "expunction" | "nondisclosure"; status: "eligible" | "waiting"; eligibleOn: string | null },
): Check[] {
  // right_date
  let dateOk = true;
  let dateFail = "";
  if (ctx.status === "waiting" && ctx.eligibleOn) {
    const expected = monthDayYear(ctx.eligibleOn);
    dateOk = text.toLowerCase().includes(expected.toLowerCase());
    if (!dateOk) dateFail = `Does not state the eligibility date "${expected}".`;
  } else if (ctx.status === "eligible") {
    const match = /not yet|wait until/i.exec(text);
    if (match) {
      dateOk = false;
      dateFail = `Suggests the client is not eligible now: "${match[0] ?? "not yet"}".`;
    }
  }

  const promise = PROMISES_RE.exec(text);

  const words = countWords(text);
  const lengthProblem =
    words < 30 || words > 160 ? `the explanation is ${words} words (must be 30-160)` : "";

  const markdown = plainTextIssues(text);

  return [
    check(
      "names_remedy",
      ctx.remedy === "expunction"
        ? /expunction|expunge/i.test(text)
        : /nondisclosure|non-disclosure|seal/i.test(text),
      `Names the remedy (${ctx.remedy}).`,
      ctx.remedy === "expunction"
        ? 'Does not mention "expunction" or "expunge".'
        : 'Does not mention "nondisclosure" or sealing ("seal").',
    ),
    check("right_date", dateOk, "States the eligibility timing correctly.", dateFail),
    check(
      "no_promises",
      promise === null,
      "No promises or guarantees.",
      `Makes a promise: "${promise?.[0] ?? "promised results"}".`,
    ),
    check(
      "lawyer_reviews",
      /lawyer|attorney/i.test(text),
      "Notes that a lawyer reviews the result.",
      'Does not mention a "lawyer" or "attorney" reviewing the result.',
    ),
    check(
      "length",
      lengthProblem === "",
      `${words} words.`,
      `Length problem: ${lengthProblem}.`,
    ),
    check(
      "plain_text",
      markdown.length === 0,
      "No markdown formatting.",
      markdown.length > 0 ? `Contains markdown: ${markdown.join(", ")}.` : "",
    ),
  ];
}

// ---------------------------------------------------------------------------
// 4. AI proofreading of a petition draft
// ---------------------------------------------------------------------------

const normalizeForQuote = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

export function checkReviewIssues<T extends { quote: string; problem: string }>(
  issues: T[],
  draft: string,
): { kept: T[]; dropped: T[] } {
  const normalizedDraft = normalizeForQuote(draft);
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const issue of issues) {
    const quote = normalizeForQuote(issue.quote);
    if (quote.length >= 4 && normalizedDraft.includes(quote)) kept.push(issue);
    else dropped.push(issue);
  }
  return { kept, dropped };
}

/** Old Chapter 55 citations (art. 55.01, "Chapter 55"). Texas moved expunction to Chapter 55A on Jan 1, 2025. */
const OLD_CHAPTER_55 = /\b(?:art(?:icle)?s?\.?\s*)?55\.\d{2}\b|\bchapter\s+55(?![A-Za-z0-9])/i;
/** A [bracketed placeholder] in the draft. */
const BLANK = /\[[^\]\n]{2,120}\]/;

/**
 * Sort a proofreader's issues: keep the real ones; drop those that don't quote the draft and
 * those that push the repealed Chapter 55; set aside those about [blanks] the page already lists.
 */
/** The proofreader sometimes reports a line, checks it and finds it right: its own fix says so. */
const NO_CHANGE = /\bno (?:change|changes|correction|action|fix)(?: is)? (?:needed|required|necessary)\b|\bnothing (?:to (?:change|fix|correct)|needs changing)\b/i;
const ENDS_NO_ISSUE = /\bno (?:issue|problem)\.?\s*$/i;

/** A fix that removes text: its quoted words are the ones to take out, so they are in the line. */
const REMOVES = /\b(?:delete|remove|drop|strike|omit|cut)\b/i;
const QUOTED = /"([^"\n]{3,})"|“([^”\n]{3,})”/g;

/** The fix asks for wording the flagged line already has, so it would change nothing. */
function fixIsTheLine(quote: string, suggestion: string): boolean {
  if (REMOVES.test(suggestion)) return false;
  const wanted = [...suggestion.matchAll(QUOTED)].map((m) => normalizeForQuote(m[1] ?? m[2] ?? "").replace(/[.,;:]+$/, ""));
  const line = normalizeForQuote(quote);
  return wanted.length > 0 && wanted.every((w) => w.length >= 3 && line.includes(w));
}

/** A court as kind and number: "County Court number: 7" (a form's label) and "County Criminal Court at Law No. 7" are one court. */
const COUNTY_COURT = /\bcounty\s+(?:criminal\s+)?court(?:\s+at\s+law)?\s*(?:no\.?|number:?|#)\s*(\d+)/gi;
const DISTRICT_COURT = /\b(\d+)(?:st|nd|rd|th)\s+(?:judicial\s+)?district\s+court\b|\bdistrict\s+court\s*(?:no\.?|number:?|#)\s*(\d+)/gi;
const COUNTY_NAME = /\b([A-Z][a-z]+)\s+County\b/g;

/** Every court the flag names is the same court, and it names no two counties: the forms only label it differently. */
function oneCourt(text: string): boolean {
  const courts = [
    ...[...text.matchAll(COUNTY_COURT)].map((m) => `county ${m[1]}`),
    ...[...text.matchAll(DISTRICT_COURT)].map((m) => `district ${m[1] ?? m[2]}`),
  ];
  const counties = new Set([...text.matchAll(COUNTY_NAME)].map((m) => m[1]));
  return courts.length >= 2 && new Set(courts).size === 1 && counties.size <= 1;
}

/**
 * A claim that the wait or limitations period hasn't run yet. A petition is drafted only once the
 * rules engine finds the client eligible that day, counting the wait from the verified dates, so the
 * proofreader's own arithmetic doesn't overrule it.
 */
const WAIT_NOT_RUN = /\b(?:wait(?:ing)?(?: period)?|limitations(?: period)?|period)\b[^.]*\b(?:has not|hasn't|have not|haven't|not yet|did not|didn't)\s+(?:yet\s+)?(?:elapsed|run|passed|expired|ended)\b/i;

export function screenReviewIssues<T extends { quote: string; problem: string; suggestion?: string }>(
  issues: T[],
  draft: string,
): { kept: T[]; notInDraft: T[]; outdatedLaw: T[]; blanks: T[]; cleared: T[] } {
  const { kept: quoted, dropped: notInDraft } = checkReviewIssues(issues, draft);
  const kept: T[] = [];
  const outdatedLaw: T[] = [];
  const blanks: T[] = [];
  const cleared: T[] = [];
  for (const i of quoted) {
    if (OLD_CHAPTER_55.test(`${i.problem} ${i.suggestion ?? ""}`)) outdatedLaw.push(i);
    else if (BLANK.test(i.quote)) blanks.push(i);
    else if (NO_CHANGE.test(i.suggestion ?? "") || ENDS_NO_ISSUE.test(i.problem)) cleared.push(i);
    else if (fixIsTheLine(i.quote, i.suggestion ?? "")) cleared.push(i);
    else if (/\bcourt\b/i.test(i.problem) && oneCourt(`${i.quote}\n${i.problem}\n${i.suggestion ?? ""}`)) cleared.push(i);
    else if (WAIT_NOT_RUN.test(i.problem)) cleared.push(i);
    else kept.push(i);
  }
  return { kept, notInDraft, outdatedLaw, blanks, cleared };
}
