# 02 Inner sanctuary: Notes, Journal, Scripture, Decisions

Four rooms for thinking. Shared contracts (C-n), fixes (F-n) and rules (R-n) are defined in [00](00-master-cohesion-and-architecture.md). In the audits, *checked* means **Run**, **Read** or **Audit** as explained there.

**How the four fit together.** Notes keep what you know. The Journal keeps how it was. Scripture keeps what you return to. Decisions keep why. They share one writing surface (section "The writing surface" below), `[[links]]`, backlinks and the question "what was going on that day?" (C-6, C-8).

**Privacy is part of the design.** The Journal and a person's own decisions never leave them. No screen here shows a private fact in a shared space, and no search result from the Journal appears in the palette unless the person switched that on.

---

## The writing surface (shared, built once)

Notes, Journal, Scripture reflections and Decisions all use `Prose` and `useDraft`. Both are improved in Core, so all four gain at the same time.

**Formatting.** Everything `Prose` draws today stays, with these additions: links (`https:` and `mailto:` only, opened without a referrer), tables, strikethrough, highlight (`==text==`), nested lists, `[[Title|other words]]`. Raw HTML stays text. No remote images: the security header and privacy both speak against them.

**Typing.**

- `⌘B`, `⌘I`, `⌘K` wrap the selection. Today the six insert buttons ignore it.
- Enter continues a list, and on an empty item leaves it. Today it never leaves.
- Tab and Shift-Tab change the level inside a list. Outside a list, Tab moves on as usual.
- `/` works after a space anywhere, not only alone on a line.
- `[[` searches the whole mirror. A link to a brand-new note is stored immediately.
- Pasting a link over selected words makes a link of them.
- On phones a bar above the keyboard holds the six most used actions.

**Links that survive renaming.** `links[]` already stores the address of the target next to the words. Rendering resolves by address first and by exact title second. Prefix matching goes, so `[[Plan]]` no longer opens "Planning the wedding". After a rename, one question: "3 notes mention this. Update the words?"

**Conflicts** keep both versions, as today. New: a side-by-side view by paragraph, with "Keep this" for each difference. The leftover copy goes to Trash only after confirmation.

**Earlier versions.** The device keeps up to 20 versions of a text it edited, at least 10 minutes apart, in IndexedDB. No reads, no writes. "Earlier versions" says plainly that they exist on this device only. "Keep this one" saves a version as a record that travels.

---

# Notes

## 1. Current code audit

**Works, keep.** `useDraft` with a 1.5 s pause and conflict copies, backlinks with snippets at no read cost, sealing a capsule in one commit, export to a Markdown vault.

**Wrong**

| What | Checked |
| --- | --- |
| "New note" can open and edit another note once there are more than 50 (F-01) | Read, Run |
| Search covers loaded notes only | Audit |
| The capsule notice on the dashboard almost never appears: only one pinned note is loaded | Audit |
| The pinned widget shows the lowest id, not the latest pinned | Audit |
| Capsules claim a server clock. In one's own space nothing enforces it | Read |
| `[[Plan]]` opens "Planning the wedding". Renaming breaks links and then creates duplicates | Audit |
| Quick notes use the UTC date (F-16) | Read |
| On a phone the page opens straight into the first note | Audit |

**Thin.** One level of folders, no links or tables, no outline, no own templates, no daily note, no full search, no way to find a note by when it was written.

## 2. Real-world features and journeys

**Phone, five seconds.** Capture with `note …`, or open Notes: the list first, latest on top, field at the bottom. The first line becomes the title. Reading opens with the text, not with the tools.

**Laptop, deep work.** Three columns: places, list, page. `⌘P` jumps to any note by title or content. The outline shows headings on long notes. `⌘⇧L` puts the current note and another side by side.

**Capabilities**

