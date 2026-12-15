import type {
  FeedQueryOptions,
  RawSourceStory,
  UnifiedStoryCluster,
} from "./types";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
]);

/**
 * Canonicalizes an article URL so identical stories shared across Hacker News, Lobsters,
 * Dev.to, and RSS feeds with different tracking query params or `www.` prefixes collapse
 * into a single deduplicated story cluster!
 */
export function canonicalizeStoryUrl(rawUrl: string): { canonicalKey: string; domain: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    parsed.hash = "";

    const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
    const query = parsed.searchParams.toString();
    return {
      canonicalKey: `${host}${cleanPath}${query ? `?${query}` : ""}`,
      domain: host,
    };
  } catch {
    const fallback = rawUrl.trim().toLowerCase();
    return { canonicalKey: fallback, domain: "self" };
  }
}

/**
 * Computes time-decaying gravity rank score:
 * `Score = (points + comments * 0.4 + crossSourceBonus) / (ageHours + 2) ^ gravity`
 */
export function computeGravityScore(params: {
  totalPoints: number;
  totalComments: number;
  sourceCount: number;
  publishedAtMs: number;
  nowMs: number;
  gravity?: number;
}): number {
  const ageHours = Math.max(0, (params.nowMs - params.publishedAtMs) / 3_600_000);
  const gravity = params.gravity ?? 1.65;
  const crossSourceMultiplier = 1 + (Math.max(1, params.sourceCount) - 1) * 0.35;
  const signal =
    (Math.max(1, params.totalPoints) + params.totalComments * 0.4) *
    crossSourceMultiplier;
  const score = signal / Math.pow(ageHours + 2, gravity);
  return Number(score.toFixed(4));
}

/**
 * Clusters & deduplicates multi-source raw stories by canonical URL, sums engagement
 * signals across overlapping communities, and computes live gravity scores.
 */
export function clusterAndRankStories(
  rawStories: ReadonlyArray<RawSourceStory>,
  nowMs = Date.now()
): UnifiedStoryCluster[] {
  const clusters = new Map<string, UnifiedStoryCluster>();

  for (const item of rawStories) {
    const { canonicalKey, domain } = canonicalizeStoryUrl(item.url);
    const existing = clusters.get(canonicalKey);

    if (!existing) {
      clusters.set(canonicalKey, {
        canonicalKey,
        title: item.title.trim(),
        url: item.url,
        domain,
        sources: [item.source],
        discussionLinks: [{ source: item.source, url: item.discussionUrl }],
        totalPoints: item.points,
        totalComments: item.commentCount,
        earliestPublishedAtMs: item.publishedAtMs,
        gravityScore: 0,
        tags: Array.from(new Set(item.tags.map((t) => t.toLowerCase()))),
      });
      continue;
    }

    if (!existing.sources.includes(item.source)) {
      existing.sources.push(item.source);
      existing.discussionLinks.push({
        source: item.source,
        url: item.discussionUrl,
      });
    }
    existing.totalPoints += item.points;
    existing.totalComments += item.commentCount;
    if (item.publishedAtMs < existing.earliestPublishedAtMs) {
      existing.earliestPublishedAtMs = item.publishedAtMs;
    }
    for (const t of item.tags) {
      const clean = t.toLowerCase();
      if (!existing.tags.includes(clean)) existing.tags.push(clean);
    }
  }

  const result = Array.from(clusters.values());
  for (const c of result) {
    c.gravityScore = computeGravityScore({
      totalPoints: c.totalPoints,
      totalComments: c.totalComments,
      sourceCount: c.sources.length,
      publishedAtMs: c.earliestPublishedAtMs,
      nowMs,
    });
  }

  return result.sort((a, b) => b.gravityScore - a.gravityScore);
}

export function queryStoryClusters(
  clusters: ReadonlyArray<UnifiedStoryCluster>,
  savedKeys: ReadonlySet<string>,
  readKeys: ReadonlySet<string>,
  opts: FeedQueryOptions = {}
): UnifiedStoryCluster[] {
  const srcFilter = opts.sourceFilter ?? "all";
  const tagFilter = opts.tag ? opts.tag.toLowerCase() : null;
  const q = (opts.search ?? "").trim().toLowerCase();
  const sort = opts.sort ?? "gravity";

  const filtered = clusters.filter((c) => {
    if (opts.onlySaved && !savedKeys.has(c.canonicalKey)) return false;
    if (opts.hideRead && readKeys.has(c.canonicalKey)) return false;
    if (srcFilter !== "all" && !c.sources.includes(srcFilter)) return false;
    if (tagFilter && !c.tags.includes(tagFilter)) return false;
    if (q) {
      const hay = `${c.title} ${c.domain} ${c.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (sort) {
      case "points":
        return b.totalPoints - a.totalPoints;
      case "comments":
        return b.totalComments - a.totalComments;
      case "newest":
        return b.earliestPublishedAtMs - a.earliestPublishedAtMs;
      default:
        return b.gravityScore - a.gravityScore;
    }
  });
}
