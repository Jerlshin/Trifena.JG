# 04 Shared life and world: People, Travel, Upkeep, Hearth

Four rooms that are rarely only about oneself. Shared contracts (C-n), fixes (F-n) and rules (R-n) are defined in [00](00-master-cohesion-and-architecture.md). In the audits, *checked* means **Run**, **Read** or **Audit** as explained there.

**How the four fit together.** A trip can have people, an expense, a countdown and a note. A dinner can have guests. An appliance has repairs and their cost. All of it runs through facts (C-6), handoffs (C-7) and the shared days (C-8).

**What all four have in common today**

- The dashboard widget shows arbitrary records (F-12).
- Lists of things (packing, gifts, ingredients) are replaced whole, so simultaneous changes are lost. C-11 fixes that once.
- No history: only the last contact or the last service is known. C-9 fixes that once.
- Someone with "contribute" cannot tick what another person wrote. R-3 allows it for groceries, chores and assigned tasks.
- None of the four offers a goal measure or a line in the weekly digest, and none collects `[[links]]`.

---

# People

## 1. Current code audit

**Works, keep.** "Due a hello" ordered by days left, yearly dates with leap days, the folio with list and page side by side, a tone that never blames.

**Wrong**

| What | Checked |
| --- | --- |
| A new person counts as contacted today (F-14) | Audit |
| `called Mom` creates a person. `gift for Maya: vinyl` creates "Maya: vinyl" | Audit |
| The widget ranks 6 arbitrary people | Read |
| "Caught up today" cannot be undone or dated back | Audit |
| Birthdays appear neither in The River nor in the widget | Audit |
| In a circle, a person can read the gift ideas meant for them | Audit |
| "in 1 days" | Audit |

**Thin.** A birthday needs a year. No contact log, no phone or mail, no other dates, no price or state for gifts, no snooze, no import.

## 2. Real-world features and journeys

**Phone, five seconds.** After a call: open People, tap the check beside Mum. Done, with Undo. Hold it to say how (call, met, message, letter) and what about. `called Mum about the garden` in the palette does the same.

**Laptop, Sunday letter hour.** "Due a hello" on the left, the person's page on the right: last talks, things to ask, coming dates, gifts. `j` for the next person. Ten people in fifteen minutes.

**Capabilities**

- **Contact log** with day, kind and a line. Backdating and corrections.
- **Things to ask** ("How was the exam?"), shown at the next contact and ticked off there.
- **Dates:** birthday with or without year, name day, anniversary, and days of remembrance, which are worded differently and never called "coming up".
- **Reach:** phone, mail, messenger link, address. Tap to call. Afterwards one quiet question: "Note this call?"
- **Rhythm** from weekly to yearly, or none. "Not now" for one, two or four weeks. "None" means the person never appears as due.
- **Groups** through tags, with one filter each.
- **Gifts:** idea, bought, given, with price, link, occasion and year. "What did I give last year?" The list warns: "People in this circle can read this. Keep it in Mine?" and defaults to Mine.
- **Links** to notes, trips and events that mention the person, through backlinks.
- **Import** from a `.vcf` file. You choose who comes in. Nothing else is stored.
- **Export** of dates as a calendar with alarms (C-12).

**In a circle.** Shared family and friends. The log shows who called: "Sam spoke to Grandma on Tuesday". So the hello counts for everyone, if the person is marked "one of us is enough", otherwise per member.

**Sub-features:** `warmth`, `gifts` as today. New: `asks` (on), `reach` (on), `remembrance` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **A year of contact** | one row per person, 52 small marks. A filled mark for a week with contact, height by kind, with the wished rhythm as fine ticks below | "Spoke 9 times this year, about every 5 weeks." Arrow keys by week |
| **Warmth** (`Freshness`) | time since the last contact against the rhythm, going on past it in a lighter tone, never red | "Three weeks past your usual rhythm" |
| **Year of dates** (`Dated`, ring on the 2×2 widget) | birthdays and dates on the year | list by month |
| **Circle of attention** | three rings: weekly, monthly, yearly rhythm. Names on the rings, those due nearer the centre | an overview on laptop only. The list is the default |

