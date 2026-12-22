# Firestore Security Rules

The app uses Firestore for Battle Journal sync, user profiles, My Decks,
the Wishlist/Tradelist, and Testing Groups (collaborative meta editor).

> **Single source of truth:** [`firestore.rules`](firestore.rules) at the
> repo root. The snippet below is a verbatim copy for reading
> convenience — if you change one, update the other (or just regenerate
> this section from the `.rules` file). 2026-06-12 reconciliation note:
> before that day the `.rules` file was the 65-LOC 2026-03 legacy
> version and Live had drifted ~100 LOC ahead via Console hand-edits;
> see `AUDIT_GITHUB.md` F-24.

To deploy: copy the rules below into Firebase Console →
**Firestore Database → Rules**. There is no `firebase deploy`
automation in CI today.

---

## Full rules

```firestore
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // ─────────────────────────────────────────────────────────
    // Users' own data (Battle Journal, Decks, Collection, etc.)
    // ─────────────────────────────────────────────────────────
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    // ─────────────────────────────────────────────────────────
    // Shared decks — the ?sharedDeck=<id> short links produced by
    // js/app-features.js:1065 (.set()) and read back at :1119 (.get()).
    //
    // This collection had NO rule at all, so both calls hit the default deny.
    // Either deck sharing has been quietly broken since it shipped, or live
    // was hand-edited in the Console and this file drifted again — the exact
    // failure the header above records for 2026-06-12. Writing the rule down
    // makes the answer observable either way.
    //
    // read is open on purpose: the link IS the capability, and the recipient
    // is usually not signed in — that is what a share link is for. The payload
    // is a public decklist, no user data. Note the id is only 6 chars from a
    // 55-char alphabet (~1e10) and drawn with Math.random(), so treat these as
    // unguessable-enough-for-decklists, not as secrets.
    //
    // create is open to match: sharing works without an account today, same as
    // the rest of the deck builder. It is bounded instead — one write, capped
    // size, required shape — so an open endpoint can't be used as free storage.
    // update is denied outright: a link, once handed out, must not change under
    // the recipient. delete is for the signed-in creator only (see below).
    //
    // `list` ausdruecklich gesperrt (21.08.2026). `read` umfasst `get` UND
    // `list`, und mit offenem `list` haette man die ganze Collection
    // aufzaehlen koennen — womit die unerratbare ID aufhoert, eine
    // Zugangsberechtigung zu sein. Genau derselbe Denkfehler wie bei
    // publicProfiles, eine Collection weiter. Gemessen an der
    // Produktivdatenbank: die Aufzaehlung ging (0 Dokumente, also kein
    // Abfluss — aber die Tuer stand offen). js/app-features.js liest
    // ausschliesslich per .doc(shareId).get(), `list` braucht niemand.
    match /shared_decks/{shareId} {
      allow get:  if true;
      allow list: if false;
      allow create: if shareId.size() <= 24
        && !exists(/databases/$(database)/documents/shared_decks/$(shareId)/besitz/konto)
        && request.resource.data.keys().hasOnly(['deck', 'order', 'archetype', 'source', 'timestamp'])
        && request.resource.data.deck is map
        && request.resource.data.deck.size() <= 120;
        // No byte cap here: .size() on a map counts keys, not bytes, so a
        // "< 200000" clause would read like a size limit and enforce nothing.
        // The 120-entry deck cap is the real bound (a legal deck is 60 cards);
        // Firestore's own 1 MiB document limit backs it up.
      // VP-37 (Hausi 22.12.2026): loeschen darf, wer angemeldet geteilt hat. Wem ein
      // Link gehoert, steht im nicht lesbaren Unterdokument besitz/konto — die
      // Konto-Kennung steht damit nie im oeffentlichen Dokument. Links ohne
      // Besitzer (ohne Anmeldung geteilt, oder aelter) bleiben unloeschbar.
      allow delete: if request.auth != null
        && exists(/databases/$(database)/documents/shared_decks/$(shareId)/besitz/konto)
        && get(/databases/$(database)/documents/shared_decks/$(shareId)/besitz/konto).data.uid == request.auth.uid;
      allow update: if false;

      match /besitz/{eintrag} {
        // Bleibt nach dem Loeschen stehen: unter einer geloeschten Adresse kann niemand
        // (auch nicht ohne Anmeldung) ein anderes Deck unterschieben.
        allow get, list, update, delete: if false;
        // Nur zusammen mit dem Link selbst (ein Batch): wer eine fremde Kennung
        // kennt, kann sich nicht nachtraeglich zum Besitzer machen.
        allow create: if request.auth != null
          && eintrag == 'konto'
          && request.resource.data.keys().hasOnly(['uid'])
          && request.resource.data.uid == request.auth.uid
          && !exists(/databases/$(database)/documents/shared_decks/$(shareId))
          && existsAfter(/databases/$(database)/documents/shared_decks/$(shareId));
      }
    }

    // ─────────────────────────────────────────────────────────
    // Public profile — uid → Anzeigename. NUR get, NIE list.
    //
    // Die alte Regel lautete `allow read: if request.auth != null`. `read`
    // umfasst `get` UND `list`, und `list` gilt fuer die ganze Collection:
    // gemessen am 21.08.2026 gegen die Produktivdatenbank lieferte ein
    // einziges db.collection('publicProfiles').get() jedem eingeloggten
    // Nutzer alle 5 Konten samt vollstaendiger E-Mail-Adresse — zwei davon
    // fremde Adressen. Das war ein echter Datenabfluss, kein Design-Kompromiss.
    //
    // `list` ist hier auch nicht noetig: seit dem Hash-Index (unten) schlaegt
    // Testing Groups eine E-Mail per direktem get() nach, nicht per Query.
    // Die Klartext-E-Mail faellt zugleich ganz aus dieser Collection —
    // _ensurePublicProfile() loescht sie beim naechsten Login des jeweiligen
    // Nutzers aus dessen eigenem Dokument.
    //
    // `allow list: if false` steht ausdruecklich da, statt nur weggelassen zu
    // werden: eine fehlende Regel liest sich wie ein Versehen, eine
    // ausgeschriebene Verweigerung wie eine Entscheidung.
    // ─────────────────────────────────────────────────────────
    match /publicProfiles/{uid} {
      allow get:   if request.auth != null;
      allow list:  if false;
      allow write: if request.auth != null && request.auth.uid == uid;
    }

    // ─────────────────────────────────────────────────────────
    // E-Mail-Index — SHA-256(kleingeschriebene E-Mail) → { uid }.
    //
    // Ersetzt die Query `.where('email','==',...)`, die zwingend `list`
    // brauchte. Die Dokument-ID IST der Suchschluessel, also genuegt get():
    // wer die E-Mail kennt, findet den Nutzer; wer sie nicht kennt, kann
    // nichts aufzaehlen. In der Datenbank steht kein Klartext mehr.
    //
    // Die Schreibregel bindet den Hash an den angemeldeten Nutzer selbst
    // (hashing.sha256 ueber request.auth.token.email), damit niemand den Hash
    // einer fremden E-Mail auf die eigene uid zeigen lassen kann — sonst
    // koennte ein Angreifer sich beim Einladen an fremder Stelle einsetzen.
    // hasOnly(['uid']) haelt das Dokument auf genau ein Feld.
    // ─────────────────────────────────────────────────────────
    match /emailIndex/{emailHash} {
      allow get:  if request.auth != null;
      allow list: if false;
      allow create, update: if request.auth != null
        && request.auth.token.email != null
        && request.resource.data.keys().hasOnly(['uid'])
        && request.resource.data.uid == request.auth.uid
        && emailHash ==
             hashing.sha256(request.auth.token.email.lower()).toHexString().lower();
      allow delete: if false;
    }

    // ─────────────────────────────────────────────────────────
    // Testing Group Invites — one invite doc per group, readable by
    // authenticated users so a non-member clicking a shared link can
    // validate the token before attempting to join.
    // Only the group owner can create/update/delete.
    //
    // NUR get, NIE list (21.08.2026). Die alte Regel lautete
    // `allow read: if request.auth != null` — und `read` umfasst `list`.
    // Gemessen an der Produktivdatenbank lieferte ein einziges
    // db.collection('testingGroupInvites').get() jedem eingeloggten
    // Nutzer jede Einladung samt `token`, `groupName` und `createdBy`.
    // Der Token ist die Zugangsberechtigung zur Gruppe; wer ihn
    // aufzaehlen kann, braucht den Einladungslink nicht mehr.
    //
    // Dieselbe Bauart wie der publicProfiles-Abfluss: eine Regel, die
    // `get` gemeint und `read` geschrieben hat. Der Kommentar oben sagt
    // es selbst — "a non-member CLICKING A SHARED LINK" ist ein get.
    // js/app-testing-groups.js liest an allen vier Stellen per
    // .doc(groupId).get(); `list` braucht niemand.
    // ─────────────────────────────────────────────────────────
    match /testingGroupInvites/{groupId} {
      allow get:  if request.auth != null;
      allow list: if false;
      allow write: if request.auth != null
        && get(/databases/$(database)/documents/testingGroups/$(groupId))
             .data.ownerUid == request.auth.uid;
    }

    // ─────────────────────────────────────────────────────────
    // Testing Groups — collaborative matchup tables
    // ─────────────────────────────────────────────────────────
    match /testingGroups/{groupId} {

      // Helpers
      function isMember() {
        return request.auth != null
          && resource.data.memberUids.hasAny([request.auth.uid]);
      }
      function isOwner() {
        return request.auth != null
          && resource.data.ownerUid == request.auth.uid;
      }
      function roleIs(role) {
        return request.auth != null
          && resource.data.members[request.auth.uid].role == role;
      }

      // Members can read the group.
      allow read: if isMember();

      // Any signed-in user can create a group IF the new doc lists
      // them as the sole owner + member.
      allow create: if request.auth != null
        && request.resource.data.ownerUid == request.auth.uid
        && request.resource.data.memberUids == [request.auth.uid]
        && request.resource.data.members[request.auth.uid].role == 'owner';

      // Owner: full update / delete.
      // Editor: can only modify the 'data' field + 'updatedAt'.
      // Viewer: cannot write.
      // Non-members must go through the /joinRequests subcollection
      // now — owners approve/deny there and then update the group.
      allow update: if
        (isOwner()) ||
        (
          roleIs('editor') &&
          request.resource.data.diff(resource.data)
            .affectedKeys().hasOnly(['data', 'updatedAt'])
        );

      allow delete: if isOwner();

      // Activity log — any member can append, nobody can modify.
      match /activity/{activityId} {
        allow read:   if request.auth != null
          && get(/databases/$(database)/documents/testingGroups/$(groupId))
               .data.memberUids.hasAny([request.auth.uid]);
        allow create: if request.auth != null
          && get(/databases/$(database)/documents/testingGroups/$(groupId))
               .data.memberUids.hasAny([request.auth.uid])
          && request.resource.data.uid == request.auth.uid;
        allow update, delete: if false;
      }

      // Join requests — created by non-members via invite link, read/
      // deleted by the group owner (approve = delete + group update,
      // deny = delete). Doc id = requesting user's uid so we get
      // unique-per-user for free.
      match /joinRequests/{uid} {
        // Requester can create their own request IF a valid invite
        // exists for this group.
        allow create: if request.auth != null
          && request.auth.uid == uid
          && request.resource.data.uid == uid
          && exists(/databases/$(database)/documents/testingGroupInvites/$(groupId));
        // Requester can read + delete (cancel) their own request.
        // Owner of the group can read + delete any request.
        allow read, delete: if request.auth != null && (
          request.auth.uid == uid ||
          get(/databases/$(database)/documents/testingGroups/$(groupId))
               .data.ownerUid == request.auth.uid
        );
        allow update: if false;
      }
    }
  }
}
```

