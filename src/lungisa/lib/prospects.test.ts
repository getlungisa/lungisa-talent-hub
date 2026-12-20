import { describe, expect, it } from "vitest";
import { whatsappLink } from "./prospects";

describe("whatsappLink", () => {
  it("builds a wa.me link with the message encoded", () => {
    expect(whatsappLink("27821234567", "Hi there & welcome?")).toBe(
      "https://wa.me/27821234567?text=Hi%20there%20%26%20welcome%3F",
    );
  });

  it("omits text when there is no message", () => {
    expect(whatsappLink("27821234567", "  ")).toBe("https://wa.me/27821234567");
    expect(whatsappLink("27821234567", null)).toBe("https://wa.me/27821234567");
  });

  it.each([null, "", "+27821234567", "0821234567", "27 82 123 4567", "27abc", "1234567"])(
    "rejects %s",
    (number) => {
      expect(whatsappLink(number, "Hi")).toBeNull();
    },
  );
});
