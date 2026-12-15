[2026-12-15] - Make chess moves easier to follow

- Doubled the shared chessboard's piece-transition duration from 300 ms to 600 ms, making piece movement more visible in regular games and the onboarding tutorial.

[2026-12-15] - Use the regular-match board in the onboarding tutorial

- Replaced the tutorial's hand-built Unicode board and separate beige/olive colors with the shared ChessBoard, default green square palette, and SVG pieces used in regular matches.
- Kept legal-move highlighting and the tutorial's localized screen-reader labels, click controls, and keyboard activation.
- Enabled the shared board's standard piece-transition animation for moves in the guided tutorial.

[2026-12-15] - A guided, personalized first-run onboarding

- Replaced the five-card product tour with a three-step path: choose a first destination and experience level, make a legal move on an interactive chessboard, then launch directly into bots, online play, or puzzles.
- Bot starts use a suggested opponent matched to the selected level; choices are saved only in local storage and can be changed later.
- Added keyboard-accessible choices, a move-gated tutorial step, reduced-motion support, a replay description in Settings, and localized copy in all six supported languages.

[2026-12-15] - Improve accessibility in the interactive onboarding tutorial

- Screen-reader names on tutorial squares identify the piece or empty square and announce selected or legal-destination state, with labels translated into all six supported languages.
- The onboarding focus trap now skips disabled controls, avoiding unavailable actions as keyboard focus boundaries.

[2026-12-15] - Honor the selected bot in a quick-start link

- Quick-start now resolves and applies the requested opponent when the game starts, even if Play was already mounted; premium or unknown bot IDs still fall back to Nelson.

[2026-12-15] - Keep the intended destination through email verification

- The saved route is now read without being removed while the OTP page is open, then consumed after the signed-in verification transition completes, so reloading the code page no longer loses the original destination.

[2026-12-15] - Improve onboarding button contrast

- The enabled primary action now uses darker normal and hover colors, keeping its light text above the 4.5:1 WCAG AA contrast threshold.

[2026-12-13] - Advanced Stats: openings, tactics, strategy and endgames

- A new **Advanced Stats** page (sidebar and the mobile More menu) grades four parts of your game the way chess.com's Advanced Stats does: Openings, Tactics, Strategy and Endgames.
- Each card shows a grade from the move classifications (**Best**, **Excellent**, **Good**, **Inaccuracy**, **Mistake**, **Blunder**), your accuracy in that phase, the number of moves analyzed, and the percentage of each move type.
- Chess.com does not publish its phase boundaries or peer ratings, and its public API does not return these stats, so the page measures your own saved games here with Stockfish. Openings are the first 10 moves (longer while the opening book still covers the play, up to 15), the endgame starts when both sides have 13 points or less of non-pawn material left, and middlegame moves split into Tactics (a capture or check) and Strategy (everything else).
- Recent games weigh more than older ones, so the grades follow your current form. Analysis is saved on this device, runs on your five newest games when you press **Analyze my games**, and shows live progress.
- New labels are translated into all six languages, and the phase and grading rules have unit tests.

[2026-12-13] - Meet the bots on the landing page

- The landing page now shows four bot personalities under the hero: Nelson (conspiracy theorist), Stallfish (the fish that refuses to end the game), Magnus (ruthless trash-talker) and Saitama (one punch). Each card shows the avatar, rating, personality and a one-line description.
- Tapping a bot card starts a game against that bot at once, with no setup screen, the same quick start as the hero's **Play a Bot** button.
- `?bot=<id>` is new on the Play page quick start. Premium bots (Rex, Nadia) are not unlocked by the link; it falls back to the default opponent.
- All copy on the new section reuses strings that are already translated into all six languages.

[2026-12-13] - Welcome tour for everyone, five steps long

- The first-visit tour now greets guests too, not just signed-in players: a visitor who opens Play, the home page or any other page gets the same welcome, with one quiet line saying an account is what keeps their rating and streaks.
- The tour grew from three steps to five: what PlayChess is, playing bots or ranked (Chess960 included), training with puzzles, openings and game review, meeting the AI coach, and the clubs, friends and leaderboard.
- It stays out of the way where it would interrupt: the landing hero with its first-move board, the quick-start game that opens from that board, and any live game or review.
- All of the tour's copy — titles, bodies and chips — is now translated into Chinese (Simplified and Traditional), Malay, Tamil and Hindi instead of falling back to English.
- Settings → About has a **Replay the welcome tour** row, so anyone can see the tour again; the admin replay button is unchanged. The step doodles are also centred now, and the progress dots grow with the number of steps.

[2026-12-12] - A resigned bot game no longer comes back

- A bot game you resigned (or finished) no longer shows up again as an in-progress game on the home page. The board stops saving mid-game snapshots after the result is set, the server ignores an in-progress save that arrives after the final one, and the home card skips any game this device already finished.

[2026-12-12] - Start the bot game from the visitor's first move

- Tapping **Play a bot now** after the first move on the landing board now opens the bot game at the position the visitor just reached, with their move preserved, instead of starting a fresh game.

[2026-12-12] - Translate the landing board prompts

- Added "Nice move. Play it out for real?", "Play a bot now" and "Your move — drag a piece to try the board" to the English catalog and translated all three into Chinese (Simplified and Traditional), Malay, Tamil and Hindi.

[2026-12-12] - The landing board now invites the first move

- The board on the landing page was already playable, but its caption said "Live preview", so a visitor could read it as a picture. The caption now says "Your move — drag a piece to try the board".
- After the visitor's first legal move the caption becomes a short offer — "Nice move. Play it out for real?" — with a button that opens a bot game at once, the same quick start as the hero's **Play a Bot** button. Before this, the moved piece just stayed there and the visit went no further.

[2026-12-11] - Game review works with a screen reader and the keyboard

- Every move button now has a spoken name with the move number, the move, and the rating in words, for example "Move 1, e4, Best". The rating symbol is decoration only and is not read out.
- The evaluation graph is now a keyboard control. Tab to it, then use the arrow keys to step through the game, or Home and End to jump to the first and last move. A focus ring shows where you are. Clicking a point still jumps to that move.
- Added the new spoken-name labels to all six language catalogs.

[2026-12-11] - Game review now looks like chess.com's

- Each player has a bar above or below the board with their name and accuracy, so the result reads at a glance.
- A new **Game report** card shows both accuracies and the count of best, book, inaccuracy, mistake and blunder moves.
- An evaluation graph under the board shows how the game swung. Click any point on the graph to jump to that move; the green dot follows the move you are viewing.
- The move list shows a coloured classification icon for every reviewed move, and bad moves get a light warning tint.
- The plan and quota card moved below the report so the review itself comes first.
- Added the new labels (Accuracy, Game report, Evaluation graph) to all six language catalogs.

[2026-12-11] - Game review is clearer and shows what Premium adds

- The review page now has a status strip: it says when Stockfish is still checking positions, shows a live progress bar, and marks the coach as writing, ready, offline or locked. A short note explains the two parts: Stockfish rates the moves and the AI coach explains them.
- A plan card is always visible. It shows the free review count used today, a usage meter, when the quota resets, and a link to the plans. Subscribers see their active Premium plan instead.
- A new **Key moments** list shows the three costliest moves and jumps to them when clicked. Coach comments fade in when they arrive, the move list scrolls smoothly, and a failed coach review has a **Try again** button.
- When the free review is used, the paywall says that the move ratings are complete and lists what Premium adds: unlimited reviews, move-by-move coach comments and the premium bots. The button shows the plan price and opens the Subscription page.
- The quota count refreshes after a coach review finishes, so it is never stale.
- All new copy is translated into English, Simplified Chinese, Traditional Chinese, Malay, Hindi and Tamil, and the key/placeholder checks pass.

[2026-12-11] - A test now catches a broken API start

- The deployed API can only start if plain Node can load every file it imports. Vite and esbuild resolve imports that Node rejects, so a missing `.js` extension can pass all local checks and still crash the deployed site.
- A new test starts the Vercel API entry in plain Node and fails if the entry cannot load. It runs in the normal test suite.

[2026-12-11] - Bot games work again on the deployed site

- The deployed API failed to start, so every request returned a server error and bot games could not get a move from the engine. The shared game-rules factory used two imports without the `.js` extension; the local dev server and tests resolve those, but the production Node loader does not.
- Both imports now end in `.js`, so the API loads again and bot games get engine moves.

[2026-12-08] - A way out of a game that is not the browser's Back button

- Game screens hide the app's navigation to give the board the full window, which left the browser's Back button as the only way out. The game panel now has a compact **Home** control at the top of its header row, beside the game ID.
- It sits outside the board: no space is taken from the board or its player bars on a phone, and the game stays saved where it is, so going Home never resigns or discards it.

[2026-12-08] - One click from the landing page to a board

- The landing hero's **Play a Bot** button now opens the board immediately: for a signed-out visitor it starts a game against the default opponent (Nelson, as White, standard chess) instead of stopping at the Bots/Online chooser and then a long opponent-and-color setup that had to be scrolled to reach Start.
- Nothing is lost from the funnel: the full setup is still one tap away through **New** in the game bar and the Play tab, and signing up stays one click from the hero and the sidebar.

[2026-12-08] - The end-of-game popup now keeps players in the app

- Finishing a bot game no longer drops you at a dead end. The result popup offers **Rematch** — a fresh game against the same bot with the same colour and variant, without going back through setup — plus **Change opponent** to return to the setup screen and **Close** as before.
- Draws now reach the popup with a **Draw** headline. Stalemate, insufficient material, repetition and fifty-move endings used to show nothing at all, and online timeouts and drawn online games were skipped too; every finished game now opens the hub.
- Signed-in players get **Review this game**, which opens the game review straight from the result. Guests instead see a one-line invitation to create a free account so their finished games are saved and can be reviewed later.
- Online games get a **Play again** button that clears the finished game and returns to the lobby through the same leave path as the existing Leave control.
- The new copy is translated into all six languages, and Escape/Close dismissal behaves exactly as before.

[2026-12-05] - Chess960

- Play → Bots has a new "Variant" choice: Standard or Chess960. A Chess960 game starts from one of the 960 shuffled positions, drawn afresh for every new game.
- Play → Online has the same choice. Ranked matchmaking pairs Chess960 players only with other Chess960 players, and when nobody is waiting a computer opponent that plays Chess960 can take the game. Friendly games can be created or joined with a code as Chess960 too.
- Castle by moving your king onto its own rook, by dragging it there or by clicking the king and then the rook. The king and rook finish on the usual files.
- Games are saved with their rules and starting position, so refreshing, resuming on another device, Undo and the game review all work from the right position. Game review and analysis work for Chess960 games.
- For now Chess960 games count towards the same rating as ordinary chess for that time control.
- In Chess960 every bot keeps its strength but plays plain engine moves: the scripted openings, Mr. Brilliant, Stallfish and Mimic behaviours are built for ordinary chess and are not available yet. Coach bots do not analyse moves in Chess960 yet.

[2026-11-29] - Chess.com-style arrows and square circles

- Right-click and drag on any board to draw an arrow; right-click a single square to circle it. Hold Shift for green, Ctrl (or Cmd on Mac) for red, or Alt for blue; otherwise arrows and circles are yellow. Redrawing the same arrow or circle erases it, and a left-click or the next move clears everything.
- Knight arrows bend in an L-shape, and the board keeps your drawings when you flip it.
- A new "Board Drawing" toggle under Settings → Display turns the feature off. It is on by default and applies to every board: bot and online games, puzzles, the daily puzzle, openings, lessons, game review and the landing page.
- Fixed a latent crash: a board rendered with no valid position now shows the starting position instead of an unparseable placeholder.

[2026-11-28] - Simpler PlayChess landing page

- Replaced the large Bots, Puzzles, and Archive previews with three compact links. The interactive hero, navigation, and live stats remain, while the repeated sign-up and play sections and placeholder social links are gone.
- Made the landing page’s mobile menu close button visible and tappable without covering the logo, and localized the guest signup button and fair-play footer link in every supported language.

[2026-11-28] - Puzzles require an account

- Signed-out players who open Puzzles are sent to sign in and returned to the puzzle or lesson they requested. The home page's daily puzzle card is shown only to signed-in players.
- Puzzle API requests now require a valid session. If that session expires, the page asks the player to sign in again instead of generating a puzzle locally, then returns them to the selected lesson. Daily allowances are tracked per account; existing free and unlimited allowances are unchanged.
- Opening the daily puzzle checks that the session is still valid before showing the board.

[2026-11-24] - Further shared-helper cleanup

- Reused the session cookie parser from auth for the puzzle visitor cookie instead of a second copy of the same loop.
- Extracted the identical puzzle difficulty→rating map used by the AI and Stockfish puzzle generators into one `ratingForDifficulty` helper.
- Centralised safe localStorage get/set/remove and the common locale date/time formatters used by game history, game review, notifications, and charts. Display output is unchanged for valid dates.

[2026-11-24] - Simplified shared backend and page helpers

- Extracted the identical admin gate used by the `/api/admin` and `/api/admin/bots` routers into one shared `requireIntegrityReviewer` middleware. Session validation, the integrity-reviewer check, error messages, and the `req.adminId` exposure are byte-for-byte the same behaviour.
- Consolidated the two identical local-game authentication blocks in the game routes (Bearer header with httpOnly cookie fallback, identity check, and account lookup) into one `authenticateLocalPlayer` helper used by both `/api/games/save` and `/api/games/local/create`. Error messages and responses are unchanged.
- Merged the copy-pasted POST and GET `/api/puzzles/generate` handlers into one shared function; the POST still reads its body and the GET its query string.
- Replaced the duplicated friend username→id lookup in the social routes' add/remove friend endpoints with one `resolveUserIdByUsername` helper. Status codes and error messages are unchanged.
- Extracted the identical daily-quota usage summary (used, limit, remaining, unlimited, allowed, resetsAt) from the puzzle and review quota services into a shared `buildUsageSummary` helper.
- Merged the king-side and queen-side castling branches in the chessboard's piece-animation hook into one branch that only varies the rook squares; both sides still animate the king and rook exactly as before.
- Collapsed the bot create/update payload duplication in the admin bot builder into a single shared payload object; the create request still adds the username.

[2026-11-24] - Simplified shared frontend helpers

- De-duplicated the chessboard's piece image map: `ChessBoard` now reuses the shared `PIECE_IMAGE_PATHS` from `pieceImages.js` instead of keeping a second copy of the same 12 paths, and builds its custom piece components with `Object.fromEntries`. Board rendering, piece images, and interaction handling are unchanged.
- Extracted the duplicated knight logo markup on the Login and Verify email pages into one shared `BrandLogo` component. Both pages render exactly the same 64px green knight SVG as before.
- Moved the identical chart date formatter used by the ELO progress and win-rate charts into a shared `chartUtils.js` helper, and removed an unused `useT()` hook call from the ELO chart's custom dot. Chart output is unchanged.

[2026-11-20] - Mimic, the copycat bot

- New free bot (rating 1400) that copies your last move exactly — mirrored onto its own half of the board, castling and en passant included — until it has been down at least eight points of material. When the exact mirror is illegal it plays the closest legal move with the same piece type.
- Once it falls eight points behind, the copying stops for good: Mimic profiles your play (favorite piece, capture/check habits, pawn pushes, preferred zone) from the whole game history and plays your own style back at you, choosing from the engine's top candidates so it still fights for the win.
- The mirror phase answers from pure logic without consulting the engine, and both phases keep working on deployments where Stockfish is unavailable.
- Mimic announces the switch to your style once per game, with new mirror and style-shift banter translated into all six locales.

[2026-11-29] - Hand-drawn onboarding tour

- The first-visit tour is now drawn in chalk: each step's chess doodle — a board with a pawn, crossed swords, a trophy with a climbing rating arrow — sketches itself onto the screen stroke by stroke, with sparkles popping in at the end.
- A little pawn mascot peeks over the dialog's edge, titles use a handwritten display font (fetched only while the tour is on screen), and feature chips plus a dotted journey line show what each step covers.
- The final call-to-action gets a gentle heartbeat, the frame is a wobbly hand-drawn rectangle, and everything respects the system's reduced-motion preference (doodles appear instantly, fully drawn).
- On short or landscape viewports the dialog switches to a compact layout and scrolls instead of clipping, so the buttons always stay within reach.

[2026-11-29] - Settings work outside their provider

