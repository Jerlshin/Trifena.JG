# 04 — Identity, Connections, Granular RBAC & Security Model

> **Security Posture:** **Private by default. Deny by default. Consent before visibility.**  
> Every security invariant in Trifena is enforced at the **database layer (`firestore.rules`)**—never merely hidden in frontend UI code.

---

## 1. Authentication & Strict Account Isolation

- **Identity Provider:** **Firebase Authentication**
  - **Phase 1 / v1 Sign-In:** **Google Sign-In only** (zero-friction 1-tap login across laptop, tablet, and mobile PWA; zero password-reset email infrastructure overhead).
  - **Extensible Auth Adapter:** The `AuthAdapter` interface stays provider-agnostic so Email/Password (with mandatory email verification) can be enabled cleanly later if desired.
- **Zero-Discovery Privacy Guarantee:**
  - There is **no public user directory**, no username search, and no ability to query whether an email address has a Trifena account.
  - Signing in for the first time creates a strictly isolated `/users/{uid}` root document and personal `/users/{uid}/moduleConfigs/*`. No other authenticated user—including the app owner—can read or list another user's `/users/{uid}` subtree unless an explicit sharing grant exists.
- **Session Hygiene:**
  - Standard Firebase Auth persistent IndexedDB session for seamless PWA re-opens; explicit "Sign Out" wipes local IndexedDB cache (`clearIndexedDbPersistence`) so shared tablets or borrowed laptops never retain private personal records.

---

## 2. Cryptographic Invite Code & Two-Step Consent Handshake

Connections between two partners—or among a circle of friends/family—never happen automatically on code entry. They follow a **two-step mutual approval handshake** resistant to guessing, enumeration, and accidental over-sharing.

### 2.1 Invite Token Specification
- **Format:** Human-friendly **Crockford Base32** string grouped for clean verbal/text sharing:  
  `TRIF-7K9M-2PXQ-4VN8` (12 random Crockford Base32 symbols = **60 bits of cryptographic entropy**, generated via `crypto.getRandomValues()`; excludes ambiguous characters `0/O/1/I/L`).
- **Delivery Channels:** Copyable code, scannable **QR code** (rendered locally via SVG, zero third-party QR API), or deep link using URL fragment:  
  `https://<app>.cloud.run/join#code=TRIF-7K9M-2PXQ-4VN8`  
  *(Using the `#` fragment ensures the raw invite secret is never sent to HTTP server access logs or leaked via `Referer` headers.)*
- **Storage Rule:** The raw invite code is **never stored in Firestore**. The creator hashes the normalized code (`SHA-256(uppercase(stripHyphens(code)))`) and writes the document at `/invites/{codeHash}`.
- **Lifecycle Controls:**
  - Configurable TTL: `24h` / `48h` / **`72h` (default)** / max `7d`.
  - Configurable `maxUses`: **`1` (default for pairs)** or `2–10` (for multi-person circles).
  - Instant **Revoke** button sets `status: 'revoked'` immediately.

### 2.2 Two-Step Mutual Approval Sequence

```
  INVITER (Circle Owner/Admin)              FIRESTORE / CLOUD RUN               INVITEE (Requester)
  ────────────────────────────              ─────────────────────               ───────────────────
  1. Choose Circle + Proposed Role
     Generate 60-bit code locally
     Compute codeHash = SHA256(code)
  2. Write /invites/{codeHash} ───────────► Store metadata (no raw code!)
     (ttl=72h, maxUses=1, status=active)
  3. Share code / QR / #link out-of-band ─────────────────────────────────────► 4. Enters code / scans QR
                                                                                   Computes codeHash locally
                                           5. Rate-limited lookup ◄─────────────── (Cloud Run /api/invites/check
                                              OR exact get(/invites/{codeHash})     max 5 attempts / 15 min)
                                              [list is strictly FORBIDDEN!]
                                           6. Generic error if invalid/expired ──► If valid: shows Circle name,
                                                                                   inviter first name & proposed
                                                                                   module access preview.
                                           7. Writes /connectionRequests/{id} ◄─── Clicks "Request to Join"
                                              (status='pending', requesterUid,     (Still ZERO access to circle!)
                                               inviteHash, requesterLabel)
  8. Sees pending approval card ◄────────── Real-time listener on own circle's
     Inspects exact member + requested      pending requests
     module permissions
  9. Customizes scopes (if desired)
     Clicks "Approve" (or "Deny")
 10. Atomic writeBatch: ──────────────────► • Create /memberships/{circleId}_{uid}
                                            • Update /circles/{circleId}.memberIds
                                            • Increment /invites/{codeHash}.usesCount
                                            • Update request.status = 'approved'
                                            • Optional: write /userShares/{a}_{b}
                                                                                ◄─ 11. Circle now visible in
                                                                                       Space Switcher!
```