## 4. Identity and spatial rhythm

An address book with letters in it.

- **Signature.** The name, large, in Fraunces, and the row of small marks beneath like postage.
- **Phone.** Due first (at most five), then everyone by letter with a letter bar. Search on top.
- **Tablet and laptop.** The folio stays: names left, letter page right.
- **Portrait** is an initial in the tint of the group. No photos.
- **Colour.** Warm tint for recent contact, paper for longer ago. Always with words.
- **Movement.** A new mark is stamped once, `--tap`.
- **Copy.** "Sam would enjoy a hello." Never "neglected" and no score for people.
- **Empty.** "Who would you like to stay close to?" Three name fields.

## 5. Data, rules and performance

**Payload, optional:** `born: { m, d, y? }` (`birthday` stays filled when the year is known), `dates: { id, label, m, d, y?, quiet?: true }[]`, `reach: { id, kind, value }[]`, `asks: { id, text, done? }[]`, `gifts: { id, text, minor?, currency?, url?, occasion?, state, year? }[]`, `snooze` (day), `oneIsEnough: true`, `noRhythm: true`, `soon`. `giftIdeas: string[]` stays filled with the open ideas.

**Log** `modules/people/logs/{YYYY}`: `{personId}_{day}_{n}` → `{ by, how, line? }` (line ≤ 240). `lastConnected` on the person is still written, by whoever may edit.

A contributor who cannot edit the person can still add to the log. Pages take the later of the two dates.

**Migration.** `activity` becomes contacts without a kind when shown. An entry on the creation day is ignored if it is the only one.

**Rules.** R-2. A partner with a view of your People sees shared persons, not the log.

**Measures.** `people.contacts`, `people.reached` (different people in a period).

**Budget.** Contact: 2 writes. Page: 1 listener and 1 log. Import: 1 write per person, up to 200 a run.

**Tests.** New person is "not yet". 29 February without a year. Palette with one, two and no matching names. Private gift never in a circle. Undo. 150 people: the widget shows the right three.

---

# Travel

## 1. Current code audit

**Works, keep.** One trip is one document, so everything works offline once opened. Bookings by day with their codes. The current trip opens first.

**Wrong**

| What | Checked |
| --- | --- |
| A finished trip reads "8 days away" (F-23) | Audit |
| The phase never changes by itself, so an old trip in Planning hides the next one | Audit |
| Two people ticking the packing list lose ticks | Audit |
| The link to spending is only text. The tag cannot be edited. Two trips to Lisbon share one. Names in other scripts become `trip` | Audit |
| An end before the start is changed silently | Audit |
| Bookings cannot be edited and are removed without undo | Audit |
| "Travel Mode" does nothing without a matching saved Scene | Audit |

**Thin.** No times, addresses or check-out days. No plans besides bookings. No links, budget or documents. No own packing templates. Nothing kept from the days themselves.

## 2. Real-world features and journeys

**Phone, five seconds, on the way.** The trip opens on **Now**: the next booking in large type with its code, time, place and one button for the map. "Copy code". Below, the rest of today. Everything is there without a connection.

**Laptop, planning evening.** Days as a spine in the middle, ideas without a day on the left, map links and money on the right. Drag an idea to a day, or `d` and the date. Add bookings from a pasted confirmation text.

**Capabilities**

- **Bookings** with start and end, times in local time zones, address, link, seat or room, price, note. Kinds as today plus Car and Restaurant.
- **Paste a confirmation.** The text is read on the device for dates, times and codes. You check and save. Nothing is sent.
- **Plans** per day, with or without time, and ideas without a day. Order by hand.
- **Several places:** stops with their own dates and time zones.
- **Packing** in groups with number, person and "bought there". Own lists saved as templates. "Same as last time" from any earlier trip.
- **Papers:** passport, visa, insurance with expiry day and where they are kept. The page asks not to write down document numbers.
- **Money:** a budget, planned costs from bookings, and what was really spent, from Money through the tag. "Add expense" opens Money with the tag filled in.
- **Phase by date.** Planning, then on the way, then memory. A manual choice wins.
- **During the trip:** offers a break for habits and the travel Scene, once, both optional. If there is no such Scene, it offers to make one.
- **Diary of the days:** one line a day, by each person. Later it becomes the trip's page in Life Book.
- **Afterwards:** "What would you pack differently?" The answer goes to the template.
- **Omnibox:** `trip Lisbon 12-18 May`, `pack sunscreen`.

