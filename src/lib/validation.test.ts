import { describe, expect, it } from "vitest";
import { friendlyError, safeReturnPath, validateEmail, validateOnboarding, validatePassword, validateSignUp } from "./validation";

describe("validatePassword", () => {
  it.each([
    ["Short1a", "Use at least 10 characters."],
    ["alllowercase123", "Include an uppercase letter."],
    ["ALLUPPERCASE123", "Include a lowercase letter."],
    ["NoDigitsHereAtAll", "Include a digit."],
  ])("rejects %s", (pw, msg) => expect(validatePassword(pw)).toBe(msg));
  it("accepts a strong password", () => expect(validatePassword("Correct1Horse")).toBeNull());
});

describe("validateEmail", () => {
  it("rejects bad addresses", () => {
    expect(validateEmail("")).not.toBeNull();
    expect(validateEmail("nope")).not.toBeNull();
    expect(validateEmail("a@b")).not.toBeNull();
  });
  it("accepts a normal address", () => expect(validateEmail(" guest@example.com ")).toBeNull());
});

describe("validateSignUp / validateOnboarding", () => {
  it("collects every field error", () => {
    expect(Object.keys(validateSignUp({ displayName: "", email: "x", password: "y" })).sort()).toEqual(["displayName", "email", "password"]);
    expect(validateSignUp({ displayName: "Ada", email: "ada@example.com", password: "Correct1Horse" })).toEqual({});
  });
  it("requires org and property names", () => {
    const e = validateOnboarding({ orgName: "", propertyName: " ", timezone: "America/New_York", currency: "USD" });
    expect(e.orgName).toBeTruthy();
    expect(e.propertyName).toBeTruthy();
    expect(e.timezone).toBeUndefined();
    expect(validateOnboarding({ orgName: "Acme", propertyName: "Main", timezone: "UTC", currency: "usd" }).currency).toBeTruthy();
  });
});

describe("safeReturnPath", () => {
  it("allows same-origin app paths", () => expect(safeReturnPath("/rooms?x=1")).toBe("/rooms?x=1"));
  it.each(["//evil.com", "https://evil.com", "/\\evil", "javascript:alert(1)", "/login", "/auth/callback", "", null, undefined])("rejects %s", (p) =>
    expect(safeReturnPath(p as string)).toBeNull(),
  );
});

describe("friendlyError", () => {
  it("maps the 3-organization limit", () => expect(friendlyError({ message: "You have reached the maximum of 3 organizations" })).toMatch(/at most 3 organizations/));
  it("maps invalid credentials", () => expect(friendlyError({ message: "Invalid login credentials" })).toBe("Email or password is incorrect."));
  it("never leaks unknown internals", () => expect(friendlyError(new Error("PGRST301 at /usr/src/stack.js:12"))).toBe("Something went wrong. Please try again."));
});
