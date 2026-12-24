# UI and UX audit

This audit covers every MotionLeague route and records what was kept, refined or redesigned. The yellow grid, thick ink outlines, hard shadows, purple panels and comic lettering are unchanged as the product's identity.

| Desktop | Mobile |
|---|---|
| ![Setup before](media/ui-refinement/before-desktop-setup.jpg) | ![Mobile before](media/ui-refinement/before-mobile.jpg) |
| ![Setup after](media/ui-refinement/after-desktop-setup.jpg) | ![Mobile after](media/ui-refinement/after-mobile.jpg) |

Game screens: [before](media/ui-refinement/before-desktop-games.jpg), [after](media/ui-refinement/after-desktop-games.jpg). Other sizes: [360 px](media/ui-refinement/after-360.jpg), [1440 px](media/ui-refinement/after-1440.jpg), [landscape phone](media/ui-refinement/after-landscape-844.jpg). The camera figure in these images is a generated test pattern, and leaderboard names are test data.

## Decisions

| Area | Decision | Problem found | Change |
|---|---|---|---|
| Home hero, two paths, logo, desktop header, page heroes, cover art, 3D art | KEEP | None worth the risk | Spacing only |
| Mobile header | REFINE | Text links crowded the logo | Icon buttons with accessible names |
| Catalogue cards | REFINE | Repeated copy, uneven actions, an orphan card on tablets | One line of copy, duration chip, one Play button, three columns on tablets |
| Game introductions | REFINE | Setup details competed with Play | Shorter copy with Play first |
| Hall of Fame | REFINE | Filters and rows looked alike | Podium, separate filters, clear empty state |
| Fitness and Rapid Dodge HUD and results | REFINE | Status and score competed for attention | Score and time at the edges, status in the centre, shared result ticket |
| Camera errors | REFINE | Recovery was hard to find | Plain cause and one recovery action |
| Camera setup and calibration | REDESIGN | Status was spread across several places | One status panel, preview guide, progress and a way out |
| Settings | REDESIGN | Unstyled controls and developer options in view | Audio and camera cards, switches, developer options folded away |
| Push-up play screen | REDESIGN | Looked like a different product | Uses the shared fitness screen |
| PhysTris screen | REDESIGN | Setup differed from other games, and controls fell off short screens | Shared setup, board sized to the window. Redesigned again in December 2026, see [PhysTris](PHYSTRIS.md#december-2026-redesign) |
| Obstacle Run HUD, pause, tracking loss, results, gear and practice | REDESIGN | Wide score bar covered the course, and results mixed several offers | Full-screen stage, compact HUD, one result with one main action |
| Keys, revives, mystery boxes, Lucky Spin, daily rewards, upgrade shop | RETIRED | Random and paid-style mechanics distracted from play | Removed from the interface, game host and scoring |

## Retired features and saved data

Characters, environments, hoverboards, coins, achievements and controls remain. Values saved by the retired features stay in the browser, unread. A browser check seeded old keys, boxes, coins and best scores, finished a run and confirmed that all of them were unchanged. It also confirmed that obsolete host messages do nothing and that a crash leads straight to results, so no run can gain a revival advantage.

## Motion, access and layout

- Score, countdown, record and button feedback uses short CSS animations. The reduced-motion setting turns them off.
- Controls are at least 44 px tall, and keyboard focus has a visible outline.
- Main text pairs measure 6.2:1 or higher. White on hot pink measures 4.0:1 and is limited to large bold text.
- Site pages were reviewed in captures at 360, 390, 430, 768, 1280, 1440 and 2560 px wide, though not every game state was captured at every size. Game screens were captured at 390×844, 844×390 and 1280×800.
- Camera permission, on-device processing and detection thresholds are unchanged. No package was added.

## Not verified

No screen reader, real phone, Safari, Firefox or real camera session was used.
