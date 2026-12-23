# Casual Hall of Fame

The public board reads persistent Supabase results. Joining requires a display
name and a browser-local Supabase identity. Guests can continue to play locally.
Joining opts in eligible future rounds from that identity. The server does not
authenticate a player’s movement. Casual results are separate from verified
competition, which remains disabled.

| Game | Board divisions |
| --- | --- |
| Obstacle Run | Three.js motion, low-impact motion, keyboard and touch. New runs use version 2 boards, one per input, once `202612230001_runner_v2.sql` is applied. Version 1 standard, upgraded, revived and upgraded-revived boards stay separate and receive no new runs from this build. The timed lightweight course has its own board. |
| Rapid Dodge | Thirty-second motion challenge, 100 points for each accepted dodge. Retired from the arcade in favor of Beat Strike, whose scores are local only. Past scores remain. |
| PhysTris | Classic, Chill, Workout, Sprint, Survival and Daily, each split by motion, keyboard or touch. Sprint finishes must clear the challenge. Mixed inputs and practice stay local. |
| Squat Challenge | Standard 45-second count. |
| Jumping Jacks | Standard 30-second full-body jump count (v2). Legacy motion scores remain in their separate v1 category. |
| Push-up Battle | Standard 45-second front-view count. Untimed practice stays local. |

All time, weekly and daily queries rank each player’s best in the period.
Daily periods start at midnight UTC. Weeks start Monday at midnight UTC.
Equal scores share rank. Pages contain up to 20 rows. Open boards refresh
periodically and on focus. Individual round history is owner-only.

The migration extends the existing session and result tables. Casual rule
rows cannot enable the competitive protocol. Owner-checked RPCs require
opt-in, validate category, score bounds and timing, rate-limit starts, and
make repeats idempotent by server session. Public queries expose display
names, pseudonymous public IDs and scores. Direct client writes to scores and
match statistics remain disallowed.

Private match statistics record new server-settled finishes and remain visible
only to their players. Standard Duel, Tactical Duel, Live Rival and restricted
PhysTris Duel are separate. Cancelled matches and incomplete PhysTris exchanges
are excluded. Match statistics do not enable a competitive leaderboard.

Run `node scripts/test-casual.mjs` with the local test Supabase configuration.
Fixtures write only to local Supabase by default. Hosted fixture mode is pinned
to the isolated validation project.
