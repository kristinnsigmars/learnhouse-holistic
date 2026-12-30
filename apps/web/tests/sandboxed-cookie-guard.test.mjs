// In an iframe sandboxed without allow-same-origin, reading document.cookie
// throws a SecurityError. The language detector's cookie lookup didn't catch
// it, so i18n init failed and embedded activities rendered an empty frame.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("cookie access in sandboxed frames", () => {
  // holistic: the language is fixed, so i18n has no detector and no cookie use.
  test("i18n init reads no cookies", () => {
    const src = read("../lib/i18n.ts");
    expect(src).not.toMatch(/document\.cookie|LanguageDetector/);
  });

  for (const file of ["../public/dir-init.js", "../lib/direction.ts"]) {
    test(`${file.replace("../", "")} reads the language cookie inside try`, () => {
      const src = read(file);
      expect(src).toMatch(/try \{\s*cookie = document\.cookie\.match\(/);
    });
  }
});
