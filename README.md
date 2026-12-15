# app-top-stories-dashboard

Multi-source technical news aggregator and RSS/Atom intelligence dashboard built with strict TypeScript and Bun, featuring **URL canonicalization & cross-source story clustering**, time-decaying gravity ranking, live Hacker News + Dev.to CORS API connectors with curated offline fallback, and bookmark/read-state persistence.

Live Demo: `https://jmjlabs.github.io/app-top-stories-dashboard/`

---

## System Intention & Functional Specification

The engineering goal of `app-top-stories-dashboard` is to aggregate high-signal engineering discussions across multiple developer communities without displaying duplicate links when the same paper or release trends simultaneously on Hacker News, Lobsters, Dev.to, and RSS feeds:

1. **Cross-Source URL Canonicalization & Story Clustering (`src/ranking.ts`):** Normalizes URLs by stripping `www.` prefixes, trailing slashes, URL fragments (`#...`), and marketing attribution parameters (`utm_*`, `fbclid`, `gclid`, `ref`), sorting surviving query parameters alphabetically, and merging duplicate story submissions into a single `UnifiedStoryCluster` preserving every community's discussion thread link.
2. **Cross-Community Signal Boost & Time-Decay Gravity Ranking:** Computes $	ext{Score} = rac{(P + 0.4 \cdot C) \cdot (1 + 0.35 \cdot (S - 1))}{(T_{	ext{hours}} + 2)^{1.65}}$ where $S$ is the number of distinct communities discussing the link, elevating stories corroborated across multiple independent feeds while decaying stale items smoothly.
3. **Zero-Dependency RSS 2.0 & Atom 1.0 XML Ingestor (`src/rss-parser.ts`):** Parses `<item>` (including `<![CDATA[...]]>`) and `<entry>` XML feeds directly in memory and merges custom blog entries into the unified cluster ranking.
4. **Resilient Live Fetch (`Promise.allSettled`) + Offline Snapshot:** Queries live CORS-friendly Hacker News Firebase (`/v0/topstories.json`) and Dev.to (`/api/articles?top=1`) endpoints concurrently while degrading gracefully to a curated systems-engineering snapshot when offline, paired with `localStorage` Saved Bookmarks and Hide-Read filtering.

---

## Architecture & Data Flow

```text
+--------------------+  +--------------------+  +--------------------+
| Hacker News API v0 |  |  Dev.to Articles   |  | Custom RSS / Atom  |
+---------+----------+  +---------+----------+  +---------+----------+
          |                       |                       |
          +-----------+-----------+-----------------------+
                      | Promise.allSettled() + Offline Fallback
                      v
+-------------------------------------------------------------------------+
|         URL Canonicalizer & Cluster Merger (src/ranking.ts)             |
|  - Strips utm_*, fbclid, www., #hash & sorts query keys                 |
|  - Merges multi-community points/comments & discussion links            |
|  - Applies time-decay gravity formula with cross-source corroboration   |
+------------------------------------+------------------------------------+
                                     | UnifiedStoryCluster[]
                                     v
+-------------------------------------------------------------------------+
|     Dashboard UI (Source Tabs, '/' Search, Saved ★ & Hide-Read Vault)   |
+-------------------------------------------------------------------------+
```

---

## Module Responsibilities

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| **Types & Contracts** | `src/types.ts` | `StorySourceId`, `RawSourceStory`, `UnifiedStoryCluster`, and `FeedQueryOptions`. |
| **Canonicalizer & Ranker** | `src/ranking.ts` | Tracking-parameter URL scrubber, multi-source cluster aggregator, gravity score calculator, and facet sorter. |
| **RSS / Atom XML Parser** | `src/rss-parser.ts` | CDATA-safe RSS 2.0 `<item>` and Atom 1.0 `<entry>` XML feed extractor. |
| **Live API Connectors** | `src/connectors.ts` | Concurrent Hacker News + Dev.to fetchers and deterministic curated systems-engineering fallback dataset. |
| **Dashboard UI** | `src/main.ts`, `public/*` | Source filter tabs, `/` quick-search, sort switcher (`gravity`/`points`/`comments`/`newest`), and bookmark/read persistence. |

---

## Design Decisions & Trade-offs

1. **Deterministic URL Canonicalization Before Clustering vs. Fuzzy Title Similarity**
   - *Decision:* Cluster cross-posted stories by canonicalized `(host + cleanPath + sortedNonTrackingQuery)` keys rather than fuzzy Levenshtein title matching.
   - *Trade-off:* Editors on HN and Lobsters frequently reword titles slightly (`"Rust 2024 Edition"` vs. `"Rust 2024"`), while fuzzy title thresholds risk merging distinct "Show HN" posts; canonical URL keys merge identical underlying articles in $O(1)$ hash-map lookups with zero false positives.
2. **`Promise.allSettled` Partial Degradation Across Upstream Feeds**
   - *Decision:* Execute upstream network fetches via `Promise.allSettled` rather than `Promise.all`.
   - *Trade-off:* Ensures a single rate-limited or unreachable API source never fails the entire dashboard refresh.

---

## Time & Space Complexity

| Operation | Time Complexity | Space Complexity | Notes |
| :--- | :---: | :---: | :--- |
| URL Canonicalization | $O(L + K \log K)$ | $O(L)$ | $L =$ URL length, $K =$ non-tracking query parameter count. |
| Clustering & Gravity Rank | $O(N \log N)$ | $O(U)$ | $N$ raw stories collapsed into $U \le N$ unique clusters, then sorted. |
| Faceted Search & Filter | $O(U \log U)$ | $O(U)$ | Instant in-memory filtering across source, read/saved state, and query text. |

---

## Edge Cases Handled

- **Self-Posts Without External `url` Fields (Ask HN / Show HN Text):** When a Hacker News item omits `item.url`, `fetchLiveHackerNewsTop` substitutes its canonical `news.ycombinator.com/item?id=...` discussion URL so text discussions never collide on an empty `""` key.
- **Query Parameter Reordering Across Shares (`?a=1&b=2` vs. `?b=2&a=1`):** Calling `parsed.searchParams.sort()` after deleting tracking parameters guarantees permutation-invariant canonical keys.
- **CDATA-Wrapped Titles in RSS 2.0 Feeds:** `decodeXmlEntities` unwraps `<![CDATA[...]]>` blocks prior to HTML entity decoding so raw `CDATA` markers never leak into rendered headlines.

---

## Usage & Verification Commands

```bash
# Install dependencies
bun install

# Typecheck & lint strict TypeScript
make lint

# Run URL canonicalization, cross-source clustering, and RSS/Atom XML tests
make test

# Build production static bundle into ./dist
make build

# Preview aggregator dashboard locally
make serve
```

---

## Key Engineering Learnings

- **Corroboration Multiplier Beats Raw Upvote Volume Alone:** Communities have vastly different voting populations (300 points on HN vs. 80 points on Lobsters); applying a $1 + 0.35 \cdot (S - 1)$ corroboration multiplier when $S \ge 2$ independent communities surface the same canonical URL reliably highlights deep technical articles.

---

## License

MIT License © 2026 Jinto Josan / jmjlabs
