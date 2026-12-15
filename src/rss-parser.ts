import type { RawSourceStory } from "./types";

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const m = re.exec(block);
  return m ? decodeXmlEntities(m[1]!) : "";
}

/**
 * Zero-dependency RSS 2.0 (`<item>`) & Atom 1.0 (`<entry>`) XML feed parser
 * allowing custom engineering blogs and Lobsters/HN RSS feeds to be ingested directly.
 */
export function parseRssOrAtomXml(xml: string, fallbackAuthor = "RSS Feed"): RawSourceStory[] {
  const stories: RawSourceStory[] = [];

  // 1. RSS 2.0 <item> blocks
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRegex.exec(xml)) !== null) {
    const block = m[1]!;
    const title = extractTag(block, "title");
    const link = extractTag(block, "link");
    const guid = extractTag(block, "guid") || link;
    const pubDate = extractTag(block, "pubDate") || extractTag(block, "dc:date");
    const author = extractTag(block, "dc:creator") || extractTag(block, "author") || fallbackAuthor;

    const cats = Array.from(block.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)).map((c) =>
      decodeXmlEntities(c[1]!).toLowerCase()
    );

    if (title && link) {
      const parsedMs = Date.parse(pubDate);
      stories.push({
        source: "rss",
        externalId: guid,
        title,
        url: link,
        discussionUrl: extractTag(block, "comments") || link,
        author,
        points: 25,
        commentCount: 0,
        publishedAtMs: Number.isFinite(parsedMs) ? parsedMs : Date.now(),
        tags: cats.length > 0 ? cats : ["rss"],
      });
    }
  }

  if (stories.length > 0) return stories;

  // 2. Atom 1.0 <entry> blocks
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  while ((m = entryRegex.exec(xml)) !== null) {
    const block = m[1]!;
    const title = extractTag(block, "title");
    const hrefMatch = /<link\b[^>]*href\s*=\s*["']([^"']+)["']/i.exec(block);
    const link = hrefMatch ? decodeXmlEntities(hrefMatch[1]!) : extractTag(block, "id");
    const updated = extractTag(block, "updated") || extractTag(block, "published");
    const author = extractTag(block, "name") || fallbackAuthor;

    if (title && link) {
      const parsedMs = Date.parse(updated);
      stories.push({
        source: "rss",
        externalId: extractTag(block, "id") || link,
        title,
        url: link,
        discussionUrl: link,
        author,
        points: 25,
        commentCount: 0,
        publishedAtMs: Number.isFinite(parsedMs) ? parsedMs : Date.now(),
        tags: ["atom"],
      });
    }
  }

  return stories;
}
