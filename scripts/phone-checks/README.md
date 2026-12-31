# Phone checks

These try Zam the way it is used on an iPhone, for problems the unit tests can't see: the chat
jumping while scrolling back, the keyboard covering the message box. Run them when something seems
off on a phone, and after merging a new Zam version.

They are only in this fork, and nothing runs them by itself.

```sh
npm run check:phone                       # build, then everything (about 6 minutes)
npm run check:phone -- scroll keyboard    # only these
npm run check:phone -- --no-build         # test what is in build/ already
npm run check:phone -- --site <folder>    # test another build, to compare
npm run check:phone -- --reset            # start over with a new server and new chats
```

| Check      | What it does                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scroll`   | Flicks back through a chat full of pictures and a mixed one. Counts each time the messages move by more than the scroll                                                           |
| `rooms`    | Opens rooms and checks that they stay at the newest message while pictures load                                                                                                   |
| `reply`    | Taps a quoted message from far back three times, and goes back to the newest message                                                                                              |
| `grow`     | Types several lines, at the newest message, scrolled up and in a thread, and checks that the messages above the box stay in view and that the chat shows around it, but not below |
| `keyboard` | Pretends that a keyboard covers the page, also one that gets its height late, and checks that the message box shows                                                               |
| `emoji`    | Whoever joins a space can use its emoji there. Someone who manages them searches, renames and deletes some in the space's settings                                                |
| `roomlist` | The classic room lists: without messages, with smaller pictures, and in the space's order                                                                                         |
| `home`     | The setting hides Home next to Direct messages while it is empty, and a room outside the spaces brings it back                                                                    |
| `compose`  | Custom emoji show in the message box in place of their code. Types, deletes, copies and sends around them                                                                         |
| `settings` | Opens a room's settings from the chat's menu and from its name, and goes back to the chat. Explore rooms has no server field                                                      |
| `badge`    | The app icon badge and the notifications go away when Zam comes back, for chats read elsewhere and for group chats. In Chromium, as only that can fake a push                     |

A failed check leaves a screenshot in `~/.cache/zam-phone-checks/checks/out/`.

## What it needs

Docker, Node 22 or newer, and `npm ci` done in the repo. The first run downloads Playwright's
browsers and Synapse (a few GB) and fills a test server with made-up chats. All of it stays in
`~/.cache/zam-phone-checks`. The server only listens on this computer (ports 18008, 18010 and
18080), and your real Matrix server is never touched.

## What it can't tell

- It is Safari's engine on Linux, not an iPhone. There is no momentum scrolling and no real
  keyboard, so a pass doesn't prove that it feels right on a phone.
- Encrypted chats and calls aren't covered, nor how an iPhone shows notifications.
- Some selectors follow Zam's markup and button names. If every check fails right after an update,
  look at `phone.mjs` first.
