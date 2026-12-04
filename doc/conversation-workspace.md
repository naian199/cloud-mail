# Conversation workspace

The signed-in home opens `/chat`. Its list shows direct chats, rooms/channels
and external mail from the existing APIs. The full mail inbox and the original
conversation routes remain available. Opening from the workspace adds a route
marker; deep links from outside the workspace retain their current layout.

The list stays mounted while a thread is open. On phones, it is hidden until
Back so its filters, scroll position and search remain available. The same
authorized universal search service supplies real contact, subject, message
and attachment matches. Desktop uses a persistent list and a real conversation
pane, with a third pane on sufficiently wide screens. Narrow layouts use the
existing drawer behavior.

The existing delivery handlers determine whether a reply is an internal
message or external mail. The UI labels the type instead of adding a switch
that could change the delivery route. Existing sanitized original-mail
rendering, posting permissions, file previews, official downloads and badge
logic remain in their original components. Private chat and mail share the
existing server-side history explorer; rooms expose their current member
controls and links from loaded messages. No production data is needed for
browser tests: use the isolated Worker and its local attachment mock.

No Worker, production configuration or deployment workflow was changed.
