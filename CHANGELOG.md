# Changelog

Public releases use package versions. Internal development phase numbers are planning milestones, not product versions. This public release consolidates a development snapshot; the original private development branches are preserved separately.

## 1.9.15 (2026-12-25)

- Wrapped starts at once. The terminal shows something before the update check and before the program loads, live counts ease up instead of jumping, and a progress bar follows the bytes read. When the page opens in your browser the terminal says so and gets out of the way instead of playing its reel first.
- Large T3 Code histories no longer freeze the scan. slopie stopped hashing T3's whole database on every run, reads it on its own thread alongside the other sources, and reuses finished threads. If T3's database cannot be read, Wrapped now says so instead of quietly leaving those sessions out.
- Repeat runs are quicker. The cache keeps its many small files in one, and slopie no longer opens the full text of every T3 Code subagent to find which ones it needs. Forgetting a session still removes its cached copy from disk.
- Fixed cached results that could be reused after an interrupted or overlapping scan, or across two T3 Code databases, and stopped late T3 Code reads after quitting. Modified shortcuts such as Cmd+1 stay with the browser, and slopie carries on from where it is when you change pages mid-hop.
- Wrapped is redrawn. One set of buttons, and a layout that gives slopie the free space on every page. slopie hops from page to page, has new megaphone, pencil and folder costumes, and stands on your step of the token ladder. Desktop gets a landscape behind the card, arrows on both sides and a side-by-side share page. Sharing is one row: "post on", then the X, LinkedIn and share icons.
- The background sync after Wrapped runs at low priority, so the page's first seconds stay smooth.

## 1.9.14 (2026-12-25)

- Wrapped introduces a tool-use chapter with recorded calls, distinct tools and the five most frequently called built-ins. Custom names stay private. Histories with no recorded calls skip the chapter.
- Refreshed the recap with light and dark snow scenes, eleven Plush personalities and new Story and Wide exports. Each export includes a daily prompt calendar and the local token milestone. New animations show subagent launches, the manners comparison and the priciest prompt. The personality reveal uses a single portrait, and sharing controls appear only at the end.
- Fixed unreadable dark-mode notes, missing price totals with reduced motion and overlapping controls on small phones.

## 1.9.13 (2026-12-21)

- The CLI checks npm for a newer release at startup, caches the result for an hour, and runs the exact new version without prompting. SessionStart hooks and MCP stay offline. Use `--no-update` or `SLOPIE_NO_UPDATE=1` to opt out.

## 1.9.12 (2026-12-05)

- T3 Code activity now appears by provider and model in Wrapped and audit. Sync and search include T3 titles, model options and delegation links, with native transcripts preferred and T3 projections used as a fallback.
- Wrapped, audit, sync and search now read Grok Build and Superagent Grok CLI history locally. Grok Build contributes its recorded prompts, tools, model usage and subagent links. Superagent contributes its saved conversations and session usage.
- Added xAI reference prices, including cached input and long-context rates where published.
- Wrapped adds an interactive mascot, a procedural soundtrack, a nickname slide using a fixed vocabulary, and a month-by-month subagent galaxy. Redesigned share cards can be saved or pasted into X and LinkedIn composers. The terminal trailer's live token and cost counter no longer counts resumed, forked or replayed sessions twice, and ends on the same totals as the page.

## 1.9.11 (2026-12-04)

### Wrapped v3: frost

The paper-and-aura page is redesigned again: a frosty, pastel winter world with slopie as a character, and a page where every slide has its own illustration and motion.