- Components that read settings but are rendered without the settings provider (unit tests, isolated stories) now get the default settings instead of throwing, matching how translations already behave. Page tests no longer need to mock the settings context.

[2026-11-29] - Admins can replay the onboarding tour

- The Admin page has a new "Replay onboarding tour" button that opens the welcome tour on demand, so admins can see exactly what new players get without hunting for the browser flag that hides it.

[2026-11-29] - Test suite runs reliably green on slow machines

- Raised the hang-guards on the timing-sensitive tests that only protect against hangs: the themed puzzle generation, the render test's server-bundle import, the game-review scroll waits, and the mobile landing-menu browser tests (which had no explicit budget at all). No assertion was loosened — the SSR render-time budget in particular is unchanged.
- The admin page's tests now run as part of the suite; they had never been registered, which hid a stale "elo" assertion that no longer matched the confirmation message.
- The puzzles page's server-render timing check now runs on its own before the parallel suite, so its deliberately tight 3-second budget is measured without neighbouring tests stealing CPU; the budget itself is unchanged.

[2026-11-29] - Arrow keys no longer dropped when a game review has just opened

- Pressing an arrow key in the instant between a game review's move list appearing and its keyboard handler catching up could do nothing, because the handler was still working with the pre-load move count. It now reads the live count, so the press advances the move as expected.

[2026-11-28] - First-visit onboarding tour

- Added a three-step welcome tour for signed-in players: what PlayChess is, how to play (bots and ranked online), and where training lives (puzzles, openings, game review, clubs).
- The tour shows once per browser, right after signing in and choosing a username, and never on the auth or legal pages. Skip and completion both remember the dismissal, so it never nags twice.
- The final step's button drops players straight on the play page. Copy goes through i18n as usual; unsupported locales read the English source.
- The tour is keyboard-friendly: focus moves into the dialog when it opens, Tab stays inside it, Escape dismisses it, and focus returns to where it started. The Pollinations coach prompt also waits for the tour at render time, so the two dialogs never overlap even when a connection error arrives mid-tour, and a dismissal now holds for the whole visit even when browser storage is blocked.

[2026-11-10] - Simplified shared frontend helpers

- Consolidated the bot-game and online-game colour-choice logic into one helper, preserving the same direct selections and random fallback.
- Reused one time-control lookup for labels and descriptions. No gameplay, API, or authentication behaviour changed.

[2026-11-09] - Fair-play reporting gets a clear match panel

- Styled the post-game fair-play report as a distinct, accessible section with a proper heading, visible fields, and a prominent submit action.

[2026-11-08] - New 3D logo across the app

- Replaced the flat knight favicon with an AI-rendered 3D chess-scene logo. The full render (`/logo.png`) is the PWA icon alongside the 192/512 PNGs — the manifest previously pointed at icon files that were never generated — and the tab favicon now uses a tight green-king crop that stays legible at 16-64px.
- The header logo button shows the green-king mark as a rounded 24px chip instead of the old piece glyph.
- Cleaned the source render before shipping: removed the generator watermark and blended the corner into the studio vignette. Assets live in `artifacts/chess/public` (`logo.png`, `logo-small.png`, `favicon.png`, `icons/`).
- The service worker caches the new assets (cache bumped to v4) so offline starts keep the new branding.

[2026-11-08] - README brought up to date

- Rewrote the README in the repo's existing style to match the current app: the full bot roster (including Mr. Brilliant, Stallfish, Saitama, and premium Rex/Nadia), clubs and social, near-instant online moves, game review with book moves, puzzles/lessons/AI coach, premium via Whop, and six-language support. Corrected the tech stack (React 19, HTTP polling instead of Socket.IO) and the changelog path in the workflow notes.

[2026-11-08] - Online moves appear instantly

- Your own moves in online games are now optimistic: the piece moves on the board immediately instead of waiting for the server round-trip, and the move is rolled back if the server rejects it (including a timeout loss). Sounds and clock trackers run on the same instant apply.
- Opponent moves now arrive on a 500ms poll instead of 1500ms, so they show up near-instantly too. Chat, draw-offer, and presence sub-polls follow the faster tick (about 2s, 2s, and 5s).

[2026-11-08] - Club joining can no longer be spammed

- The Join button now disables while a join request is in flight and switches to a disabled "Joined" state once you're a member, so repeated clicks can't inflate a club's member count — the count previously went up by one on every click even though the server only ever added the membership once.
- The join endpoint now reports whether the request actually added the membership (`joined`), and the club list includes `isMember` for signed-in users so the correct state survives a page refresh. The list itself stays public for anonymous visitors.
- A newly created club now shows its creator as a member with 1 member instead of "Join" and 0 members.

[2026-11-08] - Stallfish takes his place in the bot roster order

- Moved Stallfish from the end of the bot list to sit with the other 1600-rated bot, Isabella, so the bot picker lists him at his rating instead of after the 2900-rated Rex.

[2026-11-08] - Stallfish, the bot that refuses to let the game end

- Added Stallfish to the bot roster: a 1600-rated opponent with aggression 0 whose only goal is to keep the game alive as long as possible.
- His turns are chosen from every legal move, not just the engine's top lines. Any move that ends the game is vetoed outright — delivering checkmate or stalemate, an insufficient-material or fifty-move draw, a threefold repetition, or leaving the opponent a mate in one — and among the survivors the quietest, most reversible shuffle wins: no checks, no captures, no pawn pushes until the halfmove clock needs resetting, no hanging material, and plenty of legal replies left for the opponent.
- The board now sends the SAN history with each bot request so repetition detection follows the real game, and when Stallfish declines an ending the engine wanted, a dedicated "stall" quote set says so. When Stockfish is unavailable his fallback is stall-safe too, instead of the capture/check-first fallback other bots use.
- Translated his banter and description into all five non-English locales, and added roster, stall-detection, and engine-route tests.

[2026-11-05] - No more jumpy pages in online games and reviews

- Online game chat now scrolls its own message list when a message arrives, instead of using scrollIntoView, which also scrolled the surrounding page and jumped to the bottom of the game screen.
- Game review keeps the active move in view by scrolling only the move list, so stepping through moves no longer drags the page down.
- Chat history is bounded to a scrolling panel, so long conversations no longer stretch the board screen.
- Added regression tests asserting that neither screen scrolls the window.

[2026-11-05] - Mr. Brilliant, the bot that only plays brilliancies

- Added Mr. Brilliant to the bot roster: a 2000-rated opponent who skips the objectively best move whenever a sound sacrifice is on the board.
- His turns are chosen from the top five engine lines; each candidate is priced with a capture-only search for the material it gives away, and the largest sacrifice that stays within 60 centipawns of the best move wins. A forced mate is always played as-is, and when nothing is worth giving up he plays the engine's top move.
- Landing one switches his banter to a dedicated "brilliant" quote set. Every other bot keeps the plain single-line search and the engine's best move, so nothing else changes.
- Translated his banter and description into all five non-English locales, and added roster, brilliancy-detection, and engine-route tests.

[2026-11-03] - Faster bot replies and last-move highlights

- Bounded local bot searches by time rather than potentially long depth searches; reduced the strongest bot's search budget and the managed online bot's budget while keeping Stockfish strength settings and legal-move fallback.
- Bot and online boards highlight the origin and destination of the most recent move when move highlighting is enabled, including restored games, without obscuring checks, hints, or premoves.

[2026-11-03] - Flip the board in bot and online games

- Bot games keep the existing Flip controls while correctly placing the player and bot on the board after either side is flipped, without changing turn ownership.
- Online games now offer a Flip Board button below the board. It swaps the viewing perspective and player bars without altering the position, assigned side, or active clock; the view resets to your side for a different game.
- Added regression coverage for both colours and online turn indicators.

[2026-11-03] - Managed bots respond in online games

- Active, public bots with Auto-join enabled can pair with a waiting online player in the same time-control and ranked/friendly pool, instead of relying on a background loop that cannot run on Vercel.
- A game poll now triggers an engine-backed bot move, with legal fallback, clock checks, move-count protection, history persistence, and normal game completion.
- Bot Builder now explains which settings are required and that unattended chat and community activity are not supported by the serverless deployment. Added managed-bot regression coverage.

[2026-11-03] - Admin access to subscription benefits

- Accounts listed in `CHESS_REVIEW_ADMIN_IDS` now receive the same premium-bot and unlimited-review access as subscribers, without needing a paid Whop membership.
- The Subscription page labels that access as Admin rather than a paid plan or renewal, and does not offer checkout to admins. Other accounts keep their existing subscription gates.
- Added entitlement, API response, and Subscription page regression tests for admin and non-admin accounts.

[2026-11-03] - End-of-game result popup

- Bot and online games now show a dismissible “You won!” or “You lost” popup when a player resigns or a checkmate occurs, based on the winner and the player’s side.
- The online game refresh path now reads the server’s winner and ending reason, so both players see the correct result; draws and other endings keep their existing presentation.
- Added regression tests for wins, losses, dismissal, and non-checkmate endings.

[2026-11-02] - Saitama, the bot that only needs one punch

- Added Saitama to the bot roster: a new opponent who opens with a slow, friendly King's Indian setup and plays deliberately underpowered chess (3-ply search, 4k nodes) while nothing is at stake.
- The moment you capture one of his pieces or give check, he awakens: from that move on he searches at maximum strength (depth 20, 1M nodes, no blunders) for the rest of the game, and his avatar and quotes switch to match.
- The phase is derived from the move history rather than stored state, so undo/redo and restored games land in the correct phase automatically; existing bots are unaffected.
- Added roster and engine tests covering both calm and awakened behaviour, and translated the new bot's banter into all five non-English locales.

[2026-11-02] - Fix stuck "still in a match" after quitting online games

- Settings → Resign all live games now clears every online game that blocks matchmaking, not only ranked games already marked `playing`. Waiting private game codes and friendly live games are abandoned/resigned too, matchmaking queue rows for the account are removed, and the online KV cache is cleared.
- Leaving a private online game now matches seats by account identity, so a session-suffixed seat id no longer leaves a waiting game stuck and blocking new matches.
- Regression coverage covers resign-all for waiting/friendly leftovers and account-aware leave behavior.
[2026-11-02] - Premium bots Rex and Nadia, plus paid benefits

- Free accounts can no longer select or start games against Rex or Nadia. Both bots show a Premium badge, stay disabled in the bot picker, and Start Game stays blocked until an active subscription is detected.
- Active subscribers unlock Rex and Nadia, unlimited game reviews, and future premium features. The subscription page lists those benefits for free and paid users, and the upgrade CTA promotes bots + reviews + more.
- Access helpers, selector/setup gating, i18n copy in all six languages, and regression tests cover free vs paid access.

[2026-11-02] - Friends page uses the standard account notice

- Guests who open `/friends` now see the same inline account notice that Clubs, Puzzles, and History use, instead of a one-off "Access Restricted" panel. The notice keeps the page header so guests still know where they are, and offers both Log In and Sign Up rather than a single "Go to Login" button.

[2026-10-30] - Mobile regression tests and changelog key fix

- Added a browser-based mobile overflow test (tests/mobile-overflow.test.js) that boots the built app and asserts every shell route stays within the viewport (no horizontal scroll or overflow) at 390x844 and 320x568. It runs real Chromium through Playwright, is part of the curated test suite, and skips gracefully when the build or a browser binary is missing.
- Fixed the Changelog page rendering a duplicate React key when two releases share the same date (several dates repeat in the release history) — each entry now has a stable unique key, with a regression test that fails if the duplicate-key warning ever returns.

[2026-10-30] - Mobile touch-target polish

- Enlarged the floating Feedback control to comfortable 44px touch targets on every screen: the Feedback trigger, its dismiss segment (now also a wider hit area), and the modal close button.
- The Leaderboard refresh icon grows to a 44x44 touch target on phones.
- The landing footer's social buttons and text links now have full-size touch areas on mobile (40px social buttons, padded link hit zones), and extra bottom clearance so the floating Feedback control no longer covers the social row.

[2026-10-28] - Mobile chess layout and touch controls

- Replaced the three-row phone game toolbar with a compact row of at least 44px touch targets. Bot quotes remain scrollable without pushing the controls over the board; short landscape screens use a side rail instead of a tall footer.

- Sized the board around the mobile controls, removed duplicate inline bot quotes on phones, constrained long player names and move-history scrolling, and kept the board usable when rotating to landscape, with room for both player rows.
- Removed full-viewport minimum heights from the Play setup flow and placed White, Black and Random side by side, reducing unnecessary scrolling before starting a game.
- Extended mobile navigation to short landscape windows up to 1024px wide, enlarged mobile header targets, respected horizontal safe areas, and kept editable fields at 16px with 44px minimum height to avoid iOS focus zoom.

[2026-10-28] - Unlimited Game Reviews subscription via Whop

- Free accounts are limited to **1 AI game review per day**. A successful `/coach/analyze` counts as one review; failed or empty reviews do not consume the allowance. The counter resets at midnight UTC.
- Subscribers on the PlayChess Whop plan (**S$7.99 / month**) get unlimited reviews. Checkout opens from the Game Review paywall when the daily free review is used up.
- Membership state is synced through `POST /api/whop/webhook` into a local `subscriptions` table; the review quota service reads that table before every analyze request.
- Added `review_usage` / `subscriptions` schema (SCHEMA_VERSION 10), usage and subscription coach endpoints, paywall UI copy in all six languages, and regression tests for quota + webhook signature handling.

[2026-10-27] - Repair Bot Builder list and make AI models dynamic

- Fixed the Bot Builder list failure by adding a versioned, additive database migration for bot accounts, configurations, activity records, and the fields used by the admin screen. New bot creation now creates its linked user in the same transaction and maps chat frequency to the runtime’s numeric setting.
- Replaced the fixed model options with the current Pollinations text-chat catalogue, fetched and cached server-side. The picker shows paid models distinctly, preserves a saved model if it disappears from the catalogue, and reports loading/retry and account-connection status.
- BotRunner now sends the chosen model and prompt through the creator’s server-held Pollinations token; provider failures continue to use the existing safe chat fallback.
- Added schema, route, catalogue, BotRunner, API-client, and picker regression tests, with retry coverage stable under React Strict Mode.
- Replaced the unresolved `bcrypt` import in the legacy bot creation route with `bcryptjs`, so Vercel/API test imports resolve consistently.

[2026-10-27] - Restore Vercel API startup and login

- Fixed three malformed SQL query calls in the admin routes that prevented the API handler from loading, causing server errors on all API requests, including login.
- Corrected the standalone server to call the bot runner export that actually exists, avoiding a separate startup failure outside Vercel.
- Verified the server import chain and live health and OTP endpoints after deployment.

[2026-10-26] - Stop Vercel function crashes on direct page loads and refreshes

- Direct visits and refreshes on routes such as `/play` and `/puzzles` were failing because Vercel packaged the SSR function without its built HTML template and server renderer, while the renderer left workspace-linked frontend dependencies external. The function now explicitly includes its runtime files, and the SSR build bundles those dependencies so the function can load independently in Vercel.
- Added a regression test that pins both Vercel's runtime-file inclusion and the self-contained SSR build setting. Fixed a missing JSX closing tag in the translated login modal that otherwise blocked deployment.

[2026-10-25] - PlayChess speaks six languages: English, Chinese (Simplified and Traditional), Malay, Tamil and Hindi

- **Settings → Language** now has a picker with English, 简体中文, 繁體中文, Bahasa Melayu, தமிழ் and हिन्दी. The choice is saved with the rest of the settings for signed-in players and in the browser for guests, and the first visit follows the browser's own language when it is one of the six.
- **1,602 interface and content strings** are translated per language, including navigation, buttons, forms, validation and error messages, game status, lesson titles and prose, and bot names, taglines and in-game banter. Terms and Privacy pages remain in English. The selected language applies across the app immediately.
- **The AI coach answers in the selected language.** Every coach request carries the interface locale, and the API server adds a language instruction for move feedback, move explanations, puzzle concepts and full game reviews. JSON keys, SAN moves and FEN strings stay unchanged; unknown locale tags fall back to English.
- Dates and numbers follow the selected language across member dates, game history, review charts, notifications, the landing page and admin views.
- Puzzle concept summaries use a character limit for Chinese so the short sidebar card stays compact.
- Missing translations fall back to the English source string. Tests cover all locale keys and placeholders, language selection, server-side coach language mapping, and the Chinese character cap for puzzle summaries.

