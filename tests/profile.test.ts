import { describe, expect, test } from "vitest";
import { profileUrl, shortId } from "../src/utils/profile";

describe("profile urls", () => {
  test("builds encoded avatar and name urls on the official host", () => {
    const avatar = new URL(profileUrl("avatar", "a b/😀"));
    const name = new URL(profileUrl("name", "a b/😀"));

    expect(avatar.origin).toBe("https://www.free4talk.com");
    expect(avatar.pathname).toBe("/external-app-client.html");
    expect(avatar.searchParams.get("type")).toBe("avatar");
    expect(avatar.searchParams.get("id")).toBe("a b/😀");
    expect(name.searchParams.get("type")).toBe("name");
    expect(name.searchParams.get("id")).toBe("a b/😀");
  });

  test("does not add cross-profile parameters", () => {
    const url = new URL(profileUrl("avatar", "abc"));
    expect([...url.searchParams.keys()]).toEqual(["type", "id"]);
  });
});

describe("shortId", () => {
  test("keeps short ids intact", () => {
    expect(shortId("abc")).toBe("abc");
  });

  test("truncates long ids with both ends", () => {
    expect(shortId("1234567890abcdef")).toBe("1234…cdef");
  });
});
