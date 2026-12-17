import { describe, expect, it } from "vitest";
import { withPortalLinks } from "../src/lib.ts";

describe("portal links in an email body", () => {
  it("splits out each private link once, pointing at this site", () => {
    const body = "Hi Anish,\nhttp://localhost/app/#/portal/p_mxs43j67uh4omy\nThanks";
    expect(withPortalLinks(body, "https://expunction.example.workers.dev")).toEqual([
      "Hi Anish,\n",
      { token: "p_mxs43j67uh4omy", url: "https://expunction.example.workers.dev/app/#/portal/p_mxs43j67uh4omy" },
      "\nThanks",
    ]);
  });

  it("leaves a body without a link as one piece of text", () => {
    expect(withPortalLinks("No link here.", "https://a.test")).toEqual(["No link here."]);
  });
});