**In a circle.** Packing by person, with "Mine" as the first view. Lines in the diary are signed. Splitting costs belongs to the circle's Money.

**Sub-features:** `packing`, `bookings` as today. New: `plans` (on), `papers` (on), `budget` (on), `diary` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Journey line** (`Spans`) | days across, stops as bars, bookings as tickets on it, today as a mark. Distances are time, not map | "Porto, day 3 of 4." Arrow keys by booking |
| **Tickets** | kind, from and to, date, time, code. A stub separated by a dashed line, which turns lighter once used | the code is selectable text |
| **Countdown** (`Stat`, horizon) | days to go up to the start, then "day 3 of 8", then "in May 2026" | |
| **Packing** (`Meter` per group) | packed of all | "Papers done. 6 things left" |
| **Money** (`Meter` with a mark) | spent and still planned against the budget, by category below | only where the viewer may see that ledger |
| **Years of travel** (`Dated`) | trips as spans by year, nights away | |

No map tiles: they would need an outside service for every view.

## 4. Identity and spatial rhythm

A dossier with tickets in it.

- **Signature.** The ticket with its stub, and the spine of days.
- **Phone.** During the trip: Now, Today, Packing, All. Before: Days, Bookings, Packing, Money. The most needed tab comes first by itself.
- **Tablet.** Spine and detail.
- **Laptop.** Three columns while planning, two while travelling.
- **Type.** Place names in Fraunces. Codes and times in DM Sans `tabular-nums` with wide spacing.
- **Paper.** Warm stock for tickets, the stub in a series tint by kind. Print motif `boat` on the cover only.
- **Movement.** A used stub slides a few pixels away and fades. Once.
- **Copy.** Practical. "Leave at 6:40" only if the person typed it.
- **Empty.** "Where next?" Place and two dates.

## 5. Data, rules and performance

**Payload, optional:** `stops: { id, place, from, to, tz? }[]`; bookings gain `id, at?, endDate?, endAt?, tz?, address?, url?, minor?, currency?, seat?, note?, used?`; `plans: { id, day?, at?, title, place?, url?, done? }[]`; packing gains `id, n?, group?, who?, there?`; `papers: { id, label, until?, where? }[]`; `budget` (minor units), `phaseSet: true`, `lines: { id, day, by, text }[]`, `after`, `soon`.

`phase` is calculated from the dates unless `phaseSet` is true. It is still written for old clients when somebody saves.

**Tag.** `lisbon-2026-05`, with a number when taken. Letters of any script are kept, as `normalizeTag` already allows. Changing it asks whether past expenses should keep the old one: entries cannot change, so the trip then follows both (`tags: string[]`).

**Dates.** End before start is refused with a sentence.

**Templates** live in the module's settings (`packs`), up to 20. In a circle they are the person's own.

**Diary** entries by contributors go through the item only if they may edit. Otherwise the page offers a comment.

**Size.** 100 bookings, 200 plans and 200 packing items are about 90 KB, well inside a document.

**Rules.** No change. Packing by helpers needs editing rights on the trip, which is the usual case for people travelling together.

**Budget.** Tick: 1 write. Page: 1 listener. On the way: 0 reads. Money: from loaded ledger months, up to the length of the trip.

**Tests.** Phase on the first, last and next day, in the time zone of the place. Two phones ticking offline. Tag clash. Flight across midnight and the date line. Offline start on **Now**. Pasted confirmations as fixtures. Spending hidden without Money access.

