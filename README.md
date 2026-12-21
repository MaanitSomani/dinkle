# Dinkle

A daily pickleball strategy puzzle. Each day is one point with three decisions: watch the rally, pick a shot, drag to aim it, then see the correct play and what every option could have scored.

Static site with no build step. Everything (including three.js) is self-hosted, so it runs from any static host and works offline once loaded.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The app: UI, 3D court, daily logic |
| `scoring.js` | The scoring model and shot data, with every tuning constant at the top. Shared by the page and the check script. |
| `scripts/check-scoring.js` | Run `node scripts/check-scoring.js` after editing puzzles: checks every decision against both scoring modes and prints a table plus per-mode averages. |
| `puzzles.js` | All puzzle data (edit this to add or change puzzles) |
| `vendor/three.min.js` | three.js r128, self-hosted |
| `sw.js` | Service worker: caches the app for offline play |
| `manifest.json`, `icons/`, `favicon.ico` | Install-to-home-screen (PWA) assets |
| `og-image.png` | 1200x630 link preview image |
| `404.html`, `robots.txt` | Host niceties |

## Configure before you deploy

At the top of the `<script>` in `index.html`:

| Constant | Default | What it does |
| --- | --- | --- |
| `SITE_URL` | `https://dinkle-theta.vercel.app` | Added to the share text. Set to your real domain. |
| `ANALYTICS_URL` | `''` (off) | If set, events are POSTed here as JSON: `{ev, props, t, path}`. Events: `open`, `start`, `decision_scored`, `finish`, `share`, `notify_signup`, `webgl_error`. Works with any endpoint that accepts JSON (a serverless function, a Google Apps Script web app, PostHog/Plausible proxy, etc.). |
| `FORM_URL` | `''` (off) | If set, the "Notify me" email form POSTs `{email, source}` here. Otherwise the email is only kept in the player's browser. |
| `DEFAULT_AUTHOR` | `'Maanit'` | Credit shown when a puzzle has no `by` field. |
| `LAUNCH` | `Date.UTC(2026,10,24)` | The date of Daily #1 (month is 0-based: 10 = November). |
| `FEEDBACK_EMAIL` | `"playdinkle@gmail.com"` | Address for the feedback links when `FORM_URL` is empty. Without a valid address (and with no `FORM_URL`), the feedback links are hidden. |

**Supabase:** a new project runs `supabase/schema.sql`. A project created before scoring v2 runs `supabase/migrate-v2.sql` and then `supabase/migrate-v3.sql` and `supabase/migrate-v4.sql` (scoring modes: adds `mode`, scoring version 3, per-mode `puzzle_stats`) once instead. migrate-v2: it deletes plays created before that day, adds `scoring_version` (default 2), and keys plays on `(anon_id, play_date)`.
| `PRACTICE_LINKS_ENABLED` | `false` | Shows "Practice this shot →" on the reveal, linking to `PRACTICE_URLS[category]`. |

Also update the `og:image` and `og:url` meta tags in `<head>` to your real domain (link previews need absolute URLs).

When you deploy a change, bump `VERSION` in `sw.js` (e.g. `pp-v2`) so returning players get the new files.

## Deploy

**GitHub Pages**
1. Create a repo and push this folder's contents to the root of the `main` branch.
2. Repo Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. Your site is live at `https://<user>.github.io/<repo>/`. For a custom domain, add it under Settings > Pages and point a CNAME record at `<user>.github.io`.

**Vercel**
1. `npm i -g vercel`, then run `vercel` in this folder (framework preset: Other, no build command, output directory `.`).
2. Or import the GitHub repo at vercel.com/new with the same settings.
3. Add your domain under Project > Settings > Domains.

**Netlify**: drag this folder onto app.netlify.com/drop.

To test locally: `python3 -m http.server 8000` and open http://localhost:8000.

## Daily logic

- Daily puzzle = days since `LAUNCH`, cycling through the puzzle list. Daily number = days since launch + 1.
- Daily order: `PP_DAILY_ORDER` at the bottom of `puzzles.js` lists the puzzle number for each day (day 1 = launch), mixed so categories alternate; the cycle repeats after day 50. `scripts/check-scoring.js` checks it.
- Archive: puzzles after today's are locked ("Coming soon"). Open `index.html?all=1` (or `#all`) to unlock everything for testing.
- Only a player's first finish of a puzzle counts; replays are practice.
- Streak = consecutive days with a first finish of that day's daily puzzle. Best streak is kept.
- All player data is in `localStorage` (keys `pp:v3`, `pp:daily`, `pp:best`, `pp:tut`, `pp:email`). Nothing leaves the device unless you set `ANALYTICS_URL` / `FORM_URL`.

