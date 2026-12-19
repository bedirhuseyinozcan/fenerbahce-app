import { getNotificationPrefs } from "@/services/notificationPrefs";
import type { NewsData } from "@/types";
import { formatIstanbulDate, formatIstanbulTime } from "@/utils/dateTime";
import { yieldToMain } from "@/utils/performance";
import { safeFetch, safeFetchJson } from "@/utils/safeFetch";
import {
  getPersistedEnvelope,
  setPersistedEnvelopeDeferred,
} from "@/utils/storage";

interface NewsFeedSpec {
  url: string;
  sourceName: string;
  defaultCategory: string;
  requireFenerbahceKeyword?: boolean;
}

const NEWS_FEED_SOURCES: NewsFeedSpec[] = [
  {
    url: "https://www.aspor.com.tr/rss/fenerbahce.xml",
    sourceName: "A Spor",
    defaultCategory: "FUTBOL",
  },
  {
    url: "https://www.ntvspor.net/rss/kategori/futbol",
    sourceName: "NTV Spor",
    defaultCategory: "FUTBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.ntvspor.net/rss/kategori/basketbol",
    sourceName: "NTV Spor",
    defaultCategory: "BASKETBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.ntvspor.net/rss/kategori/voleybol",
    sourceName: "NTV Spor",
    defaultCategory: "VOLEYBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.hurriyet.com.tr/rss/spor",
    sourceName: "Hürriyet",
    defaultCategory: "FUTBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.haberturk.com/rss/spor.xml",
    sourceName: "Habertürk",
    defaultCategory: "FUTBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.cnnturk.com/feed/rss/spor/news",
    sourceName: "CNN Türk",
    defaultCategory: "FUTBOL",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.aa.com.tr/tr/rss/default?cat=spor",
    sourceName: "AA",
    defaultCategory: "KULÜP",
    requireFenerbahceKeyword: true,
  },
  {
    url: "https://www.fotomac.com.tr/rss/fenerbahce.xml",
    sourceName: "Fotomaç",
    defaultCategory: "FUTBOL",
  },
];

const DEFAULT_NEWS_IMAGE =
  "https://media.fenerbahce.org/getmedia/5c3702c2-d352-45e3-b09e-7341857c50be/stad.jpg";
const PERSISTENT_NEWS_KEY = "fb_persisted_news_v2";
const NEWS_TTL_MS = 2 * 60 * 1000;

let cachedNews: NewsData[] | null = null;
let lastNewsFetch = 0;
let inFlightNewsPromise: Promise<NewsData[]> | null = null;

export function getCachedNewsSync(): NewsData[] | null {
  if (cachedNews && cachedNews.length > 0) return cachedNews;
  const envelope = getPersistedEnvelope<NewsData[]>(PERSISTENT_NEWS_KEY);
  if (envelope && Array.isArray(envelope.data) && envelope.data.length > 0) {
    cachedNews = envelope.data;
    if (lastNewsFetch === 0 && envelope.updatedAt > 0) {
      lastNewsFetch = envelope.updatedAt;
    }
    return envelope.data;
  }
  return null;
}

export function getCachedNewsUpdatedAtSync(): number {
  if (lastNewsFetch > 0) return lastNewsFetch;
  const envelope = getPersistedEnvelope<NewsData[]>(PERSISTENT_NEWS_KEY);
  if (envelope && envelope.updatedAt > 0) {
    lastNewsFetch = envelope.updatedAt;
    return envelope.updatedAt;
  }
  return 0;
}