### 2.3 Brute-Force & Enumeration Defenses
1. **No Enumeration:** `/invites` strictly forbids `allow list` to anyone except `resource.data.createdBy == request.auth.uid`. An attacker cannot enumerate active codes.
2. **High Entropy + Short TTL:** 60-bit entropy + 72-hour TTL makes online brute-forcing mathematically infeasible.
3. **Rate Limiting:** Cloud Run endpoint `POST /api/invites/validate` enforces sliding-window rate limits per authenticated UID and per IP (5 failed lookups / 15 minutes → HTTP 429 cooldown).
4. **Uniform Error Responses:** Expired, revoked, exhausted, and nonexistent codes all return the exact same message: *"This invite code isn't valid or has expired."*

---

## 3. Unified 1-to-1 Pairs & Multi-Person Circles Model

Trifena avoids splitting "Couples features" and "Group features" into two brittle codebases. Both use the exact same core primitives:

1. **Shared Circles (`/circles/{circleId}`):**
   - `kind: 'pair'` (2-member intimate space with streamlined partner UX copy like *"Our Shared Space"*) OR `kind: 'group'` (3–12 members: family, trip, study circle, accountability pod).
   - Holds shared collaborative data: Shared Wallets, Split Expenses, Shared Tasks, Shared Goals, Shared Notebooks, Shared Reading Plans.
2. **Personal Cross-Profile Sharing Grants (`/userShares/{ownerUid}_{viewerUid}`):**
   - Lets User A selectively expose parts of their **Personal Space** to a connected User B (e.g., Partner sees User A's Habits at `summary_only` and Bible Highlights at `view_only`, while User A's Personal Wallets and Journal remain `private`).
   - Can only be created between users who share an active approved Circle (or explicit pair connection), and is revocable by `ownerUid` in a single tap.

---

## 4. Granular RBAC & Per-Module Sharing Matrix

### 4.1 Roles & Ordered Permission Scopes

| Circle Role | Management Capabilities | Default Module Scope |
|---|---|---|
| **`owner`** | Full control: manage invites, approve/remove members, edit roles/module scopes, archive/delete circle, export circle backup. | `full_edit` |
| **`admin`** | Manage invites, approve/remove non-owner members, configure module scopes, export circle backup. | `full_edit` |
| **`editor`** | Read and collaborate on enabled circle modules per module scope map. Cannot manage membership or delete circle. | `full_edit` (or per-module override) |
| **`viewer`** | Read-only access to enabled circle modules per module scope map. | `view_only` (or `summary_only`) |
| **`custom`** | Zero implicit permissions; every enabled module explicitly assigned a scope from the 6-tier scale below. | Per-module explicit map |

**Six Ordered Permission Scopes (lowest → highest):**

