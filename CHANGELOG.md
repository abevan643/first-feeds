# Changelog

## 0.10.0 (6 December 2026)

- Twins. When setting up, staff or parents choose one baby or twins. Each twin has their own details, feeding guide, entries and breastfeed timer. Buttons at the top of Home and Review switch between twins, and the twin being logged for is shown in the top bar, on every form and on the review screen.
- Changing from twins back to one baby asks before removing the other twin's record.
- "Same as last time" button on the top-up or bottle feed screen. It fills in the milk, amount and method from the last one logged, only when tapped. It never uses the feeding guide.
- 24-hour timeline on the review screen: breastfeeds as bars (length shows minutes), top-ups as dots, and wees, poos and vomits on a second line, with night (20:00 to 08:00) shaded. It shows what was logged and does not comment on gaps.
- Seven new automated tests.

## 0.9.0 (6 December 2026)

- Home screen restyled to match the welcome page: coloured header on the feeding guide, clock beside the time since the last feed, rounder logging buttons with the icon in a circle, coloured dots in the list of entries, rounded buttons and a highlighted tab in the bottom bar. Wording and layout order unchanged.

## 0.8.0 (6 December 2026)

- Welcome page redesigned: coloured header with a feeding bottle picture, rounded language buttons, simple icons beside the information about keeping the record on the phone and coming back to it, and a softer note box. Wording unchanged.

## 0.7.0 (3 December 2026)

- Wee and Vomit buttons darkened in light mode so white text meets WCAG AA contrast (4.5:1).
- Text size setting (standard, large, extra large) in Settings. All text now scales from it.
- Pop-up boxes are accessible: focus moves into the box and stays there, Escape closes it, focus returns to the button that opened it, and the page behind is hidden from screen readers.
- Visible focus outline for keyboard and switch users.
- Automated test suite added (tests/), run on every push by GitHub Actions.

## 0.6.1 (3 December 2026)

- Welcome page no longer asks parents to add the app to the home screen. It now tells them to reopen the page or rescan the QR code to get back to their record.

## 0.6.0 (3 December 2026)

- Vomit button (small posset or large vomit), shown in the log and review.
- Poo colour: black or dark green, green or brown, yellow, or not sure. Last poo colour shown in the review.
- "Logged by" (mum, partner or staff) on every entry, remembering the last choice.
- Time since the last feed on the home screen, shown as a plain fact.
- Undo button on the "Saved" message for new entries.
- Protecting the record: asks the browser to keep the app's data, warns if the phone cannot save (private tab) or if the app was opened inside another app such as WhatsApp or Facebook, and asks parents to open it from the home screen.

## 0.5.0 (3 December 2026)

- Help page ("When to call your midwife") removed.
- Yellow drop icon for wees and poo emoji for poos.
- Removed "Your midwife can help with this" and the footnote on the review screen.

## 0.4.0 (3 December 2026)

- Review screen redesigned in large print for staff to read at the bedside: large numbers for breastfeeds, milk given, NG feeds, wees, poos and times of the last wee, poo and NG feed.
- Parent-facing text shortened throughout, including the welcome page.

## 0.3.0 (3 December 2026)

- Feeding guide now records the milk (EBM first then formula, formula, or EBM) and how it is given (cup, syringe, bottle, finger feeding or NG tube).
- Next weigh date (date only) on the guide, suggested as the next of day 3, 5 or 7 with the day of birth as day 0. Staff can change it.
- Parents record how each top-up or bottle feed was given, defaulting to the method in the guide.
- Review shows NG feeds in the last 24 hours, ml given by NG and the time of the last NG feed.

## 0.2.0 (3 December 2026)

- Welcome page with information and disclaimer, shown on first use and from Settings.
- Baby details: birth weight, date and time of birth, feeding method. Not used in calculations.
- Staff feeding plan replaced by a simple feeding guide shown at the top of the home screen.
- Wee logging by size (small, medium, large) and poo logging, replacing wet and dirty nappies.
- Breastfeed screen can record a top-up given after the feed.
- Event log moved to the home screen; new 24-hour review screen.

## 0.1.0 (3 December 2026)

First prototype for desk testing with made-up data.

- Plan entry behind a ward code.
- Logging of breastfeeds (with timer), top-ups, expressed milk and nappies, with back-dating, editing and deleting.
- Log screen with the plan, last 24 hours of entries and totals of what was logged.
- English and draft Cymraeg.
- Automatic dark screen at night, offline use, clear all data.
- "When to call your midwife" content is a placeholder.
