import { describe, expect, it } from "vitest";
import { formatShortfall } from "./shortfall";

describe("purchase shortfalls", () => {
  it.each([[.01, "<1"], [.5, "<1"], [1, "1"], [1.2, "2"], [0, "0"]] as const)("keeps a missing %s dirt visible as %s", (value, label) => {
    expect(formatShortfall(value)).toBe(label);
  });
});
