import type { RawSourceStory } from "./types";

/**
 * Curated offline/fallback technical snapshot (including intentional cross-source overlapping
 * URLs with UTM tags so visitors immediately see multi-source cluster deduplication in action!).
 */
export function getCuratedFallbackStories(nowMs = Date.now()): RawSourceStory[] {
  const hr = 3_600_000;
  return [
    {
      source: "hackernews",
      externalId: "hn_4201",
      title: "Zero-Allocation Protocol Parsers in Rust 2024 Edition",
      url: "https://systems.example.org/rust-zero-alloc-parsers?utm_source=hackernews",
      discussionUrl: "https://news.ycombinator.com/item?id=4201",
      author: "jjosan",
      points: 342,
      commentCount: 128,
      publishedAtMs: nowMs - 2.2 * hr,
      tags: ["rust", "parsers", "performance"],
    },
    {
      source: "lobsters",
      externalId: "lob_991",
      title: "Zero-Allocation Protocol Parsers in Rust 2024",
      url: "https://www.systems.example.org/rust-zero-alloc-parsers/",
      discussionUrl: "https://lobste.rs/s/lob991",
      author: "jjosan",
      points: 94,
      commentCount: 41,
      publishedAtMs: nowMs - 2.0 * hr,
      tags: ["rust", "programming"],
    },
    {
      source: "hackernews",
      externalId: "hn_4202",
      title: "Inside SQLite WAL Checkpointing and Reader Snapshot Isolation",
      url: "https://dbnotes.example.io/sqlite-wal-internals",
      discussionUrl: "https://news.ycombinator.com/item?id=4202",
      author: "btree_fan",
      points: 285,
      commentCount: 87,
      publishedAtMs: nowMs - 3.5 * hr,
      tags: ["sqlite", "databases", "storage"],
    },
    {
      source: "devto",
      externalId: "dev_771",
      title: "Building Deterministic Fixed-Timestep HTML5 Canvas Engines",
      url: "https://dev.to/jmjlabs/deterministic-canvas-engines",
      discussionUrl: "https://dev.to/jmjlabs/deterministic-canvas-engines#comments",
      author: "jmjlabs",
      points: 164,
      commentCount: 29,
      publishedAtMs: nowMs - 4.0 * hr,
      tags: ["typescript", "gamedev", "architecture"],
    },
    {
      source: "lobsters",
      externalId: "lob_995",
      title: "Why Go 1.27 Structured Concurrency Simplifies TCP Proxy Draining",
      url: "https://neteng.example.dev/go-tcp-proxy-draining",
      discussionUrl: "https://lobste.rs/s/lob995",
      author: "net_architect",
      points: 118,
      commentCount: 52,
      publishedAtMs: nowMs - 1.5 * hr,
      tags: ["go", "networking", "distributed"],
    },
    {
      source: "hackernews",
      externalId: "hn_4209",
      title: "Java 25 Virtual Threads and Scoped Values in Key-Value Engines",
      url: "https://jvm-systems.example.com/java25-scoped-values-kv",
      discussionUrl: "https://news.ycombinator.com/item?id=4209",
      author: "loom_eng",
      points: 210,
      commentCount: 104,
      publishedAtMs: nowMs - 5.2 * hr,
      tags: ["java", "concurrency", "storage"],
    },
  ];
}

export async function fetchLiveHackerNewsTop(limit = 15): Promise<RawSourceStory[]> {
  const idsRes = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json");
  if (!idsRes.ok) throw new Error(`HN topstories HTTP ${idsRes.status}`);
  const ids = ((await idsRes.json()) as number[]).slice(0, limit);

  const items = await Promise.all(
    ids.map(async (id) => {
      const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
      return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
    })
  );

  const out: RawSourceStory[] = [];
  for (const item of items) {
    if (!item || typeof item.title !== "string") continue;
    const id = String(item.id);
    const hnUrl = `https://news.ycombinator.com/item?id=${id}`;
    out.push({
      source: "hackernews",
      externalId: `hn_${id}`,
      title: item.title,
      url: typeof item.url === "string" && item.url ? item.url : hnUrl,
      discussionUrl: hnUrl,
      author: typeof item.by === "string" ? item.by : "hn_user",
      points: typeof item.score === "number" ? item.score : 1,
      commentCount: typeof item.descendants === "number" ? item.descendants : 0,
      publishedAtMs:
        typeof item.time === "number" ? item.time * 1000 : Date.now(),
      tags: ["hackernews"],
    });
  }
  return out;
}

export async function fetchLiveDevToTop(limit = 12): Promise<RawSourceStory[]> {
  const res = await fetch(`https://dev.to/api/articles?top=1&per_page=${limit}`);
  if (!res.ok) throw new Error(`Dev.to HTTP ${res.status}`);
  const list = (await res.json()) as Array<Record<string, unknown>>;

  return list.map((a) => ({
    source: "devto" as const,
    externalId: `dev_${String(a.id)}`,
    title: String(a.title ?? "Untitled"),
    url: String(a.canonical_url ?? a.url ?? ""),
    discussionUrl: `${String(a.url ?? "")}#comments`,
    author: String((a.user as { username?: string } | undefined)?.username ?? "dev"),
    points: Number(a.public_reactions_count ?? 1),
    commentCount: Number(a.comments_count ?? 0),
    publishedAtMs: Date.parse(String(a.published_at ?? "")) || Date.now(),
    tags: Array.isArray(a.tag_list) ? (a.tag_list as string[]) : ["devto"],
  }));
}
