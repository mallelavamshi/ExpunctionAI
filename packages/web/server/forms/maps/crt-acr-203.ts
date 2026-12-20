/** CRT-ACR-203: Order Granting Expunction (Dismissed or quashed, with additional arrests where no charges were filed). Same body as CRT-ACR-202, with the extra-arrest exhibit boxes. */
import type { FormMap } from "../maps.ts";
import crtAcr202 from "./crt-acr-202.ts";

export default {
  fields: {
    ...crtAcr202.fields,
    "Additional arrest check 2": { label: "Entitled to expunction of the second attached arrest", section: "4. Additional arrests", check: (d) => d.arrests.length >= 3 },
    "Additional arrest check 3": { label: "Entitled to expunction of the third attached arrest", section: "4. Additional arrests", check: (d) => d.arrests.length >= 4 },
  },
  unmapped: {
    ...crtAcr202.unmapped,
    Text620: "no fourth arresting agency in the file",
    Text630: "no fourth arresting agency in the file",
    Text640: "no fourth arresting agency in the file",
    "Check Box Exhibit 4": "the second set of exhibit boxes; which applies is the lawyer's call",
    "Check Box Exhibit 5": "the second set of exhibit boxes; which applies is the lawyer's call",
    "Check Box Exhibit 6": "the second set of exhibit boxes; which applies is the lawyer's call",
    ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`Text Agency ${i + 16}`, "no additional agency in the file"] as const)),
    ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`Text Agency ${[100, 110, 120, 130, 140, 150][i]}`, "no additional agency in the file"] as const)),
  },
} satisfies FormMap;
