<script lang="ts">
    // Who may add to the deployment's shared emoji. Only shown to those who may
    // change it.
    import { onMount } from "svelte";
    import { X } from "lucide-svelte";
    import type { Room } from "matrix-js-sdk";
    import { t } from "$lib/i18n";
    import {
        ensureRoomFullState,
        getEmojiAccess,
        getMemberAvatar,
        getMemberName,
        getRoomMembers,
        loadRoomMembersForView,
        onRoomMembersChanged,
        setEmojiForEveryone,
        setEmojiManager,
    } from "$lib/matrix/client";
    import { showErrorToast } from "$lib/stores/toasts.svelte";
    import Avatar from "$lib/components/ui/Avatar.svelte";
    import SearchField from "$lib/components/ui/SearchField.svelte";
    import ToggleSwitch from "$lib/components/ui/ToggleSwitch.svelte";
    import SettingRow from "./SettingRow.svelte";

    let { room }: { room: Room } = $props();

    const MAX_MATCHES = 6;

    let tick = $state(0);
    let busy = $state(false);
    let query = $state("");

    const access = $derived.by(() => {
        void tick;
        return getEmojiAccess(room);
    });
    const matches = $derived.by(() => {
        void tick;
        const q = query.trim().toLowerCase();
        if (!q || !access) return [];
        const managers = new Set(access.managers.map((m) => m.userId));
        return getRoomMembers(room)
            .map(({ userId }) => ({
                userId,
                name: getMemberName(room, userId),
            }))
            .filter(
                ({ userId, name }) =>
                    !managers.has(userId) &&
                    (name.toLowerCase().includes(q) ||
                        userId.toLowerCase().includes(q)),
            )
            .slice(0, MAX_MATCHES);
    });

    onMount(() => {
        const stop = onRoomMembersChanged(room, () => tick++);
        void Promise.allSettled([
            ensureRoomFullState(room),
            loadRoomMembersForView(room),
        ]).then(() => tick++);
        return stop;
    });

    async function change(run: () => Promise<void>) {
        busy = true;
        try {
            await run();
            query = "";
        } catch (err) {
            showErrorToast(
                (err as Error)?.message ?? t("sharedPackSettings.failedToSave"),
            );
        } finally {
            busy = false;
        }
    }
</script>

{#snippet person(userId: string, name: string)}
    <Avatar src={getMemberAvatar(room, userId)} {name} id={userId} size={32} />
    <span class="flex-1 min-w-0">
        <span class="block text-sm text-zam-textPrimary truncate">{name}</span>
        <span class="block text-xs text-zam-textMuted truncate">{userId}</span>
    </span>
{/snippet}

{#if access}
    <div class="space-y-2 pb-4">
        <h3 class="section-heading">{t("sharedPackSettings.whoCanAdd")}</h3>
        <SettingRow title={t("sharedPackSettings.everyoneCanAdd")}>
            <ToggleSwitch
                checked={access.everyone}
                onChange={(on) => change(() => setEmojiForEveryone(room, on))}
                label={t("sharedPackSettings.everyoneCanAdd")}
                disabled={busy}
            />
        </SettingRow>
        {#if !access.everyone}
            <div>
                {#each access.managers as { userId, name, removable } (userId)}
                    <div class="setting-row">
                        {@render person(userId, name)}
                        {#if removable}
                            <button
                                onclick={() =>
                                    change(() =>
                                        setEmojiManager(room, userId, false),
                                    )}
                                disabled={busy}
                                class="icon-button p-2"
                                aria-label={t("userPicker.remove", {
                                    userId: name,
                                })}
                            >
                                <X size={16} />
                            </button>
                        {/if}
                    </div>
                {/each}
            </div>
            <SearchField
                bind:value={query}
                placeholder={t("sharedPackSettings.addPerson")}
                class="w-full"
            />
            <div>
                {#each matches as { userId, name } (userId)}
                    <button
                        onclick={() =>
                            change(() => setEmojiManager(room, userId, true))}
                        disabled={busy}
                        class="setting-row w-full text-start hover:bg-hover"
                    >
                        {@render person(userId, name)}
                    </button>
                {/each}
            </div>
            <p class="text-xs text-zam-textMuted">
                {query.trim() && matches.length === 0
                    ? t("common.noResults")
                    : t("sharedPackSettings.addPersonHint")}
            </p>
        {/if}
    </div>
{/if}