---

# Upkeep

Module id `home`.

## 1. Current code audit

**Works, keep.** The rhythm counts from the last time, not from the calendar. Rooms are ordered by need. One tap to finish.

**Wrong**

| What | Checked |
| --- | --- |
| New chores and assets count as work done today (F-14) | Audit |
| "Done today" cannot be undone. A slip hides a five-year chore | Audit |
| QR labels leave out the space, so labels for circle assets do not open them | Read |
| "Print label" prints the whole page | Audit |
| Everything overdue looks the same | Audit |
| Warranty "alerts" are text on the page during the last 60 days | Audit |
| `clean oven every 45 days` ignores the number. `home insurance renewal` becomes a chore | Audit |
| "Kitchen" and "kitchen" are two rooms | Audit |

**Thin.** Who did it, note, cost and duration are missing. No seasonal jobs, no turns, no snooze. Chores and assets do not know each other.

## 2. Real-world features and journeys

**Phone, five seconds.** Standing in the kitchen: open, the kitchen's next chore, **Done**. Or point the camera of the phone at the label on the boiler: its page opens with "Serviced".

**Laptop, spring weekend.** The house by rooms, what needs care first. Plan the weekend: choose six chores, add them to Tasks or Time. Afterwards, enter the plumber's invoice once, and it is known to the boiler, to the chore and to Money.

**Capabilities**

- **Rhythms:** every N days, weeks, months or years from the last time; or fixed (each October); or in months of your choice.
- **"Not yet done"** is a state of its own. A first date can be given.
- **Done** today, yesterday or on a day. With person, minutes, cost and note, all optional. Undo and correction.
- **Not now:** postpone by a few days, a week or a month, or skip this time.
- **Turns.** In a circle a chore belongs to one person, to anyone, or goes round.
- **Assets:** brand, model, serial, bought on, price, shop, warranty, manual link, consumables ("Filter F7"), place. Chores belong to them. "Repair or replace?" shows age, repairs and cost together.
- **Warranty** appears 60 days before its end in the agenda and in the widget.
- **Labels:** a sheet with several QR codes, name and room, that prints alone. The address carries the space and only opens for those with access.
- **Rooms** as a managed list with an order. Old spellings are joined on request.
- **Starter sets** for a flat, a house, a garden, a car: suggestions to pick from, in Trifena's own words.
- **Handoffs:** cost to Money, appointment to Time, a large job to Tasks.
- **Omnibox:** `descaled kettle`, `chore clean oven every 90 days`, `asset boiler`.

**In a circle.** Helpers can mark chores as done (R-3). The page shows who did what, without totals per person unless both the owner and the setting allow it: "Show how work is shared", off by default.

**Sub-features:** `chores`, `assets` as today. New: `turns` (on in circles), `costs` (on), `labels` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Freshness** (`Freshness`) | one scale for all: full after the work, empty at the due day, then going on below the line in a hatched tone up to one more rhythm | "Due 12 days ago, usually every 60." The difference between a little and very late is visible without red |
| **The house** | rooms as tiles in your order, size by number of chores, fill by freshness | each tile is a button. The list is the same thing on phones |
| **Service year** (`Month` over 12 months) | work done and due by month | helps to move jobs out of full months |
| **Life of an asset** (`Dated`) | bought, services, repairs, warranty end | with cost at each |
| **Cost by asset** (`Bars`) | price and repairs, from Money's facts and the log | only if `costs` is on |

## 4. Identity and spatial rhythm

The house manual one wishes the last owner had left.

- **Signature.** Room tiles like a floor plan, and index tabs.
- **Phone.** "Next up" with one button, then rooms.
- **Tablet and laptop.** The plan on the left, the room on the right. Assets as cards with a label edge.
- **Type.** Serials and models in DM Sans `tabular-nums`, selectable. Room names in Fraunces.
- **Colour.** Muted. Freshness goes from `--water` to paper, then hatched.
- **Movement.** Marking done fills the bar once, `--draw`.
- **Copy.** "Ready for care", never "overdue" or "neglected".
- **Empty.** "What should this home not forget?" With the starter sets.

