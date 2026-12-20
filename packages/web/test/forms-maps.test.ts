import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MAPS } from "../server/forms/maps.ts";

const REPO = resolve(import.meta.dirname, "../../..");
/** forms/ready/index.json: built by `pnpm forms` (see scripts/forms.ts). */
const index = JSON.parse(readFileSync(join(REPO, "forms", "ready", "index.json"), "utf8")) as { forms: Record<string, { fields: { name: string; type: string }[] }> };

describe("the form maps cover every field of every form", () => {
  it("every form in forms/ready has a map", () => {
    for (const id of Object.keys(index.forms)) expect(MAPS[id], `${id} has no map`).toBeDefined();
    for (const id of Object.keys(MAPS)) expect(index.forms[id], `${id} has a map but no form in forms/ready`).toBeDefined();
  });

  it("every mapped name exists in the form's index", () => {
    for (const [id, form] of Object.entries(index.forms)) {
      const names = new Set(form.fields.map((f) => f.name));
      for (const name of Object.keys(MAPS[id]!.fields)) expect(names.has(name), `${id} maps ${name}, which the form doesn't have`).toBe(true);
    }
  });

  it("every field in the index is mapped or listed in unmapped with a reason", () => {
    for (const [id, form] of Object.entries(index.forms)) {
      const map = MAPS[id]!;
      for (const name of new Set(form.fields.map((f) => f.name))) {
        expect(!!map.fields[name] || map.unmapped[name] !== undefined, `${id}: "${name}" is neither mapped nor listed as unmapped`).toBe(true);
      }
      for (const [name, reason] of Object.entries(map.unmapped)) {
        expect(reason.trim().length, `${id}: unmapped ${name} needs a reason`).toBeGreaterThan(5);
      }
    }
  });

  it("maps every entry with a label and a section", () => {
    for (const [id, map] of Object.entries(MAPS))
      for (const [name, entry] of Object.entries(map.fields)) {
        expect(entry.label.trim(), `${id}.${name} needs a label`).toBeTruthy();
        expect(entry.section.trim(), `${id}.${name} needs a section`).toBeTruthy();
      }
  });
});
