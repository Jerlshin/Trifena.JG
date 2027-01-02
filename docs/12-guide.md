# The guide

A small lantern stands beside what can be explained. Press it and a tip opens: what this is, why it is here, how to use it well, and who can see it. Nothing opens before someone asks. There is no tour, no hover bubble and no badge.

On a screen of 768 px or more the tip is a pane of glass next to its lantern, and the page behind stays in use. In the hand it is a sheet from below.

## The switch

**Settings → Appearance → Controls → Tips**, also in the Art studio. It is saved as `tips` with the other preferences, so it follows the account. Without a value, tips are on. When it is off, `Tip` returns only what it was wrapped around. There is no hidden button and no space kept for one.

## Where things are

| File | What it does |
| --- | --- |
| `src/core/guide/Tip.tsx` | The lantern in a page. This is all a view imports |
| `src/core/guide/door.ts`, `open.ts` | Keep the pane out of the page. The workspace imports `open.ts` once, and `Tip` finds it through `door.ts` |
| `src/core/guide/Pane.tsx` | Chooses pane or sheet, and sets the words |
| `src/core/guide/words.ts` | Works out where someone stands, and who can see a room |
| `src/core/guide/topics/` | Words for sharing, the shell, the studio, The River, Rituals, the Forge, Manage modules and Settings |
| `src/plugins/<id>/guide.ts` | Words of one module, named in its manifest as `guide`. A module that is off loads none |
| `src/design-system/Lantern.tsx`, `Beside.tsx`, `guide.css` | The drawing, the pane and their styles |

`Tip` must not reach an `import()` by itself. Otherwise every page would be renamed with each release, and `npm run audit:bundle` refuses that.

## Adding a tip

1. Write the topic in the `guide.ts` of the room.

   ```ts
   rest: {
     what: 'A rest day keeps the habit without doing it.',
     why: 'Illness and travel are part of a year.',
     well: [['A pause', 'covers several days at once.']],
   },
   ```

2. Put the lantern at the end of the heading or control it belongs to.

   ```tsx
   <Tip about="habits.rest" name="resting">
     <h3>Rest</h3>
   </Tip>
   ```

   `Heading`, `Stat`, `Group`, `Choice`, `Options` and `SwitchRow` take it as `tip`.

`tests/unit/guide.test.tsx` fails when a lantern has no words, when words have no lantern, and when a line is too long.

Keep them rare. A label that is clear needs none. Widgets on Home and quick capture have none at all.

## Words that change with the space

Every part of a topic can be a function of the view: `where` (`mine`, `circle`, `shared`), `name`, `scope`, `role`, `touch`, and `on(feature)` for the parts of a module that can be turned off. A line that comes back empty is left out.

Without `seen`, the line about who can see it comes from `seenBy`. That reads the same lists the permissions are made from, so it says “always” for exactly the modules that can never be opened to anyone.

## What a tip may promise

A tip about privacy describes what `firebase/firestore.rules` enforces. What a page merely leaves out is not private. These were wrong in the first draft and are held by tests now:

- **Wishes.** The person a wish is for can read who took care of it from the day the giver chose. Before that day the server refuses.
- **Verses in a circle.** Someone’s practice stands in the log of the circle. The page shows each person only their own, but it is not private.
- **Circles.** Whoever started one can always see and edit everything in it.

When a rule changes, read the tips of that room again.

## Checks

| Where | What it covers |
| --- | --- |
| `tests/unit/guide.test.tsx` | Every tip for every kind of reader, the privacy lines against the permission lists, where the pane goes, and a page without lanterns |
| `tests/e2e/guide.spec.ts` | Pane and sheet, keyboard and focus, the three spaces, a tip over a sheet, the switch, and contrast in every art, world and light |
| `tests/e2e/phone.spec.ts` | Real touches, in Chromium and WebKit |
