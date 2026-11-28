import { describe, expect, it } from "vitest";
import { pkr, short, toMinor } from "../format";

describe("toMinor (money parsing, no floats)", () => {
  it.each([
    ["10,000,000.00", 1_000_000_000],
    ["10000000", 1_000_000_000],
    ["5,084,745.76", 508_474_576],
    ["0.5", 50],
    ["0.05", 5],
    ["", 0],
    ["1 234.5", 123_450],
  ])("%s -> %d paisa", (input, expected) => expect(toMinor(input)).toBe(expected));

  it("does not suffer float rounding (0.29 * 100 = 28.999… in JS)", () => {
    expect(toMinor("0.29")).toBe(29);
    expect(toMinor("1,525,423.72")).toBe(152_542_372);
  });
});

describe("display helpers", () => {
  it("formats PKR from paisa", () => {
    expect(pkr(800_000_000)).toBe("PKR 8,000,000");
    expect(pkr(null)).toBe("—");
  });
  it("shortens hashes", () => {
    expect(short("0x4ef8a53e0dc28b514f052a981b8d3a0ba3039c613393d5ca7656d974c8487ca2")).toBe("0x4ef8a5…7ca2");
    expect(short(undefined)).toBe("—");
  });
});