[2026-10-23] - Back button on bot setup and online lobby returns to the play mode picker

- **Bot setup** (`/play` → **Bots**) and the **online lobby** (`/online`) now have a **Back** button at the top-left of the card, styled like the existing Openings page back button: from bot setup it returns to the mode picker in place (bot and color selections are kept), and from the online lobby it navigates to `/play` without a full page reload.
- Both screens keep their existing escape hatches (cancelling matchmaking or leaving a live game is unchanged), and the mode picker itself (`/play`) is unchanged.

[2026-10-22] - Test suite runs reliably green again (fixed a stale puzzle test assertion)

- The root `test` suite had been red on every run: `artifacts/chess/src/pages/Puzzles.test.jsx` > "explains an incorrect move without revealing the answer and offers retry" still asserted the copy **"That move missed the tactic. Try again."**, which was removed when the puzzle mistake feedback was simplified to the coach-explanation card. The assertion now checks the real contract — the "Why that move missed" card with the coach explanation and a Retry button, with no solved state and the solution move withheld — so the full suite (485 tests) passes on repeated runs. Test-only change; no product behavior changed.

[2026-10-21] - Game Review shows "Book move" for opening theory instead of Best

- Opening moves that still follow theory now show chess.com's **Book move** classification (purple dot) in game review, in place of the Best/Excellent/Good they previously displayed. Non-book moves keep their engine classifications exactly as before, and thresholds, accuracy percentages, and the per-side summary math are unchanged.
- The review page checks each played move against the existing opening book on the API server (the same data the Opening Explorer uses — no new book dataset). Detection follows the book's own move path from the start position: a move is "book" while the game is still in theory, and once the game leaves it, later moves are engine-classified again. If the lookup is unavailable, the review falls back to the previous behavior.

[2026-10-21] - Reloading after a long idle no longer crashes the page with a "This page is unavailable" error

- The live site occasionally returned Vercel's **500 FUNCTION_INVOCATION_FAILED** error page ("This page is unavailable — a function needed by this page temporarily failed") when a browser tab had been left open a long time and was then reloaded, or when matchmaking polling resumed from an idle tab.
- Cause: the database connection pool had no listener for the `'error'` event that PostgreSQL's driver emits when an *idle* pooled connection's socket has already been closed by the database side. On Vercel the instance can sit frozen for a long time, so its idle-connection timers never run and a stale connection survives until the next request; the unhandled `'error'` then killed the serverless invocation. The pool now logs and recovers from that case, so a stale idle connection costs one failed query at most instead of taking down the function.
- No user-visible behavior change beyond the removal of the intermittent error page; connections that are genuinely broken still fail their query and are handled by the existing retry/error paths.

[2026-10-21] - Rex hides his rating: the roster and in-game header show "???" instead of 2900

- Rex's **Rating** now reads **???** everywhere it is shown — his card in the bot roster and the opponent header during a game — instead of 2900, matching chess.com's unknown-rated bots.
- This is display-only: Rex's numeric rating stays 2900, so matchmaking, the opponent Elo sent to the server, and the "Rex outrates every other bot" expectation are all unchanged. A personality can now set an optional `ratingDisplay` override, and any bot without one keeps showing its numeric rating exactly as before.

[2026-10-21] - Rex joins as the highest-rated bot: Bongcloud opening, a free queen donation, then maximum engine strength

- Added **Rex** (🤴, Rating 2900) — now the top-rated bot in the roster, above Magnus (2200) and above the Custom Bot slider's 2500 cap. Rex has no `blunderChance` and no search caps: he plays at full engine strength, and the engine route gives `maxStrength` bots a movetime-bounded full search (6.5s on the default 10s function budget, scaled with `FUNCTION_TIMEOUT_MS`) at the default maximum Skill Level, instead of the shared `go depth 12` cap. His roster card keeps the same short two-word tagline style as the other bots ("Bongcloud menace"), with the longer story kept in his description.
- Rex's opening is scripted, per side: as White 1. e4 followed by 2. Ke2; as Black the mirror, 1... e5 followed by ...Ke7, as early as legal. The script is data on the personality (`scriptedOpening`), and the API engine route resolves it from the current position before any engine call, so undo/redo and restored games replay it exactly; when a scripted move is not legal in the position, the engine simply plays that move.
- After the Bongcloud, Rex runs a "donation window" (his move 3 through 8): each turn he looks for a free giveaway with his queen first, then rooks — a non-capture move to a square the opponent actually attacks that nothing of his defends (so the opponent can take the piece and nothing recaptures). When one exists he plays it (a real sacrifice for nothing); when nothing is genuinely hanging, the engine plays a normal strong move and the window stays open. From move 9, or whenever no scripted move applies, it is maximum-strength engine for the rest of the game.
- Plumbing: the bot payloads the client sends to `/api/engine/move` now also carry optional `maxStrength` and `scriptedOpening` fields (other bots send neither and are unaffected); `getSearchParams` is exported from the engine route, and a new registered test file `engine.scripted-bot.test.js` covers the Bongcloud lines for both colors, the queen donation, the unchanged search mapping for existing bots, roster-rating expectations, and real-engine sanity runs at full strength.

[2026-10-21] - Premoves: queue your next move while your opponent is thinking

- New **Enable Premoves** toggle under Settings → Gameplay (on by default). While it is your opponent's turn — against a bot or online — you can set up your next move on the board. The move is highlighted and plays the instant your turn begins, as long as it is still legal after your opponent's reply; if their move makes it illegal, it is simply dropped.
- Premoves work the same in bot games and live online games, and are cleared automatically when you turn the setting off, the game ends, you resign, or you start a new game.

[2026-10-21] - Preview builds stop failing on a stray test "function"

- The Vercel preview deployment had been failing to build on every push because the SSR render test file lived in the root `api/` directory, where Vercel turns each source file into its own serverless function. The test moved to `tests/` and `api/` now holds only real handlers, so preview builds no longer carry a broken extra function. No user-facing behavior changes.

[2026-10-21] - Login works again from any app origin (real "Invalid origin" fix)

- The October 15 cookie-forwarding fix did not restore production sign-in: live probes showed Neon Auth (Better Auth) enforces its origin/CSRF check unconditionally on its hosted instance — with or without a cookie, an app origin returns 403 `Invalid origin` and no `Origin` at all returns 403 `Missing or null Origin`. The deployed instance simply does not trust `https://chess-com-app.vercel.app` as an origin, and the Neon Console Domains allowlist covers redirect URIs, not this check.
- The `/api/auth/*` proxy now sets the upstream request's `Origin` to Neon Auth's own base-URL origin instead of relaying the browser's. Better Auth always trusts its own origin, so the check passes for every app domain — production, Vercel previews, and localhost — with no Neon Console configuration changes.
- Kept the October 15 behavior of never forwarding the app's `chess_session` cookie upstream; the origin rewrite is layered on top of it. Updated the proxy regression tests to assert the upstream `Origin` is the Neon Auth origin regardless of the client's header.

[2026-10-20] - Domain verification file for Strix is served from the site

- Added the Strix verification token as a static file and routed the exact verification path to it, so `https://chess-com-app.vercel.app/.well-known/strix-verify.txt` answers with `strix-verify-9f0474d11788f741b3573d49d3f23872` (plain text) instead of the app shell.
- The file is deployed as `strix-verify.txt` in the build output and `/.well-known/strix-verify.txt` rewrites to it in `vercel.json`; a file placed inside `public/.well-known/` was not served on the deployment, while the explicit rewrite is matched before the catch-all SSR rewrite.

[2026-10-18] - Pages now open with your signed-in profile already in place

- Opening any page (home, puzzles, settings, ...) on the live site no longer flashes a logged-out shell before your account appears. The server now recognizes your session before it renders the page, and the sidebar, ratings, and admin tools arrive already filled in for your account.
- Pages rendered for a signed-in account are marked private so they can never be cached or reused for another player; shared pages keep their normal public caching.
- The browser adopts that server-rendered profile instantly (the same trick the puzzles page uses for its first board), so there is no logged-out flash after loading, and the app still rechecks the session in the background exactly as before.

[2026-10-18] - Settings page gets a friendlier, safer revamp

- The settings page is now organized for a quick scan: a section navigation strip at the top jumps straight to Display, Gameplay, Sound, AI coach, Advanced, About, or Privacy & terms, and deep links like `/settings#privacy` still land on the right section. Sign-in members open on Account — username, ratings, and game record up top instead of buried at the bottom.
- Sound and Haptics are combined into a single "Sound & Haptics" section, and the volume slider now announces its value to screen readers and stays hidden until sound effects are on.
- Destructive actions are safer and clearer. "Resign all live games" uses an in-page two-step confirmation with a Cancel button instead of a plain browser dialog, with clear success ("Resigned 2 live games."), empty ("No ongoing games found"), or failure feedback announced as it happens. "Reset to Defaults" now also asks for confirmation, tells you exactly what it restores, and disables itself while your settings already match the defaults.
- The long privacy-policy block no longer lives on the settings page; it has its own dedicated "Privacy Policy" link row next to Terms of Service, so the page stays focused on preferences instead of legal text.
- Accessibility basics throughout: toggles are properly connected to their labels, sections are reachable and focusable through keyboard navigation, busy states and status badges are announced via ARIA live regions, and the theme picker works as a labelled group of pressed-state buttons.

[2026-10-15] - Login no longer fails with "Invalid origin"

- Signing in now works from any app origin, including ones Neon Auth has not allowlisted. This is a follow-up to the previous `Missing or null Origin` fix, which turned out to treat a symptom: the `/api/auth/*` proxy forwarded the browser's `chess_session` cookie to Neon Auth, and Better Auth (the library behind Neon Auth) runs its origin/CSRF check only when a `Cookie` header is present. Our own session cookie therefore made a plain server-to-server call look like a browser request, and Neon rejected it with 403 `Missing or null Origin` (when no `Origin` was forwarded) or 403 `Invalid origin` (once we started forwarding the app's `Origin`, which is not on Neon's trusted-origin allowlist). `extractProxyHeaders` no longer forwards the app's cookie — `chess_session` is this app's credential, never a Neon one (this proxy only relays the JSON body, so Neon's own session cookie never reaches the browser and there was nothing of Neon's to send back). The client's `Origin` is still relayed.
- Confirmed against the real `better-auth` 1.6.20 middleware: with the cookie forwarded, `cookie + app origin` returns 403 `Invalid origin` and `cookie` alone returns 403 `Missing or null Origin`; with the cookie dropped, both requests return 200 while the `Origin` header is still present.
- Added a regression test to `auth.proxy.test.js` asserting the app session cookie never reaches the upstream request (and that the `Origin` still does), so a future proxy change can't silently re-introduce the rejection.

[2026-10-15] - Login no longer fails with "Missing or null Origin"

- Fixed the login failure that surfaced as `Missing or null Origin`. OTP sign-in is proxied from `/api/auth/*` to Neon Auth (Better Auth), and the proxy forwarded only `content-type`, `authorization`, and `cookie` to the upstream service — dropping the browser's `Origin` header. Better Auth rejects any state-changing request without an `Origin` with a 403 `Missing or null Origin`, so every real sign-in from the app was refused. `extractProxyHeaders` now forwards the client's `Origin`, which restores Neon Auth's origin check for send-verification-otp, resend, sign-in, and sign-out.
- Added a regression test to `auth.proxy.test.js` asserting the client `Origin` reaches the upstream request, so a future proxy change can't silently re-drop it.

[2026-10-11] - Pip joins as the friendliest 250-rated bot for absolute beginners

- Added **Pip** (🐣, Rating 250) — the lowest-rated bot in the roster — as a gentle practice partner for players who have just learned the rules. Pip is encouraging rather than competitive, celebrates every capture, apologizes for mishaps, and never trash-talks.
- Pip is intentionally weaker than Nelson (400): depth 1 with only 60 nodes of search, so the engine plays near-random-but-legal moves, plus higher `blunderChance` (0.5) and `missedTacticsChance` (0.75) to keep games forgiving. Every other personality keeps its existing strength.
- Because the bot list is the single source of truth, Pip appears automatically in the Play setup grid (right after Coach, as the first regular opponent) with its own avatar and rating, and its full quote set covers start, win, lose, check, capture, captured, thinking, goodMove, blunder, and draw.

[2026-10-09] - Puzzle mistakes now receive concise AI coaching without a red board banner

- Removed the temporary red wrong-move board overlay and its associated timer/state from the lesson-puzzle page, so an incorrect move no longer produces a competing generic error banner.
- Wrong tactical moves now rely on the existing AI Coach feedback card as the sole explanation. Returned coach text is trimmed through the shared short-concept formatter, limiting it to one or two sentences (up to 22 words) while preserving the Retry action and puzzle reset flow.

[2026-10-09] - The puzzles page is server-rendered with a real board instead of a loading placeholder

