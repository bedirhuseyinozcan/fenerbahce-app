import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAggregatedNews } from "../worker/src/edgeNews";

const RSS_ASPOR = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Fenerbahçe&#39;ye Dev Transfer İmzası &#99999999;]]></title>
    <link>https://www.aspor.com.tr/fenerbahce/transfer-1</link>
    <pubDate>Fri, 18 Dec 2026 18:00:00 GMT</pubDate>
    <enclosure url="http://cdn.aspor.com.tr/img1.jpg" type="image/jpeg" />
  </item>
  <item>
    <title>Fenerbahçe Beko EuroLeague zaferi</title>
    <link>https://www.aspor.com.tr/fenerbahce/basket-2</link>
    <pubDate>Fri, 18 Dec 2026 17:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

const ATOM_NTV_VOLEYBOL = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Fenerbahçe Medicana Vargas ile kazandı</title>
    <link rel="alternate" href="https://www.ntvspor.net/voleybol/fb-1" />
    <updated>2026-12-18T19:00:00Z</updated>
  </entry>
  <entry>
    <title>Diğer kulüp voleybol maçı</title>
    <link rel="alternate" href="https://www.ntvspor.net/voleybol/other" />
    <updated>2026-12-18T20:00:00Z</updated>
  </entry>
</feed>`;

describe("worker/src/edgeNews", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("aggregates RSS + Atom feeds, filters by Fenerbahçe keyword, classifies categories, and deduplicates", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("aspor.com.tr")) {
        return new Response(RSS_ASPOR, { status: 200 });
      }
      if (url.includes("ntvspor.net/rss/kategori/voleybol")) {
        return new Response(ATOM_NTV_VOLEYBOL, { status: 200 });
      }
      if (url.includes("fotomac.com.tr")) {
        return new Response(
          `<rss><channel><item><title>Fenerbahçe'ye Dev Transfer İmzası</title><link>https://www.fotomac.com.tr/dup</link><pubDate>Fri, 18 Dec 2026 16:00:00 GMT</pubDate></item></channel></rss>`,
          { status: 200 },
        );
      }
      return new Response("", { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const items = await fetchAggregatedNews();
    expect(items).toHaveLength(3);

    expect(items[0]).toMatchObject({
      title: "Fenerbahçe Medicana Vargas ile kazandı",
      category: "VOLEYBOL",
      source: "NTV Spor",
    });

    expect(items[1]).toMatchObject({
      title: "Fenerbahçe'ye Dev Transfer İmzası",
      category: "TRANSFER",
      image: "https://cdn.aspor.com.tr/img1.jpg",
      source: "A Spor",
    });

    expect(items[2]).toMatchObject({
      title: "Fenerbahçe Beko EuroLeague zaferi",
      category: "BASKETBOL",
      source: "A Spor",
    });
  });
});
