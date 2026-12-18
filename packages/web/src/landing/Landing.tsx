import type { PublicStats } from "../../server/api.ts";
import heroRaw from "../../../../seed/hero.json?raw";
import { isClosedModel } from "../lib.ts";
import {
  addDay,
  daysBetween,
  dispositionLabel,
  fmtDate,
  fmtMonthDay,
  modelLabel,
  parsePaper,
  shortCite,
  withMarks,
  type Hero,
  type HeroFact,
} from "./format.ts";

/** The reader's real output for Marcus Bell, bundled at build time. */
export const hero: Hero = JSON.parse(heroRaw) as Hero;

const GITHUB = "https://github.com/mallelavamshi/ExpunctionAI";
const QUOTES = hero.facts.map((f) => f.quote);
const PAPER = parsePaper(hero.text);
const RESULT = hero.result;

const factOf = (field: string) => hero.facts.find((f) => f.field === field);
const DISPOSITION = factOf("disposition");
const DISPOSITION_QUOTE = (DISPOSITION?.quote ?? "").replace(/\.\s*$/, "");

function factValue(f: HeroFact): string {
  if (f.field === "disposition") return dispositionLabel(f.value, hero.text);
  if (f.field === "disposition_date") return fmtDate(f.value);
  return f.value;
}

const FACT_ROWS = [
  { label: "Client", fact: factOf("person_name") },
  { label: "Charge", fact: factOf("offense") },
  { label: "How it ended", fact: DISPOSITION },
  { label: "Date", fact: factOf("disposition_date") },
].filter((row): row is { label: string; fact: HeroFact } => Boolean(row.fact));

/** Text with every fact quote that occurs in it wrapped in a <mark>. */
function Marked({ text }: { text: string }) {
  return (
    <>
      {withMarks(text, QUOTES).map((part, i) =>
        typeof part === "string" ? (
          part
        ) : (
          <mark key={i} data-n={String(Math.min(part.fact + 1, 4))}>
            {part.hit}
          </mark>
        ),
      )}
    </>
  );
}

// ---------- the 90-day chart ----------

const W = 380;
const H = 150;
const X0 = 30;
const X1 = 370;
const Y_TOP = 20;
const Y_BOTTOM = 110;
const Y_AXIS = 140;
const DAYS = 90;

function EligibleChart({ stats }: { stats: PublicStats | null }) {
  const heading = (
    <>
      <div className="t">Eligible clients, next 90 days</div>
      <div className="s">Each step is a client whose waiting period ends</div>
    </>
  );
  if (!stats) {
    return (
      <figure className="chart">
        {heading}
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" aria-hidden="true" />
      </figure>
    );
  }

  const start = stats.eligibleNow;
  const steps = stats.upcoming;
  const end = start + steps.length;
  const range = Math.max(end - start, 1);
  const x = (day: number) => X0 + (Math.max(0, Math.min(DAYS, day)) / DAYS) * (X1 - X0);
  const y = (value: number) => Y_BOTTOM - ((value - start) / range) * (Y_BOTTOM - Y_TOP);

  let path = `M${X0} ${y(start)}`;
  const dots: { cx: number; cy: number }[] = [];
  steps.forEach((day, i) => {
    const at = x(daysBetween(stats.asOf, day));
    path += ` H${at} V${y(start + i + 1)}`;
    dots.push({ cx: at, cy: y(start + i + 1) });
  });
  path += ` H${X1}`;

  const ticks = end > start ? [end, Math.round((start + end) / 2), start] : [start];
  const label = `Rises from ${start} to ${end} eligible clients by ${fmtMonthDay(addDay(stats.asOf, DAYS))}`;

  return (
    <figure className="chart">
      {heading}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} className="plot">
        <g className="grid">
          {ticks.map((v) => (
            <line key={v} x1={X0} y1={y(v)} x2={X1} y2={y(v)} />
          ))}
        </g>
        <g className="axis">
          {ticks.map((v) => (
            <text key={v} x={8} y={y(v) + 4}>
              {v}
            </text>
          ))}
          <text x={x(0)} y={Y_AXIS} textAnchor="start">
            {fmtMonthDay(stats.asOf)}
          </text>
          <text x={x(DAYS / 2)} y={Y_AXIS} textAnchor="middle">
            {fmtMonthDay(addDay(stats.asOf, DAYS / 2))}
          </text>
          <text x={x(DAYS)} y={Y_AXIS} textAnchor="end">
            {fmtMonthDay(addDay(stats.asOf, DAYS))}
          </text>
        </g>
        <path className="step" d={path} />
        <g className="dots">
          {dots.map((p, i) => (
            <circle key={i} cx={p.cx} cy={p.cy} r={4} />
          ))}
        </g>
      </svg>
    </figure>
  );
}