- Server-side rendering now produces a complete `/puzzles` page: the first lesson puzzle is generated synchronously while the page renders and the HTML ships the board itself (pieces, lesson header, side panel) plus a `window.__INITIAL_PUZZLE__` payload, instead of the old static shell with a "Preparing lesson puzzle…" box that stayed empty until the JS bundle loaded and the worker finished. A fresh puzzle is built per request (measured ~400ms end to end for the SSR render), so response time stays far inside the 15s function budget.
- The browser adopts that exact puzzle instead of generating a second one: `Puzzles` initialises `puzzle`/`position`/`initializing` from the embedded payload, so the first client render is identical to the server-sent HTML (no placeholder flash with React re-rendering the tree from scratch), the mount effect skips regeneration when the adopted puzzle already belongs to the current lesson, and the one-shot payload is deleted on first mount so later client-side visits generate a fresh puzzle exactly as before. Payloads for a different lesson, or malformed ones, are ignored and fall back to the previous behaviour.
- The payload travels in a classic inline script placed in the page, which runs during HTML parsing — before the deferred module bundle ever executes — and its JSON escapes every `<` to `\u003c`, so no string value (hint text, lesson titles) can break out of the `</script>` tag. `entry-server` now takes `StaticRouter` from `react-router-dom`, the same package `App` uses, so server and client share one router instance (the bare `react-router` import resolved to a second copy under Vitest and the render failed without router context).
- Server generation uses `generatePuzzle` directly rather than `generatePuzzleForThemes`: measured ~170ms versus ~3.6s for the themed search's 50 full attempts, and every theme in the lesson catalog misses anyway, so the themed search falls back to exactly this call. The returned object mirrors `loadPuzzleForLesson`'s shape (`lesson-<seed>` id, `lessonThemes`, lesson title/topic/order, beginner difficulty at the guest starting rating), so the adopted puzzle is indistinguishable from a client-generated one. If generation ever throws during SSR, the page degrades to the previous placeholder + client-side generation instead of failing the whole response.
- Added `Puzzles.ssr.test.jsx` (node environment, registered in the root test script): it renders through `entry-server` and pins the rendered board, the embedded payload's lesson/FEN/solution (validated with chess.js), the `<`-escaping, the per-lesson payload for `?lesson=`, the generation-failure fallback, and that other pages embed no payload. `Puzzles.test.jsx` gains three client-adoption tests: first paint shows the embedded board without regenerating, a payload for a different lesson is ignored, and a malformed payload is ignored. `?lesson=` deep links, stats persistence, hint highlighting, and guest behaviour are covered by the existing tests.
- Addressed the PR review findings: an embedded payload is only adopted when its FEN parses and its solution is a legal move from that position (otherwise the page falls back to client-side generation, so the board and the puzzle can no longer disagree), and puzzle progress is neither marked touched nor persisted until the account's saved stats have resolved — a failed stats load keeps the whole session session-only — so solving or skipping the instantly-interactive SSR puzzle can never overwrite real account progress with default counters. The board and lesson navigation stay fully usable while stats load.
- Lesson puzzles are now **generated on the server**, so slow or low-end devices never run the generator locally. A new public endpoint `GET /api/puzzles/lesson?lesson=<id>&difficulty=<level>&seed=<n>` builds the puzzle with the same verified generator the browser uses (the API re-exports the chess engine's implementation), returns the full lesson-puzzle shape (`lesson-<seed>` id, lesson themes, lesson metadata, difficulty) and validates its inputs — unknown lesson, unsupported difficulty and non-numeric seed are rejected with 400. Because generation is real CPU work (~170ms) on an unauthenticated endpoint it is rate limited per IP (60 requests/minute, overridable with `PUZZLE_LESSON_RATE_MAX`), and responses are `no-store`.
- The puzzles page now asks the server for each lesson's puzzle (every Next/Prev/Skip/select, not just the first SSR puzzle) and renders it directly, so the device only draws the board. When that request is unavailable — offline, rate limited, or an older API that has no such route — the page falls back to the existing worker/synchronous generator exactly as before, and a server puzzle whose FEN does not parse or whose solution is illegal is rejected the same way an embedded payload is. The SSR builder, the endpoint and the client share one `buildLessonPuzzle` implementation, so a puzzle from any of them is the same object shape.
- Added API tests (route behaviour, validation, determinism, playability, and the per-IP 429 with `Retry-After`) plus client tests for the server path and both fallbacks. Full Vitest suite passes (47 files, 406 tests); all packages typecheck.

[2026-09-30] - Schema guard can no longer be bypassed by non-uppercase SQL

- Audited the automatic schema bootstrap and confirmed every table the server queries is created by `initDatabase` (24 tables, all `CREATE TABLE IF NOT EXISTS`, in one ordered transaction), with the runtime paths already covering server startup, the Vercel cold-start warm-up, and the per-query `42P01`/`42703` self-heal. No table was missing.
- Closed the one way a missing table could still reach production: the completeness guard matched SQL keywords case-sensitively, so a query written in lowercase *or mixed case* (`select id from new_table`, `Select id From new_table`) was skipped entirely — its table would never be checked against the DDL. The literal scan is now a single `scanSqlLiteral` classifier that flags any SQL statement whose keywords are not uppercase, strips `${...}` interpolations so a JS variable named `values` is not misread as a keyword, and ignores prose ("Update failed."). A table can no longer hide from it.
- Verified against deliberate regressions, end to end through the scanner: a lowercase `FROM`, a mixed-case `From`, and a non-existent table each fail the guard with the offending file and table, then the regressions were reverted.
- Full Vitest suite passes (44 files, 387 tests); all packages typecheck.

[2026-09-30] - Bullet 1+0 time control with its own Bullet rating

- Added **Bullet** — a flat one minute per player — as the fastest timed control, selectable for ranked matchmaking and friendly games. It leads the time-control dropdown ahead of Blitz (3+0) and Blitz 3+2, and the in-game info line shows its label and description.
- Bullet gets its **own rating pool**. A new `users.bullet_elo` column (default 1200) holds it, so a bullet result moves the Bullet rating only and never touches Unlimited, Blitz, Rapid, or Classical; the schema version bumps to 8 and the new column rides the additive `ADD COLUMN IF NOT EXISTS` self-heal pass so existing databases receive it on the next boot/cold start.
- `services/ratingPools.js` gains the `bullet` → `bullet_elo` mapping, which is the single place ranked results are routed, so `gameService`'s Elo update and the matchmaking queue seeding both follow it with no branch changes. The client mirrors it in `utils/timeControls.js` via `bullet` → `bulletElo`, and `controlRating` reads the right pool for the selected control.
- The control id is `bullet`, naming the category (like `rapid` and `classical`) rather than a `blitz_1_0` variant id, since 1+0 *is* the bullet category. Every path picked it up through the shared constants: the server's `TIMED_TIME_CONTROL_IDS`/`INITIAL_CLOCK_MS_BY_CONTROL`, the `bullet_elo` rating mapping, the `bullet` queue pool (so the queue-status endpoint reports its count alongside the other pools), and the anti-cheat rating label, which reads "Bullet".
- The Bullet rating appears wherever the others do: the leaderboard's pool dropdown gains a Bullet board (each row still lists the player's other pool ratings), and the Home stats grid, account dropdown, and Settings account section all show it. The More menu's Leaderboard description is built from `RATING_POOLS`, so it now reads "See the top Unlimited, Bullet, Blitz, Rapid, and Classical ratings".
- It is a **flat** control with no increment, so `incrementMsFor('bullet')` returns 0 and the clock starts at one minute. Because `bullet` is now a real control, the tests that previously used it as the "unknown control" fixture now use `hyperbullet`, which genuinely is not supported.
- Updated tests across `chessClock`, `ratingPools`, `timeControls`, the matchmaking pool tests, the leaderboard route, `init.test.js`, and the lobby/leaderboard UI. Full Vitest suite passes (44 files, 387 tests); all packages typecheck.

[2026-09-29] - Flat Blitz 3+0 joins the Blitz pool

- Added **Blitz** — a flat three minutes per player, no increment — alongside Blitz 3+2, selectable for ranked matchmaking and friendly games. The two now sit as a matched pair in the time-control dropdown (Blitz, then Blitz 3+2), mirroring Rapid (10+0) and Rapid 10+3.
- It shares the existing `blitz_elo` rating with Blitz 3+2, so a result in either moves the Blitz rating only. No schema change or version bump was needed — `blitz_elo` already exists from the 3+2 release.
- The control id is the bare `blitz`, following the convention that a category's flat control is named for the category (`rapid` = 10+0, `classical` = 30+0) while increment variants carry their numbers (`rapid_10_3`, `classical_30_5`).
- Every path picked the control up through the shared constants: the server's `TIMED_TIME_CONTROL_IDS`/`INITIAL_CLOCK_MS_BY_CONTROL`, the `blitz` → `blitz_elo` rating mapping, the `blitz` queue pool (so the queue-status endpoint reports a `blitz` count alongside `blitz_3_2`), and the anti-cheat rating label, which reads "Blitz" for both.
- Because `blitz` is now a real control, it can no longer double as the tests' "unknown control" fixture. Those cases (control normalization, clock defaults, rating-column fallback, queue normalization, leaderboard ordering) now use `bullet`, which genuinely is not a supported control, so the fallback assertions still test the fallback.
- Updated tests across `chessClock`, `ratingPools`, `timeControls`, the matchmaking pool tests, the leaderboard route, and the lobby UI. Full Vitest suite passes (44 files, 386 tests); all packages typecheck.

[2026-09-29] - Blitz 3+2 time control with its own Blitz rating

- Added **Blitz 3+2** — three minutes with a two-second Fischer increment per move — as a sixth time control next to Blitz's faster-than-Rapid peers: Unlimited, Rapid (10+0), Rapid 10+3, Classical (30+0), and Classical 30+5. It is selectable for both ranked matchmaking and friendly games, and the in-game info line shows its label and description.
- Blitz gets its **own rating pool**. A new `users.blitz_elo` column (default 1200) holds it, so a blitz result moves the Blitz rating only and never touches Unlimited, Rapid, or Classical; the schema version bumps to 7 and the new column rides the additive `ADD COLUMN IF NOT EXISTS` self-heal pass so existing databases receive it on the next boot/cold start.
- `services/ratingPools.js` gains the `blitz_3_2` → `blitz_elo` mapping, which is the single place ranked results are routed, so `gameService`'s Elo update and the matchmaking queue seeding both follow it with no branch changes. The client mirrors it in `utils/timeControls.js` via `blitz` → `blitzElo`, and `controlRating` reads the right pool for the selected control.
- Ranked matchmaking keeps Blitz in its **own queue pool** (each time-control id is its own pool), the queue-status endpoint reports a `blitz_3_2` count, and the anti-cheat rating label for the new pool reads "Blitz".
- The Blitz rating appears wherever the others do: the leaderboard's pool dropdown gains a Blitz board (each row still lists the player's other pool ratings), and the Home stats grid, account dropdown, and Settings account section all show it. The More menu's Leaderboard description is built from `RATING_POOLS`, so it now reads "See the top Unlimited, Blitz, Rapid, and Classical ratings".
- The control id is `blitz_3_2` (matching the `rapid_10_3` / `classical_30_5` increment-variant convention), leaving the bare `blitz` id free for a future flat Blitz.
- Updated tests across `chessClock`, `ratingPools`, `timeControls`, the matchmaking pool tests, the leaderboard route, `init.test.js`, and the leaderboard/lobby UI. Full Vitest suite passes (44 files, 386 tests); all packages typecheck.

[2026-09-29] - Schema guard now covers DDL that alters or indexes a table

- Closed the last way a fresh database could fail to bootstrap. The table guard only looked at `FROM`/`INTO`/`JOIN`/`UPDATE`, so an `ALTER TABLE` or `CREATE INDEX ... ON` naming a table the DDL never creates — or one sitting above its own `CREATE TABLE` — was invisible to it. On an empty database that statement throws `42P01`, which aborts the single DDL transaction: *nothing* is created, the schema version is never written, and the per-query self-heal replays the same doomed sequence — every endpoint fails rather than one. A new guard in `db/init.test.js` walks the DDL statement by statement and requires every table it alters, indexes, drops, or truncates to have been created **earlier in the same run**.
- Verified against a deliberate regression (a dangling `ALTER TABLE ghost_table …`): the guard fails with `ghost_table (never created)`, and it asserts it still finds more than 30 mutating statements and 20+ created tables so a broken extractor cannot pass vacuously.
- The table guard now also asserts its scan reaches the server's top-level entry points (`src/app.ts`, `src/index.ts`, `src/vercel.ts`), not just `chess-server/`, so narrowing the scan root can't silently drop them from the "every queried table is created" guarantee.
- Audited the current schema: `initDatabase` creates all 24 tables (23 business tables plus `schema_meta`) in one ordered transaction, every `ALTER TABLE`/`CREATE INDEX` target is created before it is touched, and `db/query.js` still force-repairs and retries on `42P01`/`42703` for both plain queries and transactions. No schema change was needed. Full Vitest suite passes (44 files, 384 tests); all packages typecheck.

[2026-09-29] - Classical 30+5 time control (shares the Classical rating)

- Added **Classical 30+5** — thirty minutes with a five-second Fischer increment per move — as a fifth time control next to Classical (30+0), Rapid (10+0), Rapid 10+3, and Unlimited, selectable for both ranked matchmaking and friendly games. Both Classical variants feed the same `classical_elo` rating pool, so a result in either moves the Classical rating only.
- `incrementMsFor` now resolves increments from a per-control map instead of a hard-coded `'rapid_10_3'` check on both the server and the client, so the clock picks up the new five-second increment with no branch changes; 30+5 starts at thirty minutes like 30+0.
- Ranked matchmaking keeps 30+0 and 30+5 in **separate queue pools** (each time-control id is its own pool), the queue-status endpoint reports a `classical_30_5` count, and the anti-cheat rating label for the new pool reads "Classical".
- The control appears in the time-control dropdown on the ranked mode-select screen and the friendly-game lobby, and the in-game info line shows its label and description. It reuses the `classical_elo` column, so no schema change or version bump was needed.
- Updated tests across `chessClock`, `ratingPools`, `timeControls`, the matchmaking pool tests, `useLiveClock`, and the lobby UI. Full Vitest suite passes (44 files, 383 tests); all packages typecheck.

[2026-09-29] - Schema guards now cover columns and foreign-key order

- Audited the automatic schema bootstrap end to end. `initDatabase` creates all 23 tables the server queries, the existing guard test confirms no queried table is missing from the DDL, and `db/query.js` still force-re-runs the full DDL and retries on `42P01` (undefined table) / `42703` (undefined column) for both plain queries and transactions. No schema changes were needed — this closes two gaps in what the guards actually verified.
- **New: every inserted column must exist in the DDL.** The table guard only checked table names, but the `42703` self-heal can only add a column the DDL defines. A column that was never added to `init.js` would fail, trigger a repair that does not add it, and fail again — a permanent 500 rather than a one-time one. The guard now extracts every `INSERT INTO <table> (columns…)` list across the API source and checks each column against the `CREATE TABLE` bodies plus the additive `ADD COLUMN IF NOT EXISTS` pass, reporting the offending `table.column` and file. Dynamic SQL and `INSERT … SELECT` are skipped as unverifiable.
- **New: foreign-key targets must be created before the tables that reference them.** The whole DDL runs in one transaction, so on an empty database (a new environment or first deploy) an inline `REFERENCES` to a table created further down aborts the transaction, leaving *nothing* created while the self-heal retries the same doomed order. Existing databases mask this because the target already exists from an earlier run. The guard now checks creation order against every inline `REFERENCES`; the current 23 tables all pass.
- Both guards were verified against deliberate regressions (a removed column and a forward foreign-key reference) to confirm they fail rather than passing vacuously, and both assert their extractor still finds SQL so a broken regex cannot silently disable them. Full Vitest suite passes (43 files, 375 tests); all packages typecheck.

[2026-09-29] - Notification inbox: confirmed cheating alerts the victim and the admins

