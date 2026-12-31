import { describe, expect, test } from "bun:test";

import { formatDate, formatDateTime, formatNumber, formatPercent } from "../lib/format.ts";

// holistic: Chrome has no Icelandic Intl data, so `is` is formatted by hand.
const at = new Date(Date.UTC(2027, 0, 17, 9, 5, 7));
const utc = (options, value = at) => formatDate(value, "is", { timeZone: "UTC", ...options });
const fields = (options) => utc({ dateStyle: undefined, ...options });

describe("Icelandic dates", () => {
  test("date styles", () => {
    expect(utc({})).toBe("17. jan. 2027");
    expect(utc({ dateStyle: "full" })).toBe("sunnudagur, 17. janúar 2027");
    expect(utc({ dateStyle: "long" })).toBe("17. janúar 2027");
    expect(utc({ dateStyle: "short" })).toBe("17.1.2027");
  });

  test("field options", () => {
    expect(fields({ month: "short", day: "numeric" })).toBe("17. jan.");
    expect(fields({ weekday: "short", month: "short", day: "numeric" })).toBe("sun., 17. jan.");
    expect(fields({ month: "long", year: "numeric" })).toBe("janúar 2027");
    expect(fields({ day: "2-digit", month: "2-digit", year: "numeric" })).toBe("17.01.2027");
    expect(fields({ weekday: "long" })).toBe("sunnudagur");
    expect(fields({})).toBe("17.1.2027");
  });

  test("times are 24-hour", () => {
    const options = { timeZone: "UTC" };
    expect(formatDateTime(at, "is", options)).toBe("17. jan. 2027, 09:05");
    expect(formatDateTime(at, "is-IS", { ...options, dateStyle: "long" })).toBe("17. janúar 2027 kl. 09:05");
    expect(fields({ hour: "numeric", minute: "2-digit" })).toBe("09:05");
    expect(utc({ dateStyle: undefined, timeStyle: "medium" })).toBe("09:05:07");
  });

  test("every month and weekday", () => {
    const months = Array.from({ length: 12 }, (_, m) =>
      utc({ dateStyle: undefined, month: "long" }, new Date(Date.UTC(2027, m, 1))));
    expect(months.join(" ")).toBe("janúar febrúar mars apríl maí júní júlí ágúst september október nóvember desember");
    const days = Array.from({ length: 7 }, (_, d) =>
      utc({ dateStyle: undefined, weekday: "short" }, new Date(Date.UTC(2027, 0, 17 + d))));
    expect(days.join(" ")).toBe("sun. mán. þri. mið. fim. fös. lau.");
  });

  test("without a zone the visitor's local day is used", () => {
    expect(formatDate(new Date(2027, 0, 17, 23, 30), "is", { dateStyle: "long" })).toBe("17. janúar 2027");
  });

  test("never asks Intl for Icelandic, and bad input doesn't throw", () => {
    const Original = Intl.DateTimeFormat;
    Intl.DateTimeFormat = function () {
      throw new Error("Intl used");
    };
    try {
      expect(formatDate(new Date(2027, 0, 17), "is")).toBe("17. jan. 2027");
      expect(formatDate("not a date", "is")).toBe("Invalid Date");
    } finally {
      Intl.DateTimeFormat = Original;
    }
  });
});

describe("Icelandic numbers", () => {
  test("decimal comma and thousands dot", () => {
    expect(formatNumber(12500.5, "is")).toBe("12.500,5");
    expect(formatPercent(0.5, "is")).toBe("50%");
    expect(formatPercent(0.125, "is", { maximumFractionDigits: 1 })).toBe("12,5%");
  });
});