// ---------- models ----------

function openCalls(stats: PublicStats): number {
  return stats.ai.models.filter((m) => !isClosedModel(m.model)).reduce((n, m) => n + m.calls, 0);
}

function Models({ stats }: { stats: PublicStats }) {
  const max = Math.max(1, ...stats.ai.models.map((m) => m.calls));
  return (
    <div className="models" aria-label="Models that answered the sample firm's AI steps">
      {stats.ai.models.map((m) => (
        <div className="row" key={m.model}>
          <span>{modelLabel(m.model)}</span>
          <strong>{m.calls}</strong>
          <div className="bar2">
            <span style={{ width: `${(m.calls / max) * 100}%` }} />
          </div>
        </div>
      ))}
      <div className="cap">
        {openCalls(stats)} of {stats.ai.steps} AI steps for the sample firm ran on open models.
      </div>
    </div>
  );
}

// ---------- the page ----------

export function Landing({ stats }: { stats: PublicStats | null }) {
  const median = stats?.ai.medianReadSeconds ?? null;
  const remedy = RESULT.remedy.charAt(0).toUpperCase() + RESULT.remedy.slice(1);
  const statusText = RESULT.status === "eligible" ? "Eligible now" : RESULT.title;

  const nexusCopy = [
    "Each call asks Nexus Auto for the best model for that step and records which one answered.",
    stats && median !== null ? `Reading a whole client file takes about ${Math.round(median)} seconds.` : "",
    stats && openCalls(stats) === stats.ai.steps ? "None of it is sent to a closed model." : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <header className="hero">
        <div className="bar">
          <a className="brand" href="/">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
              <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
              <path d="M7 21h10" />
              <path d="M12 3v18" />
              <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
            </svg>
            Expunction AI
          </a>
          <nav>
            <a href="#how">How it works</a>
            <a href="#nexus">Nexus Auto</a>
            <a href={GITHUB}>GitHub</a>
            <a className="btn btn-go" href="/app/">
              Open the dashboard
            </a>
          </nav>
        </div>

        <div className="stage">
          <div>
            <span className="tex">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
              </svg>
              For Texas criminal-defense firms
            </span>
            <h1>Your closed files hold clients who can clear their record today.</h1>
            <p className="lede">
              Expunction AI reads each former client's court papers, quotes the line behind every fact, and applies Texas expunction and
              nondisclosure law in code. You see who qualifies, from what day, and why. Then it helps you reach them and file.
            </p>
            <div className="ctas">
              <a className="btn btn-go" href="/app/">
                Open the dashboard
              </a>
              <a className="btn btn-quiet" href="#how">
                See how it works
              </a>
            </div>
            <p className="fine">No sign-up. You get your own copy of a sample firm, with every person and case made up.</p>
          </div>

          <div className="proof" aria-label="A sample court order read by Expunction AI">
            <article className="paper">
              <div className="cause">
                <span>
                  <Marked text={PAPER.causeNo} />
                </span>
              </div>
              <div className="cols">
                <div>
                  {PAPER.left.map((line, i) => (
                    <div key={i}>
                      <Marked text={line} />
                    </div>
                  ))}
                </div>
                <div className="sec" aria-hidden="true">
                  {PAPER.left.map((_, i) => (
                    <div key={i}>§</div>
                  ))}
                </div>
                <div>
                  {PAPER.right.map((line, i) => (
                    <div key={i}>
                      <Marked text={line} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="title">
                <Marked text={PAPER.title} />
              </div>
              {PAPER.paragraphs.map((p, i) => (
                <p key={i}>
                  <Marked text={p} />
                </p>
              ))}
              {(PAPER.signed || PAPER.judge) && (
                <div className="sig">
                  <span>{PAPER.signed && <Marked text={PAPER.signed} />}</span>
                  <span>{PAPER.judge && <Marked text={PAPER.judge} />}</span>
                </div>
              )}
              <div className="foot">Fictional test document. No real person or case.</div>
            </article>

            <div className="facts">
              {FACT_ROWS.map(({ label, fact }) => (
                <div className="fact" key={label}>
                  <div className="k">{label}</div>
                  <div className="v">{factValue(fact)}</div>
                  {fact.verification === "verified" && <div className="q">✓ Quote found on page {fact.page}</div>}
                </div>
              ))}
            </div>

            <div className="verdict">
              <span className="st">● {statusText}</span>
              <div className="big">
                {RESULT.status === "eligible" ? `${remedy}, available since ${fmtDate(RESULT.eligibleOn)}` : RESULT.title}
              </div>
              <div className="rule">
                {RESULT.cite}, {RESULT.title}
              </div>
              <div className="how">
                <span>Read by Nexus Auto in {hero.seconds} seconds</span>
                <span>Rules checked in code</span>
              </div>
            </div>
          </div>
        </div>
        <div className="hero-tail" />
      </header>

      <section className="firm">
        <div>
          <h2>A firm already using it, ready for you to explore</h2>
          {stats ? (
            <>
              <p>
                The dashboard opens on a sample {stats.firm.city} defense firm with <strong>{stats.clients} former clients</strong> already
                checked. <strong>{stats.eligibleNow} can file today</strong>, {stats.upcoming.length} more qualify in the next 90 days, and the
                firm is somewhere in the middle of every step: emails out to {stats.contacted} clients, {stats.saidYes} said yes,{" "}
                {stats.filed} petitions filed, {stats.granted} orders granted.
              </p>
              <p>
                {stats.unread} more clients are waiting in Import, unread. Pick one and watch Nexus Auto read the file
                {median !== null ? ` in about ${Math.round(median)} seconds` : ""}.
              </p>
            </>
          ) : (
            <>
              <p>
                The dashboard opens on a sample Houston defense firm with its former clients already checked. Some can file today, more
                qualify soon, and the firm is somewhere in the middle of every step: emails out, clients who said yes, petitions filed,
                orders granted.
              </p>
              <p>More clients are waiting in Import, unread. Pick one and watch Nexus Auto read the file.</p>
            </>
          )}
        </div>
        <EligibleChart stats={stats} />
      </section>

      <section className="steps" id="how">
        <h2>From a box of old files to a signed order</h2>
        <div className="rail">
          <div className="step">
            <div className="n">1</div>
            <h3>Read the file</h3>
            <p>Nexus Auto sorts every page and pulls out each fact with the exact words that show it. Code then checks those words are really on the page.</p>
            <div className="art">
              <q>{DISPOSITION_QUOTE}</q>
              <br />
              <span className="ok">Verified</span> on page {DISPOSITION?.page} of the judgment
            </div>
          </div>
          <div className="step">
            <div className="n">2</div>
            <h3>Apply the law</h3>
            <p>Chapter 55A and Chapter 411 rules run in code, with the article cited and the waiting period counted.</p>
            <div className="art">
              {RESULT.title}
              <br />
              <strong>Eligible {fmtDate(RESULT.eligibleOn)}</strong>, {shortCite(RESULT.cite)}
            </div>
          </div>
          <div className="step">
            <div className="n">3</div>
            <h3>Reach the client</h3>
            <p>Nexus Auto drafts the first email. Safety checks keep case details out of it, and nothing goes out until you approve it.</p>
            <div className="art">
              <span className="ok">✓</span> No case details
              <br />
              <span className="ok">✓</span> One private link
              <br />
              <span className="ok">✓</span> A way to opt out
            </div>
          </div>
          <div className="step">
            <div className="n">4</div>
            <h3>File and follow through</h3>
            <p>The petition is drafted from verified facts, proofread by Nexus Auto, and tracked from filing to the judge's order.</p>
            <div className="art">
              Petitioner was arrested on <span className="blank">[arrest date]</span>
              <br />
              Filed, then <strong>granted</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="safe">
        <div className="safe-in">
          <h2>Built so a lawyer can sign off on it</h2>
          <dl>
            <div>
              <dt>Every fact points to its page</dt>
              <dd>Each fact links to the PDF page and the quote it came from. Facts read from a scan wait for your confirmation before they count.</dd>
            </div>
            <div>
              <dt>No AI decides eligibility</dt>
              <dd>
                The rules are written as code from the Code of Criminal Procedure and the Government Code. The same facts on the same day
                always give the same answer.
              </dd>
            </div>
            <div>
              <dt>Nothing goes out unchecked</dt>
              <dd>
                Emails and petitions wait for your approval. The plain explanation a client reads is checked in code against their result before
                they see it, and every AI step is logged with the model that served it.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="nexus" id="nexus">
        <div>
          <h2>Every AI step runs on Fireworks Nexus Auto</h2>
          <p>{nexusCopy}</p>
        </div>
        {stats && <Models stats={stats} />}
      </section>

      <section className="end">
        <div className="end-in">
          <h2>See who your firm could help this week.</h2>
          <a className="btn btn-go" href="/app/">
            Open the dashboard
          </a>
        </div>
      </section>
      <footer>
        <span>Every person, case and document here is fictional. A screening aid: a lawyer reviews every result before anything is filed.</span>
        <span>Built for the Fireworks Ultra-fast Buildathon, December 2026</span>
      </footer>
    </>
  );
}
