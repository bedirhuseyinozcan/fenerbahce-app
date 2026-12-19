export interface EdgeNewsItem {
  id: string;
  title: string;
  link: string;
  image: string;
  date: string;
  category: string;
  source?: string;
  publishedAtMs?: number;
}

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

const ISTANBUL_DATE_FMT = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  weekday: "long",
  timeZone: "Europe/Istanbul",
});

const ISTANBUL_TIME_FMT = new Intl.DateTimeFormat("tr-TR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Istanbul",
});

function decodeHtmlEntities(str: string): string {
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

function parseRssXml(
  xmlText: string,
  defaultCategory: string,
  requireFenerbahceKeyword: boolean,
  sourceName: string,
  maxItems: number,
): EdgeNewsItem[] {
  if (!xmlText) return [];
  const rssItems = xmlText.match(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi) || [];
  const atomEntries =
    rssItems.length === 0
      ? xmlText.match(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi) || []
      : [];
  const rawItems = rssItems.length > 0 ? rssItems : atomEntries;
  const parsed: EdgeNewsItem[] = [];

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
        const t = ISTANBUL_TIME_FMT.format(d).replace(/^24:/, "00:");
        date = `${ISTANBUL_DATE_FMT.format(d)} • ${t}`;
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

async function fetchFeedTextWithTimeout(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Fenerbahce1907App/1.1" },
    });
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAggregatedNews(): Promise<EdgeNewsItem[]> {
  const responses = await Promise.all(
    NEWS_FEED_SOURCES.map(async (spec) => ({
      text: await fetchFeedTextWithTimeout(spec.url),
      spec,
    })),
  );

  const rawCombined: EdgeNewsItem[] = [];
  for (const { text, spec } of responses) {
    if (!text) continue;
    rawCombined.push(
      ...parseRssXml(
        text,
        spec.defaultCategory,
        Boolean(spec.requireFenerbahceKeyword),
        spec.sourceName,
        15,
      ),
    );
  }

  rawCombined.sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));

  const seenLinks = new Set<string>();
  const seenTitles = new Set<string>();
  const newsList: EdgeNewsItem[] = [];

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
    if (newsList.length >= 40) break;
  }

  return newsList;
}