- **Places.** Folders with `/` levels (`Work/Clients`), Pinned, Recent, Tags, Sealed, Unsorted. A folder is still only text on the note, so nothing breaks if one is empty. Renaming a folder moves its notes, 50 at a time.
- **Search that finds.** All notes, title and full text, with the sentence shown. Filters: folder, tag, linked to, written in.
- **Today's note.** One tap, one per day, with your own template. It is separate from the Journal: this one is for work and lists.
- **Own templates.** Any note can be a template. `{{date}}`, `{{weekday}}`, `{{time}}` and `{{title}}` are filled in on use.
- **Checklists that work.** Tick while reading. "Make a task" on any line hands it to Tasks with a link back.
- **Selected text goes on**: to Tasks, Decisions, Scripture or a new note, through C-7.
- **Capsules, said honestly.** In a circle: "Nobody else can open this before 24 December", enforced by the server. In your own space: "Hidden until 24 December". On the day, the dashboard says so.
- **Append** from anywhere: `[[Ideas]] solar kettle` adds a line to that note.
- **Reading view** with a measure of 64ch, print and `.md` download.

**In a circle.** Shared notes show who wrote and who changed last. Two people editing at the same moment get a conflict copy with the side-by-side view.

**Sub-features:** `liveSplit`, `capsules`, `templates` as today. New: `daily` (on), `outline` (on), `neighbours` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Neighbours** | this note in the centre, notes it links to on the right, notes that mention it on the left, at most 12 a side, thin lines. A second step on request. No cloud of everything | the same content as two lists, which is also the phone version |
| **Tag index** | tags A–Z with counts, set like the index of a book | tap filters |
| **Writing months** (`Heat`) | days on which notes were written, by year | tap a month: "11 notes in May" |
| **Capsule line** (`Dated`) | sealed notes on the coming months, titles only | "Opens in 41 days" |

Word count and reading time are two quiet numbers at the foot of the page, not charts.

## 4. Identity and spatial rhythm

Good paper. The interface leaves when writing starts.

