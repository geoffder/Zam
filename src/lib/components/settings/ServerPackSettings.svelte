<script lang="ts">
    // The deployment's shared emoji room (config.json `shared_emoji_room`):
    // its packs, for whoever may add to them to edit. Renders nothing without one.
    import { t } from "$lib/i18n";
    import { getSharedEmojiRoom, mayCreateRoomPack } from "$lib/matrix/client";
    import { roomsState } from "$lib/stores/rooms.svelte";
    import ImagePackEditor from "$lib/components/layout/ImagePackEditor.svelte";

    const shared = $derived.by(() => {
        void roomsState.roomsTick;
        const room = getSharedEmojiRoom();
        return room ? { room, canEdit: mayCreateRoomPack(room) } : null;
    });
</script>

{#if shared}
    <section class="space-y-2 mb-8">
        <h2 class="text-lg font-semibold text-zam-textPrimary">
            {t("sharedPackSettings.serverPacks")}
        </h2>
        <p class="text-xs text-zam-textMuted">
            {t("sharedPackSettings.serverPacksHint")}
        </p>
        {#key shared.room.roomId}
            <ImagePackEditor room={shared.room} canEdit={shared.canEdit} />
        {/key}
    </section>
{/if}