- **The look.** Pastel frost scenes (dawn, sky, snowfield, noon, spotlight, night, night snow) behind a 9:16 card, with a pressed grain over everything. In dark mode each light scene becomes a "blue hour" version, and the night slides flip to light ink. All art is embedded as WebP data URIs. Only the user's own personality emblem is carried.
- **Type.** Bricolage Grotesque for headlines, Doto (round dot matrix) for every big number, Departure Mono for labels, and Geist for body text. All are SIL OFL and embedded; the licences are in `licenses/` and ship in the npm tarball. Instrument Serif is gone.
- **slopie, the mascot.** Eleven poses (peek, note, shocked, love, ears, reading, goodbye and more). They blink and breathe, and there is a procedural fallback if an image is missing.
- **Motion.** A shared spring-based motion system with one animation loop and per-slide cleanup. Reduced motion falls back to fades only. Frame time on the heaviest slides (tokens, team) is p95 16.7 ms at 1440×900.
- **Slides.**
  - **Hello:** a peeking slopie and a parallax 2026.
  - **First words:** typed out with a date stamp.
  - **Tokens:** 1,800 particles swarm into your number. A stamped tier and a tier ladder follow.
  - **The bill:** a receipt prints out with a ka-ching total.
  - **Showed up:** snow that settles into a calendar, with the streak glowing.
  - **The clock:** a moon dial (a nightcap for night owls).
  - **Models:** a glass podium.
  - **Manners:** speech bubbles pop and stack.
  - **Catchphrase:** typed, with fading echoes.
  - **Prompt length:** a scroll unrolls as the chart draws.
  - **Priciest prompt:** a coin flip.
  - **Projects:** dealt index cards.
  - **Team:** every subagent flies into orbit as a tiny slopie.
  - **Last words:** night snow.
  - **Personality:** three cards shuffle and yours flips.
- **Copy.** Every line lives in one table (`wrapped/copy.ts`), in lowercase and in slopie's voice.
- **Eight personalities, three legendary.**
  - **Base:** the boss, the night owl, the hothead, the sweetheart, the architect, the speedrunner, the collector and the machine. Each is scored as observed / typical and clamped to 0–3. A personality needs 1.4× typical, and its rarity (common, rare, epic) follows the score.
  - **Legendary:** the overlord, the vampire and the volcano, which need rare combinations.
  - **The boss** now needs 2× typical subagents per session and at least 200 in total, so default Task-agent use no longer makes everyone the boss.
- **Tiers.** Tourist, Regular (100M+), Token Billionaire (1B+), Token Tycoon (10B+) and Final Boss (20B+), plus a hidden tier at 50B shown as `???` until you reach it.
- **Easter eggs.**
  - A late-night greeting between 2 and 5 am.
  - Fireworks on Dec 31 and Jan 1.
  - Click slopie five times to make it dizzy.
  - The Konami code.
  - Unlocking the hidden tier.
- **Share images.** Both are redrawn in the frost look (the 2026 hero, emblem, personality, tier, rarity and code, counts, and a mini calendar). Doto numbers are round in the images too. They still carry counts and fixed labels only.
- **Data fixes.**
  - First and last words are prose-first excerpts. Code fences, stack traces, paths, links, ids and generated text (percent-encoded ids, tool chains, prompts with markdown links) are skipped or shortened.
  - A same-session stand-in is used when a prompt has no quotable line. A prompt withheld for a sensitive topic never gets a stand-in.
  - Manners always shows when you have prompts.
  - The story now carries the personality signals. The facts version is 12, so the facts are rebuilt once.
- `slopie wrapped --json` adds the personality's rarity, and its tiers carry `hidden`. It still has no prompt text or project names.
- The page is about 710 KB with all art and fonts (the cap is now 1.6 MB). The CSP still allows no network, and user strings are still written with `textContent` only.

## 1.9.10 (2026-12-03)

### Wrapped v2: paper and aura

The 1.9.9 page (black, purple, flat panels) is redesigned around a printed look: bluish-white paper, grainy airbrushed colour auras, an editorial serif and tiny mono labels.

