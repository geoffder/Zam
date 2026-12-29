// The deployment's shared emoji room (config.json `shared_emoji_room`): every
// account on that server joins it, and its packs are offered in every room
// without anyone enabling them. client.ts resolves and joins it; this keeps
// which room it is, so its packs are there from the first paint of the next
// start.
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
