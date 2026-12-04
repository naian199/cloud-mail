# Cloud Mail: Night Post UI integration

The prototype is a visual reference, not the application runtime. This change
ports its warm paper palette, coral accents, rounded dark navigation, floating
desktop conversation panels, and airmail login treatment to the existing Vue app.

| Prototype | Cloud Mail destination |
| --- | --- |
| Desktop rail / phone bottom bar | Existing Vue shell and its real route permissions and unread counts |
| Direct chat / group chat / channels | `/chat`, `/mail-chat`, `/rooms` |
| Mail list / message | `/inbox`, `/external-mail`, and existing detail and mail-folder routes |
| Sign-in / profile / preferences | `/login`, `/me`, `/settings` |
| No Cloud Mail equivalent | Prototype feed and discover pages are not exposed as empty features |

A Mail shortcut is now available directly in the phone bar; the existing Me
shortcut to Mail remains. Keyboard-aware tab visibility and single-pane phone
navigation still use the existing layout state.

No prototype backend, snapshot data, external demo images, or authentication
provider was imported. No changes to Worker code, storage policy, DNS, production
credentials, deployment workflow, or official badge verification were made.

## Review locally

Run the frontend release build, then run the Night Post browser specs and the
layout, chat, inbox, redesign and files specs against the repository's isolated
test worker. The files tests use the existing local CostAction mock; they do not
contact the real provider.
