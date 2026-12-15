import { describe, expect, test } from "bun:test";
import { getCuratedFallbackStories } from "../src/connectors";
import {
  canonicalizeStoryUrl,
  clusterAndRankStories,
  queryStoryClusters,
} from "../src/ranking";
import { parseRssOrAtomXml } from "../src/rss-parser";

describe("URL Canonicalization, Cross-Source Clustering & Gravity Decay", () => {
  test("collapses www., trailing slashes, and utm_* tracking params into identical canonical keys", () => {
    const u1 = canonicalizeStoryUrl(
      "https://www.systems.example.org/rust-zero-alloc-parsers/?utm_source=hackernews&id=42#top"
    );
    const u2 = canonicalizeStoryUrl(
      "https://systems.example.org/rust-zero-alloc-parsers?id=42&fbclid=xyz999"
    );

    expect(u1.domain).toBe("systems.example.org");
    expect(u1.canonicalKey).toBe("systems.example.org/rust-zero-alloc-parsers?id=42");
    expect(u1.canonicalKey).toBe(u2.canonicalKey);
  });

  test("merges duplicate articles across Hacker News & Lobsters and sums points/comments with cross-source boost", () => {
    const now = 1_765_000_000_000;
    const raw = getCuratedFallbackStories(now);
    expect(raw).toHaveLength(6);

    // 2 of the 6 raw stories share the Rust Zero-Alloc URL (HN 342 pts + Lobsters 94 pts = 436 pts!)
    const clusters = clusterAndRankStories(raw, now);
    expect(clusters).toHaveLength(5);

    const topCluster = clusters[0]!;
    expect(topCluster.sources).toEqual(["hackernews", "lobsters"]);
    expect(topCluster.totalPoints).toBe(342 + 94);
    expect(topCluster.totalComments).toBe(128 + 41);
    expect(topCluster.discussionLinks).toHaveLength(2);

    // Filtering by source='lobsters' + search='proxy' isolates the Go 1.27 story
    const filtered = queryStoryClusters(clusters, new Set(), new Set(), {
      sourceFilter: "lobsters",
      search: "proxy",
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.title).toContain("Go 1.27");
  });
});

describe("RSS 2.0 & Atom 1.0 XML Feed Ingestion", () => {
  test("parses RSS 2.0 CDATA items and Atom 1.0 <entry> feeds accurately", () => {
    const rssXml = `<?xml version="1.0"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Bitcask Log-Structured Hash Tables]]></title>
          <link>https://jmjlabs.io/notes/bitcask</link>
          <pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate>
          <category>Storage</category>
        </item>
      </rss>`;

    const rssItems = parseRssOrAtomXml(rssXml);
    expect(rssItems).toHaveLength(1);
    expect(rssItems[0]?.title).toBe("Bitcask Log-Structured Hash Tables");
    expect(rssItems[0]?.tags).toEqual(["storage"]);

    const atomXml = `<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>epoll vs io_uring Latency</title>
          <link href="https://kernel.example.org/io-uring" />
          <updated>2026-12-15T12:00:00Z</updated>
        </entry>
      </feed>`;

    const atomItems = parseRssOrAtomXml(atomXml);
    expect(atomItems).toHaveLength(1);
    expect(atomItems[0]?.url).toBe("https://kernel.example.org/io-uring");
  });
});
