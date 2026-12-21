/** On the hosted sample site the client page shows a fictional client's last name and birth date, so a visitor can try it. */
import { describe, expect, it } from "vitest";
import { loadStore, saveStore } from "../server/repo.ts";
import { browser, setup, type Setup } from "./helpers.ts";

type Hello = { firstName: string; sample: { lastName: string; dateOfBirth: string } | null };

async function linkFor(t: Setup, caseId: string) {
  const a = browser(t);
  expect((await a.req(`/api/outreach/${caseId}/draft`, { method: "POST" })).status).toBe(200);
  const sent = await a.req(`/api/outreach/${caseId}/send`, { method: "POST" });
  expect(sent.status).toBe(200);
  const { token } = (await sent.json()) as { token: string };
  return { a, token };
}
const hello = async (t: Setup, token: string) => (await (await t.raw(`/api/portal/${token}`)).json()) as Hello;

describe("the sample client's details on the client page", () => {
  it("shows a fictional client's last name and birth date on the hosted sample site", async () => {
    const t = await setup({ HOSTED: "1" });
    const { a, token } = await linkFor(t, "bhatt-anish");
    const dob = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.judgment.person.dateOfBirth;
    expect(dob).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await hello(t, token)).sample).toEqual({ lastName: "Bhatt", dateOfBirth: dob });
  });

  it("shows nothing on a firm's own site", async () => {
    const t = await setup();
    const { token } = await linkFor(t, "bhatt-anish");
    expect((await hello(t, token)).sample).toBeNull();
  });

  it("never shows the details of a client whose papers were uploaded", async () => {
    const t = await setup({ HOSTED: "1" });
    const { a, token } = await linkFor(t, "bhatt-anish");
    const before = await loadStore(t.env.DB, a.ws!);
    const after = structuredClone(before);
    after.imports.push({ id: "imp_upload1", folder: "upload", caseId: "bhatt-anish", startedAt: "2026-12-20T00:00:00.000Z", status: "done", progress: [] });
    await saveStore(t.env.DB, a.ws!, before, after);
    expect((await hello(t, token)).sample).toBeNull();
  });
});
