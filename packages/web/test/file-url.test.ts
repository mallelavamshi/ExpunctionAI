import { describe, expect, it } from "vitest";
import { fileUrl } from "../src/api.ts";

describe("links to a case's source files", () => {
  it("opens a PDF at the page", () => {
    expect(fileUrl("quintero-rosa", "order-of-dismissal.pdf", 2)).toBe("/api/files/quintero-rosa/order-of-dismissal.pdf#page=2");
  });

  it("opens an uploaded photo or scan as the image itself", () => {
    expect(fileUrl("quintero-rosa", "photo.jpg", 1)).toBe("/api/files/quintero-rosa/photo.jpg");
    expect(fileUrl("quintero-rosa", "scan.PNG", 1)).toBe("/api/files/quintero-rosa/scan.PNG");
  });
});