| Level | Scope Token | Exact Semantics | Example Use Case |
|---:|---|---|---|
| 0 | **`private`** | Default everywhere. Completely invisible; rules deny `get`/`list`/`write`. | Personal bank wallet, private journal, private scratchpad. |
| 1 | **`summary_only`** | Access ONLY to sanitized projection documents (`/summaries/*`) containing safe aggregate counters/rings—zero raw titles, notes, or amounts. | Partner sees *"4/5 habits · 88% this week · Mood: Calm"* on Ambient Pulse without reading private habit details or journal text. |
| 2 | **`view_only`** | Read-only access to full module/item records. Zero writes. | Partner views your Bible Highlights & Study Notes; friend views a shared travel itinerary. |
| 3 | **`comment`** | `view_only` + ability to append gentle cheers/reactions or comments to a `/comments` subcollection. | Accountability group cheering on a goal milestone or discussing a Bible verse. |
| 4 | **`contribute`** | Read + create new items + edit/soft-delete **only items authored by self** (`createdBy == auth.uid`). | Trip circle where anyone can log their own expenses/tasks without accidentally editing someone else's records. |
| 5 | **`full_edit`** | Full read, create, update, and soft-delete across the module or specific shared collection/wallet. | Partners co-managing a Shared Household Budget, Shared Tasks, or Joint Goals. |

### 4.2 Per-Module & Per-Item Override Example (Launch Couple)

| Module / Collection | Scope in Partner A's Personal Space (for Partner B) | Scope in *"Our Shared Space"* Circle |
|---|---|---|
| **Habits & Routines** | `summary_only` (Ambient Pulse ring only) | `view_only` (Shared morning routine challenge) |
| **Money — Personal EUR/INR Wallets** | **`private`** (Strictly isolated) | N/A |
| **Money — Shared Household Wallet & Splits** | N/A | **`full_edit`** (Both log, split & settle) |
| **Notes — Personal Notebooks** | **`private`** | N/A |
| **Notes — "Travel & Home" Notebook** | N/A | **`full_edit`** |
| **Bible Verses & Highlights** | `view_only` (Curated "Shared Favorites" collection only; study journal stays `private`) | `comment` (Shared weekly reading plan) |
| **Mood & Personal Journal** | **`private`** (Optional `summary_only` energy pulse pill if opted in) | Blind-reveal Sunday prompt (`contribute`) |

### 4.3 Clean Revocation & Joint-Data Ownership Semantics

1. **Instant Access Revocation:**
   - Removing a member from a circle (or leaving voluntarily) deletes `/memberships/{circleId}_{uid}` and removes `uid` from `/circles/{circleId}.memberIds` (and revokes associated `/userShares/{ownerUid}_{uid}`).
   - Firestore Security Rules evaluate `/memberships/{circleId}_{uid}` on every read/write and snapshot sync—revocation takes effect **immediately** with zero token-TTL delay.
2. **Ownership & Continuity of Jointly Edited Items:**
   - **Personal Space records** (`/users/{uid}/...`) always belong solely to `uid`. Revoking a share never affects the owner's history.
   - **Shared Circle records** (`/circles/{circleId}/...`) belong to the circle ledger so shared financial split math and audit trails never break mid-month if a member departs.
   - **Fair Exit Portability:** Before leaving a circle (or upon removal, via a pre-exit prompt when self-leaving), a user can export a clean JSON/CSV snapshot of the circle data they had access to. Departed members' `uid` + cached display name remain as immutable `createdBy` attribution on historical transactions so past balances stay 100% auditable.

---

## 5. Draft Firestore Schema & Security Rules Blueprint

### 5.1 Collection Hierarchy (Optimized for 1-`get()` Rule Evaluation)

> **Critical Firestore Constraint:** Security Rules allow at most 10 `get()`/`exists()` calls per single-document request, and **cannot strip private fields** from a document on read. Therefore:
> 1. Membership and sharing grants use **deterministic composite IDs** (`{circleId}_{uid}` and `{ownerUid}_{viewerUid}`) so authorization checks cost exactly **1 `get()`**.
> 2. `summary_only` projections live in a **physically separate subcollection** (`/users/{uid}/summaries/{docId}`) containing *only* safe aggregate fields—making field-leakage impossible even if someone queries Firestore directly via DevTools.

