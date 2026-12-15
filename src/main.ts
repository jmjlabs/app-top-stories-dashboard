import {
  fetchLiveDevToTop,
  fetchLiveHackerNewsTop,
  getCuratedFallbackStories,
} from "./connectors";
import { clusterAndRankStories, queryStoryClusters } from "./ranking";
import { parseRssOrAtomXml } from "./rss-parser";
import type { RawSourceStory, SortStrategy, StorySourceId } from "./types";

const SAVED_KEY = "jmjlabs.app-top-stories.saved.v1";
const READ_KEY = "jmjlabs.app-top-stories.read.v1";

function loadStringSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function saveStringSet(key: string, set: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore quota errors
  }
}

function formatAgeShort(publishedAtMs: number, nowMs = Date.now()): string {
  const mins = Math.max(1, Math.round((nowMs - publishedAtMs) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function bootstrap(): void {
  let rawPool: RawSourceStory[] = getCuratedFallbackStories();
  const savedSet = loadStringSet(SAVED_KEY);
  const readSet = loadStringSet(READ_KEY);

  let activeSource: StorySourceId | "all" = "all";

  const fetchLiveBtn = document.getElementById("fetch-live-btn");
  const toggleRssBtn = document.getElementById("toggle-rss-btn");
  const statusPill = document.getElementById("status-pill");
  const rssDrawer = document.getElementById("rss-drawer");
  const rssInput = document.getElementById("rss-xml-input") as HTMLTextAreaElement | null;
  const ingestRssBtn = document.getElementById("ingest-rss-btn");

  const sourceTabs = document.getElementById("source-tabs");
  const searchInput = document.getElementById("search-input") as HTMLInputElement | null;
  const sortSelect = document.getElementById("sort-select") as HTMLSelectElement | null;
  const savedOnlyChk = document.getElementById("saved-only-chk") as HTMLInputElement | null;
  const hideReadChk = document.getElementById("hide-read-chk") as HTMLInputElement | null;
  const storiesList = document.getElementById("stories-list");

  const renderFeed = (): void => {
    if (!storiesList) return;
    const allClusters = clusterAndRankStories(rawPool);
    const visible = queryStoryClusters(allClusters, savedSet, readSet, {
      sourceFilter: activeSource,
      search: searchInput?.value ?? "",
      sort: (sortSelect?.value ?? "gravity") as SortStrategy,
      onlySaved: savedOnlyChk?.checked ?? false,
      hideRead: hideReadChk?.checked ?? false,
    });

    storiesList.innerHTML =
      visible.length === 0
        ? `<p style="font-family:var(--mono);font-size:0.8rem;color:var(--muted)">No story clusters match current filters.</p>`
        : visible
            .map((c, idx) => {
              const isSaved = savedSet.has(c.canonicalKey);
              const isRead = readSet.has(c.canonicalKey);
              const multi = c.sources.length > 1;

              const sourceLinks = c.discussionLinks
                .map(
                  (d) =>
                    `<a href="${d.url}" target="_blank" rel="noopener" class="src-badge ${multi ? "multi" : ""}">${d.source.toUpperCase()}</a>`
                )
                .join(" ");

              const tagsStr = c.tags
                .slice(0, 4)
                .map((t) => `#${t.replace(/</g, "&lt;")}`)
                .join(" ");

              return `<article class="story-card ${isRead ? "is-read" : ""}">
                <div class="rank-num">${String(idx + 1).padStart(2, "0")}</div>
                <div>
                  <a href="${c.url}" target="_blank" rel="noopener" class="story-title" data-mark-read="${c.canonicalKey}">${c.title.replace(/</g, "&lt;")}</a>
                  <span class="domain-badge">(${c.domain.replace(/</g, "&lt;")})</span>
                  <div class="story-meta">
                    <strong>▲ ${c.totalPoints} pts</strong>
                    <span>&middot; ${c.totalComments} comments</span>
                    <span>&middot; ${formatAgeShort(c.earliestPublishedAtMs)}</span>
                    <span>&middot; Gravity ${c.gravityScore.toFixed(1)}</span>
                    ${sourceLinks}
                    <span>${tagsStr}</span>
                  </div>
                </div>
                <button type="button" class="save-btn ${isSaved ? "saved" : ""}" data-save="${c.canonicalKey}">${isSaved ? "Saved ★" : "Save ☆"}</button>
              </article>`;
            })
            .join("");
  };

  fetchLiveBtn?.addEventListener("click", async () => {
    if (statusPill) statusPill.textContent = "Syncing HN + Dev.to...";
    const results = await Promise.allSettled([
      fetchLiveHackerNewsTop(18),
      fetchLiveDevToTop(14),
    ]);

    const fresh: RawSourceStory[] = [];
    for (const r of results) {
      if (r.status === "fulfilled") fresh.push(...r.value);
    }

    if (fresh.length > 0) {
      rawPool = [...fresh, ...rawPool.filter((s) => s.source === "rss")];
      if (statusPill) statusPill.textContent = `Live Synced (${fresh.length} items)`;
    } else if (statusPill) {
      statusPill.textContent = "Offline Fallback Active";
    }
    renderFeed();
  });

  toggleRssBtn?.addEventListener("click", () => {
    if (!rssDrawer) return;
    rssDrawer.style.display = rssDrawer.style.display === "none" ? "block" : "none";
  });

  ingestRssBtn?.addEventListener("click", () => {
    if (!rssInput) return;
    const parsed = parseRssOrAtomXml(rssInput.value);
    if (parsed.length > 0) {
      rawPool = [...parsed, ...rawPool];
      rssInput.value = "";
      if (rssDrawer) rssDrawer.style.display = "none";
      if (statusPill) statusPill.textContent = `Merged +${parsed.length} RSS stories`;
      renderFeed();
    }
  });

  sourceTabs?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-src]");
    if (!btn || !btn.dataset.src) return;
    activeSource = btn.dataset.src as StorySourceId | "all";
    sourceTabs.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderFeed();
  });

  storiesList?.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const saveBtn = target.closest<HTMLButtonElement>("[data-save]");
    if (saveBtn?.dataset.save) {
      const k = saveBtn.dataset.save;
      if (savedSet.has(k)) savedSet.delete(k);
      else savedSet.add(k);
      saveStringSet(SAVED_KEY, savedSet);
      renderFeed();
      return;
    }

    const link = target.closest<HTMLElement>("[data-mark-read]");
    if (link?.dataset.markRead) {
      readSet.add(link.dataset.markRead);
      saveStringSet(READ_KEY, readSet);
      setTimeout(renderFeed, 80);
    }
  });

  searchInput?.addEventListener("input", renderFeed);
  sortSelect?.addEventListener("change", renderFeed);
  savedOnlyChk?.addEventListener("change", renderFeed);
  hideReadChk?.addEventListener("change", renderFeed);

  window.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== searchInput && document.activeElement?.tagName !== "TEXTAREA") {
      e.preventDefault();
      searchInput?.focus();
    }
  });

  renderFeed();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  bootstrap();
}