- **The look.** Light by default, with a dark toggle that also follows `prefers-color-scheme`. A full-page feTurbulence grain over everything. Each slide has its own colour world of drifting, blurred aura blobs, which cross-fade to the next slide's palette. Headlines are in Instrument Serif (SIL OFL, regular and italic, embedded; see `licenses/instrument-serif-OFL.txt`), numbers in Geist, and labels in Geist Mono (`NO. 03 — THE BILL`).
- **A story card.** On desktop the story sits in a 9:16 card with the aura spilling past it, so what you see is the share format. On phones it is full-bleed. There are progress segments, small pause, sound and theme icons, and one "Share this story" pill.
- **The hello slide.** A huge generative "2026": four serif digits, each filled with its own slowly moving aura in your personality's colours, with grain. They rise and come into focus one after another.
- **The slides.** Hello, first words, tokens with the tier ladder, the bill (a fixed comparison: "6.1× what a $200 Max plan costs" over your active months), showed up, the clock, top models (a numbered top 5), manners, catchphrase, how much longer your prompts got (a drawn line chart), the priciest sentence, projects, your team (a constellation of every subagent in month rings), last words, your personality, and the share card. Headline words rise and un-blur, numbers count up, and charts draw in. The quiz, the plan picker and model eras are gone. A slide with no data is skipped.
- **Five personalities.** The Boss, The Night Owl, The Hothead, The Sweetheart and The Architect replace the six archetype families. Each has an emblem (only yours is embedded, with a procedural orb as a fallback), a palette, a one-liner with one of your numbers, four traits and a four-letter code (N/D, S/P, B/H, L/Q).
- **Tiers on 2026 numbers.** Tourist (<100M tokens), Regular (100M+), Power User (1B+), Token Billionaire (5B+) and Final Boss (20B+).
- **Share images.** They are redrawn in the new look: your aura, emblem, personality, tokens, bill and plan multiple, tier and code, three facts from counts, and the year as a mini calendar grid. Light or dark follows the page. They still carry counts and fixed labels only. The only prompt detail is the first prompt's date and time, never its text.
- **First and last words.** Your first and latest prompts of the year are shown on the page only, up to 140 characters, with an eye toggle to hide them.
- `slopie wrapped --json` adds the personality (id, name, code, traits, line), the prompt-length curve and the plan multiple. It still has no prompt text.
- The page is about 250 KB (the cap is 600 KB). The CSP and the `textContent`-only rule are unchanged.

## 1.9.9 — Your 2026, Wrapped

`npx slopie` is now a Wrapped you can read at a glance and post.

- **A trailer, then a page.** `npx slopie` (also `slopie wrapped`, and an interactive `slopie audit`) plays a ~15-second trailer in the terminal while it scans: the scan counter, your tokens, your bill at API prices and your verdict, in big digits on black. Any key skips. It then writes `~/.slopie/wrapped/<year>/index.html` and opens it in your browser.
- **One idea per slide.** Big type, generous space, black and the slopie purple, 60 fps motion (transforms and opacity only; `prefers-reduced-motion` is respected). Story progress bars, auto-advance with pause on hold or space, ←/→, tap halves and swipe. 12 to 13 slides: cover, tokens with a burn tier, the bill with a "what do you actually pay?" plan picker and your money's-worth multiple, a year calendar, your clock, a guess-first model quiz, model eras, manners, how you talk, the priciest sentence (hidden unless you reveal it), projects, subagents, and the verdict.
- **Six archetypes instead of 22.** The existing scorer is regrouped into The Night Shift, Middle Management, Jekyll & Hyde, The Sweetheart, The Grinder and The Spec Writer (plus The Fresh Install for thin data). Every tagline quotes one of your numbers.
- **Burn tiers.** Tourist (<50M tokens), Regular, Power User (500M+), Token Billionaire (2B+), Final Boss (10B+). Fixed thresholds, labelled as tiers, not a ranking.
- **Share cards.** A 1080×1920 story image and a 1600×900 wide image drawn with Canvas 2D, a 9:16 card for any slide, and a pre-written post to copy. Every image and the post carry counts and fixed labels only: no project names, no prompt text, not even a catchphrase or a nudge word.
- **Written privately.** The directory is 0700 and must be yours (no symlinks); the file is written to a fresh 0600 temp file and renamed into place. Windows opens it with `explorer.exe`, never through `cmd.exe`.
- **The page cannot phone home.** One self-contained file (about 150 KB) with Geist and Geist Mono embedded (SIL OFL, see `licenses/geist-OFL.txt`), a CSP of `default-src 'none'`, data embedded as escaped JSON and written only with `textContent`. The file is mode 0600 in a 0700 directory.
- **The calendar year.** The Wrapped covers January 1 to December 31 in your timezone; `--year 2025` and `--all` change that. `--since`/`--until` narrow it inside the year, and the label always matches what was scanned. If your logs start later in the year, the page says when, with the `cleanupPeriodDays` tip.
- **Fallbacks.** Over SSH, on Linux without a display, or with `--terminal`, the 1.9 terminal story runs (scoped to the same year) and the page is still written. `--json`, `--plain` and `--export` are unchanged. `slopie wrapped --json` prints an allowlist of the page's data: counts, labels and model names, no quotes, typed phrases or name, and project names only with `--private`. `--no-open` writes the page without opening it; a browser that fails to open says so and prints the path. `--online` runs the terminal route, which handles its transfer notices, and writes the page after.
- Memory (`sync`, `search`, `setup`, `mcp`) is unchanged.

