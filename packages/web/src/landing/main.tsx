import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/700.css";
import "@fontsource-variable/source-serif-4";
import "@fontsource/schibsted-grotesk/600.css";
import "@fontsource/schibsted-grotesk/700.css";
import type { PublicStats } from "../../server/api.ts";
import { Landing } from "./Landing.tsx";
import "./landing.css";

const root = createRoot(document.getElementById("root")!);
root.render(<Landing stats={null} />);
fetch("/api/public/stats")
  .then((r) => (r.ok ? (r.json() as Promise<PublicStats>) : Promise.reject(new Error("no stats"))))
  .then((stats) => root.render(<Landing stats={stats} />))
  .catch(() => {
    // A failed fetch leaves the page as it rendered: the copy without numbers.
  });
