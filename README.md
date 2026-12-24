# Slopie

**Your 2026, Wrapped, for coding agents.** One command reads the session history that Claude Code, Codex, T3 Code, Grok Build, Cursor and other agents already keep on your disk, plays a short trailer in your terminal, and opens your year as a page in your browser.

```sh
npx slopie
```

No signup, no API key, nothing uploaded. Requires Node.js 22+.

![Slopie Wrapped, the first slide: a plush pastel "2026" over a frosty dawn, a waving Plush Slopie under the digits, and "hey Robin." below](https://raw.githubusercontent.com/HulkInTherapy/slopie/main/docs/images/wrapped-hero.jpg)

<sub>Rendered from synthetic test data. Yours is computed from your own history.</sub>

## What you get

A 15-second trailer in the terminal (tokens, your bill at API prices, your verdict), then a page with one idea per slide:

- **The scale.** Tokens your agents moved this year, drawn in by a swarm of dots, and your burn tier: Tourist, Regular, Token Billionaire, Token Tycoon or Final Boss, plus one locked tier you only see if you reach it. Tiers are fixed thresholds, not a ranking against anyone.
- **The bill.** A receipt that prints what it would cost at API list prices, and how many times over that is a $200/month Max plan for the months you were active.
- **Showed up.** Your year as a calendar of falling snow, your active days and your longest streak.
- **Your clock.** Night owl or early bird, your peak hour, the hour you're angriest and the hour you're a saint.
- **First and last words.** Your first prompt of the year and your latest one, on the page only, with an eye to hide them.
- **Top models.** The five models that did the most work, numbered like a top-songs list, and how much longer your prompts got from January to December.
- **Most-used tools.** Recorded calls, how many tools your agents used and the five most frequently called built-ins.
- **Manners and talk.** F-bombs per thank-you, the model you swear at and the one you're sweetest to, your catchphrase, what you call your agent, how often you typed "continue".
- **The priciest sentence.** One prompt, its cost and how many times your median it was. The sentence itself stays hidden unless you reveal it.
- **Projects and your team.** Where your year went, the one that got away, and a star field of subagent launches by month. The count stays exact above the 1,000-star display limit.
- **Your personality.** One of eight Plush portraits: the boss, the night owl, the hothead, the sweetheart, the architect, the speedrunner, the collector or the machine, with a rarity (common to epic) from how far past a typical year you are. Three legendary ones (the overlord, the vampire, the volcano) take rare combinations. Each has its emblem, a one-liner that quotes one of your own numbers, four traits and a four-letter code (night or day, salty or polite, boss or hands-on, long or quick prompts).

<img alt="Four Wrapped slides on a phone: tokens and the tier ladder, the year calendar, tool rankings, the personality card" src="https://raw.githubusercontent.com/HulkInTherapy/slopie/main/docs/images/wrapped-phone.jpg" width="100%">

**Share it.** Save a 1080×1920 story image or a 1600×900 wide image (light or dark, following the page), copy a pre-written post, or open an X or LinkedIn composer with the post filled in. Slopie copies the story image for you to paste and falls back to a download if clipboard access fails. Project names and prompt text stay off the share images and post.

<img alt="The 1080×1920 share card: the 2026 hero, the personality emblem and name, the tier, rarity and code, tokens, the bill, three facts and a mini calendar" src="https://raw.githubusercontent.com/HulkInTherapy/slopie/main/docs/images/wrapped-story.jpg" width="300">

`←`/`→` move and `space` pauses. On a phone, tap either side or swipe, or press and hold to pause. The sound button controls the procedural soundtrack, which starts after you begin the story.

| | |
|---|---|
| `npx slopie` | your year: the trailer, then the page (`slopie wrapped` and `slopie audit` do the same) |
| `slopie wrapped --year 2025` · `--all` | another calendar year, or all of your history |
| `slopie wrapped --no-open` | write the page without opening a browser |
| `slopie audit --terminal` | the terminal story instead (also the fallback over SSH or with no display) |
| `slopie audit --plain` · `--json` | text and the raw numbers, unchanged, for scripts |
| `slopie wrapped --json` | the page's data: counts and labels, with project aliases |

The year is the calendar year in your timezone. If your logs start later than January 1 (Claude Code deletes transcripts after 30 days unless `cleanupPeriodDays` is set), the page says when they start. The first run scans your history. Later runs reuse cached transcript summaries.

## Private by default

Wrapped ranks the five most-used built-in tools and counts recorded invocations, including those made by subagents. Custom and MCP names stay private. The distinct count groups matching names across agents and excludes unnamed calls. Some agents save only part of their history, so the total covers the calls in your selected logs. If there are none, Wrapped skips that chapter.

Everything runs on your machine. The page is one file, `~/.slopie/wrapped/2026/index.html` (mode 0600), with its fonts embedded and a Content Security Policy that allows no network access at all, so the page loads without network access. The share buttons open an external composer with the displayed post text when clicked. Your name comes from `git config user.name` and you can edit it on the page.

Your data stays 100% local by default. Slopie only asks npm which version is newest and sends no session data. The CLI caches that answer for an hour and runs a newer release when one is available. Opt out with `SLOPIE_NO_UPDATE=1` or `--no-update`.

Pass `--online` to let a free hosted model (OpenCode Zen / TypeSafe Jev) polish the terminal story's wording. This sends only aggregates and a few filtered short quotes, never your prompts, and you see a notice before each request.

## How the numbers are made

- **Supported agents:** Claude Code, Codex (including compressed `.jsonl.zst` sessions and archives), Claude Desktop agent sessions, pi, OpenCode, Grok Build, Superagent Grok CLI, Cursor/Gemini/Copilot prompts, and Antigravity (chats, days, titles, agent messages and plans; its prompts are encrypted by Antigravity, so they are not read).
- **T3 Code:** Wrapped and audit credit the app and list its models by provider. Sync adds T3 thread titles, model options and delegation links to searchable records. Slopie prefers native transcripts, including configured Claude and Codex homes, and uses local T3 messages and recorded usage for sessions without readable native history.
- **Each session counts once.** Copies, forks, resumes and archives of a session are deduplicated per session lineage, and divergent tails are merged. Codex sessions imported from Claude Code and `codex exec` automation runs aren't counted as chats.
- **Spend has three parts, never added together:**
  - *measured*, from recorded token usage;
  - *recovered*, from Claude Code's own usage stats on days whose logs are gone;
  - an *estimated* range for prompts whose logs were deleted, clearly labelled.

  Prices are current API list prices, including long-context tiers. They are not your subscription bill.
- **Unknown models stay unpriced.** A model without a published price is reported as unpriced tokens, never guessed. Model shares count only models actually recorded on responses.
- **Checked against independent scripts.** On a 35 GB, 4,400-prompt history, the totals match two scripts that parse the raw files directly, to within 0.5%.

More detail: [coverage and privacy](docs/audit-terminal.md).

## Memory for your agents

Your agents forget, so Slopie keeps every session for them. The format is plain text, because that is what measured best. We tested on a real 35 GB history, with questions about earlier work.

- **31 fresh questions:** agents reading these records with nothing but `rg` and `sed` answered 97–100% correctly (Claude Haiku and Sonnet).
- **33 harder questions:** they scored 85–89%. The same agents with the same tools on the raw harness files scored 39–64%.
- **Heavier techniques:** embeddings, rerankers, LLM summaries and graphs added nothing measurable.

```sh
slopie sync        # every session -> ~/.slopie/records (about a minute the first time, then under a second)
slopie setup       # give Claude Code, Codex and pi the one slopie skill
```

- **Records.** `~/.slopie/records/<harness>/<project>/<date>_<session>.txt` holds one file per session: Claude Code (including Desktop agent sessions), Codex (including `.jsonl.zst` and archived sessions), pi, Antigravity, Grok Build, Superagent Grok CLI and T3 Code. Every line carries its turn tag and time (`t12 USER 2026-08-20 20:26 | …`). Tool output is shortened, with a pointer to the raw line. Subagents are named after their parent. Sessions the harness deleted keep their record, and prompts that survive only in `history.jsonl` get a prompt-only record. `INDEX.tsv` has one line per session. Records sync on `slopie sync`, in the background of `slopie` / `slopie audit`, and from the session-start hook.
- **One skill, `slopie`.** Every integration installs exactly one: a Claude Code skill, a block in Codex's `AGENTS.md`, a pi skill (plus a small extension). Its body teaches the record format, how to answer, and how to search. `slopie setup --note` prints it for any other agent. After a resume or compaction, the session-start hook prints this session's record path and the exact command to read its end.
- **One command, `slopie search`.** A fast lookup over the same records, backed by a local SQLite full-text index built by `sync`. Every reply ends with the exact next command.
  ```sh
  slopie search "pgbouncer pool size"                 # passages from every thread
  slopie search "ECONNREFUSED" --session 9c4d2f18     # inside one thread
  slopie search --session 9c4d2f18 --turns -30        # read its last 30 turns (or 120-160)
  slopie search --project api --since 2026-11-01      # list threads
  ```
- **One MCP tool, `search`.** `slopie mcp` serves the same thing, with the same parameters, for harnesses without a shell.
- **Private.** Records are local plain text in a 0700 directory. Search runs locally. `slopie forget <session>` and `slopie ignore <project>` remove sessions from the records and from the audit.

More detail: [memory design and evaluation](docs/memory.md).

## Install, build, upgrade

To install globally:

```sh
npm install -g slopie
slopie
```

`potsherd` remains a compatibility alias, and existing `POTSHERD_*` settings and data paths keep working. To build from source:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm vendor
node packages/cli/bin/slopie.js
```

Upgrading from 1.8: the old memory store in `~/.potsherd` is no longer used. It is left untouched, and `slopie doctor` says when it is safe to remove by hand. See the [changelog](CHANGELOG.md).

MIT licensed. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
