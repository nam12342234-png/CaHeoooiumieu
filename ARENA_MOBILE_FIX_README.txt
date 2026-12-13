COUPLE STUDY HUB - ARENA MOBILE FIX
==================================

Files changed:
- js/arena.js
- index.html
- sw.js

Main fixes:
1. Keep #arena-screen-root mounted in every Arena state (loading, waiting, active match,
   finished, cancelled, and error). The mobile app route checks this ID to detect whether
   Arena is still mounted. Previously, room rendering replaced the root ID, allowing a
   realtime app render to remount Arena and interrupt room navigation.
2. Add owner controls for waiting rooms: reopen an existing room and delete a waiting room.
   Deletion is protected by a Firestore transaction and can only be performed by the
   room host while the room is still waiting. Playing rooms cannot be deleted.
3. Replace native browser confirm dialogs for set deletion with an in-app confirmation
   dialog, improving usability in mobile browsers and installed PWAs.
4. Improve room-card layout and tap target sizes on mobile while retaining a compact
   horizontal layout on desktop.
5. Bump the Service Worker cache name so updated Arena JavaScript and mobile CSS are
   installed instead of continuing to serve the previous cached build.

Validation performed:
- JavaScript syntax checks passed for all app modules and sw.js.
- Inline JavaScript in index.html passed Node syntax check.
- CSS parser check passed with no stylesheet parse errors.
- Static regression assertions confirm all Arena root.innerHTML render states retain
  #arena-screen-root, and room management handlers are present.

Not performed:
- Live Firestore integration tests using two real accounts/devices. These still depend
  on the Firebase project credentials, deployed security rules, and network access.

Install:
- Back up the current deployed project.
- Extract the full ZIP and upload the project while preserving folder structure, OR
  extract the patch ZIP over the existing project.
- Reload the app. If installed as a PWA and the old build persists, close/reopen it once
  so the new Service Worker cache can activate.