```text
/users/{uid}
  ├── profile: { displayName, avatarSeed, timezone, displayCurrency, createdAt, schemaVersion }
  ├── preferences: { theme, accent, weekStart, backupReminderDays, lastBackupExportedAt }
  ├── /moduleConfigs/{pluginId}        // enabled, navOrder, settings, widgetLayouts, schemaVersion
  ├── /entries/{entryId}               // Personal plugin records (pluginId, entityType, sharingScope, deletedAt, revision, ...)
  ├── /summaries/{summaryId}           // SAFE summary_only projections (e.g. habits_2026-12, pulse_current) — NO private text!
  ├── /wallets/{walletId}              // Personal multi-currency wallets (currency, exponent, balanceMinorUnits, archived)
  ├── /transactions/{txId}             // Personal integer-unit ledger entries (frozen fxSnapshot, immutable amount/currency core)
  ├── /rollups/{rollupId}              // Pre-computed monthly finance & habit rollups (1 doc/month)
  └── /auditLogs/{logId}               // Append-only financial & data mutation trail (immutable!)

/userShares/{ownerUid}_{viewerUid}     // Personal-space sharing grant owned strictly by ownerUid
  └── { ownerUid, viewerUid, circleId, status: 'active'|'revoked', moduleScopes: { habits: 'summary_only', scripture: 'view_only', ... } }

/circles/{circleId}
  ├── { name, kind: 'pair'|'group', ownerUid, memberIds: [uid...], enabledPlugins: [...], createdAt, schemaVersion }
  ├── /entries/{entryId}               // Shared tasks, notes, goals, reading plans, scripture collections
  ├── /wallets/{walletId}              // Shared multi-currency household/trip wallets
  ├── /transactions/{txId}             // Shared expenses, splits, settlement transfers (immutable ledger)
  ├── /rollups/{rollupId}              // Shared monthly cashflow & live pairwise settlement balances
  ├── /comments/{commentId}            // Comments & gentle cheers on shared items
  └── /auditLogs/{logId}               // Immutable circle audit log (membership changes, financial edits)

/memberships/{circleId}_{uid}          // Canonical RBAC authority doc for circle access
  └── { circleId, uid, role: 'owner'|'admin'|'editor'|'viewer'|'custom', moduleScopes: { ... }, joinedAt, invitedBy }

/invites/{codeHash}                    // Keyed by SHA-256(normalizedCode); raw code NEVER stored!
  └── { circleId, circleName, createdBy, inviterLabel, proposedRole, proposedScopes, status: 'active'|'revoked'|'exhausted', maxUses, usesCount, expiresAt, createdAt }

/connectionRequests/{requestId}        // Two-step consent queue
  └── { circleId, circleOwnerUid, inviteHash, requesterUid, requesterLabel, status: 'pending'|'approved'|'denied', createdAt, resolvedAt, resolvedBy }

/fxRates/{yyyyMmDd}                    // Global daily read-only FX cache (base EUR, integer micro-rates)
  └── { date, base: 'EUR', source: 'frankfurter+fawaz', ratesMicros: { USD: 1084200, INR: 90425000, ... }, fetchedAt }
```