- **Phone.** List, then page. While typing, header and dock fade out. A swipe down or the named button brings them back.
- **Tablet.** List and page.
- **Laptop.** Places 14rem, list 20rem, page centred at 64ch. `⌘\` hides both left columns.
- **Type.** Title in Fraunces, body in the reading size, headings by weight and space, not size alone.
- **Paper.** `paper` ground without print motifs behind text. Pinned notes have a folded corner, sealed ones a seal in `--sun`.
- **Movement.** None while reading or writing. Opening a note is a fade of `--tap`.
- **Empty.** "A blank page." With New note and three starter templates.

## 5. Data, rules and performance

**Payload, optional:** `template: true`, `day` (today's note), `alias: string[]` (≤ 5), `soon` (unlock day). The id of today's note is `day-{YYYY-MM-DD}`, so two devices never make two.

**Limits.** 40,000 characters as today. From 32,000 the page offers to continue in a linked second note.

**Rules.** No change. Capsules keep theirs.

**Index.** Full text lives in the mirror. Search runs in a worker-free loop of at most 8 ms per frame. 2,000 notes of 3,000 characters are about 6 MB in memory, loaded only when Notes or the palette needs them.

**Budget.** Reading any note: 0. Editing: at most one write every 1.5 s of pause, in practice 5 to 20 per sitting. Opening: 1 listener. Capsule: 2 writes to seal, 1 read to open.

**Tests.** 200 notes: a new one opens itself, a search finds number 173. Rename with 3 mentions. `[[A]]` with "AB" present. Lists, tabs and shortcuts by keyboard. Conflict view. Script and `javascript:` links stay text. Capsule notice on the right day in two time zones.

---

# Journal

## 1. Current code audit

**Works, keep.** The three-tap check-in that saves itself, one document per day with the month's numbers written in the same commit, answers in a circle that open only after both have written (enforced by the rules), a year map that works by keyboard.

**Wrong**

| What | Checked |
| --- | --- |
| `mood 4 great call` replaces the line already written today (F-10). `mood 4, energy 3` and `mood 4/5` are not understood | Audit |
| Days with text but no mood do not appear on the map or in the count | Audit |
| A River entry opens today, not that day | Audit |
| `[[links]]` do nothing here | Audit |
| The weekly page reads every module completely: about 2,000 reads with 2,000 records | Audit |
| "Answered before" stops at the 50 oldest | Audit |
| "Mostly steady" is a rounded average, which hides a week of highs and lows | Audit |
| Conflict copies cannot be found again | Audit |

**Thin.** No search in one's own diary. One check-in a day. No feelings beyond two numbers. No trends. On this day looks back one year only.

## 2. Real-world features and journeys

**Phone, five seconds.** Mood, energy, done. Each tap saves. A second check-in later the same day adds a **moment** with its time, without touching the first. Optional: one or two words for the feeling, one line.

**Laptop, evening.** Today's page is open: moments of the day down the margin, a wide column for writing, a question at the top if wished. "What was going on" can be opened below: tasks finished, where you were, whom you spoke to, how you slept. It is gathered from your own rooms and stays there unless you insert a line.

**Capabilities**

- **Moments.** Up to 24 a day: time, mood, energy, feelings, up to 500 characters. The day's value is the average of its moments, with the range kept.
- **Feelings** in four groups (bright, calm, tense, low), 10 words each, written for Trifena and editable. Choosing "tense" and "4" together is normal and not questioned.
- **Writing days count** without a mood.
- **Search** in everything written, on the device, in the Journal only. "Show my journal in the palette" is a separate switch, off by default.
- **On this day** for every year there is, plus "a month ago" while the diary is young.
- **Questions** of your own for morning, evening and Sunday. One is shown at a time. Skipping is not recorded.
- **Weekly page** begins with a gathered week, from the mirror and at no cost, and three questions. It respects your first day of the week.
- **Links** to notes, people, trips and verses work and appear in "What touches this" on **your** screens only.
- **Gratitude**, three lines, can be read together as one long list.
- **Cover.** After five minutes without touch the text can fold away until tapped. The setting says what it is: a cover, not a lock.
- **Year in pages**: a printable book of the year from Life Book.

**In a circle.** Shared daily and monthly questions as today. New: earlier answers are listed newest first with "Load earlier". Nothing else from the Journal is ever shared.

**Sub-features:** `energy`, `compass`, `gratitude`, `onThisDay` as today. New: `moments` (on), `feelings` (on), `questions` (on), `cover` (off).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Day thread** | the day's moments along a vertical line by time, dot height by energy, fill by mood | each is a button that opens the moment |
| **Mood and energy** (`Scatter`) | days of the chosen period on two axes, four quadrants with words, recent ones darker. Overlapping days grow in size | "Most days: calm, medium energy. Six tense evenings." A list sits beside it |
| **Year map** (`Heat`, 12 × 31) | mood in five steps with its own pattern, a corner mark for days with writing | opens the day |
| **Weeks** (`Trend` with `band`) | weekly average with lowest and highest | shows a restless week as wide, not as "steady" |
| **Feelings** (`Bars`) | words used in a season, most used first | tap lists the days |
| **Sleep beside mood** | two small lines, same dates, separate scales. Only if Body is on, and only here in one's own space | "Not a cause. Just side by side" |

At least 7 days for the first chart, 21 for patterns. Until then: "Two more weeks and this page fills".

## 4. Identity and spatial rhythm

An evening page. The emptiest room in the house.

- **Phone.** Date in Fraunces, mood row, one line. Everything else waits below the fold.
- **Tablet and laptop.** One column at 60ch with a margin for moments. The calendar is a narrow strip, hidden while writing.
- **Light.** The page follows the hour more than any other room: clear in the morning, warm at golden hour, dim at night. Text contrast stays at AA in all four.
- **Colour of moods** comes from `--series` tints with a pattern each, never red to green.
- **Movement.** A mood mark settles like ink, once, `--reveal`. Pages of the diary fade.
- **Copy.** Never analyses. "You wrote 14 days in May." Never "Your mood declined".
- **Empty.** "How was today?" and the row.
- **Hard days.** No praise, no charts at the moment of writing, no suggestions. Settings has a line with where to find help, chosen by the person, shown only if they entered it.

## 5. Data, rules and performance

**Day page, optional:** `moments: { id, at, mood?, energy?, feelings?: string[], text? }[]` (≤ 24, merged by id through C-11), `answers: { id, question, text }[]`, `links`. `mood` and `energy` stay filled with the rounded averages, `line` with the first line written.

**Mark in `journalRollups/{YYYY-MM}`, added:** `n` moments, `lo`, `hi`, `w: true` when there is text, `f: string[]` (≤ 4 feelings). Text never enters a rollup.

**Migration.** A day without `moments` is shown as one moment without a time. It is not rewritten.

**On this day** reads one page per earlier year by its known id: 5 years, 5 reads, once a day.

**Search** fills its own store on the device, in the same way as the mirror but separate. It is deleted on sign-out and never enters `localIndex` unless switched on.

**Rules.** Unchanged. Journal stays outside every grant.

**Budget.** Moment: 2 writes. Page: 1 day, 1 month, 5 earlier = 7 reads. Year: 12. Week: 7 days at most.

**Tests.** Two moments on two devices offline both survive. A palette moment keeps the line. A day with text only is counted. Clicking 3 May opens 3 May. No journal text in `localIndex`, in events or in a circle. Week begins on Sunday when set.

---

# Scripture

## 1. Current code audit

**Works, keep.** `parsePassage` with overlaps and a warning for unusual numbers instead of a refusal, reading plans that wait instead of falling behind, portions by length, both canons, no Bible text shipped or fetched.

**Wrong**

| What | Checked |
| --- | --- |
| The palette takes `Dentist 14:30` for a verse, stores nothing and says "Saved" (F-02) | Run, Read |
| "Keep a verse" can open another one past 50 records (F-01) | Read |
| In a circle one shared count holds everyone's place in a plan. Memory schedules are shared too | Audit |
| "Step back" in a plan does not take back the day's activity | Audit |
| Every verse with text is enrolled in memory practice without asking. "Practise anyway" raises its level | Audit |
| The daily card picks by hash, so about 12 of 20 verses appear in a month | Audit |
| "Jude 5" becomes chapter 5. Masking works for Latin letters only | Audit |
| References, plans and prayers cannot be edited. Links to prayers and plans open a verse | Audit |

**Thin.** No overview of what has been read. No place where everything about one passage comes together. Prayers have two states and no history.

## 2. Real-world features and journeys

**Phone, five seconds.** "Today: Luke 9–10" with **Done** and **Open in my Bible**. Below: one of your own verses. Done moves only your own place and offers Undo.

**Laptop, study.** Type a passage: `Rom 8`. The page gathers everything you have on it: kept verses in order, reflections by date, cross-references, links from notes and journal (yours only), plans that include it. Text column in the middle, your notes in the margin.

**Capabilities**

- **Passage pages** for any book, chapter or range. They need no record of their own.
- **Reading record.** Each reading notes passage and day. Free reading counts too: `read Mark 4`.
- **Plans** by portions, days, or books in your own order. Edit, pause, change speed, start at any point. In a circle each person has their own place, shown side by side without a ranking.
- **Verses** in your own words or typed by you, with translation, topics, and **dated reflections** instead of one growing text.
- **Memory, by choice.** "Learn this" adds a verse. Four ways to practise: first letters, missing words, type it, "where is it?". Repeats come after 1, 2, 4, 8 … up to 180 days. A verse remembered late counts for the longer pause it survived. Extra practice changes nothing in the schedule.
- **Prayers** with a person or theme, updates by date, an optional rhythm ("Fridays"), and answered ones kept with their story.
- **Your Bible app.** One address pattern in settings, with `{book}`, `{chapter}` and `{verse}`. It opens in a new tab. Trifena fetches nothing.
- **Topics** connect verses. A topic page is a list you can order.
- **Seasons** (off by default): the name of the season in the church year, calculated from the date of Easter. No readings and no texts are supplied.
- **Omnibox**: `John 3:16 …`, `Ps 23`, `1 Cor 13:4-7`, `pray for Anna`. It matches real book names and known short forms only.

**In a circle.** Plans, verses and prayers can be shared. Reflections are signed. Memory and reading place are each person's own.

**Sub-features:** `plans`, `memory`, `prayers` as today. New: `record` (on), `seasons` (off).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **The shelf** | every book as a spine, width by chapters, grouped as in the canon chosen. Read chapters fill from the bottom, one fine line each | "Luke: 14 of 24 chapters read". Opens the book. On phones a list with a `Meter` per book |
| **Reading weeks** (`Heat`) | days with reading in a year | no streak, only "31 days this spring" |
| **Memory ladder** (`Freshness`) | verses by the length of their pause: new, days, weeks, months | "Three to say today, nine resting" |
| **Plan trail** (`Meter` with stops) | portions done, today's portion, the expected last day | last day moves with your pace, without comment |
| **Cross-references** | a two-column list, passage and why. Not a graph | |
| **Answered** (`Dated`) | prayers with first day, updates and answer | |

## 4. Identity and spatial rhythm

An illuminated study desk. The only room with ornament, and only at one spot.

- **Signature.** One large initial in Fraunces with a drawn frame in `--sun` and `--water`, at the start of a passage page. Made from tokens and lines, no image.
- **Phone.** Portion, verse, then tabs Reading, Verses, Memory, Prayers.
- **Tablet and laptop.** A text column at 58ch with a margin of 16rem for reflections. Margin notes sit at the height of their verse.
- **Type.** Verses in Fraunces at the reading size with a hanging verse number. Reflections in DM Sans.
- **Practice** is a quiet full page with one verse, large.
- **Movement.** The frame draws once per day. A chapter fills on the shelf in `--draw`.
- **Copy.** "Your place is kept." Never "3 days behind".
- **Empty.** "Keep the first verse that stayed with you."

## 5. Data, rules and performance

**Verse, optional:** `reflections: { id, day, text, by }[]`, `learn: true`, `memoryBy: { [uid]: { level, next, last, reviews } }`, `soon`. An existing `memory` counts as learned by the author, only if it was practised at least once. **Plan, optional:** `paused`, `pace`, `order: string[]`. **Prayer, optional:** `updates: { id, day, text }[]`, `person?: Reference`, `every`, `answer`.

`done` and `membersDone` stay filled. In personal space `done` is the person's place. In a circle the log decides.

**Log** `modules/scripture/logs/{YYYY}`:

- `r_{uid}_{day}_{n}` → `{ by, day, from: "luk.9", to: "luk.10", plan? }`
- `p_{planId}_{uid}` → `{ by, done }`

Coverage for the shelf is calculated from the log and kept on the device.

**Canon and translation** move from `localStorage` to the module's settings, so they follow the person.

**Rules.** R-2. Reflections by contributors on someone else's verse go into comments, as today.

**Masking** splits by `Intl.Segmenter`, so Tamil, Greek and Hebrew work.

**Budget.** Done: 2 writes. Review: 1 write. Page: 1 listener and 1 log = 2 reads. Shelf over 5 years: 5 reads, then kept.

**Tests.** 60 references, among them all failing ones above and one-chapter books. 40 sentences that are not references. Two people finishing the same portion. Extra practice leaves the date. Late review. Undo. Tamil masking. A bundle test finds no Bible text.

---

# Decisions

## 1. Current code audit

**Works, keep.** The original reasoning stays as written, clashes are detected, due reviews stand at the top, principles sit beside decisions.

**Wrong**

| What | Checked |
| --- | --- |
| The widget sees 5 random records, so due reviews are missed (F-12). The page misses those past 50 | Read, Audit |
| Decisions from the palette are frozen at once and can never be completed. They store a feeling the form does not know | Audit |
| A review can be saved empty, on the first day. The date cannot be moved | Audit |
| The River uses the UTC creation date (F-16) | Read |
| Search covers titles and tags only | Audit |

**Thin.** No way to hold a question that is still open. No confidence, so nothing can be learned about one's own judgement. Options are names without arguments. One review and then silence.

## 2. Real-world features and journeys

**Phone, five seconds.** `decide: new laptop by friday`. The question is held, with a date. It appears on that day. Arguments can be added in a line while waiting for the bus.

**Laptop, a real decision.** The left page: question, what matters, options with reasons for and against, what you expect, how sure you are. **Commit** closes the page with date, feeling and state. The right page stays empty until the review. Months later both lie side by side.

**Capabilities**

- **Open questions** with "decide by". Not deciding is a possible end: "Let go", with a reason.
- **Options** with reasons for and against, cost and "can it be undone?" (easily, with effort, not). For decisions that can be undone easily, the page suggests deciding today and hides the rest.
- **What matters** (optional): up to 6 criteria with weight 1–5, options scored 1–5. The sum is shown beside your own leaning. When they differ, it asks one question: "What is missing from the list?"
- **Expectation** in one checkable sentence, with **how sure**: 50, 60, 70, 80, 90 or 95%.
- **Reviews**, once or repeated (90 days, one year). Did it happen: yes, partly, no. How do you see the decision now, apart from the result? What did you learn? A good decision can turn out badly, and the page keeps the two apart.
- **From lesson to principle** in one tap. A principle shows the decisions it was used in and how they went.
- **What was going on** when you decided: sleep, mood, travel, from your own rooms through C-6. In a circle only what belongs to the circle.
- **Handoffs**: next step to Tasks, larger ones to Goals, purchase to Money.
- **Filters**: open, waiting for review, by area, by confidence, search in everything.
- **Corrections.** Until the end of the day after committing, the reasoning can be edited. After that, additions are dated notes.

**In a circle.** Each member can state a leaning with a reason before the group decides. Leanings are visible to the circle, and the page says so before the first one is given. The person who commits writes down what was agreed.

**Sub-features:** `reviews`, `principles` as today. New: `confidence` (on), `criteria` (off).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **How sure, how often right** (`Scatter` with diagonal) | for each level of confidence: the share that happened, "partly" counted as half, size by number, a line for the likely range | needs 10 reviewed expectations, and 4 in a level to draw it. "When you said 80%, it happened 6 of 9 times." Never a score |
| **Then and now** | two facing columns: expected and happened | on phones one above the other |
| **Options** | a table with for and against, weights as small bars | plain table underneath |
| **Decision line** (`Dated`) | decisions, reviews and reveals of a year | filter by area |
| **Feeling and outcome** (`Bars`) | how decisions made calm, rushed, tired and so on were seen later | only from 5 per group, with the count shown |

## 4. Identity and spatial rhythm

An executive's journal. Two pages, dark ink, a ribbon.

- **Signature.** The facing pages, and the moment of committing: a line with date and place of the reasoning, and the page turns to paper that can no longer be edited.
- **Phone.** Open questions as cards with one line, then due reviews. A decision is read top to bottom, "now" after "then".
- **Tablet.** Facing pages in landscape.
- **Laptop.** A narrow list on the left and the open book.
- **Type.** The question in Fraunces, large. Reasons in DM Sans with hanging marks for and against (＋ and −, never colour alone).
- **Movement.** Commit turns the page once, `--reveal`, opacity and a small shift. Reduced motion: a plain change.
- **Copy.** "How do you see it now?" Never "Were you right?"
- **Empty.** "What are you weighing up?"

## 5. Data, rules and performance

**Payload, optional:** `phase: 'weighing'|'decided'|'let_go'`, `decideBy`, `decidedOn`, `cases: { id, option, for: string[], against: string[], cost?, undo?: 'easy'|'effort'|'no' }[]`, `criteria: { id, name, weight }[]`, `scores: { [criterionId]: { [caseId]: 1–5 } }`, `expect`, `sure` (50–95), `reviews: { id, day, happened: 'yes'|'partly'|'no', view, lesson, by }[]`, `reviewEvery`, `principles: Reference[]`, `notes: { id, day, text }[]`, `soon`. `options`, `chosen`, `status`, `outcome` and `lessons` stay filled from these for old clients.

**Migration.** An existing decision without `chosen` becomes a question being weighed. That frees everything that came from the palette. The feeling "Calm" is read as "Calm & Clear".

**Frozen** is a rule of the page, not of the server: after the day following `decidedOn` the form does not offer those fields, and any change through import is shown as "changed later".

**Log** `modules/decisions/logs/{YYYY}`, circles only: `{decisionId}_{uid}` → `{ by, caseId, why }` for leanings.

**Rules.** R-2. A person's own decisions stay outside every grant.

**Budget.** Commit: 1 write. Leaning: 1. Page: 1 listener. Calibration: from the mirror, 0 reads.

**Tests.** A palette question can be completed. Review refused when empty and before the date unless opened early on purpose. Calibration with 9, 10 and 40 reviews, checked against hand calculation. Facts in a circle contain nothing personal. Leaning by a viewer refused. Editing after the grace day.
