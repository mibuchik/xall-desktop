import { describe, expect, it } from "vitest";
import { buildModelIdentityAnchor } from "../electron/apiClient";

describe("apiClient model identity anchor", () => {
  it("returns XaLLmi LeM (9B) identity anchor for LeM models", () => {
    const prompt = buildModelIdentityAnchor("xallmi-lem");
    expect(prompt).toContain("XaLLmi LeM (9B)");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("64K");
  });

  it("returns XaLLbi IoN (35B-A3B) identity anchor for IoN models", () => {
    const prompt = buildModelIdentityAnchor("xallbi-ion");
    expect(prompt).toContain("XaLLbi IoN (35B-A3B)");
    expect(prompt).toContain("XaLL AI");
    expect(prompt).toContain("64K");
  });
});
