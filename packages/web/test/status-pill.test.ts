import { describe, expect, it } from "vitest";
import { statusPill } from "../src/lib.ts";

describe("status labels", () => {
  it("shows eligible-later results in blue, apart from eligible-now green", () => {
    expect(statusPill("waiting", "2027-01-21", "2026-12-16").tone).toBe("blue");
    expect(statusPill("eligible", "2016-05-10", "2026-12-16").tone).toBe("green");
  });
});