## 1.9.4 — Antigravity, read as far as it can be read

- Antigravity (Google's agent IDE) is a new source for the audit and for the records. What is read: each conversation's id and file times (`~/.gemini/antigravity/conversations/*.pb`), its title, workspace, timestamps, the agent's `notify_user` messages and task boundaries (from the app's `state.vscdb`, read from a temporary copy), and the plans, task lists and walkthroughs the agent wrote (`~/.gemini/antigravity/brain/<id>/`).
- What is not read: your prompts and the full transcripts. Antigravity stores them encrypted in the `.pb` files; slopie never tries to decrypt them and never touches the keychain. The app state only keeps a conversation's recent steps, so older agent messages may be missing from a record.
- Audit: Antigravity counts chats, active days, first/last day and projects. It has no prompts, so prompt cards (swearing, catchphrase, pet name, manners, prompt length, quiz) leave it out, and the agents split lists it by chats with a footnote. Its cost is unknown (`usage_not_recorded`), never $0. Streaks and the "your day" clock still come from typed prompts only.
- Records: one record per conversation under `~/.slopie/records/antigravity/`, in INDEX.tsv and the search index (`slopie search --harness antigravity`), redacted like every other record. `setup --status` lists Antigravity as read only: it has no hook mechanism.

## 1.9.3 — Old potsherd stores no longer block the audit

- A `~/.potsherd/potsherd.db` left by an older potsherd made every audit stop with "cannot read … the 1.8 forget list". Old stores without forget tables now count as nothing forgotten, and an unreadable old store is a warning instead of a stop. A broken current forget list still stops, as before.

## 1.9.2 — The board leads into the story; the audit never fails silently

- Re-runs still open on your poster, but now say so: a one-line banner, a `→ replay your story` hint, and `→` (or `l`, space, enter, `n`) on the board restarts the story at the cover. `←` steps back a card; `b` still jumps to the board.
- If the interactive audit's background worker fails, the same audit re-runs in-process instead of stopping. If that fails too, the error screen gives the reason, a redacted log in `~/.slopie/logs/`, and what to try (`npx slopie audit --plain`); `--debug` prints the stack.

## 1.9.1 — Secrets fixed, main threads first

- **Secrets no longer reach your agent.** Every string that enters a record is redacted before it is written, indexed or searched: messages, tool input and output, titles, first asks, last answers, `INDEX.tsv`, sidecars and the session cards. Raw re-reads (exact matches inside a thread) are redacted too. Masks read `[REDACTED:<type>]` and keep the variable name (`TAVILY_API_KEY=[REDACTED:tavily]`). Base64 images and other binary bulk are elided first.
- New explicit Tavily (`tvly-…`) and Telegram bot token rules, independent of the entropy threshold one Tavily key slipped under.
- The first `slopie sync` after upgrading rewrites every existing record in place, including records whose source the harness already deleted (they are re-redacted, never dropped), then rebuilds and vacuums the search index. Harness originals are never touched.
- Search puts main threads first: one passage per thread (the rest as "+N more in this thread"), at most two results per parent/subagent family with the parent first and the subagent under it, and a prior that favours long main threads over subagents and tiny threads.
- Threads that contain every word of the query rank above those that match only some, which are labelled "(partial match)". The shown snippet prefers what the user or assistant said over tool dumps.
- `--project`, `--harness`, `--since`, `--until` and `--session` now filter inside the query, before its candidate limit, so scoped searches no longer lose matches to stronger ones elsewhere.
- `slopie search` (and the MCP tool) refreshes the index first, for at most 1.5 s, and says so when it could not finish. Every reply starts with the index age. `SLOPIE_NO_REFRESH=1` turns the refresh off.
- `--latest` lists the threads with your words by last activity, newest first, each with its last matching passage. Backlinks now read "referenced later in".
- `--include-subagents` lists subagents as their own results, and `--parent <id>` lists a thread's children.
- `--json` (and MCP structuredContent) returns `{mode, indexed_at, partial, hits, next}`, with session, harness, project, parent, root, role, turn, time, snippet and read command per hit.
- A search with no match suggests a runnable relaxed query and the closest `--project` names. `--project` matches any path segment.
- `slopie setup` removes stale potsherd 1.x hooks (`potsherd rescue`, `potsherd-mcp`) from Claude and Codex settings, with a backup. It installs a Codex SessionStart refresh hook where `~/.codex/hooks.json` exists. `--status` shows the index age and whether each harness has a refresh hook or only the note.
- The skill now says "your past coding-agent sessions", and puts the three most useful `slopie search` recipes before the records format.