export function decodeHtmlEntities(str: string): string {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTagValue(itemXml: string, tagName: string): string {
  const regex = new RegExp(
    `<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    "i",
  );
  const m = itemXml.match(regex);
  return m ? m[1] : "";
}

function extractEntryLink(itemXml: string): string {
  const atomHref =
    itemXml.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
    itemXml.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["']/i) ||
    itemXml.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (atomHref?.[1]) {
    return decodeHtmlEntities(atomHref[1]);
  }
  const tagLink = decodeHtmlEntities(extractTagValue(itemXml, "link"));
  if (tagLink) return tagLink;
  const idVal = decodeHtmlEntities(extractTagValue(itemXml, "id"));
  return idVal.startsWith("http") ? idVal : "";
}

function extractEntryImage(itemXml: string): string {
  const decodedCdata = itemXml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const mediaMatch =
    decodedCdata.match(/<media:content[^>]*\burl=["']([^"']+)["']/i) ||
    decodedCdata.match(/<media:thumbnail[^>]*\burl=["']([^"']+)["']/i) ||
    decodedCdata.match(/<enclosure[^>]*\burl=["']([^"']+)["']/i) ||
    decodedCdata.match(/<img[^>]*\bsrc=["']([^"']+)["']/i) ||
    decodedCdata.match(/url=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  const raw = mediaMatch?.[1] ? mediaMatch[1].replace(/&amp;/g, "&").trim() : "";
  if (raw.startsWith("http://")) {
    return raw.replace("http://", "https://");
  }
  return raw || DEFAULT_NEWS_IMAGE;
}

function classifyNewsCategory(
  title: string,
  rawCategory: string,
  fallbackCat: string,
): string {
  const lower = title.toLocaleLowerCase("tr-TR");
  if (
    lower.includes("transfer") ||
    lower.includes("imza") ||
    lower.includes("teklif") ||
    lower.includes("bonservis") ||
    lower.includes("kadro dışı")
  ) {
    return "TRANSFER";
  }
  if (
    lower.includes("beko") ||
    lower.includes("tarfin") ||
    lower.includes("euroleague") ||
    lower.includes("jasikevicius") ||
    lower.includes("basketbol") ||
    lower.includes("bsl") ||
    lower.includes("kbsl")
  ) {
    return "BASKETBOL";
  }
  if (
    lower.includes("vargas") ||
    lower.includes("eda erdem") ||
    lower.includes("sultanlar") ||
    lower.includes("efeler") ||
    lower.includes("voleybol") ||
    lower.includes("medicana")
  ) {
    return "VOLEYBOL";
  }
  const catClean = decodeHtmlEntities(rawCategory).toLocaleUpperCase("tr-TR");
  if (
    catClean === "FUTBOL" ||
    catClean === "BASKETBOL" ||
    catClean === "VOLEYBOL" ||
    catClean === "TRANSFER" ||
    catClean === "KULÜP"
  ) {
    return catClean;
  }
  return fallbackCat;
}

export function parseRssXml(
  xmlText: string,
  defaultCategory: string,
  requireFenerbahceKeyword: boolean = false,
  sourceName?: string,
  maxItems: number = Infinity,
): NewsData[] {
  if (!xmlText) return [];
  const rssItems = xmlText.match(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi) || [];
  const atomEntries =
    rssItems.length === 0
      ? xmlText.match(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi) || []
      : [];
  const rawItems = rssItems.length > 0 ? rssItems : atomEntries;
  const parsed: NewsData[] = [];

  for (let index = 0; index < rawItems.length && parsed.length < maxItems; index++) {
    const item = rawItems[index];
    const link = extractEntryLink(item);
    const title =
      decodeHtmlEntities(extractTagValue(item, "title")) || "Fenerbahçe Haberi";
    const desc = decodeHtmlEntities(
      extractTagValue(item, "description") ||
        extractTagValue(item, "summary") ||
        extractTagValue(item, "content"),
    );

    if (requireFenerbahceKeyword) {
      const hay = `${title} ${desc}`.toLocaleLowerCase("tr-TR");
      if (!hay.includes("fenerbah")) {
        continue;
      }
    }

    const pubRaw = decodeHtmlEntities(
      extractTagValue(item, "pubDate") ||
        extractTagValue(item, "published") ||
        extractTagValue(item, "updated"),
    );
    let date = "";
    let publishedAtMs = 0;
    if (pubRaw) {
      const d = new Date(pubRaw);
      if (!Number.isNaN(d.getTime())) {
        publishedAtMs = d.getTime();
        date = `${formatIstanbulDate(d)} • ${formatIstanbulTime(d)}`;
      }
    }

    const atomCatMatch = item.match(/<category[^>]*term=["']([^"']+)["']/i);
    const rawCat = atomCatMatch?.[1] || extractTagValue(item, "category");
    const category = classifyNewsCategory(title, rawCat, defaultCategory);
    const image = extractEntryImage(item);

    parsed.push({
      id: `news-${index}-${link.slice(-25).replace(/[^a-zA-Z0-9]/g, "") || "item"}`,
      title,
      link,
      image,
      date,
      category,
      source: sourceName,
      publishedAtMs,
    });
  }

  return parsed;
}

function normalizeTitleFingerprint(title: string): string {
  return title
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşü0-9]+/g, " ")
    .trim()
    .slice(0, 48);
}

export const fetchNews = async (
  forceRefresh: boolean = false,
): Promise<NewsData[]> => {
  if (
    !forceRefresh &&
    cachedNews &&
    cachedNews.length > 0 &&
    Date.now() - lastNewsFetch < NEWS_TTL_MS
  ) {
    return cachedNews;
  }

  if (inFlightNewsPromise) {
    return inFlightNewsPromise;
  }

  inFlightNewsPromise = (async (): Promise<NewsData[]> => {
    try {
      const workerBase = (getNotificationPrefs().workerBaseUrl || "")
        .trim()
        .replace(/\/+$/, "");
      if (workerBase) {
        const edgeJson = await safeFetchJson<{
          ok?: boolean;
          news?: NewsData[];
        }>(`${workerBase}/v1/news`, undefined, 4000);
        if (
          edgeJson?.ok &&
          Array.isArray(edgeJson.news) &&
          edgeJson.news.length > 0
        ) {
          const fetchedAt = Date.now();
          cachedNews = edgeJson.news;
          lastNewsFetch = fetchedAt;
          setPersistedEnvelopeDeferred(
            PERSISTENT_NEWS_KEY,
            edgeJson.news.slice(0, 40),
            fetchedAt,
          );
          return edgeJson.news;
        }
      }

      const responses = await Promise.all(
        NEWS_FEED_SOURCES.map((src) =>
          safeFetch(src.url, undefined, 5500)
            .then(async (r) => ({
              text: r?.ok ? await r.text() : "",
              spec: src,
            }))
            .catch(() => ({ text: "", spec: src })),
        ),
      );

      const rawCombined: NewsData[] = [];
      for (const { text: xmlText, spec } of responses) {
        if (!xmlText) continue;
        await yieldToMain();
        const items = parseRssXml(
          xmlText,
          spec.defaultCategory,
          Boolean(spec.requireFenerbahceKeyword),
          spec.sourceName,
          15,
        );
        rawCombined.push(...items);
      }

      rawCombined.sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));

      const seenLinks = new Set<string>();
      const seenTitles = new Set<string>();
      const newsList: NewsData[] = [];

      for (const entry of rawCombined) {
        if (entry.link && seenLinks.has(entry.link)) continue;
        const titleKey = normalizeTitleFingerprint(entry.title);
        if (titleKey && seenTitles.has(titleKey)) continue;

        if (entry.link) seenLinks.add(entry.link);
        if (titleKey) seenTitles.add(titleKey);
        newsList.push({
          ...entry,
          id: `news-${newsList.length}-${entry.link.slice(-25).replace(/[^a-zA-Z0-9]/g, "") || newsList.length}`,
        });
      }

      if (newsList.length > 0) {
        const fetchedAt = Date.now();
        cachedNews = newsList;
        lastNewsFetch = fetchedAt;
        setPersistedEnvelopeDeferred(
          PERSISTENT_NEWS_KEY,
          newsList.slice(0, 40),
          fetchedAt,
        );
        return newsList;
      }

      return getCachedNewsSync() || [];
    } catch {
      return getCachedNewsSync() || [];
    } finally {
      inFlightNewsPromise = null;
    }
  })();

  return inFlightNewsPromise;
};
