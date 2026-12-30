import { beforeEach, describe, expect, it } from "vitest";
import {
    emojiManagers,
    everyoneMayAddEmoji,
    forgetSharedEmojiRoom,
    knownSharedEmojiRoom,
    parseSharedEmojiAlias,
    rememberSharedEmojiRoom,
    sharedEmojiAliasFor,
    sharedEmojiRoomOptions,
    withEmojiForEveryone,
    withEmojiManager,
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

describe("who may add emoji", () => {
    const levels = {
        ...sharedEmojiRoomOptions(ALIAS, "Emoji").power_level_content_override,
        users: { "@owner:x": 100 },
    };

    it("starts with only the one who set the room up", () => {
        expect(everyoneMayAddEmoji(levels)).toBe(false);
        expect(emojiManagers(levels)).toEqual(["@owner:x"]);
    });

    it("can be given to someone and taken away", () => {
        const given = { ...levels, ...withEmojiManager(levels, "@a:x", true) };
        expect(emojiManagers(given)).toEqual(["@owner:x", "@a:x"]);
        // No more than that.
        expect(given.users).toEqual({ "@owner:x": 100, "@a:x": 50 });
        expect(withEmojiManager(given, "@a:x", false)).toEqual({
            users: { "@owner:x": 100 },
        });
    });

    it("can be given to everyone and taken away", () => {
        const open = { ...levels, ...withEmojiForEveryone(levels, true) };
        expect(everyoneMayAddEmoji(open)).toBe(true);
        const closed = { ...open, ...withEmojiForEveryone(open, false) };
        expect(closed).toEqual(levels);
    });

    it("goes by the room's own levels when it was made by hand", () => {
        const made = {
            state_default: 60,
            events: { "m.reaction": 50 },
            users: { "@a:x": 50, "@b:x": 60 },
        };
        expect(emojiManagers(made)).toEqual(["@b:x"]);
        expect(withEmojiManager(made, "@c:x", true).users).toEqual({
            ...made.users,
            "@c:x": 60,
        });
        expect(withEmojiForEveryone(made, true).events).toEqual({
            "m.reaction": 50,
            "m.room.image_pack": 0,
            "im.ponies.room_emotes": 0,
        });
    });
});

it("makes the room at the configured address", () => {
    const options = sharedEmojiRoomOptions("#emo-ji:hs.example:8448", "Emoji");
    expect(options.room_alias_name).toBe("emo-ji");
});
