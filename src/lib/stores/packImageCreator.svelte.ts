import { openModal } from "$lib/stores/interface.svelte";

export interface PackImageCreatorRequest {
    kind: "emoji" | "sticker";
    /** The room whose packs are offered besides the personal and the server's
     *  shared ones; null for none. */
    roomId: string | null;
    /** Runs after an image is added (not when the dialog is dismissed). */
    onDone?: () => void;
}

export const packImageCreatorState = $state<{
    request: PackImageCreatorRequest | null;
}>({ request: null });

/** Open the create-emoji / create-sticker dialog (occupies the modal slot). */
export function openPackImageCreator(request: PackImageCreatorRequest): void {
    // Claim first: a handover runs the outgoing close, which clears the request
    // it might otherwise set.
    openModal(
        "create-pack-image",
        () => (packImageCreatorState.request = null),
    );
    packImageCreatorState.request = request;
}
