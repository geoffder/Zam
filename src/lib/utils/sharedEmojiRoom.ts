// The deployment's shared emoji room (config.json `shared_emoji_room`): every
// account on that server joins it, and its packs are offered in every room
// without anyone enabling them. client.ts resolves and joins it; this keeps
// which room it is, so its packs are there from the first paint of the next
// start.
import { LEGACY_ROOM_PACK_TYPE, ROOM_PACK_TYPE } from "./emotePacks";
import { readScoped, removeScoped, writeScoped } from "./scopedStorage";

const STORAGE_KEY = "zam_shared_emoji_room";

/** `value` as a room address (`#name:server`), or undefined. Room ids are not
 *  accepted: newer ones don't name their server. */
export function parseSharedEmojiAlias(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const alias = value.trim();
    return alias.length <= 255 && /^#[^\s:]+:[^\s/]+$/.test(alias)
        ? alias
        : undefined;
}

const serverOf = (id: string) => id.slice(id.indexOf(":") + 1).toLowerCase();

/** The configured address when it applies to `userId`: accounts on another
 *  server are never made to join it. */
export function sharedEmojiAliasFor(
    alias: string | undefined,
    userId: string | null | undefined,
): string | null {
    if (!alias || !userId?.includes(":")) return null;
    return serverOf(alias) === serverOf(userId) ? alias : null;
}

// Read while the user types, so storage is only touched once per account.
const known = new Map<string, { alias: string; roomId: string } | null>();

/** The room `alias` was last resolved to for this account. */
export function knownSharedEmojiRoom(
    userId: string,
    alias: string,
): string | null {
    let entry = known.get(userId);
    if (entry === undefined) {
        entry = null;
        try {
            const raw = JSON.parse(readScoped(STORAGE_KEY, userId) ?? "null");
            if (
                typeof raw?.alias === "string" &&
                typeof raw?.roomId === "string"
            )
                entry = { alias: raw.alias, roomId: raw.roomId };
        } catch {
            // damaged entry: resolved again after start
        }
        known.set(userId, entry);
    }
    return entry?.alias === alias ? entry.roomId : null;
}

export function rememberSharedEmojiRoom(
    userId: string,
    alias: string,
    roomId: string,
): void {
    known.set(userId, { alias, roomId });
    writeScoped(STORAGE_KEY, userId, JSON.stringify({ alias, roomId }));
}

export function forgetSharedEmojiRoom(userId: string): void {
    known.delete(userId);
    removeScoped(STORAGE_KEY, userId);
}

/** Power level that may add emoji unless everyone may. */
const MANAGER_LEVEL = 50;
/** Power level for everything else, which nobody needs to do in there. */
const LOCKED_LEVEL = 100;

const PACK_TYPES = [ROOM_PACK_TYPE, LEGACY_ROOM_PACK_TYPE] as const;

/** `createRoom` options for a shared emoji room at `alias`: open to the whole
 *  server and no other, unencrypted, and only good for emoji. */
export function sharedEmojiRoomOptions(alias: string, name: string) {
    return {
        name,
        room_alias_name: alias.slice(1, alias.indexOf(":")),
        preset: "public_chat",
        visibility: "private",
        creation_content: { "m.federate": false },
        power_level_content_override: {
            users_default: 0,
            events_default: LOCKED_LEVEL,
            state_default: LOCKED_LEVEL,
            invite: LOCKED_LEVEL,
            kick: LOCKED_LEVEL,
            ban: LOCKED_LEVEL,
            redact: LOCKED_LEVEL,
            events: Object.fromEntries(
                PACK_TYPES.map((type) => [type, MANAGER_LEVEL]),
            ),
        },
    };
}

/** The parts of an m.room.power_levels content used here. */
interface Levels {
    users?: Record<string, number>;
    users_default?: number;
    state_default?: number;
    events?: Record<string, number>;
}

function packLevel(levels: Levels): number {
    return Math.max(
        ...PACK_TYPES.map(
            (type) => levels.events?.[type] ?? levels.state_default ?? 50,
        ),
    );
}

export function everyoneMayAddEmoji(levels: Levels): boolean {
    return (levels.users_default ?? 0) >= packLevel(levels);
}

/** Who has been given the right to add emoji. Not the room's creators, whose
 *  power newer rooms don't list. */
export function emojiManagers(levels: Levels): string[] {
    const needed = packLevel(levels);
    return Object.entries(levels.users ?? {})
        .filter(([, level]) => level >= needed)
        .map(([userId]) => userId);
}

/** What to change in `levels` to let `userId` add emoji, or no longer. */
export function withEmojiManager(
    levels: Levels,
    userId: string,
    allowed: boolean,
): { users: Record<string, number> } {
    const users = { ...levels.users };
    if (allowed) users[userId] = packLevel(levels);
    else delete users[userId];
    return { users };
}

/** What to change in `levels` to let everyone add emoji, or no longer. */
export function withEmojiForEveryone(
    levels: Levels,
    allowed: boolean,
): { events: Record<string, number> } {
    const everyone = levels.users_default ?? 0;
    const level = allowed ? everyone : Math.max(MANAGER_LEVEL, everyone + 1);
    return {
        events: {
            ...levels.events,
            ...Object.fromEntries(PACK_TYPES.map((type) => [type, level])),
        },
    };
}
