<script lang="ts">
    // The deployment's shared emoji (config.json `shared_emoji_room`): its packs
    // and who may add to them. The room that holds them is shown nowhere else, so
    // it is also set up here. Renders nothing without one configured.
    import { onMount } from "svelte";
    import { t } from "$lib/i18n";
    import {
        createSharedEmojiRoom,
        ensureSharedEmojiRoom,
        getSharedEmojiAlias,
        getSharedEmojiRoom,
        mayCreateRoomPack,
    } from "$lib/matrix/client";
    import { roomsState } from "$lib/stores/rooms.svelte";
    import { showErrorToast } from "$lib/stores/toasts.svelte";
    import ImagePackEditor from "$lib/components/layout/ImagePackEditor.svelte";
    import SharedEmojiAccess from "./SharedEmojiAccess.svelte";

    let isMissing = $state(false);
    let busy = $state(false);

    // On its own, so that only another room makes the editor load its packs anew:
    // that would drop one just added, until the server sends it back.
    const room = $derived.by(() => {
        void roomsState.roomsTick;
        return getSharedEmojiRoom();
    });
    const canEdit = $derived.by(() => {
        void roomsState.roomsTick;
        return !!room && mayCreateRoomPack(room);
    });

    onMount(async () => {
        if (room || !getSharedEmojiAlias()) return;
        try {
            await ensureSharedEmojiRoom();
            roomsState.roomsTick++;
        } catch (err) {
            isMissing =
                (err as { errcode?: string })?.errcode === "M_NOT_FOUND";
        }
    });

    async function setUp() {
        busy = true;
        try {
            await createSharedEmojiRoom();
            roomsState.roomsTick++;
        } catch (err) {
            showErrorToast(
                (err as Error)?.message ?? t("sharedPackSettings.setUpFailed"),
            );
        } finally {
            busy = false;
        }
    }
</script>

{#if room || isMissing}
    <section class="space-y-2 mb-8">
        <h2 class="text-lg font-semibold text-zam-textPrimary">
            {t("sharedPackSettings.serverPacks")}
        </h2>
        <p class="text-xs text-zam-textMuted">
            {room
                ? t("sharedPackSettings.serverPacksHint")
                : t("sharedPackSettings.setUpHint")}
        </p>
        {#if room}
            {#key room.roomId}
                <!-- First: the packs can be long. -->
                <SharedEmojiAccess {room} />
                <ImagePackEditor {room} {canEdit} />
            {/key}
        {:else}
            <button
                onclick={setUp}
                disabled={busy}
                class="button button-primary"
            >
                {t("sharedPackSettings.setUp")}
            </button>
        {/if}
    </section>
    <!-- Tells the account's own ones, which come next, from these. -->
    <h2 class="text-lg font-semibold text-zam-textPrimary mb-2">
        {t("messageInput.yourEmotes")}
    </h2>
{/if}
