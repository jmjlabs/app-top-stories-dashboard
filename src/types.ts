export type StorySourceId = "hackernews" | "lobsters" | "devto" | "rss";
export type SortStrategy = "gravity" | "points" | "newest" | "comments";

export interface RawSourceStory {
  source: StorySourceId;
  externalId: string;
  title: string;
  url: string;
  discussionUrl: string;
  author: string;
  points: number;
  commentCount: number;
  publishedAtMs: number;
  tags: string[];
}

export interface UnifiedStoryCluster {
  canonicalKey: string;
  title: string;
  url: string;
  domain: string;
  sources: StorySourceId[];
  discussionLinks: Array<{ source: StorySourceId; url: string }>;
  totalPoints: number;
  totalComments: number;
  earliestPublishedAtMs: number;
  gravityScore: number;
  tags: string[];
}

export interface FeedQueryOptions {
  sourceFilter?: StorySourceId | "all";
  search?: string;
  tag?: string | null;
  sort?: SortStrategy;
  onlySaved?: boolean;
  hideRead?: boolean;
}
