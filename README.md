Dinkle

A daily pickleball strategy puzzle. One point a day: a 3D rally plays out and freezes when the ball reaches you. You pick your shot, drag to aim it, and get scored out of 100. Then it shows you where the best shot should have gone and why.

Play it: https://dinkle-theta.vercel.app

Dinkle

Why I built it

I play pickleball competitively as a junior pro, and I run my high school's pickleball club. The hardest thing to teach newer players isn't how to hit a shot. It's which shot to hit: when to drop and when to drive, where to aim, what the other team is about to do. You can drill strokes alone, but decision-making usually only gets practiced in live games, one mistake at a time.

Daily puzzle games like Wordle showed that people will come back every day for a two-minute challenge. Dinkle applies that format to shot selection, so players can practice reading the court without a court.

How it works
One point per day, three decisions. Each decision builds on the last, so you play out a real sequence (return → third shot → fourth, or a dink rally into an attack).
Pick the shot, then aim it. Shot choice and placement are scored separately. Picking the right shot is worth the most, and placement adds the rest.
Learn from the reveal. After each decision, the court shows your landing spot, the ideal spot for the shot you chose, and the ideal spot for the best shot, with a short explanation of why.
Two modes. Standard (forgiving) and Pro (strict placement). Only your first try counts, and you can replay your first attempt any time.
50 puzzles across third shots, fourth shots, dinking, speed-ups and hand battles, put-aways, lobs, Ernes and ATPs, transition, and doubles positioning. Each one is based on common patterns and tactics, and I reviewed every answer.
What changed after real players tried it

I launched to the r/Pickleball community and got detailed feedback within hours. The biggest changes it led to:

What players said	What I changed
"I picked the right shot and still got scored down."	Rebuilt scoring so the right shot type has a floor of 75, with placement on top. Added the ideal-spot marker and a "you were ~3 ft wide" label so the score explains itself.
"My phone wasn't accurate enough to aim."	Larger targets on touch screens, an aim point that sits above your finger, and a confirm button so nothing submits by accident.
"Attack vs. drive mixes up the goal and the shot."	Every option now shows its intent (reset, attack, neutralize...), and the explanation states the right idea first, then the best shot.
"Too many 100s."	Split into Standard and Pro modes. A perfect 100 now requires the right shot in the inner part of the ideal zone.
A wrong shot aimed perfectly still scored badly.	Placement is now graded against the ideal spot for the shot you chose, so a well-placed dink still earns placement points even when the right answer was a speed-up.
Getting it to players
Instagram: a pipeline that renders each puzzle as a vertical reel. It records the 3D scene frame by frame with headless Chrome, encodes it with ffmpeg, and adds a voiceover timed to the rally, the freeze, the answer and the explanation.
Directories: listed on Dle Hunt and Indie Hackers, with other daily-game directories in review.
Community: feedback threads on Reddit, local pickleball groups, and my own club.

Results so far: [players, daily plays, returning players — add your numbers from Supabase and Vercel Analytics]

Built with
Frontend: plain HTML, CSS and JavaScript with no framework or build step. three.js (r128) for the 3D court, ball flight and raycast aiming.
Backend: Supabase for optional sign-in (Google or email link), saving first-try results and replays, and per-puzzle stats like "you beat 72% of players today".
Hosting and analytics: Vercel with Vercel Web Analytics. A service worker makes it installable to a home screen and playable offline.
Testing: a scoring check script (scripts/check-scoring.js) that runs every decision in all 50 puzzles through both scoring modes and fails if any best answer scores too low, or any wrong answer too high.
What's next
More puzzles, including ones built from real points sent in by players and coaches
A custom domain
Practice links from each puzzle to drills for that shot
Repository
Path	What it is
index.html	The app: UI, 3D court, daily logic
puzzles.js	All 50 puzzles: positions, shot options, ideal targets, explanations
scoring.js	The scoring model for both modes, with tuning constants at the top
scripts/check-scoring.js	Automated checks on every puzzle's scoring
supabase/	Database schema and migrations
reels/	Rendered Instagram reels and their captions
docs/TECHNICAL.md	Setup, configuration and deployment notes

To run it locally: python3 -m http.server 8000, then open http://localhost:8000.

Made by Maanit · playdinkle@gmail.com
