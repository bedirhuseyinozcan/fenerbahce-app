import {
  buildBasketballLineup,
  buildBasketballTeamStats,
  formatTbfNameTr,
  parseTbfDailyMatchesJson,
  parseTbfRosterJson,
  parseTbfStandingsJson,
  parseTbfTeamMatchesJson,
  pickLatestTbfLeagueSeason,
} from "@/features/matches/parsers/tbfBasketball";
import { describe, expect, it } from "vitest";

describe("tbfBasketball parser", () => {
  it("resolves latest league season metadata for BSL and KBSL", () => {
    const bslMeta = pickLatestTbfLeagueSeason(
      { data: [{ faaliyet_ID: 22214, sezon_ID: 174 }] },
      "bsl",
    );
    expect(bslMeta).toEqual({
      prefix: "bsl",
      activityId: 22214,
      seasonId: 174,
      competitionLabel: "Türkiye Sigorta BSL",
    });

    const kbslMeta = pickLatestTbfLeagueSeason(
      { data: [{ faaliyet_ID: 22209, sezon_ID: 174 }] },
      "kbsl",
    );
    expect(kbslMeta?.competitionLabel).toBe("Kadınlar Basketbol Süper Ligi");
  });

  it("parses TBF standings and extracts Fenerbahçe teamProcessId", () => {
    const { standings, fenerbahceTeamProcessId } = parseTbfStandingsJson(
      {
        data: [
          {
            standings: [
              {
                takimIslemId: 266025,
                takimAdi: "FENERBAHÇE TARFİN",
                sira: 2,
                o: 10,
                g: 7,
                m: 3,
                a: 878,
                y: 798,
                puan: 17,
                teamLogo: "https://tbf.org.tr/logo.png",
              },
              {
                takimIslemId: 265991,
                takimAdi: "BAHÇEŞEHİR KOLEJİ",
                sira: 1,
                o: 10,
                g: 9,
                m: 1,
                a: 947,
                y: 827,
                puan: 19,
                teamLogo: "https://tbf.org.tr/bah.png",
              },
            ],
          },
        ],
      },
      false,
    );

    expect(fenerbahceTeamProcessId).toBe(266025);
    expect(standings).toHaveLength(2);
    expect(standings[0].teamName).toBe("Bahçeşehir Koleji");
    expect(standings[1].teamName).toBe("Fenerbahçe Beko");
    expect(standings[1].badge).toBe("fener.png");
    expect(standings[1].goalDifference).toBe(80);
  });

  it("parses BSL team schedule and daily live matches", () => {
    const meta = {
      prefix: "bsl" as const,
      activityId: 22214,
      seasonId: 174,
      competitionLabel: "Türkiye Sigorta BSL",
    };

    const schedule = parseTbfTeamMatchesJson(
      {
        data: {
          maclar: [
            {
              matchId: 346349,
              tarih: "2026-12-06T13:00:00",
              salon: "Ülker Spor ve Etkinlik Salonu",
              takimA: "FENERBAHÇE TARFİN",
              takimB: "TRABZONSPOR",
              skorA: "105",
              skorB: "74",
              formattedWeek: "10. Hafta",
              isPlayed: true,
              durum: "Oynandı",
              durumId: 1,
            },
            {
              matchId: 346360,
              tarih: "2026-12-13T18:00:00",
              salon: "Sinan Erdem",
              takimA: "ANADOLU EFES",
              takimB: "FENERBAHÇE TARFİN",
              skorA: "-",
              skorB: "-",
              formattedWeek: "11. Hafta",
              isPlayed: false,
              durum: "Oynanmadı",
              durumId: 0,
            },
          ],
        },
      },
      meta,
    );

    expect(schedule).toHaveLength(2);
    expect(schedule[0]).toMatchObject({
      id: "tbf-346349",
      branch: "Basketbol",
      homeTeam: "Fenerbahçe Beko",
      awayTeam: "Trabzonspor",
      homeScore: "105",
      awayScore: "74",
      status: "finished",
      leagueSlug: "bsl",
    });
    expect(schedule[1]).toMatchObject({
      id: "tbf-346360",
      status: "upcoming",
      homeScore: null,
      awayScore: null,
    });

    const daily = parseTbfDailyMatchesJson({
      data: [
        {
          matches: [
            {
              matchId: 346999,
              activityCode: "kbsl",
              matchDate: "2026-12-06T15:00:00",
              week: "10. Hafta",
              venueName: "Metro Enerji",
              matchStatus: "Canlı",
              matchStatusId: 2,
              homeTeam: { name: "FENERBAHÇE TARFİN", score: "54" },
              awayTeam: { name: "GALATASARAY", score: "48" },
            },
          ],
        },
      ],
    });

    expect(daily).toHaveLength(1);
    expect(daily[0]).toMatchObject({
      id: "tbf-346999",
      homeTeam: "Fenerbahçe Opet",
      status: "live",
      homeScore: "54",
      awayScore: "48",
      leagueSlug: "kbsl",
    });
  });

  it("builds basketball lineups, team stats, and active rosters cleanly", () => {
    const lineup = buildBasketballLineup(
      [
        {
          playerId: 1,
          jerseyNumber: "8",
          playerName: "Talen Horton-Tucker",
          points: 18,
          assists: 5,
        },
      ],
      [
        {
          playerId: 2,
          jerseyNumber: "10",
          playerName: "Melih Mahmutoğlu",
          points: 9,
          totalRebounds: 2,
          assists: 1,
        },
      ],
      "SARUNAS JASIKEVICIUS",
    );

    expect(lineup.isConfirmed).toBe(true);
    expect(lineup.coach).toBe("Sarunas Jasikevicius");
    expect(lineup.startingXI[0]).toMatchObject({
      number: 8,
      goals: 18,
      assists: 5,
    });
    expect(lineup.substitutes[0].position).toBe("9S • 2R • 1A");

    const stats = buildBasketballTeamStats(
      {
        twoPointShots: 26,
        twoPointShotAttempts: 40,
        twoPointPercentage: 65,
        threePointShots: 10,
        threePointShotAttempts: 28,
        threePointPercentage: 36,
        freeThrows: 15,
        freeThrowAttempts: 18,
        freeThrowPercentage: 83,
        totalRebounds: 38,
        assists: 24,
        steals: 8,
        blocks: 4,
        turnovers: 10,
      },
      {
        twoPointShots: 19,
        twoPointShotAttempts: 38,
        twoPointPercentage: 50,
        threePointShots: 6,
        threePointShotAttempts: 20,
        threePointPercentage: 30,
        freeThrows: 12,
        freeThrowAttempts: 16,
        freeThrowPercentage: 75,
        totalRebounds: 30,
        assists: 16,
        steals: 5,
        blocks: 2,
        turnovers: 14,
      },
    );
    expect(stats.length).toBeGreaterThanOrEqual(7);
    expect(stats[0].label).toBe("2 Sayı İsabeti");

    const roster = parseTbfRosterJson(
      {
        data: [
          {
            personId: 101,
            firstName: "Emma",
            lastName: "Meesseman",
            age: 33,
            country: "BELÇİKA",
            jerseyNo: "11",
            playerPhoto: "https://tbf.org.tr/emma.webp",
            macSayisi: 10,
            sayi: 185,
            verimlilikPuani: 240,
          },
        ],
      },
      "Kadın Basketbol",
      "KBSL",
    );

    expect(roster).toHaveLength(1);
    expect(roster[0]).toMatchObject({
      name: "Emma Meesseman",
      number: 11,
      source: "tbf",
      stats: {
        appearances: 10,
        pointsPerGame: 18.5,
        pir: 24,
        sourceLabel: "KBSL",
      },
    });

    expect(formatTbfNameTr("FENERBAHÇE TARFİN", false)).toBe("Fenerbahçe Beko");
    expect(formatTbfNameTr("FENERBAHÇE TARFİN", true)).toBe("Fenerbahçe Opet");
  });

  it("classifies TBF roster positions by explicit position or height instead of jersey number", () => {
    const roster = parseTbfRosterJson(
      {
        data: [
          {
            personId: 201,
            firstName: "Scottie",
            lastName: "Wilbekin",
            jerseyNo: "30",
            position: "Oyun Kurucu",
            height: 188,
          },
          {
            personId: 202,
            firstName: "Sertaç",
            lastName: "Şanlı",
            jerseyNo: "5",
            height: 213,
          },
          {
            personId: 203,
            firstName: "Alperi",
            lastName: "Onar",
            jerseyNo: "99",
            height: 170,
          },
        ],
      },
      "Basketbol",
      "BSL",
    );

    expect(roster.find((p) => p.name === "Scottie Wilbekin")?.category).toBe(
      "Gard",
    );
    expect(roster.find((p) => p.name === "Sertaç Şanlı")?.category).toBe(
      "Forvet/Pivot",
    );
    expect(roster.find((p) => p.name === "Alperi Onar")?.category).toBe("Gard");

    const womenRoster = parseTbfRosterJson(
      {
        data: [
          {
            personId: 301,
            firstName: "Tilbe",
            lastName: "Şenyürek",
            jerseyNo: "4",
            height: 192,
          },
          {
            personId: 302,
            firstName: "Olcay",
            lastName: "Çakır",
            jerseyNo: "44",
            height: 180,
          },
        ],
      },
      "Kadın Basketbol",
      "KBSL",
    );

    expect(womenRoster.find((p) => p.name === "Tilbe Şenyürek")?.category).toBe(
      "Forvet/Pivot",
    );
    expect(womenRoster.find((p) => p.name === "Olcay Çakır")?.category).toBe(
      "Gard",
    );
  });
});
