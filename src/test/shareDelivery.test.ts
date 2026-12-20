import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("private share delivery", () => {
  it("serves generic metadata before the app fallback and avoids indexing or referrers", () => {
    const redirects = read("public/_redirects");
    expect(redirects.indexOf("/p/* /share.html 200")).toBeGreaterThanOrEqual(0);
    expect(redirects.indexOf("/p/* /share.html 200")).toBeLessThan(redirects.indexOf("/* /index.html 200"));
    const html = read("share.html");
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
    expect(html).toContain('<meta name="referrer" content="no-referrer"');
    expect(html).toContain('<meta property="og:title" content="A Lungisa candidate profile"');
    expect(html).toContain('<meta property="og:image" content="https://app.lungisa.co/og-share-preview-1200x630.png"');
    expect(html).toContain('<meta property="og:image:width" content="1200"');
    expect(html).toContain('<meta property="og:image:height" content="630"');
    expect(read("public/_headers")).toContain("Cache-Control: no-store");
  });
});