- Added a **notification inbox**. A new `notifications` table (per-recipient, server-authored only — nothing in the API lets one account write to another's inbox) backs `GET /api/notifications` and `POST /api/notifications/read`, and a bell in the desktop sidebar and mobile header shows the unread count with a dropdown to read or clear entries. Schema version bumps to 6 and the new table joins `initDatabase`'s DDL.
- When a fair-play review is **confirmed**, the inbox now notifies the cheater's opponent and every integrity reviewer in `CHESS_REVIEW_ADMIN_IDS`, naming the game, the accused player, their rating pool, and their Elo at the time ("Bob (Rapid · Elo 1455)"), plus a link to the review. The accused player is never notified, and a cleared or still-pending case sends nothing.
- To make that rating context survive, `games` gained `time_control`, `white_elo`, and `black_elo`, written on every snapshot and on game end with `COALESCE` so a later write cannot clobber the values captured when the game was played. `active_games` is cleaned up within hours, but a review can land long afterwards, so the durable row has to carry the rating itself. Legacy rows with no recorded pool degrade to just the player's name rather than inventing an "Elo 0".
- Delivery is **per-recipient rather than all-or-nothing**: `recipient_id` is a foreign key onto users, so one stale id in `CHESS_REVIEW_ADMIN_IDS` would have failed the single batched insert and silently taken the victim's notification down with it. The batch is still attempted first, falling back to one statement per recipient on failure, and a total write failure is surfaced instead of reported as success. A failed inbox write can never roll back a reviewer's decision.
- The reviewer who confirms a case is no longer notified of their own decision, and an unattributed confirmation omits the reviewer instead of printing a literal "null" in the admin notice.
- The inbox is strictly scoped to the signed-in account. Because the bell renders twice (sidebar and mobile header) it shares one module-level store, so a request still in flight when the account changes now has its response discarded instead of merged — otherwise the previous account's notifications, which name opponents, games, and ratings, could appear under the new one. The same guard covers read receipts, and a dropped response leaves the new account's own fetch owning the loading state so it cannot trigger a duplicate poll.
- Added `routes/notifications.test.js` and `services/antiCheatNotifications.test.js` (both registered in the root test script). Full Vitest suite passes (43 files, 373 tests).

[2026-09-29] - Leaderboard menu entry now names every rating pool

- The More menu's Leaderboard entry still advertised only "Rapid and Unlimited ratings", so the Classical pool was easy to miss from the menu. The description is now built from `RATING_POOLS`, so it reads "See the top Unlimited, Rapid, and Classical ratings" and can never drift from the pools the leaderboard actually offers again.
- No change to the leaderboard itself: the pool dropdown, per-pool ordering, and the per-row ratings already covered Classical.

[2026-09-29] - Classical mode (30 min) with its own rating

- Added **Classical** as a fourth time control — a flat thirty minutes per player — selectable for ranked matchmaking and friendly games. Classical gets its own rating pool (`users.classical_elo`, default 1200) instead of sharing Rapid or Unlimited, so the schema version bumps to 5 and the new column rides the additive `ADD COLUMN IF NOT EXISTS` self-heal pass.
- Ranked matchmaking keeps Classical in its own queue (each time control is its own pool, so different controls never pair), and the queue-status endpoint now reports a `classical` count. The clock starts at thirty minutes with no increment.
- The Classical rating appears wherever the others do: the leaderboard's pool dropdown gains Classical and each row lists the selected pool plus the player's other two ratings, and the Home stats grid, account dropdown, and Settings account section all show it.
- Added/updated tests across `chessClock`, `ratingPools`, the leaderboard route, the matchmaking pool tests, `timeControls`, and the leaderboard/lobby UI. Full Vitest suite passes (41 files, 355 tests); all packages typecheck.

[2026-09-29] - Schema-completeness guard now scans TypeScript too

- The `db/init.test.js` guard that fails when the API queries a table `initDatabase` does not create now scans TypeScript (`.ts`/`.tsx`) as well as JavaScript. The server's real entry points (`app.ts`, `index.ts`, `vercel.ts`, `routes/*.ts`) were outside the scan, so SQL added there could have introduced a table production never creates — the one way to slip past the guarantee that every queried table is created automatically on boot/cold start. No tables or columns changed; this only widens the check.
- Audited the current schema: `initDatabase` creates 23 tables (21 business tables plus `schema_meta`), every table the server's SQL references is covered by that DDL, and `db/query.js` still force-repairs the schema and retries on `42P01`/`42703`.

[2026-09-29] - Rating-pool picker is a dropdown too

- The Leaderboard's Unlimited/Rapid switch is now a dropdown instead of a pill toggle, using the same control as the time pickers. It sits in a capped-width field so a two-option picker does not stretch across the board card, and choosing a pool still reloads the board and relabels the columns.
- Extracted one shared `select-field` component style in `index.css` and moved the ranked mode-select screen and the friendly-game lobby onto it, so every dropdown on the site looks and behaves the same.

[2026-09-29] - Time-control picker is now a dropdown

- The time-control choice on both the ranked mode-select screen and the friendly-game lobby is now a single labeled dropdown instead of a row of buttons. With three controls (Unlimited, Rapid 10+0, Rapid 10+3) a select reads cleaner and keeps the panel compact on narrow screens; each option shows the control's name and its short description so no information is lost.
- Frontend-only change: one shared `time-control-select` style replaces the old per-screen button styles, and the lobby tests drive the dropdown.

[2026-09-29] - Rapid 10+3 time control (shares the Rapid rating)

- Added **Rapid 10+3** — ten minutes with a three-second Fischer increment per move — as a third time control next to Rapid (10+0) and Unlimited, available for both ranked matchmaking and friendly games. Both Rapid variants feed the same `rapid_elo` rating pool, so results from either move the Rapid rating only.
- The server clock now understands increments: `applyMoveToClock` credits the mover's increment for completing a move (after the elapsed-time deduction and before the clock hands over), and a new `isTimedControl`/`incrementMsFor` pair replaces the hard-coded `'rapid'` checks throughout `chessClock.js`, `matchmakingService.js`, and the online create/join routes. The clock still flags the mover before any increment can apply.
- Ranked matchmaking keeps 10+0 and 10+3 in **separate queue pools** (each time-control id is its own pool), so a game always runs one consistent clock; the queue-status endpoint reports a count for every pool, including `rapid_10_3`.
- Split the client's playable controls from its rating pools: `TIME_CONTROLS` gains the new option (used by the lobby and lobby-style screen), while a new `RATING_POOLS` list drives the Leaderboard toggle so the two Rapid variants do not duplicate the Rapid board. `controlRating`, `initialClockMs`, and the live-clock hook all route both Rapid variants through the shared helpers, and the in-game info line shows the selected control's label and description.
- Added/updated tests across `chessClock`, `ratingPools`, `timeControls`, `useLiveClock`, the matchmaking pool tests, the games clock route, and the lobby/leaderboard UI. Full Vitest suite passes (41 files, 354 tests); all packages typecheck.

[2026-09-29] - Workspace constraints listed in replit.md and agents.md

- `replit.md` and `agents.md` each gained a consolidated, numbered "Workspace constraints" section so the rules that apply to every change are visible in one place instead of being scattered across sections: complex changes ship as a PR (never a direct push to `main`), no attribution trailers in commits or PRs, the mandatory dated changelog update, pnpm-only installs, registering new test files in the root `package.json` test list, `SCHEMA_VERSION` bumps and `initDatabase` DDL for database changes, no hand-editing of the Orval-generated client packages, the `minimumReleaseAge: 1440` supply-chain pin, shared `login-*` styles from `Login.css`, and the required `DATABASE_URL` env var.
- `replit.md`'s list points at the existing detail sections (Instructions, User preferences, Gotchas); `agents.md` now carries the full list alongside its changelog rules so agents see every constraint in the file they load as instructions.

[2026-09-29] - Play tab opens with a Bots vs Online choice

- The Play tab now starts on a two-option screen: **Bots** — the existing computer-opponent setup, reached after one tap — and **Online**, which jumps to the online lobby at `/online`. A game opened mid-play (including resumed `/game/:id?mode=local` links) still goes straight to the board, and the in-game "New" button returns directly to the bot setup instead of the choice screen.
- The Online entry was removed from navigation at every screen size: the mobile bottom navigation is now Home, Play, More (plus Admin for admin accounts) with its grid shrank from 4 to 3 columns (5 → 4 with the Admin item), and the desktop sidebar no longer lists "Online Play" either. The Home "Play online" card and the landing-page CTAs still link to online play.
- The two option cards stay side-by-side on every breakpoint (the mobile rule now only tightens padding/gap instead of stacking them), and the Online option is disabled with an "Offline" badge while the device is offline, matching the Home page's Play online card. The Bots option stays available.
- Added `components/PlayModeSelect.jsx` (+ its styles) and `PlayModeSelect.test.jsx`, registered in the root test script.
- Follow-up from CodeRabbit's review of PR #244: added JSDoc for the functions the diff touched (`PlayModeSelect`, `Play`, `AppHeader`) to clear its docstring-coverage warning; typecheck and tests re-verified (9/9).

[2026-09-29] - Make the pull-request rule a standing instruction in replit.md

- replit.md stated the "PR for complex changes" workflow only as a low-key bullet under User preferences, where it read as optional. It is now a top-level **"Instructions — apply every time this file is read"** section that explicitly requires a pull request for complex changes (including complicated backend changes) and forbids pushing those directly to `main`; the old User preferences bullet now points to it.

[2026-09-29] - Guard against database tables production never creates

- Added a schema-completeness guard to `db/init.test.js`: it scans every non-test server source file for SQL table references and fails if any queried table is not created by `initDatabase`'s DDL. The runtime self-heal can only recreate tables the DDL already knows about, so a query against an unlisted table would 500 in production — this turns that into a build-time failure instead.
- Audited the current schema: the DDL creates all 22 tables the API queries (plus `schema_meta`), so no missing table was found; the guard prevents the next one.
- Documented the guarantee in `replit.md` — how tables are created automatically on boot/cold start and by the query-layer self-heal, and that adding a table is the pair of a `CREATE TABLE` in `db/init.js` and a `SCHEMA_VERSION` bump.
- Full Vitest suite passes; both packages typecheck.

[2026-09-29] - Both ratings on the profile, and a real leaderboard

- Added a Leaderboard page (`/leaderboard`, linked from the sidebar and the mobile More menu) with an Unlimited/Rapid toggle. Each row shows the ranked pool's rating plus the other pool's, and the signed-in player is highlighted. This is the first leaderboard UI — `GET /users/leaderboard/top` existed but nothing rendered it.
- The endpoint now returns both ratings per row and sorts by `?timeControl=rapid|unlimited` (default untimed), reusing the same whitelisted column mapping as the rating updates; the profile endpoint (`GET /users/:username`) returns `rapidElo` as well.
- Profile surfaces show both pools: the Home stats grid gains a Rapid Rating card (the old "Rating" card is now "Unlimited Rating" and the grid uses auto-fit so four cards wrap cleanly), the account dropdown lists Unlimited and Rapid, and Settings' Account section shows both.
- Added `routes/users.leaderboard.test.js` (default/rapid ordering, unknown-control normalization, profile ratings) and `pages/Leaderboard.test.jsx` (both ratings rendered, self highlight, pool refetch, error state). Full Vitest suite passes (40 files, 335 tests); both packages typecheck.

[2026-09-29] - Rapid and Unlimited keep separate Elo ratings

- Each time control now has its own rating pool. `users.elo` stays the untimed/unlimited rating and a new `users.rapid_elo` column (default 1200) holds the rapid rating, added by the `CREATE TABLE` and a backfilling `ADD COLUMN IF NOT EXISTS`; `SCHEMA_VERSION` bumps to `4` so existing databases actually receive it. A new `services/ratingPools.js` is the single mapping from a control to its column (`rapid` → `rapid_elo`, everything else → `elo`, with unknown/missing normalized to untimed).
- Ranked results move only the pool that was played: `gameService.updatePlayerElos` now targets the control's column, so a rapid win never touches the untimed rating and vice versa. Ranked matchmaking seeds each queue entry from the rating for the requested control, so the two pools match within their own ratings instead of a shared number.
- The auth session/user payload now carries `rapidElo`, the lobby shows the rating for the control you have selected (it previously always showed the untimed rating), and friendly create/join send that per-control rating so the displayed seat rating matches the pool.
- Added `services/ratingPools.test.js` (column mapping, fallback, clamping), rapid/untimed column-routing cases in `gameService.test.js`, a `rapid_elo` schema-guard test in `init.test.js`, and `controlRating` cases in `timeControls.test.js`. Full Vitest suite passes (38 files, 328 tests); both packages typecheck.

[2026-09-29] - Rapid and Unlimited matchmaking each get their own queue pool

- Ranked matchmaking no longer runs one combined queue that is filtered at pairing time. `processMatchmaking` now reads, pairs, and drains each time-control pool independently (untimed first, then rapid), so a busy pool can never consume another pool's players or starve it of a processing pass. The per-player time-control guard stays as a defensive second layer.
- Queue status is pool-scoped end to end: `GET /api/matchmaking/status` and `GET /api/matchmaking/details` accept `?timeControl=rapid|unlimited` and return that pool's count alongside a `pools` breakdown, and `GET /api/matchmaking/check-match` now reports the caller's own pool size instead of the aggregate queue. The SQL predicate and the app-side filter both mirror `normalizeTimeControl`, so legacy or unknown control values still count as untimed.
- The waiting screen shows `Players in <control> pool: N`, kept fresh by a new 4s queue-status poll scoped to the selected control. This replaces the dead `queue_details` path, which called a non-existent `api.getQueueDetails` and so always left the count at `--`.
- Added `routes/matchmaking.pools.test.js` (status/details scoping and unknown-control normalization) and a service test proving each pool is read and paired independently. Full Vitest suite passes (37 files, 319 tests); both packages typecheck.

[2026-09-29] - Verification code screen gets its own styling

- The "Check your email" screen reused Login.css but four classes it used — `login-success`, `login-secondary-actions`, `login-link-btn`, and `login-divider-dot` — had no CSS anywhere, so the resend/cancel actions rendered as raw browser-default buttons and the "New code sent!" message rendered as unstyled text. All four are now styled: a green success banner mirroring the error banner, centered link-style buttons with hover/focus-visible/disabled states, and a dimmed separator dot.
- The code input is now a proper OTP field: large centered digits with wide letter-spacing and tabular figures, a green caret, and a softer placeholder; the mobile rule that forced `font-size: 1rem` on all text inputs now excludes it, and the field shrinks slightly on small screens.
- The page header now matches the login screen — the SVG knight logo instead of plain "PlayChess" text, an eyebrow label, and a divider — and the subtitle falls back to "your email" when no pending email is known. Error and success messages now carry `role="alert"`/`role="status"` for screen readers.
- Full Vitest suite passes (34 files, 308 tests); chess frontend typecheck is clean.

[2026-09-29] - Self-healing schema for new columns, and a version bump that ships them

- **The Rapid schema would not have reached existing databases.** `initDatabase` skips its whole DDL transaction when the stored `schema_meta` version matches the code's, and the stored version was already `'2'` in production — so the new clock columns would never have been created there, and the first create/join/move would have hit `column "time_control" does not exist`. The schema version is now `'3'` (exported so tests can't pin a stale literal), which makes the next cold start or server boot run the additive `ADD COLUMN IF NOT EXISTS` pass automatically.
- **Transactions now self-heal too.** Plain `query()` already recovered from a missing table/column (`42P01`/`42703`) by forcing a full DDL run and retrying, but `withTransaction` did not — and every game create, join, leave, matchmaking join, and match creation runs inside a transaction, so a database that predates a column would have failed those endpoints outright with a 500 (and, unlike plain queries, retried nothing). A schema-missing failure inside a transaction now rolls back, repairs the schema, and retries once from a clean transaction; every caller is pure database work, so the retry cannot double-apply side effects. Unrelated errors are still surfaced unchanged without touching DDL.
- The database is never left un-repairable when the fast path is wrong: the version is only written after the whole DDL pass commits, and the forced repair path stays as the safety net for version-table drift.
- Added `db/query.test.js` covering both self-heal paths and the rollback/release/no-retry behaviors, plus schema-guard tests pinning the clock columns in `active_games` and `matchmaking_queue` and a test requiring a version bump whenever the schema grows — so a future edit can't silently ship DDL that existing installs never receive. Full Vitest suite passes (34 files, 308 tests); both packages typecheck and the api-server bundle builds.

[2026-09-29] - Rapid mode: 10 minutes each, server-authoritative clock

- Online games can now be played as **Rapid (10 + 0)** — a flat ten minutes per player, no increment — or **Unlimited** as before. Ranked matchmaking lets each player pick their control and never pairs a timed player against an untimed one; friendly-game creators choose the control for their game alongside the color picker. Time control is stored per game and per queue entry, so the two populations can't mix.
- The clock is server-authoritative and needs no scheduler (which is what makes it correct on serverless): `active_games` stores each side's remaining ms plus the timestamp the current side started thinking, every read derives live remaining time from those values, and a move bakes the elapsed time into the mover before handing the clock over. Confirmed moves persist the new clock in the same compare-and-set update as the board, so the clock can never desync from the position.
- Flag fall ends the game immediately with the opponent winning on time, and is resolved on any read — the poll, a move attempt, or a game fetch — so a timeout finalizes even when the flagged player has disconnected and never moves again. A move that arrives after the mover's time expired is rejected and never touches the board. Timeouts finalize through `gameService.endGame`, so timed-out ranked games still get their snapshot, Elo update, KV eviction, and post-game analysis.
- The game view shows a chess clock for each player (tabular figures, active side highlighted, red under 30s) that ticks locally between polls from the server's remaining-time values, and the result line now names the outcome for both players — "wins on time", or "wins by resignation" for the opponent's resignation (previously only the resigning player saw that).
- Added `services/chessClock.js` (pure clock math), `useLiveClock` (local tick + resync), `utils/timeControls.js` (control options and clock formatting), plus route tests for clock deduction, flag fall on move, timeout resolution on read, and timeout validation on `/end`, and pairing tests proving timed and untimed players never match. New `time_control`, `white_time_ms`, `black_time_ms`, `clock_running_since`, and `end_reason` columns self-heal on existing databases. Full Vitest suite passes (33 files, 298 tests); both packages typecheck and the api-server bundle builds.

[2026-09-29] - Reactions float over the board instead of filling the chat