### 5.2 Draft `firestore.rules` Structure (Deny-by-Default Blueprint)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // ── GLOBAL DENY BY DEFAULT ─────────────────────────────────────────────
    match /{document=**} {
      allow read, write: if false;
    }

    // ── HELPER FUNCTIONS ───────────────────────────────────────────────────
    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(uid) {
      return isSignedIn() && request.auth.uid == uid;
    }

    function scopeRank(scope) {
      return scope == 'full_edit' ? 5 :
             scope == 'contribute' ? 4 :
             scope == 'comment' ? 3 :
             scope == 'view_only' ? 2 :
             scope == 'summary_only' ? 1 : 0;
    }

    function membershipDoc(circleId, uid) {
      return get(/databases/$(database)/documents/memberships/$(circleId + '_' + uid));
    }

    function isCircleMember(circleId) {
      return isSignedIn() &&
        exists(/databases/$(database)/documents/memberships/$(circleId + '_' + request.auth.uid));
    }

    function isCircleAdminOrOwner(circleId) {
      return isCircleMember(circleId) &&
        membershipDoc(circleId, request.auth.uid).data.role in ['owner', 'admin'];
    }

    function hasCircleModuleScope(circleId, pluginId, requiredScope) {
      let m = membershipDoc(circleId, request.auth.uid).data;
      let effective = (m.role == 'owner' || m.role == 'admin')
        ? 'full_edit'
        : (pluginId in m.moduleScopes ? m.moduleScopes[pluginId] : 'private');
      return isCircleMember(circleId) && scopeRank(effective) >= scopeRank(requiredScope);
    }

    function hasPersonalShareScope(ownerUid, pluginId, requiredScope) {
      let sharePath = /databases/$(database)/documents/userShares/$(ownerUid + '_' + request.auth.uid);
      return isSignedIn() &&
        exists(sharePath) &&
        get(sharePath).data.status == 'active' &&
        pluginId in get(sharePath).data.moduleScopes &&
        scopeRank(get(sharePath).data.moduleScopes[pluginId]) >= scopeRank(requiredScope);
    }

    function validSchemaVersion() {
      return request.resource.data.schemaVersion is int &&
             request.resource.data.schemaVersion >= 1;
    }

    function validIntegerMoney(data) {
      return data.txMinorUnits is int &&
             data.txCurrency is string && data.txCurrency.size() == 3 &&
             data.txExponent is int && data.txExponent >= 0 && data.txExponent <= 3;
    }

    // ── PERSONAL USER SPACE ────────────────────────────────────────────────
    match /users/{uid} {
      allow read, create, update: if isOwner(uid);
      allow delete: if false; // Accounts soft-archive via explicit workflow

      match /moduleConfigs/{pluginId} {
        allow read, write: if isOwner(uid);
      }

      // Safe summary projections (ONLY numbers/aggregates — supports summary_only)
      match /summaries/{summaryId} {
        allow write: if isOwner(uid) && validSchemaVersion();
        allow read: if isOwner(uid) ||
          hasPersonalShareScope(uid, resource.data.pluginId, 'summary_only');
      }

      // Raw personal entries (requires view_only+ AND item not explicitly marked private)
      match /entries/{entryId} {
        allow read: if isOwner(uid) || (
          resource.data.itemVisibility != 'private' &&
          resource.data.deletedAt == null &&
          hasPersonalShareScope(uid, resource.data.pluginId, 'view_only')
        );
        allow create, update: if isOwner(uid) && validSchemaVersion();
        allow delete: if isOwner(uid); // Only used by explicit Trash purge
      }

      // Personal wallets & transactions: strictly owner-only (shared finance lives in /circles)
      match /wallets/{walletId} {
        allow read, create, update: if isOwner(uid) && validSchemaVersion();
        allow delete: if false; // Archive wallets instead of deleting history
      }

      match /transactions/{txId} {
        allow read: if isOwner(uid);
        allow create: if isOwner(uid) && validSchemaVersion() && validIntegerMoney(request.resource.data);
        // Prevent silent amount/currency tampering on posted financial records
        allow update: if isOwner(uid) &&
          request.resource.data.txMinorUnits == resource.data.txMinorUnits &&
          request.resource.data.txCurrency == resource.data.txCurrency &&
          request.resource.data.createdAt == resource.data.createdAt;
        allow delete: if false; // Immutable ledger: use reversal entries
      }

      match /rollups/{rollupId} {
        allow read, write: if isOwner(uid);
      }

      match /auditLogs/{logId} {
        allow read, create: if isOwner(uid);
        allow update, delete: if false; // Strictly append-only immutable audit log
      }
    }

    // ── PERSONAL SHARING GRANTS ────────────────────────────────────────────
    match /userShares/{shareId} {
      allow read: if isSignedIn() && (
        resource.data.ownerUid == request.auth.uid ||
        resource.data.viewerUid == request.auth.uid
      );
      allow create, update, delete: if isSignedIn() &&
        shareId == (request.auth.uid + '_' + request.resource.data.viewerUid) &&
        request.resource.data.ownerUid == request.auth.uid;
    }

    // ── CIRCLES & MEMBERSHIPS ──────────────────────────────────────────────
    match /circles/{circleId} {
      allow read: if isCircleMember(circleId);
      allow create: if isSignedIn() && request.resource.data.ownerUid == request.auth.uid;
      allow update: if isCircleAdminOrOwner(circleId) &&
        request.resource.data.ownerUid == resource.data.ownerUid; // Owner transfer is explicit
      allow delete: if isCircleMember(circleId) &&
        resource.data.ownerUid == request.auth.uid;

      match /entries/{entryId} {
        allow read: if hasCircleModuleScope(circleId, resource.data.pluginId, 'view_only');
        allow create: if hasCircleModuleScope(circleId, request.resource.data.pluginId, 'contribute') &&
          request.resource.data.createdBy == request.auth.uid && validSchemaVersion();
        allow update: if (
          hasCircleModuleScope(circleId, resource.data.pluginId, 'full_edit') ||
          (hasCircleModuleScope(circleId, resource.data.pluginId, 'contribute') &&
           resource.data.createdBy == request.auth.uid)
        ) && request.resource.data.createdBy == resource.data.createdBy;
        allow delete: if false; // Soft-delete only via deletedAt
      }

      match /wallets/{walletId} {
        allow read: if hasCircleModuleScope(circleId, 'money', 'view_only');
        allow create, update: if hasCircleModuleScope(circleId, 'money', 'full_edit') && validSchemaVersion();
        allow delete: if false;
      }

      match /transactions/{txId} {
        allow read: if hasCircleModuleScope(circleId, 'money', 'view_only');
        allow create: if hasCircleModuleScope(circleId, 'money', 'contribute') &&
          request.resource.data.createdBy == request.auth.uid &&
          validSchemaVersion() && validIntegerMoney(request.resource.data);
        allow update: if hasCircleModuleScope(circleId, 'money', 'full_edit') &&
          request.resource.data.txMinorUnits == resource.data.txMinorUnits &&
          request.resource.data.txCurrency == resource.data.txCurrency &&
          request.resource.data.createdBy == resource.data.createdBy;
        allow delete: if false; // Immutable ledger
      }

      match /rollups/{rollupId} {
        allow read: if hasCircleModuleScope(circleId, resource.data.pluginId, 'summary_only');
        allow write: if hasCircleModuleScope(circleId, request.resource.data.pluginId, 'contribute');
      }

      match /comments/{commentId} {
        allow read: if hasCircleModuleScope(circleId, resource.data.pluginId, 'view_only');
        allow create: if hasCircleModuleScope(circleId, request.resource.data.pluginId, 'comment') &&
          request.resource.data.authorUid == request.auth.uid;
        allow update, delete: if isSignedIn() && resource.data.authorUid == request.auth.uid;
      }

      match /auditLogs/{logId} {
        allow read: if isCircleMember(circleId);
        allow create: if isCircleMember(circleId) && request.resource.data.actorUid == request.auth.uid;
        allow update, delete: if false; // Strictly immutable
      }
    }

    match /memberships/{membershipId} {
      allow read: if isSignedIn() && (
        resource.data.uid == request.auth.uid ||
        isCircleMember(resource.data.circleId)
      );
      // Only circle owner/admin can grant or change memberships (or owner bootstrapping own circle)
      allow create: if isSignedIn() && (
        (request.resource.data.role == 'owner' &&
         request.resource.data.uid == request.auth.uid &&
         membershipId == (request.resource.data.circleId + '_' + request.auth.uid) &&
         get(/databases/$(database)/documents/circles/$(request.resource.data.circleId)).data.ownerUid == request.auth.uid) ||
        (isCircleAdminOrOwner(request.resource.data.circleId) &&
         request.resource.data.role != 'owner')
      );
      allow update: if isCircleAdminOrOwner(resource.data.circleId) &&
        resource.data.role != 'owner' &&
        request.resource.data.role != 'owner';
      // Member may remove self (leave circle), or admin/owner may remove non-owner
      allow delete: if isSignedIn() && (
        (resource.data.uid == request.auth.uid && resource.data.role != 'owner') ||
        (isCircleAdminOrOwner(resource.data.circleId) && resource.data.role != 'owner')
      );
    }

    // ── INVITES (NO ENUMERATION) ───────────────────────────────────────────
    match /invites/{codeHash} {
      // Exact hash get only for active unexpired invites; list restricted strictly to creator!
      allow get: if isSignedIn() && (
        resource.data.createdBy == request.auth.uid ||
        (resource.data.status == 'active' &&
         resource.data.expiresAt > request.time &&
         resource.data.usesCount < resource.data.maxUses)
      );
      allow list: if isSignedIn() && resource.data.createdBy == request.auth.uid;
      allow create: if isSignedIn() &&
        request.resource.data.createdBy == request.auth.uid &&
        isCircleAdminOrOwner(request.resource.data.circleId);
      allow update: if isSignedIn() && isCircleAdminOrOwner(resource.data.circleId);
      allow delete: if false; // Revoke via status='revoked'
    }

    // ── TWO-STEP CONNECTION REQUESTS ───────────────────────────────────────
    match /connectionRequests/{reqId} {
      allow read: if isSignedIn() && (
        resource.data.requesterUid == request.auth.uid ||
        isCircleAdminOrOwner(resource.data.circleId)
      );
      allow create: if isSignedIn() &&
        request.resource.data.requesterUid == request.auth.uid &&
        request.resource.data.status == 'pending' &&
        exists(/databases/$(database)/documents/invites/$(request.resource.data.inviteHash)) &&
        get(/databases/$(database)/documents/invites/$(request.resource.data.inviteHash)).data.status == 'active' &&
        get(/databases/$(database)/documents/invites/$(request.resource.data.inviteHash)).data.expiresAt > request.time;
      allow update: if isSignedIn() && (
        // Requester can only withdraw own pending request
        (resource.data.requesterUid == request.auth.uid &&
         resource.data.status == 'pending' &&
         request.resource.data.status == 'withdrawn') ||
        // Circle admin/owner approves or denies
        (isCircleAdminOrOwner(resource.data.circleId) &&
         resource.data.status == 'pending' &&
         request.resource.data.status in ['approved', 'denied'])
      );
      allow delete: if false;
    }

    // ── SHARED DAILY FX CACHE ──────────────────────────────────────────────
    match /fxRates/{dateKey} {
      allow read: if isSignedIn();
      // Written by Cloud Run server (Admin SDK) or restricted signed-in create-once fallback
      allow write: if false;
    }
  }
}
```

> **Note on `/fxRates` writes:** In Phase 3, the Cloud Run Node.js server populates `/fxRates/{YYYY-MM-DD}` via Firebase Admin SDK (or validates against schema if ever run in static-only fallback mode). Keeping client `allow write: if false` prevents any client from poisoning global FX rates.

### 5.3 Mandatory Automated Security Verification Matrix (Emulator CI Gate)

Every change to `firestore.rules` must pass automated `@firebase/rules-unit-testing` assertions across all 9 scenarios before merge or deployment:

| # | Actor Context | Action Attempted | Expected Result |
|---:|---|---|---|
| 1 | **Signed-out Incognito** | Read any `/users/*`, `/circles/*`, `/invites/*`, `/fxRates/*` | **DENY** (`PERMISSION_DENIED`) |
| 2 | **Account A (Owner)** | CRUD own `/users/A/*`, create own circle, generate invite | **ALLOW** |
| 3 | **Account C (Unrelated Stranger)** | Read/List `/users/A/*`, `/circles/AB/*`, or `list(/invites)` | **DENY** |
| 4 | **Account C (Stranger w/ Valid Invite Hash)** | `get(/invites/{hash})` → create `connectionRequest` → attempt direct read of `/circles/AB/entries` BEFORE approval | `get` + `create request` **ALLOW**; Circle read **DENY** |
| 5 | **Account C (Expired / Revoked Invite)** | `get(/invites/{expiredHash})` or create `connectionRequest` | **DENY** |
| 6 | **Partner B (`summary_only` on A's Habits)** | Read `/users/A/summaries/habits_2026-12` vs Read `/users/A/entries/habit_note_1` | Summary **ALLOW**; Raw entry **DENY** |
| 7 | **Partner B (`viewer` in Circle AB)** | Read Circle AB tasks/transactions vs Create/Update/Delete Circle AB transaction | Read **ALLOW**; Write **DENY** |
| 8 | **Partner B (`editor` in Circle AB)** | Attempt to update `/memberships/AB_B` to escalate own role to `owner` or `admin` | **DENY** |
| 9 | **Owner A or Editor B (`full_edit`)** | Attempt to `delete` or mutate `txMinorUnits` on a posted `/transactions/{txId}`, or mutate `/auditLogs/{id}` | **DENY** (Immutable ledger & audit trail preserved) |

### 5.4 What the deployed rules hold today

The blueprint above is where the rules started. `firebase/firestore.rules` is the authority. Modules v3 added the following, and `tests/rules/` checks each of them with people who should and should not get through.

| Part | Rule |
| --- | --- |
| **Personal only** | Money, Journal, Insights, Body and personal Decisions can never be opened through a grant, whatever the grant says |
| **Server stamp** | `syncedAt` is the server's own time or absent. A device cannot choose it, so nobody can hide a change from the others |
| **Helping hands** | In a circle, "contribute" may tick a grocery, mark a chore as done, or finish a task assigned to that person. Only the named fields may change. Words, dates and permissions stay with those who may edit |
| **Logs** (`/modules/{module}/logs/{year}`) | A year of contacts, services, meals or reviews in one document. In a circle each commit touches one entry, signed by its writer, and no entry is ever removed. A grant never opens a log, because it mixes shared and private records |
| **Secret wishes** | Neither the person a wish is for nor its writer can claim it. The refusal is the same with and without a claim, so trying reveals nothing. The recipient of a wish cannot be changed |
| **Ledger** | An entry, its month and its balances agree in one commit or none exist. An entry posted once is never changed. Undoing posts the exact opposite |
| **Sealed notes and the appreciation jar** | Open by the server's clock |
| **Trash** | Only the owner deletes for good, and only what is already in Trash |

`doneBy`, `boughtBy` and `lastBy` say who helped. The rules do not check them, so they are a courtesy and not proof.

**Order of a release.** Rules and indexes go first with `npm run deploy:rules`, then the app. An index takes a few minutes to build. Until then a short list arrives unordered instead of failing.

---

## 6. Sync & Offline Conflict Resolution Strategy

Trifena runs offline-first using Firestore's `persistentLocalCache` (IndexedDB + multi-tab sync) paired with optimistic React UI updates. Because two devices (or two partners on a flight) can edit data offline simultaneously, conflict handling is tailored **per module semantics**:

| Module / Data Type | Conflict Resolution Policy | Exact User Experience |
|---|---|---|
| **Habits Check-ins & Preferences** | **Idempotent Keyed Merge / LWW** — daily logs are keyed deterministically by `{habitId}_{YYYY-MM-DD}`; toggling the same day from phone and laptop converges cleanly. | Silent seamless sync. Zero annoying pop-ups. |
| **Tasks (Status / Due Date / Tags)** | **Field-Level LWW** (`updateDoc` patches only modified fields, not whole documents) so Partner A changing due date and Partner B adding a tag both survive! | Seamless convergence. |
| **Long-Form Notes & Journal** | **Optimistic Concurrency Guard (`revision` check) + Non-Destructive Conflict Copy:** Each save verifies `baseRevision`. If two offline devices edited the same note body concurrently, Trifena preserves the incoming version cleanly as a **"Conflict Copy — [Device/Time]"** card with a calm side-by-side diff/merge view. | **Zero silent text loss**, ever. |
| **Money Transactions & Split Balances** | **Append-Only Immutable Ledger + Deterministic Client UUIDs:** Creating an expense offline assigns a client-generated ULID/UUID (`txId`) and queues locally. On reconnect, transactions append without overwriting partner expenses. Reconciler recomputes wallet balances & monthly `rollups` deterministically if concurrent offline writes happened. | Zero duplicate charges, zero dropped transactions, guaranteed exact integer balance reconciliation. |
| **Dashboard Bento Layout** | **Per-Device Viewport Keying + LWW** (`layouts.desktop`, `layouts.tablet`, `layouts.mobile` stored separately so rearranging phone widgets never messes up your laptop grid!). | Each screen stays cleanly tailored to its form factor. |