## 5. Data, rules and performance

**Chore, optional:** `every: { n, unit }` (`cadenceDays` stays filled), `months: number[]`, `fixed: { m, d }`, `turns: string[]` (user ids), `assignee`, `snoozeUntil`, `asset: Reference`, `mins`, `lastBy`, `notYet: true`, `soon`. **Asset, optional:** `brand`, `model`, `minor`, `currency`, `shop`, `manual`, `parts: { id, name, code? }[]`, `soon`.

**Log** `modules/home/logs/{YYYY}`: `{itemId}_{day}_{n}` → `{ by, mins?, minor?, currency?, line?, kind: 'done'|'skip'|'repair' }`.

A cost in the log is a note about the work. Money stays the only ledger. If the person hands the cost over, the ledger entry carries a tag for the asset and the page counts it once.

**Migration.** Items whose only activity is on the day they were made become `notYet`. The person confirms that once for all: "These 14 were added but never marked done. Is that right?"

**Rooms** live in the module's settings for one's own space, and are taken from the items in a circle. Comparison ignores case and spaces at the ends.

**Rules.** R-2, R-3.

**Measures.** `home.done`, `home.spent`.

**Budget.** Done: 2 writes. Page: 1 listener and 1 log. Label: 1 read when opened from a camera.

**Tests.** Undo for a five-year chore. Fixed October job done in September and in November. Turns with a member who left. Label from a circle on a phone signed in as someone else: a clear page without the asset's name. Print shows labels only. Helper marks done and cannot rename.

---

# Hearth

## 1. Current code audit

**Works, keep.** The field that clears itself for the next item, one-tap ticks with a folded basket, ingredients to groceries, claims stored apart from the wish so its owner does not see them.

**Wrong**

| What | Checked |
| --- | --- |
| Quick add puts everything under Produce, and rows cannot be opened to change that | Audit |
| `buy milk, eggs, bread` becomes one item. `buy tickets tomorrow` becomes groceries | Audit |
| Secret wishes can leak in two ways, and a claim cannot be taken back (F-11) | Read |
| Two people can claim the same gift offline and both see success | Audit |
| Ingredients are added twice on a second tap | Audit |
| Meals belong to a weekday, not a date, so there is no next week | Audit |
| Clearing the basket changes past statistics | Audit |
| Helpers cannot tick what others wrote | Read |
| With more than 8 records the count "to buy" is wrong | Audit |

**Thin.** No amounts, no memory of where things stand in the shop, one list for all shops, recipes without steps, no wishes on behalf of someone else.

## 2. Real-world features and journeys

**Phone, five seconds.** `milk, 6 eggs, bread` in one line gives three rows, each on its usual shelf. In the shop: large rows by aisle, tick with the thumb, the screen stays on. What the other person ticks disappears here too.

**Laptop, Sunday planning.** The week as seven places at a table. Recipes on the left, "not cooked for a while" first. Drag or `d` and a day. Then **Fill the list**: ingredients of the week, minus what is at home, added together ("Onions 5").

**Capabilities**

- **Groceries** with amount, unit, note and shop. The aisle is remembered from last time and can be changed on the row.
- **Several lists** (weekly, market, pharmacy) as a filter on one list.
- **Usuals:** things bought regularly, with "about every 9 days" worked out from your own purchases. Offered, not added.
- **Shop mode:** aisle order per shop, large rows, screen kept awake, works offline. Whoever is home sees it live.
- **Recipes** with servings, time, ingredients, steps, link and tags. Paste a text: ingredients and steps are separated on the device. Change servings and amounts follow.
- **Cook mode:** one step at a time, large type, several timers.
- **Week plan** with real dates, up to three meals a day, leftovers, "eating out", and who is there. Next week and last week exist.
- **Fill the list** knows what it added. A second tap adds nothing. Changing the plan offers to adjust.
- **Wishes** with link, price, size and note, for yourself, for a child, or for the house.
- **Secret claims** that hold: the server checks who the wish belongs to, the reveal day is fixed by the giver, and a claim can be taken back. Claiming waits for the server and says so. Offline the button explains why it is resting.
- **Omnibox:** `buy milk, eggs, 2 bread`, `dinner fri: lasagne`. With a date and nothing known as groceries, it is offered as a task.