## Adding or editing puzzles

Everything lives in `puzzles.js`, as an array of puzzles. Order = release order. Each shot option also needs an intent tag (reset, neutralize, attack, move them, defend) in the `INTENTS` table at the bottom of the file. After any edit, run `node scripts/check-scoring.js`.

**Scoring** (see `scoring.js`, `scoreDecision(decision, shot, aim, mode)`). Players pick a mode before decision 1 of each puzzle; it locks for that puzzle, and only the first finished try is saved (with its mode). Replays are practice and are never saved.
- **Both modes:** placement is measured against the chosen shot's own ideal spot (the `IDEALS` table in `puzzles.js`; a trailing `1` marks a generated spot nobody has reviewed). A wrong shot never totals more than 60. Rules and constants are at the top of `scoring.js`.
- **Standard:** shot score (75 / 50–60 / 10–25) plus up to 25 for placement. 100 only for the best shot in the inner 35% of its ring, otherwise 95 at most.
- **Pro:** the original curve against the chosen shot's ideal. The right shot keeps at least 60. Out and net score 0.
- `node scripts/check-scoring.js --ideals` prints the ideal-spot review table.

The `r` scores in each decision decide which shots count as acceptable.

Court coordinates are in feet: `x` runs across the court (-10 to 10), `z` runs along it (-22 to 22), and the net is at `z = 0`. The player ("you") is always on the near side (`z > 0`). Kitchen lines are at `z = ±7`; players at the kitchen stand at `z = ±7.8`. Opponents: `o1` starts on screen-left, `o2` on screen-right. Near-side right hand is `+x`; far-side right hand is `-x`.

```js
{
  t: 'Crosscourt, then the line',   // title
  cat: 'Dinking',                    // archive category
  ctx: 'Dink rally at the kitchen.', // one-line setup
  by: 'Maanit',                      // optional author credit
  hd: { o1: 'L' },                   // optional: who is left-handed
  d: [ decision1, decision2, decision3 ]  // exactly 3
}
```

A decision:

```js
{
  x: 'Their dink sits up above the net.', // what just happened
  h: [-0.8, 1.1, -6.8],   // opponent contact [x, height, z]
  b: [5.6, 4.2],          // optional bounce on your side [x, z]; omit if you volley it
  c: [5.8, 3.5, 7.2],     // your contact point [x, height, z] (where the clip freezes)
  p: { you: [6.2, 7.8] }, // optional end positions [x, z] for you / pa / o1 / o2
  v: 1,                   // optional: opponent volleyed your previous shot (no bounce on their side)
  hc: 3.5, sp: 22,        // optional: incoming net clearance (ft) and speed (ft/s)
  s: ['speedup', 'roll', 'dink', 'lob'],  // shot options (2-4)
  r: {                    // scoring per shot
    speedup: {
      k: 18, t: 40, d: 34,   // optional zone scores: kitchen / transition / deep (number, or [score, verdict, why])
      T: [ [4.3, -12, 4, 96, 'Down the line at the right hip', 'Why it is right...'] ] // targets [x, z, radius, score, verdict, why]
    },
    letgo: { s: 98, v: 'Let it go', w: 'Why...' } // for "let it go" options
  },
  best: ['speedup', 4.3, -12], // must match a target exactly; ['letgo'] for let-it-go answers
  cues: ['What to notice 1', 'What to notice 2']
}
```

Rules that keep puzzles fair:
- The `best` target must be the highest score available among the options.
- Decision 2 and 3 clips start from decision 1's *best* shot, so set the next decision's `h` near where that best shot lands.
- Shot keys: `ret, drop, hybrid` (off-speed drive)`, drive, lob, dink, reset, roll, speedup, attack, punch, smash, erne, atp, letgo`.
- Decision 1 of a third- or fourth-shot puzzle can use a full rally `clip` + `pl` instead of `h/b/c` (see the first 20 puzzles).
- Erne-style decisions can give per-shot contact points with `cs: { erne: [x, y, z], dink: [x, y, z] }`.

Unspecified zone scores fall back to sensible defaults per shot type (see `DEF` in `index.html`).