## 1.9.0 — Search your past sessions

**slopie — search your past coding-agent sessions.** Plus `slopie audit`, a Wrapped of your year.

Memory is rebuilt around what measured best, and cut down to one thing. Every session is kept as a plain-text record. Your agent gets exactly one skill, `slopie`, and one command, `slopie search` (or one MCP tool, `search`). The old memory stack is gone. The audit is unchanged.

- **`slopie sync`** writes one record per session to `~/.slopie/records` (or `SLOPIE_RECORDS_DIR`), plus `INDEX.tsv`. It covers Claude Code (with Desktop agent sessions), Codex (`.jsonl.zst`, archived sessions), pi, and the 1.x rescue archive.
  - Every line carries its turn tag and time, and tool output is shortened with a pointer to the raw line.
  - Subagents are named after their parent, and sessions known only from `history.jsonl` get prompt-only records.
  - Copies of a session are merged, and the one with the most turns wins.
  - Sync is incremental per source file and writes atomically. Directories are 0700.
  - Records outlive the harness deleting the transcript.
  - On a 35 GB history the full build takes about a minute, and a sync with nothing new about 0.3 s.

  Records also sync in the background of `slopie audit` and from the session-start hook.
- **One source layer.** The audit's discovery and opt-out policy are now shared, so the audit and the records read the same files the same way. The audit's numbers are unchanged: a 1.8.5 and a 1.9.0 snapshot of the same 35 GB history are identical.
- **One skill, `slopie`.** Every integration installs exactly one: the Claude Code and Codex plugins, `slopie setup` (a Claude Code skill, a marked `slopie` block in Codex's `AGENTS.md`, a pi skill plus extension). Its description is one sentence: "Search everything you and the user did in past coding sessions (Claude Code, Codex, pi). Use it whenever the user mentions earlier work, asks what happened before, or you continue a session." Its body is the evaluated note: the record format, a one-line answer protocol, and one line on `slopie search`. The plugins ship no other skills or commands. `slopie setup --note` prints the body for any other agent. A session-start hook keeps the records current and, after a resume or compaction, prints this session's record path and the exact `slopie search` commands, in at most 10 lines and with no summary.
- **One command, `slopie search`.** Its options pick the mode. With words it returns ranked passages from every thread. With `--session <id> --turns 120-160` (or `-30`) it reads a turn range. With words and `--session` it searches inside one thread, including full tool output. With `--project` / `--since` alone it lists threads. Every reply ends with the exact next command. It runs on a local SQLite FTS5 index (BM25 with a contextual prefix, plus a session-card lane). **`slopie mcp`** serves it as one MCP tool, `search`, with the same parameters, for harnesses without a shell. The pre-release verbs `read`, `threads` and `grep` remain as hidden aliases.
- **Privacy.** `slopie forget <session>` (new) and `slopie ignore <project>` remove sessions from the records and the index, and keep them out of the audit. Both lists live in `~/.slopie` and are seeded once, read-only, from the 1.8 lists.
- **Removed, a clean break:**
  - the 1.x memory store (capture, ingest, recall, graft, read and write);
  - the MCP tools `potsherd_recall`, `potsherd_read`, `potsherd_graft` and `potsherd_write`;
  - embeddings, `sqlite-vec`, ONNX and model assets;
  - notes, tags, cards, open threads, link suggestions and keyphrases;
  - the bridges, and the 1.x retention audit (`audit --legacy`, `--sweep`, `--verify`), together with the verbs that served them (`rescue`, `guard`, `maintain`, `index`, `find`, `ask`, `ls`, `show`, `stats`, `card`, `note`, `tag`, `pin`, `link`, `graft`, `export`, `stack`, `reader`).

  The dependencies `@huggingface/transformers`, `sqlite-vec`, `js-tiktoken`, `@anthropic-ai/*`, `@modelcontextprotocol/sdk` and `zod` are removed.
- **`~/.potsherd` is left untouched.** Only the audit's cache in it is still used. `slopie doctor` says when the rest is safe to remove by hand.
- **Fix:** `slopie audit --online` now actually turns on the opt-in online wording. In 1.8.5 the flag was parsed but never passed through.
- **Evaluation (R6), on the real 35 GB history with Claude Haiku and Sonnet:**
  - The records match the reference exporter's turn for turn.
  - Records + note + `rg`: 97% / 100% on 31 fresh questions, and 89% / 85% on 33 hard ones. The same agents scored 39% / 64% over the raw files.
  - With the CLI added: 100% / 100% and 88% / 88%, with Haiku's median cost per question about a quarter lower.
  - The final surface (one `slopie` skill, one `slopie search`) on 40 fresh, frozen questions (CONFIRM3), one rep: Haiku 39/40 and Sonnet 39/40. Both misses were the same borderline roster question.

  The optional full-output sidecar (`sync --sidecar`) and extra note guidance were measured, gave mixed results, and are not defaults. See `docs/memory.md`.

## 1.8.7 — Readable

- **Bigger type.** Every card has one hero number in the display face, secondary numbers in the thinner stroke face, and labels set as small uppercase captions above bold values. On big terminals (170×50 and up) the hero doubles in size.
- **More colour.** The indigo accent now comes in tints: eyebrows, key figures, chart fills, heatmaps and chips use it, so every card has a clear focal point. Body text is a lighter grey; the dim grey is kept for labels and footnotes.
- **Less text.** Each card has one short headline and at most one line under it. Detail moved into label/value rows.
- **Charts in the accent.** Bars, heatmaps and meters are drawn in indigo tints with the one point that matters in the full accent. Meters are solid one-row bars.
- **Layouts that fill large terminals.** Cards lay out in a content box that grows with the terminal (up to 176×52) and is centred, with taller charts and more air.
- **A new awards podium.** Gold, silver and bronze stand on a podium with their rank in the display face; ranks 4–6 sit in one row beneath. The board's facts grid gets proper spacing.
- Same numbers, same data: this release changes only how they look.

## 1.8.6 — New look

- **A new look for `slopie audit`.**
  - **Palette.** Near-black and four greys, with one indigo accent used sparingly: the rarity tier, the one peak a chart is about, and the "all local" dot.
  - **Layout.** Hairlines instead of boxes, small uppercase labels, and two-tone headlines (the statement in white, the context in grey) on one column grid.
  - **Display type.** Hero numbers and your archetype are set in a clean single-tone display face, not gradient pixel type.
- **No mascot, no ornaments.** The pixel mascot, trophies, sparkles, hearts, skulls, stars and the torn receipt edge are gone. Charts are precise and quiet: eighth-block bars on a baseline, thin meters, a single-hue heat grid.
- **Every card redrawn**: the loading screen, the 16 story cards, the final board and the `s` share card. `--plain` prints the hero number in the same face, with words instead of symbols. Nothing is cut at 120×40, 100×30 or 80×24, and the board keeps all six core facts at every size.
- **Calmer motion.**
  - **What stays.** Elements fade in, counters settle, and bars grow once.
  - **The reveal.** The archetype's redacted bars from the cover now resolve into your title in place, with no slot roll, shimmer or sparkles.
  - **The board.** It prints in top to bottom.
  - **When still, no timers.** Nothing repaints until you press a key, resize the window or new data arrives.
- **Better fallbacks.** In 256 colours every tone is pinned to the neutral grey ramp. In 16 colours the accent becomes bright blue. With `--no-color` labels and hints turn dim, and with `--ascii` the display type falls back to bold text.
- Same numbers, same data: this release changes only how they look.

## 1.8.5 — Every session counted, much faster

- **Local by default.** `slopie audit` now makes no network requests. The free hosted model that polishes story wording is opt-in with `--online` (it never received prompts, only aggregates and a few filtered quotes).
- **Complete history.** Reads Codex's compressed `.jsonl.zst` rollouts, archived sessions, the potsherd rescue archive, Claude Desktop agent sessions and Cursor/Gemini/Copilot prompts. Live, archived, copied and forked copies of a session count once: counters are deduplicated per session and fork lineage, and divergent tails are merged. Codex sessions imported from Claude Code and `codex exec` runs are not counted as chats; automated runs are reported separately.
- **Honest spend.** Spend is now split into three parts, never added together: *measured* (request logs), *recovered* (Claude Code's own usage stats for days without logs) and a labelled *estimate* range for prompts whose logs were deleted. Long-context tiers and request-time model/tier are priced correctly. Models without a published price stay unpriced instead of being guessed. You also get monthly and daily spend, this month, per active day and your priciest day.
- **Models you actually used.** The model quiz and model share count only models recorded on responses, ranked by output tokens, with a last-30-days view and eras. The quiz no longer guesses a prompt's model from other prompts on the same day.
- **Faster.** On a ~35 GB, 4.4k-prompt history: first run ~19 s (was 27 s), warm re-runs ~1.3 s (was 2.3 s), peak memory ~1.1 GB. Archive copies already present live are skipped, zstd is streamed, and adapter results are cached.
- **A personality poster.** The final board is a single dark "receipt": your archetype, your spend, prompts, days and catchphrase, your angriest and saint hours, six fun facts with small diagrams (manners, character arc, priciest sentence, longest sit, pet name, nemesis), and your top two trophies. It prints in on open and degrades without truncation down to 80×24. `s` saves the same poster with no project names.
- **22 archetypes and 5 legendary combos**, scored on soft bands so rarity means something, with the runner-up named in words. Awards: 24 candidates ranked by surprise, metal by rarity. The priciest-day award quotes the spend card.
- Fixes: malformed rows, timestamps out of range, India-time midnight (15-minute day buckets), undated prompts, model alias duplicates, Bedrock revision pricing, and shares that add up to exactly 100.

## 1.8.0 — Your story

- `slopie audit` is now a story: a loading screen where Slopie, the new mascot, finds each coding agent on your machine and eats your history, then one full-screen card per insight (←/→ to move), ending on a share board. `s` saves an anonymised share card; `--plain` prints the story as text.
- 30 offline insight detectors, each with sample-size guards and a receipt (a number, a date or your own words): most expensive sentence, swear-rate turning point, the model you swear at most and the one you thank most (compared within the same months), your fuse length, catchphrase, nudges, pet names, typos, honeymoon with a model, the project that got away, weekday-by-hour clock, first prompt vs latest, delegation, and more.
- A deterministic archetype (12 types, with sub-role and rarity) and awards. With the optional free model online, it only chooses among local wordings; numbers are never generated.
- Quotes come only from fixed slots and pass secret and sensitive-topic filters; swears are masked. The derived cache stores per-prompt features, not prompt text.
- Incremental reads: growing history files are parsed from where the last run stopped.
- Unchanged: offline cold run ~5 s, warm ~1 s; totals still match an independent check.

## 1.7.5 — Fast, correct audit

- Rebuild the audit pipeline: each native history file is read once on a worker-thread pool, cached by path/size/mtime, and aggregated in one pass. Full local results in ~5s cold and ~1s warm on a 3.9 GB history (was 35–110s).
- Fix totals: Claude Code spend is now included in the headline (it was reported only as a reference value), every model with usage gets a price, Codex fast-tier and compaction requests are priced, and cached input is no longer double-counted.
- Fix prompt counts: recognise current Codex user-message events, exclude slash commands, task notifications and headless runs, include prompts surviving only in Claude Code's history file, and treat Codex auto-review rollouts as child sessions.
- Deleted Claude Code sessions are read from `~/.claude/history.jsonl` instead of copying the potsherd archive; ignore/forget opt-outs still apply.
- Redesign the wallboard: big spend hero, model/project bars, weekly activity, repeated lines, reactions and swear jar on one screen; ←/→ pages on small terminals; first paint in ~0.1s.

## 1.7.0 — Native usage wallboard

- Replace section tabs and scrolling with a responsive orange-and-neutral fullscreen wallboard. Show model prices, top projects and requested work, grouped source lines and observed directed reactions; use mixed left/right pages on smaller terminals.
- Inventory native Claude Code, Codex, OpenCode and pi history before retained fallback. Stream full response usage separately from bounded latest complete-turn context; preserve cumulative, request/copy/fork and model-identity ambiguity semantics.
- Keep current-catalog API-equivalent pricing, named exact Anthropic references, explicit cache durations and native recorded API-cost fields distinct. Unknown or contradictory usage and routing are not guessed.
- Read actual privacy authority through guarded read-only SQLite metadata transactions instead of making a large index backup a startup prerequisite. Preserve committed-WAL checksums, ignore/forget revocation and immutable captured details after ordinary source appends.
- Run heavy work in a cancellable background process. Require a visible, flushed recipient notice before every actual free-provider request, including concurrent requests; keep offline facts usable without a transfer claim.
- Preserve legacy routes, executable aliases, storage and plugin identities. This release does not establish private semantic accuracy or universal latency.

## 1.6.2 — Live SQLite history

- Read committed live-WAL history from bounded private snapshots using SQLite recovery, without opening or mutating the source database, WAL or shared-memory files. Keep ignore, forget and source-currentness fences; hold active rollback journals and unsafe captures with distinct reasons.
- Distinguish local source failures, loading, explicitly offline analysis and provider quota failures. Settled failures no longer leave the selected window pending or imply a model request occurred.
- Resolve a proven self-counting token-receipt cycle at decimal boundaries using bounded legal whitespace in the actual immutable emission. Keep caller limits, request identity, evidence and exact measured JSON/MCP/human accounting; ordinary stable serialization stays unchanged.
- Preserve the Slopie command and Potsherd compatibility executable. This patch makes no new live model calls or broader semantic accuracy claim.

## 1.6.1 — Slopie

- Rebrand the public package, primary command, terminal and repository as Slopie (formerly Potsherd). Run `slopie audit`; `potsherd` remains a compatibility executable. Existing storage, cache, settings, plugins and tool IDs keep their compatibility names.
- Preserve the experimental audit disclosures: partial usage and unknown providers, explicit first-party reference pricing, quota-limited free analysis and unavailable private semantic accuracy. This branding release adds no Jev calls, performance improvement or broader accuracy qualification.
- Retain the observed large synthetic fixture timing of about 33 seconds cold / 22 seconds warm and untuned consumer scores of usefulness 7/10, ease 8/10 and appearance 8/10 at 80 columns (7/10 at 40).

## 1.6.0 — Potsherd release history

- Make `potsherd audit` the terminal retrospective, with Models, Projects, Work, Hall of Fame, Language and Timeline drilldowns. The retention audit remains available with `--legacy`; `--sweep` and `--verify` retain their existing routes.
- Extract recorded per-response models and native usage from Codex, Claude Code, OpenCode and pi. Show API-equivalent value at a dated current catalog snapshot, token/pricing coverage, and explicit unknowns.
- Prepare complete redacted dialogue segments for bounded free-only Jev judgments, select a fitting recent window or labelled newest-episode subset, keep evidence-bound work/outcome/quote judgments separate, and persist body-free derived caches and verified date inventories.
- Disclose transcript recipients at opening, preserve per-record ignore/project/forget/source-currentness checks, and cancel discovery, inference and background refresh when exiting.

## 1.5.0

- Promote the existing candidate implementation to stable package version 1.5.0 and the npm `latest` channel. The v2 tool contract is independent of the package version.
- Retry temporary registry lookup failures within the bounded provenance check after publishing.
- Retain the recorded rc.2 cold-retrieval limitations and 4/10 consumer result. The stable designation does not establish improved retrieval quality or unattended primary-memory acceptance.

## 2.0.0-rc.3

- Restore complete tag history in candidate CI so release-version checks run against reachable release tags.
- Name the v2 agent contract and its four tools explicitly in the README. This candidate carries release metadata and documentation fixes; the rc.2 memory engine and recorded consumer limitations remain unchanged.

## 2.0.0-rc.2

- Default an omitted JSON budget tokenizer to the pinned bundled accountant. Reject explicit unsupported identities and malformed budget fields with safe field-specific errors.
- Add complete scoped CLI JSON and ordinary-flag examples. Existing rc.1 consumer and qualification results remain bound to rc.1.
- Fix native Codex marketplace registration to select `plugins/codex`; Claude Code retains its own marketplace entry.

## 2.0.0-rc.1 — unpublished candidate

Versioned exact evidence and authored-note contracts, scoped capture enrollment, complementary bounded reading, and native integration adapters. Release qualification is incomplete; see [candidate notes](docs/release-candidate.md).

## 1.2.1

Prior public release, retained as the authenticated upgrade and rollback baseline.