**In a circle.** This is the room's natural state. Everyone with "contribute" ticks and adds. The list shows no names unless one asks for something ("for Sam").

**Sub-features:** `groceries`, `meals`, `wishlists` as today. New: `usuals` (on), `cook` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **The table** (`Month`, one week) | seven places with evening meals large, others small. Today's place is laid | grid keys. On phones a list of days |
| **Aisles** | groups in the shop's order with the number left | folds when done |
| **Usuals** (`Freshness`) | days since bought against the usual interval | "Coffee, usually every 18 days, last 16 days ago" |
| **What we cooked** (`Heat`) | days cooked at home in a season | "Cooked 41 evenings this spring" |
| **Recipe rhythm** (`Dated`) | when a recipe was last made | sorts the ideas |
| **Together** | who planned and who shopped appears in the log, not as a chart | on purpose |

## 4. Identity and spatial rhythm

The kitchen table: warm, roomy, a bit of flour on it.

- **Signature.** The laid week, and the list on paper with a torn edge.
- **Phone.** Tonight, then the list, then Week and Recipes. Shop mode takes the whole screen with rows of 4rem.
- **Tablet, on the counter.** Week above, tonight's recipe below. Cook mode reads from a metre away.
- **Laptop.** Recipes, week and list side by side.
- **Type.** Dishes in Fraunces. List rows in DM Sans, one step larger than elsewhere.
- **Paper.** The warmest stock of all rooms. Print motif `sprig`.
- **Movement.** A tick crosses the row out by hand-drawn line in `--tap`, then the row folds after a moment, so a slip can be corrected.
- **Copy.** "3 things for tonight." "Nothing planned for Thursday."
- **Empty.** "What is for dinner?" and the field.

## 5. Data, rules and performance

**Grocery, optional:** `qty` (thousandths, integer), `unit`, `list`, `note`, `from: { meal, ingredient }` (so nothing is added twice), `boughtOn`, `boughtBy`. **Recipe, optional:** `servings`, `mins`, `steps: { id, text, mins? }[]`, `parts: { id, name, qty?, unit?, aisle? }[]`. `ingredients: string[]` and `dayOfWeek` stay filled. **Wish, optional:** `for` (name), `size`, `url`, `soon`.

**Remembered aisles** are found by looking at earlier rows with the same name in the mirror. Nothing is stored twice.

**Log** `modules/hearth/logs/{YYYY}`: `{day}_{slot}_{n}` → `{ by, recipe?, title, state: 'planned'|'cooked'|'out'|'left', eat?: number }`. Two people planning different evenings at the same moment never collide.

**Buying again** makes a new row and lets the old one rest, so statistics stay true. "Clear basket" moves bought rows older than 60 days to Trash. Usuals are calculated from rows still present and from Trash until it is emptied; the interval itself is stored in the settings.

**Claims.** `repo.write`, never optimistic. The wish shows "Someone is taking care of this" to everybody except its owner. One read per wish of others, kept for the visit. The reveal day is at least one day ahead and suggested as the later of the wish's date and 30 days.

**Migration.** A recipe with a weekday appears as a suggestion for that day of the current week. Existing claims stay as they are.

**Rules.** R-2, R-3, R-4.

**Budget.** Row: 1 write. Three at once: 3. Tick: 1. Plan a meal: 1. Fill the list for a week: 15 to 30. In the shop: 1 read for each tick made by someone else.

**Tests.** 20 list phrases with amounts in three languages' number formats. Fill twice. Halved servings. Two phones in one shop, one offline. All of R-4's attacks. Claim offline. Recipient, claimer and third person see three different screens. Next week's plan across New Year.
