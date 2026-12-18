export type TourStep = { id: string; route: string; target: string; title: string; body: string };

export const STEPS: TourStep[] = [
  {
    id: "home-tiles",
    route: "#/",
    target: "home-tiles",
    title: "Today's work, counted from the files",
    body: "Each number comes from the eligibility rules running on your former clients' court papers: who can file now, who qualifies soon, and what needs you before anything goes out.",
  },
  {
    id: "home-chart",
    route: "#/",
    target: "home-chart",
    title: "Who becomes eligible, and when",
    body: 'Each step is a client whose waiting period ends in the next 90 days. The rules run in code every time the page loads, so try "+1 week" in the top bar and watch a client move into eligible now.',
  },
  {
    id: "library",
    route: "#/library",
    target: "library",
    title: "Every closed case, judged",
    body: "Each row is a former client's file: how the case ended and what Texas law allows now. Open any client to see the facts behind the result.",
  },
  {
    id: "case-facts",
    route: "#/cases/hargrove-daniel",
    target: "case-facts",
    title: "Every fact quotes its page",
    body: "Nexus Auto read these facts from the client's PDFs, and code checked that each quote is really on the page. Facts read from a scan wait for your confirmation before they count.",
  },
  {
    id: "import",
    route: "#/import",
    target: "import",
    title: "Read a new client's file live",
    body: "These clients haven't been read yet. Pick one and Nexus Auto sorts every page and pulls out the facts in a few seconds. The result joins your library like any other case.",
  },
  {
    id: "outreach-draft",
    route: "#/outreach?tab=drafts",
    target: "outreach-draft",
    title: "A first email that gives nothing away",
    body: "Nexus Auto wrote this draft from the client's first name alone. Code checked it for case details, dates and legal words, and it goes nowhere until you approve it.",
  },
  {
    id: "inbox",
    route: "#/inbox",
    target: "inbox",
    title: "The client's side",
    body: "Each approved email carries a private link. The client confirms who they are, reads a plain explanation of their result, says yes and pays, and each step shows up here.",
  },
  {
    id: "petition",
    route: "#/petitions/whitfield-dana__c1__expunction",
    target: "petition",
    title: "A petition from verified facts",
    body: "The official court forms are filled field by field from the verified facts and the firm's agency directory, with the dismissal order attached as an exhibit. Nexus Auto proofreads the filled values, and any field still waiting for you keeps it from being marked ready to file.",
  },
  {
    id: "court",
    route: "#/court",
    target: "court",
    title: "From filing to the judge's order",
    body: "Filed petitions, hearing dates and the judge's orders, for every client the firm is helping.",
  },
  {
    id: "ai-log",
    route: "#/ai",
    target: "ai-log",
    title: "Every AI step, on the record",
    body: "Each call to Fireworks Nexus Auto is logged with the model that answered, how long it took and what code checked. Eligibility itself never uses AI.",
  },
];

/** The opening offer, worded as in the mock. */
export const OFFER = {
  title: "Take a quick tour?",
  body: "You're looking at a sample defense firm partway through its work. The tour shows how it finds former clients who can clear their record, reaches them and files, in 10 short steps.",
  bullets: ["Read a new client's file live with Nexus Auto", "See each step from first email to the judge's order", "Skip or step back at any point"],
};

export type TourAction = "start" | "next" | "back" | "skip" | "close";
export type TourState = { open: boolean; i: number };

export function tourReducer(state: TourState, a: TourAction): TourState {
  switch (a) {
    case "start":
      return { open: true, i: 0 };
    case "next":
      return state.i >= STEPS.length - 1 ? { open: false, i: 0 } : { open: true, i: state.i + 1 };
    case "back":
      return { open: true, i: Math.max(0, state.i - 1) };
    case "skip":
    case "close":
      return { open: false, i: 0 };
  }
}
