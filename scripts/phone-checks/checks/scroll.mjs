// Flicks back through a chat and watches the messages between painted frames. They
// must move by what was scrolled and nothing more, whatever loads meanwhile.
import {
    expect,
    fromBottom,
    onPhone,
    openCommunity,
    openRoom,
    TIMELINE,
} from "../phone.mjs";

const FRAMES = 600;
/** Moving more than this beyond the scroll itself is a jump you can see. */
const JUMP_PX = 8;

function flickBack({ selector, frames, jumpPx }) {
    const timeline = document.querySelector(selector);
    const painted = () =>
        new Promise((resolve) =>
            requestAnimationFrame(() => {
                const { port1, port2 } = new MessageChannel();
                port1.onmessage = () => resolve();
                port2.postMessage(0);
            }),
        );
    const positions = () => {
        const view = timeline.getBoundingClientRect();
        const found = new Map();
        for (const row of timeline.querySelectorAll("[data-event-id]")) {
            const { top, bottom } = row.getBoundingClientRect();
            if (bottom > view.top && top < view.bottom)
                found.set(row.dataset.eventId, top);
        }
        return found;
    };
    // Hard flicks, one after another: a quick start that dies down.
    const speed = (frame) => {
        const i = frame % 45;
        return Math.round(i < 6 ? i * 10 : 60 * 0.97 ** (i - 6));
    };
    return (async () => {
        const jumps = [];
        let empty = 0;
        let travelled = 0;
        let expected = 0;
        let before = positions();
        for (let frame = 0; frame < frames; frame++) {
            await painted();
            const now = positions();
            const moved = [...now]
                .filter(([id]) => before.has(id))
                .map(([id, top]) => top - before.get(id) - expected)
                .sort((a, b) => a - b);
            const extra = moved[moved.length >> 1];
            if (!now.size) empty++;
            else if (moved.length && Math.abs(extra) >= jumpPx)
                jumps.push(Math.round(extra));
            else if (!moved.length && before.size) jumps.push("lost the place");

            const start = timeline.scrollTop;
            timeline.dispatchEvent(
                new WheelEvent("wheel", { deltaY: -1, bubbles: true }),
            );
            timeline.scrollTop = start - speed(frame);
            expected = start - timeline.scrollTop;
            travelled += expected;
            if (now.size) before = now;
        }
        return { jumps, empty, travelled: Math.round(travelled) };
    })();
}

await onPhone("scroll", async (page) => {
    await openCommunity(page);
    for (const room of ["pictures", "general"]) {
        await openRoom(page, room, 3500);
        const { jumps, empty, travelled } = await page.evaluate(flickBack, {
            selector: TIMELINE,
            frames: FRAMES,
            jumpPx: JUMP_PX,
        });
        const worst = [...jumps]
            .sort((a, b) => Math.abs(b) - Math.abs(a))
            .slice(0, 5);
        expect(
            jumps.length === 0,
            `${room}: ${jumps.length} jumps ${worst.length ? `(largest ${worst.join(", ")})` : ""}`,
        );
        expect(
            travelled > 10000,
            `${room}: scrolled back ${travelled}px, ${empty} frames without messages`,
        );

        // Drawing everything in between used to freeze the app here.
        await page.getByRole("button", { name: "Jump to present" }).tap();
        await page.waitForTimeout(2500);
        const rows = await page.locator("[data-row-index]").count();
        expect(
            (await fromBottom(page)) <= 1 && rows < 120,
            `${room}: jumped back to the newest message, ${rows} rows drawn`,
        );
    }
});
