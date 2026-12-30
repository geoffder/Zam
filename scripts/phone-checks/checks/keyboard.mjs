// The message box must stay above the on-screen keyboard. Playwright has none, so
// this makes the page believe that one covers its bottom.
import {
    composer,
    expect,
    onPhone,
    openCommunity,
    openRoom,
    TIMELINE,
} from "../phone.mjs";

function fakeKeyboard() {
    const viewport = window.visualViewport;
    const real = Object.getOwnPropertyDescriptor(
        VisualViewport.prototype,
        "height",
    ).get;
    let height = null;
    let offsetTop = 0;
    Object.defineProperty(viewport, "height", {
        get: () => height ?? real.call(viewport),
    });
    Object.defineProperty(viewport, "offsetTop", { get: () => offsetTop });
    /** `slid` is how far iOS moved the page up; without `tell` there is no event. */
    window.setKeyboard = (keyboard, slid = 0, tell = true) => {
        height = keyboard ? innerHeight - keyboard : null;
        offsetTop = slid;
        if (tell) viewport.dispatchEvent(new Event("resize"));
    };
}

await onPhone(
    "keyboard",
    async (page) => {
        await openCommunity(page);
        await openRoom(page, "general");
        const box = composer(page);
        const keyboard = async (...args) => {
            await page.evaluate((a) => window.setKeyboard(...a), args);
            await page.waitForTimeout(400);
        };
        const close = async () => {
            await page.evaluate(() => {
                document.activeElement.blur();
                window.setKeyboard(0);
            });
            await page.waitForTimeout(1800);
        };
        const look = () =>
            page.evaluate((selector) => {
                const { offsetTop, height } = window.visualViewport;
                const timeline = document.querySelector(selector);
                const end =
                    timeline.getBoundingClientRect().bottom -
                    parseFloat(
                        timeline.style.getPropertyValue("--covered-end"),
                    );
                const field = document
                    .querySelector("main .composer-editor")
                    .getBoundingClientRect();
                const rows = [...timeline.querySelectorAll("[data-event-id]")];
                return {
                    hidden: Math.round(
                        Math.max(
                            field.bottom - offsetTop - height,
                            offsetTop - field.top,
                        ),
                    ),
                    lastRow: rows
                        .filter(
                            (row) => row.getBoundingClientRect().top < end - 4,
                        )
                        .at(-1)?.dataset.eventId,
                };
            }, TIMELINE);
        const visible = async (when) => {
            const { hidden } = await look();
            expect(
                hidden <= 0,
                `${when}: the message box is ${hidden > 0 ? `${hidden}px behind the keyboard` : "visible"}`,
            );
        };

        await visible("no keyboard");
        await box.tap();
        await keyboard(336, 302);
        await visible("a normal keyboard");
        await close();
        await visible("closed again");

        await box.tap();
        await keyboard(220, 200);
        await keyboard(380, 200, false);
        await page.waitForTimeout(1500);
        await visible("a keyboard that grows late, without an event");
        await keyboard(380, 0);
        await visible("a page iOS did not slide up");
        await box.fill("one\ntwo\nthree\nfour\nfive");
        await page.waitForTimeout(400);
        await visible("a long draft");
        await box.fill("");
        await box.pressSequentially(":smi");
        await page.waitForTimeout(1200);
        await visible("emoji suggestions");
        await box.fill("");
        await close();

        await page.evaluate((selector) => {
            const timeline = document.querySelector(selector);
            timeline.dispatchEvent(new WheelEvent("wheel", { deltaY: -900 }));
            timeline.scrollTop -= 900;
        }, TIMELINE);
        await page.waitForTimeout(800);
        const before = (await look()).lastRow;
        await box.tap();
        await keyboard(380, 300);
        await page.waitForTimeout(1500);
        await visible("scrolled up");
        expect(
            (await look()).lastRow === before,
            "scrolled up: the same message stays above the box",
        );
        await close();
        expect(
            (await look()).lastRow === before,
            "scrolled up: and still when the keyboard is gone",
        );
    },
    { beforeLoad: fakeKeyboard },
);