## How to deploy

1. Open <https://console.firebase.google.com> → your project
2. Build → **Firestore Database** → **Rules** tab
3. Paste the rules above, replacing the existing ones (or merge if you
   already have other rules you want to keep)
4. Click **Publish**

Changes propagate within a minute.

## What each rule does

| Collection | Read | Write |
|---|---|---|
| `users/{uid}/**` | Owner only | Owner only |
| `publicProfiles/{uid}` | Any signed-in user | Owner only |
| `shared_decks/{shareId}` | Anyone with the link | Create only, bounded; delete only by the signed-in creator (owner in `besitz/konto`, never readable) |
| `testingGroups/{id}` | Members only | Owner (full) / Editor (data only) / Viewer (none) |
| `testingGroups/{id}/activity/{id}` | Members only | Append-only by any member |

## One caveat

The "editor can only modify data" rule uses `affectedKeys().hasOnly(['data', 'updatedAt'])`.
This means editors can't touch members, ownerUid, name, etc. — only the
matchup matrix / quantity / decks. If you need editors to be able to
rename the group or add members, loosen this rule, but then the owner's
exclusive control is gone.

## Firestore index

The query `where('memberUids', 'array-contains', uid)` works without a
composite index. `where('email', '==', x)` on `publicProfiles` also
works as-is (single-field index is auto-created on first query).

No index configuration needed.
