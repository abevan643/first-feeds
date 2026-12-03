# Feeding log (prototype)

A record-keeping tool for parents to log feeds against a plan set by their clinical team. It does not calculate or recommend feed volumes.

For babies on the postnatal ward who are on a feeding plan after weight loss. Used on the mother's own phone during the inpatient stay only. English by default, with Cymraeg throughout.

Prototype for testing with made-up data. Not for use with families until clinical safety (DCB0129, DCB0160), DPIA and local sign-off are complete.

## What it does

- Welcome page on first use: what the app is, and that it is only a record and gives no medical advice.
- Baby details: birth weight, date and time of birth, and how the baby is feeding (breastfeeding, breastfeeding with top-ups, or bottle feeding). Shown to staff in the review. Not used in any calculation.
- Feeding guide at the top of the home screen, set by staff behind a ward code: volume, frequency, milk, how it is given (including NG tube) and next weigh date (for example "about 30 ml every 3 hours", or "top-up of about 20 ml after breastfeeds"). The app only displays it.
- Logging: breastfeed (timer or minutes, side, and whether a top-up was given), bottle feed or top-up (formula or EBM, ml), expressed milk, wee (small, medium or large) and poo. Entries can be back-dated, changed or deleted.
- A log of every event on the home screen.
- Review of the last 24 hours, including NG feeds and the time of the last NG feed: breastfeeds and time on the breast, ml of formula and EBM, wees by size, poos, time of last wee and poo, baby details and the guide. Warns if logging started less than 24 hours ago.
- Dark screen at night (20:00 to 08:00) by default. Works offline once opened.

## What it does not do

It never works out feed requirements or ml/kg/day, never compares what was logged with the guide, and gives no alerts. The amount on the bottle screen is never pre-filled from the guide, so parents record what the baby actually took. Keep it this way: adding calculations would very likely make the app a medical device.

## Data

Everything is stored in the phone's browser storage (localStorage). Nothing is sent to a server, and there is no analytics or tracking. Data are lost if the browser data are cleared or a private tab is used.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `css/style.css` | Layout and colours, light and dark |
| `js/app.js` | How the app works |
| `config.js` | Ward settings: ward code, default language, version |
| `lang/en.json`, `lang/cy.json` | All the wording. Translators only need these two files |
| `sw.js` | Lets the app work offline. Change `CACHE_NAME` with each release |
| `manifest.webmanifest`, `icons/` | Lets parents add it to their home screen |

## Changing the wording

Edit `lang/en.json` and `lang/cy.json`. Keep the keys (the text before the colon) the same and change only the text after it. Words in curly brackets, such as `{time}`, are filled in by the app and must stay.

The Welsh is a draft and must be checked by a translator before use with families.

## Tests

`tests/test_app.py` checks what the app must do and must never do, including that it never calculates ml/kg or gives alerts, that English and Welsh have the same text, button contrast, and offline use. They run automatically on GitHub (the Actions tab) every time a change is pushed. To run them on a computer:

    pip install pytest playwright
    playwright install chromium
    pytest tests

Keep a copy of the results with each release for the clinical safety file.

## Releasing a new version

1. Make the change.
2. Update `version` in `config.js` and `CACHE_NAME` in `sw.js`.
3. Add a line to `CHANGELOG.md`.
4. Check the tests pass.
5. Commit with a short message saying what changed.
