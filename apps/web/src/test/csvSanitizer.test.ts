import { describe, it, expect } from "vitest";
import { csvCell, sanitizeCsvCell } from "../lib/csv";

describe("CSV Formula Injection Defense", () => {
  it("leaves normal alphanumeric strings and numbers untouched", () => {
    expect(csvCell("Regular Product")).toBe("Regular Product");
    expect(csvCell(12345)).toBe("12345");
    expect(csvCell("SKU-9920")).toBe("SKU-9920");
    expect(csvCell("")).toBe("");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes cells containing commas, double quotes, and newlines", () => {
    expect(csvCell('Shirt, "Blue"')).toBe('"Shirt, ""Blue"""');
    expect(csvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });

  it("neutralizes formula trigger characters (=, +, -, @, tab, cr)", () => {
    // Formula triggers must be prefixed with a single quote '
    expect(csvCell("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(csvCell("+1234567890")).toBe("'+1234567890");
    expect(csvCell("-@calc")).toBe("'-@calc");
    expect(csvCell("@username")).toBe("'@username");
    expect(csvCell("\tTabPrefix")).toBe("'\tTabPrefix");
  });

  it("neutralizes formula triggers even with leading whitespace", () => {
    expect(csvCell("  =cmd|' /C calc'!A0")).toBe("'  =cmd|' /C calc'!A0");
  });

  it("handles formula triggers with commas and quotes safely", () => {
    expect(csvCell('=cmd,"malicious"')).toBe('"\'=cmd,""malicious"""');
  });

  it("provides standalone sanitizeCsvCell function", () => {
    expect(sanitizeCsvCell("=1+1")).toBe("'=1+1");
    expect(sanitizeCsvCell("normal text")).toBe("normal text");
  });
});
