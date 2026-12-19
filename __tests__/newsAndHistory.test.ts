import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  Linking: { openURL: vi.fn() },
}));

import {
  fenerbahceHistoryEvents,
  getTodayHistoricalEvent,
} from "@/data/historyData";
import { decodeHtmlEntities, parseRssXml } from "@/services/newsService";

describe("newsService parseRssXml", () => {
  it("parses CDATA, numeric HTML entities, images, and filters Fenerbahçe items when required", () => {
    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[Fenerbahçe&#39;den dev transfer hamlesi]]></title>
          <link>https://example.com/fb-transfer</link>
          <description><![CDATA[<p>Kadıköy ekibi imza aşamasında.</p>]]></description>
          <pubDate>Thu, 19 Nov 2026 09:30:00 +0300</pubDate>
          <media:content url="https://cdn.example.com/fb.jpg" />
        </item>
        <item>
          <title>Başka bir takım haberi</title>
          <link>https://example.com/other</link>
          <description>İlgisiz içerik</description>
        </item>
      </channel></rss>
    `;

    const filtered = parseRssXml(xml, "FUTBOL", true);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].title).toBe("Fenerbahçe'den dev transfer hamlesi");
    expect(filtered[0].category).toBe("TRANSFER");
    expect(filtered[0].image).toBe("https://cdn.example.com/fb.jpg");
    expect(filtered[0].date).toContain("2026");

    const unfiltered = parseRssXml(xml, "FUTBOL", false, "A Spor");
    expect(unfiltered).toHaveLength(2);
    expect(unfiltered[0].source).toBe("A Spor");
    expect(unfiltered[0].publishedAtMs).toBeGreaterThan(0);
  });

  it("parses Atom entries with alternate href links, published dates, and embedded images", () => {
    const atom = `
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>https://www.ntvspor.net/basketbol/fenerbahce-galibiyet-1</id>
          <title type="text">Fenerbahçe'den Trabzonspor'a 31 sayı fark</title>
          <summary type="text">Fenerbahçe Tarfin BSL maçını kazandı.</summary>
          <published>2026-12-06T16:30:07+03:00</published>
          <category term="Basketbol" />
          <link rel="alternate" href="https://www.ntvspor.net/basketbol/fenerbahce-galibiyet-1" />
          <content type="html"><![CDATA[<img src="https://images.ntvspor.net/images/fb.jpg" />]]></content>
        </entry>
      </feed>
    `;

    const parsed = parseRssXml(atom, "BASKETBOL", true, "NTV Spor");
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe("Fenerbahçe'den Trabzonspor'a 31 sayı fark");
    expect(parsed[0].link).toBe(
      "https://www.ntvspor.net/basketbol/fenerbahce-galibiyet-1",
    );
    expect(parsed[0].image).toBe("https://images.ntvspor.net/images/fb.jpg");
    expect(parsed[0].category).toBe("BASKETBOL");
    expect(parsed[0].source).toBe("NTV Spor");
    expect(parsed[0].publishedAtMs).toBeGreaterThan(0);
  });

  it("stops parsing immediately once maxItems matching entries are collected", () => {
    const xml = `
      <rss><channel>
        <item><title>Fenerbahçe Haber 1</title><link>https://example.com/1</link></item>
        <item><title>Fenerbahçe Haber 2</title><link>https://example.com/2</link></item>
        <item><title>Fenerbahçe Haber 3</title><link>https://example.com/3</link></item>
      </channel></rss>
    `;
    const limited = parseRssXml(xml, "FUTBOL", true, "Test", 2);
    expect(limited).toHaveLength(2);
    expect(limited[0].title).toBe("Fenerbahçe Haber 1");
    expect(limited[1].title).toBe("Fenerbahçe Haber 2");
  });

  it("ignores out-of-range numeric HTML entities without throwing RangeError", () => {
    expect(decodeHtmlEntities("Fenerbahçe &#99999999; &#xFFFFFFF; Haber")).toBe(
      "Fenerbahçe Haber",
    );
  });
});

describe("historyData archive", () => {
  it("contains at least 25 unique chronological milestones", () => {
    expect(fenerbahceHistoryEvents.length).toBeGreaterThanOrEqual(25);
    const ids = new Set(fenerbahceHistoryEvents.map((e) => e.id));
    expect(ids.size).toBe(fenerbahceHistoryEvents.length);
  });

  it("matches exact historical date first in getTodayHistoricalEvent", () => {
    const nov6 = getTodayHistoricalEvent(new Date("2026-11-06T12:00:00Z"));
    expect(nov6.id).toBe("h-2002-11-06");
  });
});
