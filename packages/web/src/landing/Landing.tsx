import type { PublicStats } from "../../server/api.ts";
import { Logo } from "../brand.tsx";
import heroRaw from "../../../../seed/hero.json?raw";
import pageImage from "../../../../seed/pages/bell-marcus/judgment-of-acquittal-p1.png";
import clientLetter from "./img/client-letter.webp";
import lawyerFiles from "./img/lawyer-files.webp";
import meetingNarrow from "./img/meeting-960.webp";
import meetingWide from "./img/meeting-1920.webp";
import {
  addDay,
  daysBetween,
  dispositionLabel,
  fmtDate,
  fmtMonthDay,
  shortCite,
  type Hero,
  type HeroFact,
} from "./format.ts";

/** The reader's real output for Marcus Bell, bundled at build time. */
export const hero: Hero = JSON.parse(heroRaw) as Hero;

const GITHUB = "https://github.com/mallelavamshi/ExpunctionAI";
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

/** Where the reader found each fact the card shows, boxed on the page in the cards' order. */
const MARKS = FACT_ROWS.flatMap(({ fact }, n) => (hero.marks.find((m) => m.field === fact.field)?.rects ?? []).map((r) => ({ n: n + 1, r })));
const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;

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

// ---------- the page ----------

export function Landing({ stats }: { stats: PublicStats | null }) {
  const median = stats?.ai.medianReadSeconds ?? null;
  const remedy = RESULT.remedy.charAt(0).toUpperCase() + RESULT.remedy.slice(1);
  const waitsOn = RESULT.unconfirmed === 1 ? "1 fact is" : `${RESULT.unconfirmed} facts are`;
  const statusText = RESULT.status === "eligible" ? "Eligible now" : RESULT.status === "confirm_facts" ? `Eligible once ${waitsOn} confirmed` : RESULT.title;
  const available = RESULT.status === "eligible" || RESULT.status === "confirm_facts";

  return (
    <>
      <header className="hero">
        <img
          className="hero-photo"
          src={meetingWide}
          srcSet={`${meetingNarrow} 960w, ${meetingWide} 1920w`}
          sizes="(max-width: 760px) 100vw, 82vw"
          width={1920}
          height={1080}
          fetchPriority="high"
          alt="A defense lawyer at her desk shows a former client a court form"
        />
        <div className="hero-shade" aria-hidden="true" />
        <div className="bar">
          <a className="brand" href="/">
            <Logo size={30} />
          </a>
          <nav>
            <a href="#how">How it works</a>
            <a href={GITHUB}>GitHub</a>
            <a className="btn btn-go" href="/app/">
              Open the dashboard
            </a>
          </nav>
        </div>

        <div className="stage solo">
          <div>
            <span className="tex">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
              </svg>
              For law firms
            </span>
            <h1>Nobody makes the first move. Expunction AI does.</h1>
            <p className="lede">
              Clients don't know to ask. Attorneys don't want to sell. Expunction AI tracks the day each former client qualifies, reaches out
              in your name, and has the expunction (expungement) petition ready for your one-click approval.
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

        </div>
        <div className="hero-tail" />
      </header>

      <section className="readout" aria-labelledby="read-h">
        <div className="readout-in">
          <div>
            <h2 id="read-h">It reads the court papers for you</h2>
            <p>
              Every fact comes with the exact words that show it, checked against the page, and the law is applied in code. This judgment was
              read in {hero.seconds} seconds.
            </p>
          </div>
            <div className="proof" aria-label="A sample court order read by Expunction AI">
              <figure className="paper page">
                <div className="sheet">
                  <img src={pageImage} width={hero.image.width} height={hero.image.height} alt="The judgment of acquittal by jury in Marcus Bell's file, on the court's standard judgment form" />
                  {MARKS.map(({ n, r }, i) => (
                    <span key={i} className="hl" data-n={String(n)} style={{ left: pct(r[0]), top: pct(r[1]), width: pct(r[2] - r[0]), height: pct(r[3] - r[1]) }} />
                  ))}
                </div>
                <figcaption className="foot">Fictional test document. No real person or case.</figcaption>
              </figure>
  
              <div className="facts">
                {FACT_ROWS.map(({ label, fact }) => (
                  <div className="fact" key={label}>
                    <div className="k">{label}</div>
                    <div className="v">{factValue(fact)}</div>
                    {fact.verification === "verified" ? <div className="q">✓ Quote found on page {fact.page}</div> : <div className="q">A lawyer confirms it on page {fact.page}</div>}
                  </div>
                ))}
              </div>
  
              <div className="verdict">
                <span className="st">● {statusText}</span>
                <div className="big">
                  {available ? `${remedy}, available since ${fmtDate(RESULT.eligibleOn)}` : RESULT.title}
                </div>
                <div className="rule">
                  {shortCite(RESULT.cite)}, {RESULT.title}
                </div>
                <div className="how">
                  <span>Read in {hero.seconds} seconds</span>
                  <span>Rule applied as written</span>
                </div>
              </div>
            </div>
        </div>
      </section>

      <section className="move" aria-labelledby="move-h">
        <div className="move-in">
          <h2 id="move-h">Calling a former client feels like selling. So nobody calls.</h2>
          <p>
            Expunction AI reaches out for you, only to your own former clients, on the day each one qualifies. When they say yes, you get a
            one-page summary and a petition waiting for your approval.
          </p>
        </div>
        <div className="pair">
          <figure>
            <img src={lawyerFiles} width={1100} height={733} loading="lazy" decoding="async" alt="A lawyer working late pulls a thick folder from a box of old case files" />
            <figcaption>
              <strong>For the firm.</strong> New matters from people who already trust you, with no cold selling. Every closed file is read,
              and each client who qualifies lands in one pipeline, from the first email to the signed order.
            </figcaption>
          </figure>
          <figure>
            <img src={clientLetter} width={1100} height={733} loading="lazy" decoding="async" alt="A man in his kitchen reads a letter, smiling with relief" />
            <figcaption>
              <strong>For the client.</strong> A second chance they didn't know they had: the record that blocks jobs, housing and licenses,
              taken to court by the attorney they already know.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="firm">
        <div>
          <h2>A firm already using it, ready for you to explore</h2>
          {stats ? (
            <>
              <p>
                The dashboard opens on a sample defense firm with <strong>{stats.clients} former clients</strong> already
                checked. <strong>{stats.eligibleNow} can file today</strong>, {stats.upcoming.length} more qualify in the next 90 days, and the
                firm is somewhere in the middle of every step: emails out to {stats.contacted} clients, {stats.saidYes} said yes,{" "}
                {stats.filed} petitions filed, {stats.granted} orders granted.
              </p>
              <p>
                {stats.unread} more clients are waiting in Import, unread. Pick one and watch the file being read
                {median !== null ? ` in about ${Math.round(median)} seconds` : ""}.
              </p>
            </>
          ) : (
            <>
              <p>
                The dashboard opens on a sample defense firm with its former clients already checked. Some can file today, more
                qualify soon, and the firm is somewhere in the middle of every step: emails out, clients who said yes, petitions filed,
                orders granted.
              </p>
              <p>More clients are waiting in Import, unread. Pick one and watch the file being read.</p>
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
            <p>Every page is sorted and each fact pulled out with the exact words that show it. Those words are then checked against the page itself.</p>
            <div className="art">
              <q>{DISPOSITION_QUOTE}</q>
              <br />
              <span className="ok">Verified</span> on page {DISPOSITION?.page} of the judgment
            </div>
          </div>
          <div className="step">
            <div className="n">2</div>
            <h3>Apply the law</h3>
            <p>Expunction and record-sealing rules run in code, with the statute cited and the waiting period counted.</p>
            <div className="art">
              {RESULT.title}
              <br />
              <strong>Eligible {fmtDate(RESULT.eligibleOn)}</strong>, {shortCite(RESULT.cite)}
            </div>
          </div>
          <div className="step">
            <div className="n">3</div>
            <h3>Reach the client</h3>
            <p>One email in your name and tone, approved once. Each client's copy carries only their first name, checks keep case details out, and nothing goes out until you send it.</p>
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
            <p>When the client says yes and pays, the official forms are filled from verified facts and checked. You review and approve; nothing is filed without you. Then it's tracked to the judge's order.</p>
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
              <dt>The law decides eligibility</dt>
              <dd>
                The rules are written as code from the statutes themselves. The same facts on the same day
                always give the same answer.
              </dd>
            </div>
            <div>
              <dt>Nothing goes out unchecked</dt>
              <dd>
                Emails and petitions wait for your approval. The plain explanation a client reads is checked against their result before they
                see it.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="end">
        <div className="end-in">
          <h2>Clear records without cold calls.</h2>
          <a className="btn btn-go" href="/app/">
            Open the dashboard
          </a>
        </div>
      </section>
      <footer>
        <Logo size={22} />
        <span>Every person, case and document here is fictional, and the photos are illustrations. A screening aid: a lawyer reviews every result before anything is filed.</span>
      </footer>
    </>
  );
}
