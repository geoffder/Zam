// What is right above the message box stays there while the box grows and shrinks.
import {
    api,
    composer,
    expect,
    onPhone,
    openCommunity,
    openRoom,
    seed,
    TIMELINE,
} from "../phone.mjs";

const THREAD = "[data-thread-scroll=true]";
const token = seed.me.access_token;
const room = `/rooms/${encodeURIComponent(seed.rooms.music)}`;
const send = (txn, content) =>
    api(token, "PUT", `${room}/send/m.room.message/${Date.now()}${txn}`, {
        msgtype: "m.text",
        ...content,
    });
const { event_id: root } = await send("root", { body: "a thread" });
for (let i = 0; i < 30; i++)
    await send(i, {
        body: `reply ${i}`,
        "m.relates_to": { rel_type: "m.thread", event_id: root },
    });

await onPhone("grow", async (page) => {
    /** The last message above the box, and how far its end is from it. */
    const look = (selector) =>
        page.evaluate((s) => {
            const view = document.querySelector(s);
            const covered = parseFloat(
                view.style.getPropertyValue("--covered-end"),
            );
            const bottom = view.getBoundingClientRect().bottom - covered;
            const row = [...view.querySelectorAll("[data-event-id]")]
                .filter((r) => r.getBoundingClientRect().top < bottom - 4)
                .at(-1);
            return {
                height: view.clientHeight - covered,
                row: row.dataset.eventId,
                end: row.getBoundingClientRect().bottom - bottom,
                gap: view.scrollHeight - view.scrollTop - view.clientHeight,
            };
        }, selector);

    const grows = async (selector, up, where) => {
        await page.evaluate(
            async ([s, distance]) => {
                const view = document.querySelector(s);
                view.scrollTop = view.scrollHeight;
                await new Promise((done) => setTimeout(done, 500));
                if (!distance) return;
                view.dispatchEvent(
                    new WheelEvent("wheel", { deltaY: -distance }),
                );
                view.scrollTop -= distance;
            },
            [selector, up],
        );
        await page.waitForTimeout(700);
        const before = await look(selector);
        // Close to the newest message, Zam may settle on it.
        const same = (now) =>
            (now.row === before.row && Math.abs(now.end - before.end) < 2) ||
            (up < 100 && now.gap < 1);
        await composer(page).focus();
        let held = true;
        for (let i = 0; i < 5; i++) {
            await page.keyboard.type("x");
            await page.keyboard.press("Shift+Enter");
            await page.waitForTimeout(150);
            held &&= same(await look(selector));
        }
        const { height } = await look(selector);
        expect(
            held && height < before.height - 60,
            `${where}: the last message stays above a growing box`,
        );
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("Backspace");
        await page.waitForTimeout(400);
        const after = await look(selector);
        expect(
            same(after) && after.height === before.height,
            `${where}: and when it shrinks again`,
        );
    };

    /** Whether the chat shows (and gets the taps) around the box, but not below it. */
    const floats = async (selector, where) => {
        const covered = await page.evaluate((s) => {
            const chat = document.querySelector(s);
            const box = [...document.querySelectorAll("main .input-box")]
                .at(-1)
                .getBoundingClientRect();
            const middle = (box.top + box.bottom) / 2;
            const points = {
                left: [box.left - 3, middle],
                right: [box.right + 3, middle],
                above: [innerWidth / 2, box.top - 3],
                below: [innerWidth / 2, box.bottom + 3],
            };
            return Object.keys(points).filter(
                (side) =>
                    !chat.contains(document.elementFromPoint(...points[side])),
            );
        }, selector);
        expect(
            covered.join() === "below",
            `${where}: the chat shows around the box, not below it (hidden: ${covered})`,
        );
    };

    await openCommunity(page);
    await openRoom(page, "general");
    await floats(TIMELINE, "a chat");
    await grows(TIMELINE, 0, "at the newest message");
    await grows(TIMELINE, 30, "scrolled up a little");
    await grows(TIMELINE, 500, "scrolled up");

    await openRoom(page, "music");
    await page
        .locator(`[data-event-id="${root}"]`)
        .getByRole("button", { name: /30/ })
        .first()
        .tap();
    await page.waitForTimeout(2500);
    await floats(THREAD, "a thread");
    await grows(THREAD, 0, "at the end of a thread");
    await grows(THREAD, 300, "scrolled up in a thread");
});
