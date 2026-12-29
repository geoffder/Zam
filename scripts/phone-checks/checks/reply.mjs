// Tapping a quoted message from far back must end with it on screen, and
// "Return to live" must get back.
import {
    expect,
    fromBottom,
    onPhone,
    openCommunity,
    openRoom,
    seed,
} from "../phone.mjs";

await onPhone("reply", async (page) => {
    await openCommunity(page);
    for (let attempt = 1; attempt <= 3; attempt++) {
        await openRoom(page, "music", 1500);
        await openRoom(page, "pictures");
        const quote = await page
            .locator("[data-event-id]")
            .filter({ hasText: "replying to an old one" })
            .last()
            .evaluate((row) => {
                const button = [
                    ...row.querySelectorAll("button, [role=button]"),
                ].find(
                    (b) =>
                        b.getBoundingClientRect().width > 80 &&
                        !b.innerText.includes("replying to an old one"),
                );
                const box = button.getBoundingClientRect();
                return { x: box.left + 60, y: box.top + box.height / 2 };
            });
        await page.touchscreen.tap(quote.x, quote.y);
        await page.waitForTimeout(9000);
        const place = await page.evaluate((id) => {
            const row = document.querySelector(`main [data-event-id="${id}"]`);
            const box = row?.getBoundingClientRect();
            return box && { top: Math.round(box.top), screen: innerHeight };
        }, seed.oldMessage);
        expect(
            !!place && place.top > 0 && place.top < place.screen - 100,
            `jump ${attempt}: the old message ${place ? `is ${place.top}px down a ${place.screen}px screen` : "is not loaded"}`,
        );

        await page
            .getByRole("button", { name: /^(Return to live|Jump to present)$/ })
            .last()
            .tap();
        await page.waitForTimeout(2500);
        const rows = await page.locator("[data-row-index]").count();
        expect(
            (await fromBottom(page)) <= 1 && rows < 120,
            `jump ${attempt}: back at the newest message, ${rows} rows drawn`,
        );
    }
});
