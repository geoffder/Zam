// A custom emoji shows in the message box in place of its code, and typing, deleting,
// copying and sending around it work. Needs the emoji of the shared emoji room.
import {
    api,
    composer,
    expect,
    onPhone,
    openCommunity,
    openRoom,
    seed,
} from "../phone.mjs";

const token = seed.me.access_token;
const room = encodeURIComponent(seed.rooms.random);
// as it was, whatever the last run did
await api(
    token,
    "PUT",
    `/rooms/${encodeURIComponent(seed.emojiRoom)}/state/m.room.image_pack/main`,
    seed.emojiPack,
);

await onPhone("compose", async (page) => {
    await openCommunity(page);
    await openRoom(page, "random");
    const box = composer(page);
    const { keyboard } = page;
    /** The box as the user sees it, with [name] for each emoji image. */
    const shown = () =>
        box.evaluate((el) => {
            const read = (node) =>
                node.nodeName === "IMG"
                    ? `[${node.alt.slice(1, -1)}]`
                    : node.nodeName === "BR"
                      ? "\n"
                      : (node.nodeValue ??
                        [...node.childNodes].map(read).join(""));
            return read(el);
        });
    const shows = async (wanted, what) => {
        await page.waitForTimeout(150);
        const got = await shown();
        expect(
            got === wanted,
            `${what}${got === wanted ? "" : `: ${JSON.stringify(got)} instead of ${JSON.stringify(wanted)}`}`,
        );
    };
    const press = async (key, times = 1) => {
        for (let i = 0; i < times; i++) {
            await keyboard.press(key);
            await page.waitForTimeout(40);
        }
    };
    const clear = async () => {
        await press("ControlOrMeta+a");
        await press("Backspace");
        await shows("", "clearing the box");
    };

    await box.tap();
    await keyboard.type("hi :stripes_a:", { delay: 30 });
    await shows("hi [stripes_a]", "the last colon turns a code into its emoji");
    await keyboard.type(" and :stripes_b:!", { delay: 30 });
    await shows("hi [stripes_a] and [stripes_b]!", "typing goes on after it");
    await box.screenshot({ path: "out/compose-box.png" });

    await press("Backspace", 2);
    await shows("hi [stripes_a] and ", "Backspace deletes an emoji whole");
    await press("ArrowLeft", 5);
    await keyboard.type("x");
    await shows("hi [stripes_a]x and ", "the caret can go right after one");
    await press("ArrowLeft", 2);
    await keyboard.type("y");
    await shows("hi y[stripes_a]x and ", "one arrow key steps over it");
    await press("Delete");
    await shows("hi yx and ", "Delete deletes it whole");
    await press("ControlOrMeta+z");
    await shows("hi y[stripes_a]x and ", "undo brings it back");
    await clear();

    await keyboard.type(":stripes_a:", { delay: 30 });
    await press("ArrowLeft");
    await keyboard.type(":stripes_b", { delay: 30 });
    await shows(":stripes_b[stripes_a]", "typing a code before one leaves it");
    await page.waitForTimeout(1000);
    await page.getByText(":stripes_b:").last().tap();
    await shows(
        "[stripes_b] [stripes_a]",
        "and so does picking the suggestion",
    );
    await keyboard.type("z");
    await shows("[stripes_b] z[stripes_a]", "the caret is after the pick");

    await press("ControlOrMeta+a");
    const copied = await box.evaluate((el) => {
        const clipboardData = new DataTransfer();
        el.dispatchEvent(
            new ClipboardEvent("copy", {
                clipboardData,
                bubbles: true,
                cancelable: true,
            }),
        );
        return clipboardData.getData("text/plain");
    });
    expect(
        copied === ":stripes_b: z:stripes_a:",
        `copying gives the codes: ${copied}`,
    );
    await clear();

    await keyboard.type(":stripes_a::stripes_b:", { delay: 30 });
    await shows("[stripes_a][stripes_b]", "two in a row");
    for (const [n, wanted] of [
        [0, "q[stripes_a][stripes_b]"],
        [1, "[stripes_a][stripes_b]q"],
    ]) {
        const at = await box.locator("img").nth(n).boundingBox();
        // An emulated tap always puts the caret at the end.
        await page.mouse.click(
            at.x + at.width * (n ? 0.9 : 0.1),
            at.y + at.height / 2,
        );
        await page.waitForTimeout(400);
        await keyboard.type("q");
        await shows(wanted, `clicking the ${n ? "end" : "start"} of an emoji`);
        await press("Backspace");
    }
    await keyboard.type(" **:stripes_a:**", { delay: 30 });
    await shows(
        "[stripes_a][stripes_b] **[stripes_a]**",
        "one inside bold text",
    );
    await page.getByRole("button", { name: "Send message" }).tap();
    await page.waitForTimeout(2500);
    await shows("", "sending empties the box");
    const { chunk } = await api(
        token,
        "GET",
        `/rooms/${room}/messages?dir=b&limit=1`,
    );
    const { body, formatted_body: html = "" } = chunk[0].content;
    expect(
        body.includes(":stripes_a::stripes_b:") &&
            html.match(/data-mx-emoticon/g)?.length === 3,
        `all three are sent: ${body}`,
    );
});
