import { beforeEach, describe, expect, it } from "vitest";
import {
    forgetSharedEmojiRoom,
    knownSharedEmojiRoom,
    parseSharedEmojiAlias,
    rememberSharedEmojiRoom,
    sharedEmojiAliasFor,
} from "./sharedEmojiRoom";

const ME = "@me:example.org";
const ALIAS = "#emoji:example.org";

describe("parseSharedEmojiAlias", () => {
    it("accepts a room address", () => {
        expect(parseSharedEmojiAlias(` ${ALIAS} `)).toBe(ALIAS);
        expect(parseSharedEmojiAlias("#emoji:localhost:8448")).toBe(
            "#emoji:localhost:8448",
        );
    });

    it("drops anything else", () => {
        for (const value of [
            undefined,
            true,
            "",
            "emoji",
            "#emoji",
            "!abc:example.org",
            "#a b:example.org",
            `#${"a".repeat(260)}:example.org`,
        ])
            expect(parseSharedEmojiAlias(value)).toBeUndefined();
    });
});

describe("sharedEmojiAliasFor", () => {
    it("applies to accounts on the room's server only", () => {
        expect(sharedEmojiAliasFor(ALIAS, ME)).toBe(ALIAS);
        expect(sharedEmojiAliasFor(ALIAS, "@me:Example.ORG")).toBe(ALIAS);
        expect(sharedEmojiAliasFor(ALIAS, "@me:matrix.org")).toBeNull();
        expect(sharedEmojiAliasFor(ALIAS, "@me:example.org:8448")).toBeNull();
    });

    it("is off without a setting or an account", () => {
        expect(sharedEmojiAliasFor(undefined, ME)).toBeNull();
        expect(sharedEmojiAliasFor(ALIAS, null)).toBeNull();
    });
});

describe("the remembered room", () => {
    beforeEach(() => {
        localStorage.clear();
        forgetSharedEmojiRoom(ME);
    });

    it("is kept per account", () => {
        rememberSharedEmojiRoom(ME, ALIAS, "!a:example.org");
        expect(knownSharedEmojiRoom(ME, ALIAS)).toBe("!a:example.org");
        expect(knownSharedEmojiRoom("@you:example.org", ALIAS)).toBeNull();
    });

    it("no longer counts once another room is configured", () => {
        rememberSharedEmojiRoom(ME, ALIAS, "!a:example.org");
        expect(knownSharedEmojiRoom(ME, "#other:example.org")).toBeNull();
    });

    it("ignores a damaged entry", () => {
        localStorage.setItem(`zam_shared_emoji_room:${ME}`, "{oops");
        expect(knownSharedEmojiRoom(ME, ALIAS)).toBeNull();
    });
});
