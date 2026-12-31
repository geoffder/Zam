// The service worker sets the app icon badge while Zam is in the background, and Zam has to put it
// right when it comes back. Real pushes, into Chromium, as Safari's engine can't be sent any here.
import { chromium } from "playwright";
import { api, expect, onPhone } from "../phone.mjs";
import { PASSWORD, SITE_PORT } from "../ports.mjs";

const ORIGIN = `http://127.0.0.1:${SITE_PORT}`;
const enc = encodeURIComponent;
const stamp = Date.now();
const register = (username) =>
    api(null, "POST", "/register", {
        username,
        password: PASSWORD,
        auth: { type: "m.login.dummy" },
    });
// `elsewhere` is the same person's desktop.
const elsewhere = await register(`badge${stamp}`);
const friend = await register(`friend${stamp}`);
const { room_id: room } = await api(
    friend.access_token,
    "POST",
    "/createRoom",
    {
        name: "Badge",
        preset: "public_chat",
    },
);
for (const who of [elsewhere, await register(`third${stamp}`)])
    await api(who.access_token, "POST", `/join/${enc(room)}`, {});

// The newest chat is the one Zam opens, so it doesn't read the first by itself.
await api(elsewhere.access_token, "POST", "/createRoom", { name: "Other" });
/** What the server counts as unread. It answers the same request from a cache. */
let asked = 0;
const unread = async () => {
    const { rooms } = await api(
        elsewhere.access_token,
        "GET",
        `/sync?timeout=${++asked}`,
    );
    return rooms.join[room].unread_notifications.notification_count;
};

let sent = 0;
const say = (body) =>
    api(
        friend.access_token,
        "PUT",
        `/rooms/${enc(room)}/send/m.room.message/${stamp}-${sent++}`,
        { msgtype: "m.text", body },
    ).then((r) => r.event_id);
const read = (event) =>
    api(
        elsewhere.access_token,
        "POST",
        `/rooms/${enc(room)}/receipt/m.read/${enc(event)}`,
        {},
    );

/** Notes what is put on the icon, in the page and in the service worker. */
const recordBadge = () => {
    const note = (value) => {
        globalThis.__badge = {
            value,
            at: performance.timeOrigin + performance.now(),
        };
        return Promise.resolve();
    };
    Object.defineProperty(navigator, "setAppBadge", {
        value: note,
        configurable: true,
    });
    Object.defineProperty(navigator, "clearAppBadge", {
        value: () => note(0),
        configurable: true,
    });
};

await onPhone(
    "badge",
    async (page) => {
        const context = page.context();
        await context.grantPermissions(["notifications"], { origin: ORIGIN });
        const worker =
            context.serviceWorkers()[0] ??
            (await context.waitForEvent("serviceworker"));
        await worker.evaluate(recordBadge);
        // It takes a session only for an https server, and the test server has none. It gets the
        // session again when the page loads.
        await worker.evaluate(() => {
            self.isValidHomeserverUrl = () => true;
        });
        await page.reload();
        await page.waitForTimeout(8000);
        await page.getByText("Welcome to #Other!").waitFor();

        const cdp = await context.newCDPSession(page);
        const registration = new Promise((done) =>
            cdp.on(
                "ServiceWorker.workerRegistrationUpdated",
                ({ registrations }) =>
                    registrations[0] && done(registrations[0].registrationId),
            ),
        );
        await cdp.send("ServiceWorker.enable");
        const registrationId = await registration;
        const push = async (event) => {
            await cdp.send("ServiceWorker.deliverPushMessage", {
                origin: ORIGIN,
                registrationId,
                data: JSON.stringify({ room_id: room, event_id: event }),
            });
            await page.waitForTimeout(6000);
        };

        const badge = async () => {
            const both = await Promise.all(
                [page, worker].map((it) =>
                    it.evaluate(() => globalThis.__badge),
                ),
            );
            return both
                .filter(Boolean)
                .sort((a, b) => a.at - b.at)
                .at(-1)?.value;
        };
        const shown = () =>
            worker.evaluate(async () =>
                (await self.registration.getNotifications()).map((n) => n.body),
            );
        const see = async (what, ok) => {
            const now = {
                badge: await badge(),
                shown: await shown(),
                unread: await unread(),
            };
            expect(ok(now), `${what} (${JSON.stringify(now)})`);
        };

        // iOS suspends the page: no syncing until it is back in view.
        const sync = /\/sync(\?|$)/;
        const setHidden = (hidden) =>
            page.evaluate((to) => {
                globalThis.__hidden = to;
                document.dispatchEvent(new Event("visibilitychange"));
            }, hidden);
        const leave = async () => {
            await setHidden(true);
            await page.route(sync, (route) =>
                route.request().serviceWorker()
                    ? route.continue()
                    : route.abort(),
            );
        };
        const comeBack = async () => {
            await page.unroute(sync);
            await setHidden(false);
            await page.waitForTimeout(6000);
        };

        await leave();
        const first = await say("read on the desktop");
        await push(first);
        await see(
            "a group message puts 1 on the icon",
            (now) => now.badge === 1 && now.shown.length === 1,
        );
        await read(first);
        await comeBack();
        await see(
            "read elsewhere, both are gone after opening Zam",
            (now) =>
                now.unread === 0 && now.badge === 0 && now.shown.length === 0,
        );

        await leave();
        const second = await say("not read yet");
        await push(second);
        await see(
            "the next one puts 1 on the icon",
            (now) => now.badge === 1 && now.shown.length === 1,
        );
        await comeBack();
        await see(
            "unread, the icon follows Zam, and the notification stays",
            (now) =>
                now.unread === 1 && now.badge === 0 && now.shown.length === 1,
        );
        await read(second);
        await page.waitForTimeout(4000);
        await see(
            "and goes once the chat is read, with Zam open",
            (now) => now.badge === 0 && now.shown.length === 0,
        );

        const third = await say("while Zam is open");
        await push(third);
        await see(
            "a push while Zam is open leaves nothing on the icon",
            (now) => now.badge === 0 && now.shown.length === 1,
        );
    },
    {
        user: `badge${stamp}`,
        engine: chromium,
        launch: { channel: "chromium" },
        beforeLoad: `(${recordBadge})();
            Object.defineProperty(document, "visibilityState", {
                get: () => (globalThis.__hidden ? "hidden" : "visible"),
            });
            Object.defineProperty(document, "hidden", {
                get: () => !!globalThis.__hidden,
            });`,
    },
);