- Quick reactions now appear as emoji bursts that pop up over the board and float away (1.8s ease-out animation, horizontally randomized around the center so simultaneous reactions don't stack, own reactions get a subtle green glow), instead of showing up as chat lines like typed messages. Reaction messages are removed from the chat transcript entirely; real chat text is untouched. Own reactions burst immediately on tap; the opponent's arrive through the existing chat poll, with new-message detection by server message id (falling back to sender+body+timestamp) so repeated polls never re-burst old reactions. Bursts cap at 12 concurrent and expire on a 400ms prune timer independent of the poll. Respects `prefers-reduced-motion` with a static top-of-board display.
- Added `OnlineChessGame/reactionBursts.js` (pure detection/construction/pruning helpers, 9 unit tests registered in the root test script). Full Vitest suite passes (27 files, 254 tests); chess frontend typecheck is clean.

[2026-09-29] - Quick reactions are emoji, not bare words

- The online game's quick-reaction row rendered raw uppercase words (GOOD / CLAP / THINK / WOW / PARTY / SWEAT) as buttons, and tapping one sent the literal word through chat — so opponents saw apparent gibberish like "SWEAT" appear in the game UI and chat. Buttons are now chess.com-style emoji (👍 👏 🤔 😮 🎉 😅) with accessible labels, and incoming chat messages that are exactly a reaction word render as their emoji; normal chat text is untouched. The wire format (plain word over the chat endpoint) is unchanged, so this is a display-layer fix with no server impact.
- Added `OnlineChessGame/onlineReactions.js` (word→emoji map + `displayChatBody` converter, case-insensitive, prose-safe) with unit tests registered in the root test script. Full Vitest suite passes (27 files, 254 tests); chess frontend typecheck is clean.

[2026-09-29] - Hint highlights the piece to move on the puzzle board

- The puzzle Hint button now also highlights the solution piece on the board: the `from` square of the puzzle's solution move gets a gold outline alongside the existing text hint card, so solvers get a visual nudge without being shown the destination. The highlight is computed by probing the solution on the live position (never trusting a raw solution string), clears on solve/reset/new puzzle along with the text hint, and yields to the solved-state last-move outline and the solver's selected-square outline.
- The ChessBoard test mock now exposes `customSquareStyles`, and a new Puzzles page test asserts the square (c6 for the mock's Na5) is highlighted only after Hint is clicked. Full Vitest suite passes (26 files, 249 tests); chess frontend typecheck is clean.

[2026-09-29] - Random color option for friendly online games

- The friendly-game lobby now has a White / Random / Black color picker for the game creator, who was previously hardcoded to white with no choice. Random resolves to a concrete color (50/50) at creation time on the client, so the existing server seat-assignment contract (create accepts only `white`/`black`) is unchanged — no API or schema change.
- Added `resolveOnlinePlayerColor` to `utils/playerColor.js` with unit tests covering passthrough, the 50/50 roll, and fallback behavior (10 tests total in the file). Full Vitest suite passes (26 files, 248 tests) and the chess frontend typecheck is clean.

[2026-09-29] - Random color picker for bot games

- The bot-game setup screen now offers a Random color option alongside White and Black: when selected, the player's color is rolled 50/50 at game start (a fresh roll on every "New Game"), and the board orientation, saved game, and server record all use the resolved color. The choice stays symbolic until start, so nothing about the pending selection leaks into the persisted snapshot, and the seeded color only affects board orientation and seat assignment, not the engine.
- Added `utils/playerColor.js` (`resolvePlayerColor`) as the single resolution point, with unit tests covering passthrough for 'w'/'b', a 50/50 roll for 'random', and fallback behavior for unknown values. Added `PlaySetup.test.jsx` covering the three-option picker, selected/aria-pressed state, and Start-button enablement. Registered both in the root test script; full Vitest suite passes (26 files, 243 tests) and the chess frontend typecheck is clean.

[2026-09-28] - Fix the api-server typecheck failing on the CORS config import

- Fixed the pre-existing `pnpm run typecheck` failure in the api-server: `src/app.ts` reported `TS7016: Could not find a declaration file for module './chess-server/config/cors.js'`. The package compiles with `allowJs` disabled and `noImplicitAny` on, and the plain-JavaScript CORS config had no type declarations next to it, so its one static import in the TypeScript entrypoint could not be typed. Every other JavaScript route import in that file is a dynamic `await import(... as any)`, which is why this single line was the only error.
- Added `chess-server/config/cors.d.ts`, declaring the module's `corsOptions` export as the `CorsOptions` type from the already-installed `@types/cors`. This types the import properly instead of casting it away, and changes no runtime behavior.
- Verified: root `pnpm run typecheck` now passes for all three projects (api-server, chess, scripts), the full Vitest suite passes (23 files, 226 tests), and `pnpm run build` completes end to end for the first time — it previously aborted at the typecheck step before ever reaching the api-server bundle and the frontend build.

[2026-09-28] - Make the Lesson Concept card specific to the generated puzzle

- The Puzzles page's Lesson Concept card no longer summarizes the static lesson prose; it now describes the actual puzzle on the board. A new `POST /api/coach/lesson-concept` endpoint sends the generated position (FEN), side to move, theme, and the generator's hint to the same AI coach provider (Pollinations, with the connected model and free-model fallback), and asks for the concrete motif of that exact position in 1-2 sentences without revealing the solution. Output is capped server-side with the existing `trimLessonSummary`.
- Replaced the old `/coach/lesson-summary` endpoint and `summarizeLessonConcept` client call with the puzzle-scoped `getLessonConcept`.
- When the AI coach is disconnected or errors, the card falls back to a local position-aware concept built from the concrete position facts (side to move, material balance, available captures, check) plus the generator's position-specific hint, so the guidance always matches the puzzle shown instead of restating generic lesson theory.
- Added `coach.lessonConcept.test.js` (auth, validation, trimming cap, free-model fallback, 402 passthrough) and updated `Puzzles.test.jsx` to assert the concept is requested for the specific generated puzzle. Full Vitest suite passes.

[2026-09-27] - Document the ChessBoard component

- Added JSDoc for the board's position input, interaction callbacks, display options, defaults, and rendered result to address docstring coverage for the piece-rendering optimization.

[2026-09-23] - Fix the four pre-existing test failures (suite now 216/216)

- `matchmakingPolling.test.js`: updated the stale `joinMatchmaking` assertion from a bare-boolean expectation to the actual result-object contract (`{ success, playerId }`) that `useMatchmaking` has consumed since the HTTP-polling migration; the service was correct, the test asserted an old return shape.
- `engine/puzzles/puzzleGenerator.js`: fixed mate-in-1 generation throwing `Unable to generate a verified chess puzzle.` — an explicit mate request inherited the beginner/easy profiles' `allowChecks: false` gate (a mate is always a check, so every candidate was rejected), and unique mate positions are too rare to surface from random playouts. Explicit mate requests now use a dedicated unique-mate search over fresh seeds (`findUniqueMateFromStart`), bypassing the checks gate.
- `engine/puzzles/puzzleGenerator.js`: default generation no longer lets mate positions masquerade as `tactics` — a mating move scored 1000 and outranked every material gain, so seeds 1–40 could emit `type: "mate-in-1"` from a plain `generatePuzzle()` call, violating the tactics contract asserted by both the engine tests and the api-server re-export. Default generation now excludes mates entirely (`allowMate: false`); the api-server comment that mates come only from explicit requests is now true again.
- `api-server/chess-server/mailer.js`: fixed `index.vercel.test.js` and `auth.proxy.test.js` failing at import with `Failed to resolve import "nodemailer"` — nodemailer is an intentionally optional, undeclared dependency (kept external in the esbuild bundle) that the SMTP path lazy-loads and degrades gracefully without, but Vite's transform-time import analysis statically rewrote `await import('nodemailer')` and hard-failed when the package was absent. The specifier is now built dynamically (`'node' + 'mailer'` with `@vite-ignore`) so the import stays genuinely runtime-resolved; production behavior is unchanged.
- Verified: full Vitest suite passes — 23 test files, 216 tests, 0 failures.

[2026-09-23] - Tone down the AI-generated look across the UI

- Replaced every emoji icon in the interface (desktop sidebar, More page, login modal, verify-email page, user dropdown) with proper lucide vector icons in a consistent weight and size.
- Removed the glossy "AI dashboard" styling layer: gradient buttons and logo tiles are now flat solid green, glow shadows are gone, gradient-clipped text renders as a plain brand color, glassmorphism blurs were dropped from the sidebar, mobile header, and bottom nav, and the hero/final-CTA page background glows were removed.
- Removed hover-lift micro-interactions (cards and buttons no longer float on hover) and the repeated icon-in-tinted-box pattern on Home stat and action cards, which now lead with plain labels and numbers.
- Rewrote the loudest marketing copy into plainer product language: hero subtitle, feature blocks, app promo, final CTA, login/welcome headings, Home quick-action descriptions, and Settings subtitle.
- No routes, tests, or functionality changed; the full Vitest suite passes.

[2026-09-22] - Make CORS test's Vercel origin fixture independent

- Review follow-up on `chess-server/config/cors.test.js`: the `VERCEL_PROJECT_PRODUCTION_URL` fixture now uses a distinct bare host (`chess-com-app-preview.vercel.app`) instead of mirroring `FRONTEND_URL`, so the bare-host-to-`https` normalization assertion independently validates the Vercel allowlist path; unrelated env vars are now removed with `delete` instead of being set to `undefined`.

[2026-09-22] - Fix production login 500 (CORS origin rejection)

- `chess-server/config/cors.js` no longer throws `Origin is not allowed by CORS` from the `origin` callback; disallowed Origins now fail closed via `callback(null, false)` so the cors middleware forwards no error to Express and browser logins no longer end in `500 Internal server error. Please try again later.`
- Requests without an Origin header (curl / server-to-server) still reach the API, allowlisted Origins (`FRONTEND_URLS` / `FRONTEND_URL`) and same-deployment Vercel Origins (`VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL` with `https://` normalized when the scheme is missing) keep working, and arbitrary Origins are never reflected.
- Added `chess-server/config/cors.test.js` covering the login OTP path with an allowlisted Origin (400 missing email, not 500), disallowed and missing Origins (no Internal server error), and OPTIONS preflight/fail-closed behavior.

[2026-09-21] - Guest access messaging for protected pages

- Kept guests on the Puzzles, Clubs, and Game Archive routes with a clear login-required message and login action instead of immediately redirecting them to the login page.

[2026-09-21] - Mobile navigation and landing optimisation

- Reworked the mobile app header and bottom navigation with compact typography, consistent vector icons, current-page semantics, larger touch targets, full safe-area support, and no overlap from the floating Feedback control.
- Reordered and resized the mobile landing hero so the primary message and actions appear before the interactive board, reduced oversized feature boards, and removed unused bottom-bar spacing.
- Restored pinch-to-zoom and made the on-screen keyboard resize the viewport instead of covering focused content.

[2026-09-12] - Polling migration code-review fixes

- Draw offers are stored atomically (no double-offer race), only seated players can read a draw offer or a game's chat room, and a draw response no longer confirms a lost offer on storage failure.
- Presence: a user is only marked offline after the last mounted consumer stops its heartbeat, and the in-memory heartbeat is respected when Redis has no entry.
- Gameplay: polling continues until the server-confirmed terminal snapshot (winner, profile/Elo fetch) is applied; resign clears recovery state only after the server confirms; Leave is now available after draws.
- Guests see chat disabled in online games (no chat polling, no send input).

[2026-09-12] - Realtime over HTTP (replaces Socket.IO)

- Online play no longer needs a Socket.IO server: draw offers/responses, resignations, in-game chat, and friend/opponent presence now run over the same HTTP polling as moves and game state, so realtime play works on Vercel.
- In-game chat now persists to the server and survives a refresh; opponent online status and post-game rating change come from server polling.

[2026-09-12] - Restore api-server build (fair-play SQL quoting)

- Fixed the fair-play report insert and integrity-reports query in `chess-server/routes/games.js` where single-quoted SQL values (`'open'`) sat inside single-quoted JS strings, breaking the api-server esbuild bundle and every production deployment. Switched the JS delimiters to double quotes; SQL wording is unchanged.

[2026-09-11] - Install agency testing skills

- Added the Test Automation Engineer, Evidence Collector, Test Results Analyzer, and Reality Checker prompts under .agents/skills/agency-testing/ for deployment validation.
- Documented the Vercel target at https://chess-com-app.vercel.app and the repository's build/test commands in the skills index.

[2026-08-20] - Terms and privacy in Settings

- Moved the Terms of Service and Privacy Policy content into the Settings page under a dedicated Terms & Privacy section.
- Removed separate sidebar legal links and redirected legacy `/terms` and `/privacy` URLs to the corresponding Settings sections.
- Made Settings available to guests so legal content remains accessible from login and landing page links.

[2026-08-20] - Coach feedback dismiss accessibility

- Added an explicit accessible name and non-submit type to the coach feedback dismiss control so screen reader and keyboard users can identify it reliably.

[2026-08-14] - Mobile layout optimisation

- Restored the mobile header display in the app shell, added safer bottom navigation spacing for touch and safe-area devices, and removed the reserved bottom-nav gap on game routes that hide it.
- Tightened the in-game mobile layout so the board scales against small viewport height, player bars and move history use less vertical space, and the sidebar remains within the phone viewport width.
- Refined Home mobile spacing and touch card sizing so stats and quick actions feel denser without clipping behind the bottom navigation.

[2026-08-12] - Unexpected error reporting

- Improved the unexpected-error screen with readable error and component-stack details.
- Added a Copy error report action that includes the URL, timestamp, error message, and component stack, with copied/failed feedback.
- Added an ErrorBoundary regression test covering displayed details and clipboard copying.

[2026-08-12] - Landing page layout alignment

- Fixed feature-board labels being stretched to full-board size by restricting board sizing to the actual ChessBoard wrapper.
- Positioned feature labels as compact bottom-left overlays and kept the hero live indicator in a dedicated row below the board.
- Verified desktop and mobile layouts have no horizontal overflow; the chess frontend production build passes.

[2026-08-12] - Landing page layout cleanup

- Fixed the root landing page feature-board labels so they render as compact overlays instead of being stretched across the full chessboard.
- Corrected the hero live-preview layout, stats-bar alignment, centered desktop promo cards, and mobile navigation selectors.
- Verified with a clean chess frontend production build and desktop/mobile layout measurements with no horizontal overflow.

[2026-08-12] - Conservative refactor: remove dead API methods

- Removed four unreferenced methods from `services/api.js`: `login`, `getUser`, `getClub`, `leaveClub`. Verified via repo-wide usage analysis (no `api.<method>()` callers and no destructured imports) that they had zero consumers across the app.
- Behavior-preserving: the default `api` export still handles every endpoint the UI actually calls. Verified with the full Vitest suite (231/231 passing) and a clean Vite production build.

[2026-08-10] - Opening explorer feature

- Added a public Opening Explorer page (`/openings`) with an interactive SAN move tree: search box, opening roots list with ECO + name, live board from the current FEN, breadcrumb/move path navigation, a Back button, and per-move white/draw/black win-rate bars with game counts.
- Added a chess.js-validated embedded opening book (`api-server/src/chess-server/openings/openingBook.js`) seeded with the major encyclopedic openings (King's Gambit, Queen's Gambit, Ruy Lopez, Italian Game, Sicilian Defence Open/Najdorf/Dragon/Scheveningen, French, Caro-Kann, Scandinavian, English, London System, Indian Defences). Every SAN is verified legal when the tree is built and re-validated before it is served.
- Added API endpoints: `GET /api/openings` (roots), `GET /api/openings/children?fen=...` (legal continuations + named book position), and `GET /api/openings/search?q=...` (case-insensitive name/ECO search). All are public and unauthenticated.
- Added an idempotent `openings` table (with `idx_openings_fen` unique index, `parent_fen` and `eco` indexes) to the self-healing DB schema init.
- Added client API helpers `getOpeningRoots()`, `getOpeningChildren(fen)`, and `searchOpenings(q)` using the existing Bearer-token `request()` helper.
- Registered the lazy-loaded `/openings` route in the app shell, added sidebar + mobile nav entries and a Home quick-action card.
- Added unit, route, and page smoke tests covering book integrity, endpoint contracts, and the page render/navigation/search flows.
[2026-08-10] - Lessons feature

- Added a curated learning catalog of 8 beginner/intermediate lessons (piece development, center control, king safety & castling, pins, knight forks, skewers, back-rank threats, checkmate patterns), each with instructional prose, a rendered example board, and related puzzle themes.
- Added a `/lessons` page listing lessons grouped by difficulty with per-lesson progress, a detail view with the example position and explanation, and a "Practice" action that jumps to the tactical trainer.
- Added per-user lesson progress: `GET /api/lessons`, `GET /api/lessons/:id` (public), `GET /api/lessons/progress`, and `POST /api/lessons/:id/progress` (authenticated), backed by idempotently seeded `lessons` and `lesson_progress` tables.
- Added a Lessons quick-action card on Home and desktop sidebar / mobile bottom-nav entries.

[2026-08-10] - Codebase cleanup: remove dead code

- Removed 55 unused shadcn/ui components plus orphaned helper hooks (`use-toast`, `use-mobile`) and `lib/utils.ts` that only served them.
- Removed unreferenced components/pages (`EnhancedNavigation`, `GuestBlocked`, `NavigationHints`, `QuickNav`, `CloudFlare`) and unused hooks (`useSwipe`, `useKeyboardNavigation`).
- Removed duplicate stale entrypoints (`App.tsx`, `main.tsx`) and dead server modules (`db/migrations.js`, `services/neonAuth.js`).
- Fixed `BotSelector.test.jsx` importing a non-existent `COACH_BOT` export.
- No functionality changed; verified via full test suite, typecheck, and production build.

[2026-08-09] - Secure incomplete bot-game resume flow

- Direct visits to `/play` now always open the bot setup screen instead of automatically redirecting into the latest saved game.
- Added a Home resume card labeled “Complete this game?” for the latest in-progress local bot game.
- Secured latest-game and explicit game-state lookups with the authenticated user ID instead of mutable usernames.
- Added player IDs to the resume response so Home identifies the opponent reliably.

[2026-08-08] - Add free Pollinations coach fallback

- Added a configurable `COACH_FREE_MODEL` fallback for coach requests that receive an affordability or balance HTTP 402 from the primary Pollinations model.
- Included the primary and fallback models in new Pollinations authorization requests and documented the behavior.
- Updated the coach connection and status messaging to explain the free fallback.

[2026-08-08] - Fix Play mobile viewport overflow

- Constrained the Play page, setup card, and bot selector grids to shrink within their flex parent and narrow mobile viewport.
- Added root minimum-width safeguards so the Play setup remains fully visible without horizontal scrolling on small screens.

[2026-08-08] - Fix ReferenceError in Play.jsx

- Added missing `isLoggedIn` destructuring from `useUser()` in `src/pages/Play.jsx`.


[2026-08-05] - Settings UI modernization and desktop nav fix

- Fixed the desktop on which both the left sidebar and the bottom navigation bar appeared at the same time. The mobile media query (`max-width: 768px`) was incorrectly forcing `.sidebar-nav` to `display: flex` and hiding `.bottom-nav`; corrected it so mobile shows the bottom nav only, and the desktop rule (`min-width: 769px`) keeps the sidebar and hides the bottom nav. Desktop now uses `flex-direction: row` so the sidebar sits beside main content, and the mobile header stays hidden on desktop.
- Reworked the `Settings.jsx` page to use a consistent card-based layout with icon-adorned section headers, `lucide-react` section icons, SettingRow rows that pair a label/description with the appropriate control, theme swatches, and grouped action buttons. Theme swatch buttons now expose `aria-pressed` for the active theme, and the `Toggle` control accepts a `label` prop applied as the checkbox `aria-label` so every toggle has an accessible name.
- Added a sleek modern polish layer to `Settings.css`: glassy section cards with subtle borders and shadows, accent bars on section headers, gradient toggle tracks with smooth transitions, refined hover micro-interactions, and consistent radius/spacing rhythm using the app's design tokens. Added a `:focus-visible` outline on the volume slider so keyboard users can see when it is focused.
- Addressed CodeRabbit review feedback for the in-scope settings and navigation changes: restored `aria-pressed` on theme buttons, added an accessible `aria-label` to each `Toggle`, and added a `:focus-visible` outline on the volume slider.
- Apply the desktop `.app { height: 100dvh }` rule so the sidebar sits beside `main` and `main`'s `overflow-y: auto` provides an independent scroll area on desktop.


[2026-08-05] - Auth and route consistency

- Replaced the dead /game-history landing links with the implemented /history route.
- Preserved sign-up intent by routing /signup to the shared auth screen in account-creation mode.
- Kept the responsive landing navigation and CTA fixes from the deployment audit.


[2026-08-05] UI consistency fixes

- Fixed landing-page Train, Watch, Community, Game Archive, and master-games links to use the implemented /history route instead of the dead /game-history path.
- Kept /signup as a route that redirects to the shared authentication screen in account-creation mode.
- Preserved the responsive landing navigation and CTA fixes already applied during the deployment audit.
## [2026-08-03] - Subtle Chess.com-Inspired Theme

### Changed

- Kept the existing navigation and layout intact while preserving the dark green Chess.com-inspired palette.
- Removed the heavier branding, extra gradients, and icon treatment so the theme remains understated.

## [2026-08-03] - Mobile Layout Optimization

### Changed

- Added safe-area-aware mobile header and page spacing so iPhone-style insets do not overlap content or navigation.
- Reserved space below local games for the fixed mobile action bar, including extra clearance on narrow phones where controls wrap.
- Reworked mobile game actions into responsive grids with compact-phone sizing and ellipsis-safe labels.
- Let mobile game review panels use the full-page height for scrolling instead of trapping reports in a half-viewport panel.
- Made mobile history actions full-width and touch-friendly, and kept lobby/history content clear of the bottom navigation.

## [2026-08-02] - Conservative Cleanup Refactor

### Changed
- Removed unused `useUser` import and unused `logout` context access from `GuestBlocked.jsx`.
- Removed unused default `React` imports from the ELO/Win rate chart components while retaining named imports.
- Removed the debug `console.log` block from `GameHistory.handleViewGame`, retaining move normalization and navigation.
- Hoisted the `unable to connect` error check into a single computed value in `LobbyUI.jsx`.

## [2026-08-02] - Pollinations Coach Prompt Flow

### Fixed
- Restored the Pollinations AI coach prompt after username completion.
- Added a persisted, per-user prompt gate for existing accounts and repaired the settings API client methods used to record the one-time display.
- Fixed failed OAuth handling, authenticated settings access, login redirects, and modal accessibility.

## [2026-08-01] - Online Game Review Fixes

### Fixed
- Validated automatic draw reasons against authoritative chess state and move history before completing online games.
- Added timeout protection to online-game completion requests.

## [2026-08-01] - Address AI Review Findings for Online Game Completion

### Fixed

- Classified automatic online draws as insufficient material, threefold repetition, fifty-move, or seventy-five-move outcomes before server synchronization.
- Validated automatic draw reasons against the authoritative server position and replayable move history.
- Added an eight-second timeout to terminal-game requests so a hung network call cannot block completion indefinitely.

## [2026-08-01] - Stable Online Game Completion and Join Races

### Fixed

- Added an idempotent server-authoritative terminal-game endpoint so checkmate, stalemate, resignation, and draw outcomes persist for both players.
- Prevented duplicate socket terminal events and concurrent friendly-game joins from corrupting seats.
- Added active-game result and move-count schema compatibility and ignored stale real-time snapshots on the client.
- Added strict terminal-result validation so clients cannot claim an agreed draw through the automatic game-end path.
- Made terminal completion tolerate an already-lost CAS response without throwing a 500.
- Added self-healing migration for move_count on databases created before the online move protocol.

## [2026-07-31] - Key-Value Persistence Packaging and Coverage

### Added
- Declared `@upstash/redis` as a direct dependency of the API server so production/serverless builds resolve the online-game KV adapter without relying on workspace-level hoisting.
- Added configuration coverage for disabled credentials, partial credentials, supported Upstash environment-variable aliases, and memoized client lifecycle.
- Added normalization coverage for JSON-encoded KV responses and malformed stored values.

### Fixed
- Made KV state normalization tolerate REST adapters that return serialized JSON while safely rejecting malformed values.

## July 27, 2026 - Varied Procedural Puzzle Compositions

### Changed

- **Responsive puzzle generation**: Moved procedural composition into a Web Worker with a bounded search budget and cheap king-distance rejection so unlucky seeds cannot block the puzzle UI.
- **Race-safe puzzle navigation**: Added generation request tokens and disabled Skip/Reset while loading so overlapping worker responses cannot overwrite newer puzzle state.
- **Bounded failure handling**: Added a five-second worker timeout and explicit board-state resets when fallback generation reuses the current puzzle.

- Replaced the two-template puzzle shuffler with seeded procedural mate-in-one composition, producing different piece combinations and layouts while retaining legality and unique-solution validation.
- Added regression coverage requiring distinct positions, varied material layouts, and multiple tactical themes across generated sessions.

## July 26, 2026 - Dynamic Puzzle Generation

### Added

- Replaced the fixed puzzle rotation with an on-demand procedural generator that transforms vetted tactical motifs, verifies legal positions and a unique mate-in-one, and creates a fresh puzzle after solve, skip, or reset.

# Changelog
## [2026-07-26] - Comprehensive Mobile Responsive Optimization

### Changed
- **AI review follow-up**: Kept keyboard-constrained modals scrollable, removed deprecated changelog wrapping CSS, and enforced 44px minimum touch targets for compact online-play and user controls.
- **Online Play** (`OnlinePlay.css`): 768px safe-area fallback, 390px breakpoint (lobby, mode-option, elo, game-code, match-found), 360px breakpoint (mode-option, join-form, btn-primary).
- **Chess Game** (`ChessGame.css`): 768px comprehensive rewrite (player-bar, board-wrapper, sidebar, move-history, control-buttons, bot-display), 390px breakpoint (tighter padding, move-row), 360px breakpoint (player-bar, move-row).
- **Game Bottom Bar** (`GameBottomBar.css`): Added 360px breakpoint (tighter gap, bot-avatar, gbb-btn).
- **Analysis** (`Analysis.css`): 768px rewrite (header-bar safe-area, board-wrap, panel, tabs, move-row, move-nav), 390px breakpoint, 360px breakpoint (tabs, font sizes, move-row).
- **Game History** (`GameHistory.css`): 390px breakpoint (page padding, h1, game-item, view-game-btn), 360px (h1, game-result, game-mode).
- **Settings** (`Settings.css`): 390px breakpoint (h1, setting-info, account-value), 360px (padding, min-height 44px buttons).
- **Puzzles** (`Puzzles.css`): Added 768px+390px+360px breakpoints (puzzles-title, board-wrap, side-card, status-value, puzzle-action).
- **Terms** (`Terms.css`): Added 390px+360px breakpoints.
- **Changelog** (`Changelog.css`): Added compact 640px/390px/360px layouts and robust wrapping for long technical release notes to eliminate horizontal overflow.
- **Login Modal** (`LoginModal.css`): Added 360px, keyboard-open `@media (max-height: 600px)` bottom-sheet style.
- **Set Username Modal** (`SetUsernameModal.css`): Added 480px bottom-sheet+safe-area, 360px compact, keyboard-open 600px.
- **Bot Selector** (`BotSelector.css`): 390px breakpoint (2-col grid, min-height), 360px (bot-avatar).
- **Play Setup** (`PlaySetup.css`): 390px breakpoint, 360px (tighter card padding).
- **Elo Slider** (`EloSlider.css`): Added 768px+390px mobile breakpoints.
- **Feedback Panel** (`FeedbackPanel.css`): 360px breakpoint refined, 320px breakpoint (tighter trigger, modal, type-btn).
- **Coaching Tip** (`CoachingTip.css`): Added 390px+360px breakpoints (padding, font sizes, 44px touch target on dismiss).
- **User Badge** (`UserBadge.css`): Added 360px breakpoint (tighter padding, avatar, elo, dropdown items).
- **Guest Blocked** (`GuestBlocked.css`): Added 390px+360px breakpoints (container, icon, title, description, target, btn).
- **Win Rate Chart** (`WinRateChart.css`): Added 390px+360px breakpoints (container, title, legend, stat-item).
- **Elo Progress Chart** (`EloProgressChart.css`): Added 390px+360px breakpoints (container, title, legend, tooltip-elo).
- **Game Analysis Modal** (`GameAnalysis.css`): Added 390px+360px breakpoints (full-screen modal, safe-area header, smaller fonts, max-height).
- **Quick Nav** (`QuickNav.css`): Added 360px breakpoint (overlay, header, 44px close-btn, item, footer).
- **Navigation Hints** (`NavigationHints.css`): Added 390px+360px breakpoints (overlay, modal, header, content, hint items, kbd).

### Preserved
- All existing gameplay, navigation, and feature behavior
- Touch target minimum: 44px enforced across interactive elements
- Font sizes >= 16px on inputs to prevent iOS zoom

## [2026-07-26] - AI Review Hardening

### Fixed
- Hardened authoritative online play after AI review: normalized game and player identities, consistent move history, awaited KV operations, correct async move drops, stale matchmaking event rejection, move-request timeouts, and stable socket concurrency tests.

# Changelog
## [2026-07-26] - Durable KV Persistence for Online Play

### Added
- **`onlineGameKv` service**: Upstash/Vercel REST KV layer for fast active-game lookups. Uses `KV_REST_API_URL`+`KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL`+`UPSTASH_REDIS_REST_TOKEN`. Gracefully disabled when credentials are absent.
- **Route-level KV tests**: Mock KV at route boundary. Tests stale-KV vs DB comparison, status compatibility, missing-KV repopulation, DB-outage fallback, and move write-through assertions.

### Changed
- **Write-through KV**: Active game create, join, move, and leave/end persist to KV after DB CAS. PostgreSQL remains source of truth.
- **GET by-code with stale-KV guard**: Polling endpoint checks KV first, compares `move_count` and status compatibility against `active_games`; when statuses differ DB is authoritative. Falls back to `games` table — stale non-playing KV no longer shadows a completed games row.

## [2026-07-26] - HTTP-Only Online Moves (No Optimistic Commit)

- **Authenticated account moves**: The HTTP move endpoint now requires a valid Bearer session and rejects missing, expired, or identity-mismatched credentials before reading or changing game state.

### Added
- **`api.postMove()`**: Submits moves via `POST /api/games/:gameId/move` with Bearer token from localStorage.
- **Endpoint tests**: Server-side tests for the HTTP move endpoint, active-games-first query, and KV behavior.

### Changed
- **Online moves are HTTP-only**: `useGameCore.makeMove` sends an HTTP POST instead of socket `make_move`. Input is locked during the request; board updates only from the server response. No optimistic commit.
- **Polling is primary**: 1.5s polling detects opponent moves by `move_count` advancement. Overlapping polls prevented; stops on game end.
- **Socket cleaned up**: Removed `move_ack`/`move_error` listeners. Socket.IO kept for chat, draw, resign, game-end, and reconnect.

## [2026-07-26] - Online-Play Reliability Pass
- Added a root Vitest test command and test dependencies so online-play reliability tests run consistently.

### Fixed
- **Async move/drop handling + duplicate prevention** (`useGameCore.js`, `OnlineChessGame.jsx`): Added a synchronous `moveInFlightRef` that blocks duplicate move submissions from rapid double-clicks or drag-and-drop. `handlePieceDrop` now checks this ref before allowing any move. `makeMove` is guarded end-to-end — the ref is set before the optimistic board update and cleared after the server round-trip.
- **Rollback/rehydrate on rejected moves** (`useGameCore.js`): When `api.saveGame()` fails, the component now rehydrates from the server via `api.getGameByCode()`. If the server is also unreachable, the optimistic move is rolled back by restoring the previous game state and move history. A transient error message is shown and auto-clears after 4 seconds.
- **Matchmaking cancel is immediate + immune to late events** (`useMatchmaking.js`, `OnlinePlay.jsx`): Cancel now resets UI state synchronously before the async `leaveMatchmaking` call. A `generationRef` counter is incremented on every start/cancel; stale `match_found` events arriving after a cancel are discarded. The async leave is fire-and-forget so it never blocks the UI.
- **Matchmaking cleanup on unmount** (`useMatchmaking.js`): The cleanup effect now calls `leaveMatchmaking` and `leaveMatchmaking` on the active player ID ref, preventing zombie queue entries when navigating away mid-search.
- **LoginModal close loop** (`OnlinePlay.jsx`): After successful OTP verification, the `onClose` callback now clears `pendingMode` and only re-triggers mode selection if the user is already logged in. This prevents the modal from re-opening in a loop.
- **Pending guards on create/join** (`OnlinePlay.jsx`): Added synchronous guards and loading state to prevent double-submission on rapid clicks. Buttons are disabled while the API call is in flight.
- **Friendly creator synchronization** (`OnlinePlay.jsx`): Creator waiting view now polls every 3s to detect when an opponent joins, automatically transitioning to the playing view.
- **Stale draw state cleared** (`OnlineChessGame.jsx`): `drawOffered` is now cleared on game end, opponent moves, draw accept/decline, resignation, and leave — preventing stale UI.
- **Polling requests use configured API base** (`matchmakingPolling.js`): All hardcoded `/api/` fetch paths now use `API_BASE_URL` from `apiBase.js`.

### Changed
- **useMatchmaking hook API**: Removed `playerId`/`setPlayerId` state in favor of `activePlayerIdRef`. Added `generationRef` for stale-event immunity.

## [2026-07-26] - Server-Authoritative Move Validation & CAS Concurrency Safety
- **Transport reconciliation**: Socket moves no longer race the HTTP fallback; missing acknowledgements first reconcile server state, and all move rejection events carry the game ID so the correct board rolls back.

### Added
- **Server-authoritative single-move validation** (`gameHandlers.js`): `make_move` validates exactly one new legal move against the server's stored FEN instead of replaying the full client history. Server applies the move on a fresh Chess instance from its own state.
- **Compare-and-set DB updates** (`gameService.js`, `init.js`): `updateGameStateCAS` uses `WHERE move_count = $expected` so simultaneous moves cannot overwrite each other. Added `move_count` column to `active_games`.
- **`move_ack` / `move_error` events** (`gameHandlers.js`, `socket.js`): Server emits `move_ack` on CAS success and `move_error` on rejection. Client uses `move_ack` to confirm server acceptance.
- **Client ack-gated in-flight lock** (`useGameCore.js`): `moveInFlightRef` held until `move_ack` arrives (5s timeout) when socket is connected. Falls back to immediate release when socket is disconnected.
- **Normalized player identity for reconnects** (`utils.js`): `verifyPlayerAuth` and `resolveMatchMoveOwner` use `userIdFromPlayerId` to normalize `user_<uuid>`, `user_<uuid>_<suffix>`, and bare UUID formats.
- **Tests**: CAS update tests, `verifyPlayerAuth` normalization tests, and frontend `moveHistory` helper tests.

## [2026-07-24] - Chess.com Theme Overhaul: Every Page Themed

### Changed
- **Centralized token aliases**: Added chess.com semantic aliases (`--chesscom-*`, `--move-best`, `--move-blunder`, etc.) to `index.css` so all pages share consistent color references without hardcoded fallbacks.
- **Branding consistency**: Renamed sidebar logo "Chess.com App" → "PlayChess", updated login eyebrow, HTML `<title>`, and `getTitle()` route mapping to use the unified brand name.
- **Puzzles page**: Replaced fallback `--chesscom-bg`/`--chesscom-card`/`--chesscom-text` color variables with canonical tokens (`--bg-page`, `--card`, `--text-primary`, etc.) for consistent theming.
- **Not-found page**: Replaced Tailwind utility classes with dedicated `.not-found-*` CSS classes using the chess.com dark panel card, green accent 404 code, and "Lost Position" title.
- **Analysis page**: Added semantic move classification colors (`.move-best`, `.move-brilliant`, `.move-good`, `.move-book`, `.move-inaccuracy`, `.move-mistake`, `.move-blunder`) for Game Review move lists.
- **Changelog page**: Restyled as a "release scorebook" with `--card` surfaces, `--border` separators, green markers on list items, and updated sidebar version pills.
- **Terms/Privacy pages**: Restyled as "chess handbook" pages with a green top accent bar, `--card` surface, green-accent section headers, and refined typography.
- **CloudFlare page**: Extracted inline styles into `CloudFlare.css` with a themed card, green accent bar, and proper token usage.

### Fixed
- **Puzzles route JSX tag mismatch**: Corrected a stray `}` in the Puzzles `<Route>` element in `App.jsx` that produced a JSX parse warning on build.
- **Changelog CSS token drift**: Unified remaining `--color-*` sidebar selectors to use `--bg-surface-2`, `--border`, `--text-primary`, `--text-muted` directly.
- **CodeRabbit review fixes (PR #136)**: Completed PlayChess branding in the mobile header and login copy, and removed the duplicate `Fixed` heading below.

- **/puzzles route 404 / black screen**: The `/puzzles` link in the landing and navigation pointed to a route that did not exist in `App.jsx`, so React Router matched nothing and the app shell rendered an empty (dark) main area — appearing as a black screen. Added a new auth-protected `Puzzles` page (`src/pages/Puzzles.jsx` + `Puzzles.css`) inside `ProtectedRoute` (consistent with `/settings`), and registered it inside the shared `AppShell` layout. Also added a `Puzzles` entry to the bottom mobile nav and the `getTitle()` mapping so the route renders with a proper title.
- **Catch-all 404 for unknown routes**: Added a `*` catch-all route rendering the existing `not-found.tsx` 404 card, so any future dead link shows a clear "Page Not Found" page instead of a blank/black main area.

### Added
- **Tactical Trainer feature**: New `/puzzles` page with an embedded, chess.js-validated set of starter positions, drag-to-move validation against the puzzle solution, hint highlighting, skip/next controls, session statistics (solved, current streak, best streak), wrong-move board reset, and cancellation of delayed transitions on skip/reset.


## [2026-07-15] - Auth Startup Gate Fix

### Fixed
- **Login startup gate removed**: Fixed login requests getting stuck behind a serverless database warm-up gate that returned "Auth service is starting. Please try again in a moment." indefinitely. Auth routes now use the existing lazy database initialization path so users receive the real auth response instead of a stale startup message.
- **Non-blocking auth warm-up retained**: Serverless deployments still start a background database warm-up and mark the shared database readiness flag on success, but failures no longer block login requests; auth handlers retry initialization on demand.

## [2026-07-16] - Restore Neon Auth Native Email Verification with Retries

### Fixed
- **Restored Neon Auth native email verification flow**: Modified `/api/auth/*` endpoints in `routes/auth.js` to proxy OTP requests to the Neon Auth API (`NEON_AUTH_BASE_URL`), allowing native email OTP generation and delivery without relying on a local/custom email mailer.
- **Added robust retry logic in proxying**: Built `proxyToNeonAuth` with 3 retries and exponential backoff (delaying 500ms, 1000ms, and 2000ms) on HTTP 5xx errors and connection/network failures to prevent login errors on transient service glitches.
- **Detailed error surfacing**: Hardened error handling to gracefully catch exhausted retries and surface detailed, underlying error messages (such as exact HTTP statuses and network exceptions) back to the client UI to make future debugging clear and friction-free.

## [2026-07-15] - Auth Routing and Serverless Startup Hardening

### Fixed
- **Login route prefix drift**: `api/[...path].js` now normalizes known Vercel catch-all API requests so Express receives `/api/...`, whether the platform forwards `/api/auth/...` or strips the function prefix to `/auth/...`. The normalizer leaves unrelated paths untouched and preserves `/api` / `/api?...` exactly, preventing login and OTP endpoints from regressing into 404/405-style routing failures.
- **Serverless auth cold starts**: `/api/auth/*` requests now lazily run the database initializer on Vercel before hitting OTP/session handlers. This keeps the self-hosted OTP tables and columns self-healing even when the serverless entry point does not start the standalone listener.

## [2026-07-12] - Restore Self-Hosted OTP Fallback

### Fixed
- **Login restored after Neon Auth env wipe.** `/api/auth/email-otp/*` routes 404'd with "Auth service unavailable" once `NEON_AUTH_BASE_URL` was cleared in Vercel (2026-07-11). `routes/auth.js` now runs a fully self-hosted OTP flow (hashed `verifications` table, scrypt code, 30s cooldown, 5-attempt cap) so login works with **zero** Neon env vars.
- **No more "Auth service unavailable" on the client.** All `/api/auth/*` handlers always return `{error:{message}}` JSON, including on proxy failures and uncaught throws. Previously a Neon upstream 404 surfaced as 404 + "Auth service unavailable. Please try again." on the user.

### Added
- `artifacts/api-server/src/chess-server/mailer.js` reinstated with Resend (primary, when `RESEND_API_KEY` is set) → SMTP (optional, lazy-loaded) → dev console-log fallback. Without any mailer in non-production (`NODE_ENV !== 'production'` or `OTP_DEV_LOG=1`), OTP codes are logged to the server console so dev sign-in still works; in production, the route reports a delivery error instead of fake-success so the raw code is never leaked.
- `api/[...path].js` strips the leading `/api` from the request URL when running on Vercel (gated on `process.env.VERCEL`) so the Express app's `/api/...` mounts still match under the serverless rewrite; standalone dev mode is unchanged.

### Changed
- `sign-in/email-otp` mints a local `sessions` row via `createSession` from `chess-server/auth.js`; `send-verification-otp` and `resend` write to the existing `verifications` table directly. No schema changes; existing `users` / `sessions` tables unchanged.
- `session` and `update-username` are local-only — they read and write the local `users` and `sessions` tables directly. There is no Neon forwarding in this path.

## [2026-07-10] - Neon Auth Email Verification

### Changed
- **OTP email delivery is now handled by Neon Auth (Better Auth)**, not by Resend or the project's own `mailer.js`. OTP send and code storage run on Neon's hosted auth service; the local Express server proxies requests using `NEON_AUTH_BASE_URL` and creates local sessions via `mintLocalSession`.
- Deleted `artifacts/api-server/src/chess-server/mailer.js`. Removed `nodemailer` from `artifacts/api-server` runtime dependencies.
- Replaced the custom 6-digit OTP storage (`verifications` + `sendOtpEmail`) in `routes/auth.js` with a thin Express proxy that forwards to the Neon Auth API.

### Added
- `routes/auth.js` now proxies OTP requests to the Neon Auth service at `NEON_AUTH_BASE_URL`. On successful sign-in, the user is created in the local `users` table and a session is mirrored into the local `sessions` table via `mintLocalSession` so existing routes (matchmaking, games, coach) keep working.
- Bearer-token auth on `/api/auth/session` and `/api/auth/update-username` for clients that already have a token.

### Notes
- Configure `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` in Vercel environment variables for Production and Preview.
- Configure the email provider (Resend or Neon shared) in the Neon Auth dashboard so codes are actually delivered.

## [2026-07-09] - OTP Endpoint Reliability Fix

### Fixed
- **OTP endpoint 500 in dev/test**: `mailer.js` now falls back to console logging when no mailer configured instead of throwing. This matches README contract and prevents 500 on `/api/auth/email-otp/*`.
- **OTP send invalidates previous code on failure**: Reordered `sendOtp()` to send email BEFORE DB writes, preserving existing valid codes if mailer fails and avoiding cooldown lockout with no code.
- **Cooldown query**: Now checks only non-consumed, non-expired verifications, allowing immediate re-request after successful verification.
- **Cold-start race in app.ts**: Changed `loadChessRoutes()` from fire-and-forget to top-level await and added JSON error handler, fixing intermittent 404/500 on `/api/auth/*` during cold start.

## [2026-07-09] - In-Game Progress Survives Refresh

### Fixed
- **Bot / local games reset on refresh**: Progress (moves, FEN, bot, color) is persisted to `localStorage` after every move and restored on reload. Logged-in users still also save to the database.
- **Online matches lost on refresh**: Session + board state survive hard refresh; client re-joins the socket room and hydrates from local cache then server/DB.
- **Refresh ended online games**: Disconnect no longer closes the match when sockets drop; only leave / resign / game-over ends a game. Rejoin rebinds the player's socket.

### Added
- Client `gamePersistence` helpers and missing online game API methods on the frontend client.

## [2026-07-09] - Login 500 Fix (OTP flow)

### Fixed
- **Request failed (500) on login/OTP**:
  - Wrapped all `/api/auth/*` OTP handlers (`send-verification-otp`, `resend`, `sign-in/email-otp`, `update-username`) in try/catch to always return proper JSON `{error:{message}}` instead of letting errors produce default Express HTML/empty 500 responses.
  - Added top-level Express error middleware in `chess-server/index.js` to guarantee JSON 500 responses for any uncaught route errors.
  - Hardened `hashCode()`: correctly converts stored hex `salt` to Buffer before `scryptSync`, and safe-guarded `timingSafeEqual` (length + try/catch) to prevent crypto comparison crashes.
  - Added duplicate-key race handling + try/catch in `findOrCreateUser` (email/username uniqueness).
  - Improved error logging and user-facing messages for OTP send/verify failures.
- **VerifyEmail resend bug**: fixed incorrect assumption that pending data always contains `username`; now falls back to context `pendingOtpEmail`.
- **Session creation**: added defensive `|| null` for `req.ip` / userAgent (some serverless proxies omit them).

## [2026-07-06] - Auth Failsafes & Robust Proxy

### Fixed
- **OTP Send Failures**: Implemented a "Smart Auth Bridge" that automatically detects and retries different OTP flow types (`sign-in` vs `email-verification`) if the initial request fails.
- **Proxy Transparency**: Added forwarding for `X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For` headers to ensure the upstream auth service correctly identifies the application domain and preserves CSRF state.
- **Improved Error Diagnostics**: Enhanced server-side logging and error message relaying to provide more clarity on bridge failures.


## [2026-07-06] - Auth Hardening & Error Reporting

### Fixed
- **OTP Send Failure**: Refined the auth proxy to be more robust by safely forwarding only existing headers (Cookie, Origin) and adding detailed error messages to the response. This helps diagnose network issues or header mismatches during the sign-in flow.


## [2026-07-06] - Authentic Chess.com Theme Overhaul

### Changed
- **UI Theme Synchronization**: Overhauled global styles to use the authentic Chess.com color palette (#302e2b background, #262421 cards/sidebar, #81b64c green).
- **Typography Refresh**: Switched to 'Nunito' as the primary font to match the classic chess.com feel.
- **Layout Refinement**: Updated sidebar, landing page, and user dashboard to align with the professional, high-contrast look of the original platform.


## [2026-07-06] - Auth Logic & OTP Verification Fix

### Fixed
- **Invalid OTP Bug**: Resolved an issue where correct OTP codes were being rejected by implementing full cookie and header forwarding in the auth proxy. This ensures that Better Auth's CSRF and verification state are preserved between the "send" and "verify" steps.
- **Request Synchronization**: Added explicit `type: 'sign-in'` and `Accept` headers to the upstream auth calls to match the standard Better Auth signature.


## [2026-07-06] - Deployment Stability Fix

### Fixed
- **Dynamic Import Errors**: Implemented a global listener for `vite:preloadError` and module fetch `TypeErrors`. This ensures that if a user has the app open during a redeploy, the app will automatically refresh to load the latest asset hashes instead of crashing with a "Failed to fetch dynamically imported module" error.


## [2026-07-06] - Mobile Optimization & react-chessboard v5 Final Fix

### Added
- **Mobile First Responsive Design**: Implemented a comprehensive CSS overhaul to maximize chessboard size on mobile devices and ensure touch-friendly UI elements.
- **Adaptive Navigation**: Refined the sidebar and mobile header to use screen real estate more efficiently across all device sizes.

### Changed
- **Options API Migration**: Fully transitioned `ChessBoard.jsx` to use the `options` object as required by `react-chessboard` v5, moving all event handlers and styles into the centralized configuration.
- **Enhanced Event Mapping**: Updated `onSquareClick` and `onPieceDrop` to destructure arguments as per the new v5 object-based signature, fixing the "stuck pieces" and click-to-move issues.

### Fixed
- **Chessboard Logic**: Resolved the issue where pieces would not drop or moves wouldn't register by correctly mapping the new library API to the internal game state handlers.
- **Touch Interactions**: Added `touch-action: none` and optimized CSS for better mobile responsiveness during drag operations.


## [2026-07-06] - Ultra-Modern UI & Board Logic Fix

### Added
- **Modern Typography**: Integrated 'Plus Jakarta Sans' as the primary font for a high-end interface feel.
- **Glassmorphism Theme**: Implemented a dark space theme with translucent panels, subtle gradients, and glow effects across the entire app.

### Changed
- **UI/UX Overhaul**: Completely redesigned the Landing, Home, Login, and Play Setup pages with modern aesthetics, improved spacing, and refined interactive elements.
- **Component Modernization**: Updated `BotSelector`, `EloSlider`, `MoveHistory`, and `GameControls` with sleek, professional styling.
- **Chessboard Refinement**: Refactored `ChessBoard.jsx` to fully comply with the `react-chessboard` v5 options API, resolving the "stuck board" and interaction issues.

### Fixed
- **Board Interaction**: Corrected event handler signatures and prop mapping for `onPieceDrop`, `onSquareClick`, and `onPieceDragBegin` to ensure reliable drag-and-drop and tap-to-move functionality.

### Fixed (deploy)
- **Vercel preview build failed with `ERR_PNPM_OUTDATED_LOCKFILE`**: removed the lingering `nodemailer` entry from the root `package.json` so the lockfile matches; `pnpm install` is now consistent and the build runs through.

## [2026-08-05] - Deployment UI Consistency Fixes

- Corrected landing-page navigation links to use the live `/history` route instead of the missing `/game-history` path.
- Preserved the sign-up intent when routing unauthenticated users through the shared login flow.
- Replaced placeholder landing footer links with working support, jobs, developer, and about destinations.

- Added social Chat UI styling and protected Friends/Chat routes.

## [2026-08-10] - Social integration fixes
- Removed duplicate Friends and Chat route declarations and added the Chat stylesheet.

[2026-08-10] - Added social clubs UI

- Added protected Clubs page with club discovery, creation, membership actions, and navigation links.
