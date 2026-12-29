import type { Game } from "../types";
import { formatPlaytime, formatRelativeDate } from "./format";

export interface InsightCard {
  label: string;
  headline: string;
  detail: string;
}

// Generated once per launcher process/session: stays fixed across tab switches, rotates on next launch.
const SESSION_INSIGHT_SEED = Math.floor(Math.random() * 1_000_000_000);

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = (seed || 1) >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateSessionInsights(games: Game[]): InsightCard[] {
  if (games.length === 0) {
    return [
      {
        label: "Library Empty",
        headline: "No patterns yet",
        detail: "Add games and log sessions to surface genre gravity, critic alignment, and completion habits.",
      },
    ];
  }

  const pool: InsightCard[] = [];
  const completed = games.filter((g) => g.status === "Completed" || g.status === "100%");
  const perfect100 = games.filter((g) => g.status === "100%");
  const playing = games.filter((g) => g.status === "Playing");
  const onHold = games.filter((g) => g.status === "On Hold");
  const dropped = games.filter((g) => g.status === "Dropped");
  const backlog = games.filter((g) => g.status === "Backlog");
  const installed = games.filter((g) => g.is_installed);
  const favorites = games.filter((g) => g.favorite);
  const withNotes = games.filter((g) => Boolean(g.notes?.trim()));

  const totalSeconds = games.reduce((acc, g) => acc + (g.playtime_seconds || 0), 0);
  const totalLaunches = games.reduce((acc, g) => acc + (g.launch_count || 0), 0);
  const completionRate = Math.round((completed.length / games.length) * 100);

  const playedGames = games
    .filter((g) => (g.playtime_seconds || 0) > 0)
    .sort((a, b) => (b.playtime_seconds || 0) - (a.playtime_seconds || 0));
  const completedWithHours = completed
    .filter((g) => (g.playtime_seconds || 0) > 0)
    .sort((a, b) => (b.playtime_seconds || 0) - (a.playtime_seconds || 0));

  const ratedGames = games
    .filter((g) => g.rating != null)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0));
  const bothRated = games.filter((g) => g.rating != null && g.igdb_rating != null && g.igdb_rating > 0);

  // Aggregations
  const genreStats = new Map<string, { hours: number; count: number; ratingSum: number; rated: number }>();
  const themeStats = new Map<string, { hours: number; count: number }>();
  const studioStats = new Map<string, { hours: number; count: number; completed: number; ratingSum: number; rated: number }>();
  const pubStats = new Map<string, { hours: number; count: number }>();
  const eraStats = new Map<string, { hours: number; count: number; ratingSum: number; rated: number }>();

  for (const g of games) {
    const hrs = (g.playtime_seconds || 0) / 3600;
    const isDone = g.status === "Completed" || g.status === "100%";
    for (const genre of g.genres || []) {
      const p = genreStats.get(genre) || { hours: 0, count: 0, ratingSum: 0, rated: 0 };
      p.hours += hrs;
      p.count += 1;
      if (g.rating != null) {
        p.ratingSum += g.rating;
        p.rated += 1;
      }
      genreStats.set(genre, p);
    }
    for (const theme of g.themes || []) {
      const p = themeStats.get(theme) || { hours: 0, count: 0 };
      p.hours += hrs;
      p.count += 1;
      themeStats.set(theme, p);
    }
    if (g.developer?.trim()) {
      const d = g.developer.trim();
      const p = studioStats.get(d) || { hours: 0, count: 0, completed: 0, ratingSum: 0, rated: 0 };
      p.hours += hrs;
      p.count += 1;
      if (isDone) p.completed += 1;
      if (g.rating != null) {
        p.ratingSum += g.rating;
        p.rated += 1;
      }
      studioStats.set(d, p);
    }
    if (g.publisher?.trim()) {
      const pub = g.publisher.trim();
      const p = pubStats.get(pub) || { hours: 0, count: 0 };
      p.hours += hrs;
      p.count += 1;
      pubStats.set(pub, p);
    }
    if (g.release_year && g.release_year > 1970) {
      const dec = `${Math.floor(g.release_year / 10) * 10}s`;
      const p = eraStats.get(dec) || { hours: 0, count: 0, ratingSum: 0, rated: 0 };
      p.hours += hrs;
      p.count += 1;
      if (g.rating != null) {
        p.ratingSum += g.rating;
        p.rated += 1;
      }
      eraStats.set(dec, p);
    }
  }

  const genresByHours = Array.from(genreStats.entries()).sort((a, b) => b[1].hours - a[1].hours || b[1].count - a[1].count);
  const genresByCount = Array.from(genreStats.entries()).sort((a, b) => b[1].count - a[1].count);
  const genresByRating = Array.from(genreStats.entries())
    .filter(([, s]) => s.rated >= 2)
    .sort((a, b) => b[1].ratingSum / b[1].rated - a[1].ratingSum / a[1].rated);
  const themesByHours = Array.from(themeStats.entries()).sort((a, b) => b[1].hours - a[1].hours || b[1].count - a[1].count);
  const studiosByHours = Array.from(studioStats.entries()).sort((a, b) => b[1].hours - a[1].hours || b[1].count - a[1].count);
  const studiosByCount = Array.from(studioStats.entries()).sort((a, b) => b[1].count - a[1].count);
  const pubsByCount = Array.from(pubStats.entries()).sort((a, b) => b[1].count - a[1].count || b[1].hours - a[1].hours);
  const erasByCount = Array.from(eraStats.entries()).sort((a, b) => b[1].count - a[1].count);
  const erasByHours = Array.from(eraStats.entries()).sort((a, b) => b[1].hours - a[1].hours);

  // 1-10: Genre Insights
  if (genresByHours[0]) {
    const [gName, gData] = genresByHours[0];
    const totalGH = genresByHours.reduce((a, [, v]) => a + v.hours, 0) || 1;
    const share = Math.round((gData.hours / totalGH) * 100);
    pool.push({
      label: "Genre Gravity",
      headline: `${gName} (${gData.hours > 0 ? `${share}% of hours` : `${gData.count} titles`})`,
      detail: `${gName} sits at the center of your library across ${gData.count} world${gData.count > 1 ? "s" : ""}.`,
    });
  }
  if (genresByHours[1]) {
    const [g1] = genresByHours[0];
    const [g2, d2] = genresByHours[1];
    pool.push({
      label: "Signature Pairing",
      headline: `${g1} & ${g2}`,
      detail: `Your top two genres account for ${d2.count + genresByHours[0][1].count} entries in your collection.`,
    });
  }
  if (genresByCount[0] && genresByHours[0] && genresByCount[0][0] !== genresByHours[0][0] && totalSeconds > 0) {
    pool.push({
      label: "Collected vs. Played",
      headline: `Own ${genresByCount[0][0]}, Play ${genresByHours[0][0]}`,
      detail: `You own ${genresByCount[0][1].count} ${genresByCount[0][0]} titles, yet your real hours lean strongest toward ${genresByHours[0][0]}.`,
    });
  }
  if (genresByRating[0]) {
    const [gName, d] = genresByRating[0];
    pool.push({
      label: "Highest-Rated Genre",
      headline: `${gName} (${(d.ratingSum / d.rated).toFixed(1)}/10 avg)`,
      detail: `Across ${d.rated} rated ${gName} titles, this genre consistently earns your highest scores.`,
    });
  }
  if (genresByRating.length >= 2) {
    const [lowName, lowD] = genresByRating[genresByRating.length - 1];
    pool.push({
      label: "Toughest Genre",
      headline: `${lowName} (${(lowD.ratingSum / lowD.rated).toFixed(1)}/10 avg)`,
      detail: `You're most critical with ${lowName} titles compared to the rest of your library.`,
    });
  }
  if (genreStats.size >= 4) {
    pool.push({
      label: "Genre Breadth",
      headline: `${genreStats.size} Distinct Genres`,
      detail: `Your collection spans ${genreStats.size} genres — balancing core favorites with variety.`,
    });
  }

  // 11-18: Theme & Atmosphere Insights
  if (themesByHours[0]) {
    const [tName, tData] = themesByHours[0];
    pool.push({
      label: "Dominant Theme",
      headline: tName,
      detail: `${tData.count} world${tData.count > 1 ? "s" : ""} in your archive share the ${tName} tone${tData.hours > 0 ? ` (${tData.hours.toFixed(1)}h logged)` : ""}.`,
    });
  }
  if (themesByHours[1]) {
    pool.push({
      label: "Thematic Palette",
      headline: `${themesByHours[0][0]} · ${themesByHours[1][0]}`,
      detail: `These two atmospheres define the emotional core of what you gravitate toward.`,
    });
  }
  if (themeStats.size >= 5) {
    pool.push({
      label: "World Variety",
      headline: `${themeStats.size} Distinct Themes`,
      detail: `From ${themesByHours[0]?.[0] || "Action"} to ${themesByHours[themesByHours.length - 1]?.[0] || "Mystery"}, your library covers wide tonal ground.`,
    });
  }

  // 19-26: Studio & Publisher Loyalty
  if (studiosByHours[0]) {
    const [sName, sData] = studiosByHours[0];
    pool.push({
      label: "Studio Loyalty",
      headline: sName,
      detail: `${sName} leads your library with ${sData.count} title${sData.count > 1 ? "s" : ""}${sData.hours > 0 ? ` and ${sData.hours.toFixed(1)}h played` : ""}.`,
    });
  }
  if (studiosByCount[0] && studiosByCount[0][1].count >= 2) {
    const [sName, sData] = studiosByCount[0];
    pool.push({
      label: "Most Collected Studio",
      headline: `${sName} (${sData.count} games)`,
      detail: `${sData.completed} of those ${sData.count} ${sName} worlds are already marked finished.`,
    });
  }
  if (studiosByHours[1]) {
    pool.push({
      label: "Runner-Up Studio",
      headline: studiosByHours[1][0],
      detail: `${studiosByHours[1][0]} trails right behind ${studiosByHours[0][0]} in your overall library presence.`,
    });
  }
  if (pubsByCount[0] && pubsByCount[0][1].count >= 2) {
    pool.push({
      label: "Top Publisher",
      headline: `${pubsByCount[0][0]} (${pubsByCount[0][1].count} titles)`,
      detail: `${pubsByCount[0][0]} appears more often in your catalog than any other publisher.`,
    });
  }
  if (studioStats.size >= 3) {
    pool.push({
      label: "Creator Diversity",
      headline: `${studioStats.size} Different Studios`,
      detail: `Your ${games.length} games come from ${studioStats.size} distinct development teams.`,
    });
  }

  // 27-35: Critic Alignment & Outliers
  if (bothRated.length > 0) {
    const avgDelta = bothRated.reduce((a, g) => a + ((g.rating || 0) - (g.igdb_rating || 0) / 10), 0) / bothRated.length;
    const stance = avgDelta >= 0.35 ? "Generous Scorer" : avgDelta <= -0.35 ? "Tougher Than Critics" : "Aligned With Critics";
    pool.push({
      label: "Critic Alignment",
      headline: `${stance} (${avgDelta >= 0 ? "+" : ""}${avgDelta.toFixed(1)} avg)`,
      detail: `Averaged across ${bothRated.length} titles with both your rating and an IGDB critic score.`,
    });

    const sortedDiff = [...bothRated].sort(
      (a, b) => ((b.rating || 0) - (b.igdb_rating || 0) / 10) - ((a.rating || 0) - (a.igdb_rating || 0) / 10)
    );
    const gem = sortedDiff[0];
    const gemDelta = (gem.rating || 0) - (gem.igdb_rating || 0) / 10;
    if (gemDelta >= 0.3) {
      pool.push({
        label: "Sleeper Favorite",
        headline: `${gem.title} (+${gemDelta.toFixed(1)})`,
        detail: `You rated it ${gem.rating}/10 compared to IGDB's ${(gem.igdb_rating! / 10).toFixed(1)} consensus.`,
      });
    }

    const miss = sortedDiff[sortedDiff.length - 1];
    const missDelta = (miss.rating || 0) - (miss.igdb_rating || 0) / 10;
    if (miss.id !== gem.id && missDelta <= -0.2) {
      pool.push({
        label: "Against the Hype",
        headline: `${miss.title} (${missDelta.toFixed(1)})`,
        detail: `You scored it ${miss.rating}/10 while IGDB critics averaged ${(miss.igdb_rating! / 10).toFixed(1)}.`,
      });
    }

    const closest = [...bothRated].sort(
      (a, b) => Math.abs((a.rating || 0) - (a.igdb_rating || 0) / 10) - Math.abs((b.rating || 0) - (b.igdb_rating || 0) / 10)
    )[0];
    if (closest) {
      pool.push({
        label: "Exact Consensus Match",
        headline: closest.title,
        detail: `Your ${closest.rating}/10 score sits almost dead-even with IGDB's ${(closest.igdb_rating! / 10).toFixed(1)}.`,
      });
    }
  }

  // 36-44: Completion, Queue & Playtime Concentration
  pool.push({
    label: "Completion Momentum",
    headline: `${completionRate}% Finished (${completed.length}/${games.length})`,
    detail: `${playing.length} active${onHold.length > 0 ? `, ${onHold.length} on hold` : ""}, and ${backlog.length} waiting in backlog.`,
  });

  if (perfect100.length > 0) {
    pool.push({
      label: "100% Mastery",
      headline: `${perfect100.length} Mastered World${perfect100.length > 1 ? "s" : ""}`,
      detail: `You pushed ${perfect100.map((g) => g.title).slice(0, 2).join(" & ")} all the way to 100%.`,
    });
  }
  if (dropped.length > 0) {
    pool.push({
      label: "Knowing When to Stop",
      headline: `${dropped.length} Dropped Title${dropped.length > 1 ? "s" : ""}`,
      detail: `You don't force unfinished runs when a game stops clicking (${Math.round((dropped.length / games.length) * 100)}% of library).`,
    });
  }
  if (completedWithHours.length > 0) {
    const avgCompSec = Math.round(
      completedWithHours.reduce((a, g) => a + (g.playtime_seconds || 0), 0) / completedWithHours.length
    );
    pool.push({
      label: "Average Finish Time",
      headline: formatPlaytime(avgCompSec),
      detail: `Mean playtime across your ${completedWithHours.length} timed completion${completedWithHours.length > 1 ? "s" : ""}.`,
    });

    const shortestDone = completedWithHours[completedWithHours.length - 1];
    pool.push({
      label: "Fastest Completion",
      headline: `${shortestDone.title} (${formatPlaytime(shortestDone.playtime_seconds)})`,
      detail: `Your quickest finished journey with logged playtime.`,
    });

    const longestDone = completedWithHours[0];
    pool.push({
      label: "Deepest Completion",
      headline: `${longestDone.title} (${formatPlaytime(longestDone.playtime_seconds)})`,
      detail: `The longest world you've seen all the way through to the credits.`,
    });
  }

  if (playedGames.length >= 2 && totalSeconds > 0) {
    const topShare = Math.round(((playedGames[0].playtime_seconds || 0) / totalSeconds) * 100);
    pool.push({
      label: "Playtime Concentration",
      headline: `${topShare}% in #1 Title`,
      detail: `${playedGames[0].title} holds ${formatPlaytime(playedGames[0].playtime_seconds)} of your ${formatPlaytime(totalSeconds)} total.`,
    });
  }

  if (playedGames.length >= 3 && totalSeconds > 0) {
    const top3Sec = playedGames.slice(0, 3).reduce((a, g) => a + (g.playtime_seconds || 0), 0);
    const top3Share = Math.round((top3Sec / totalSeconds) * 100);
    pool.push({
      label: "Top-3 Gravity",
      headline: `${top3Share}% in Top 3 Games`,
      detail: `${playedGames.slice(0, 3).map((g) => g.title).join(", ")} dominate your total hours.`,
    });
  }

  // 45-52: Era, Nostalgia & Release Years
  const withYears = games.filter((g) => g.release_year && g.release_year > 1970);
  if (erasByCount[0]) {
    pool.push({
      label: "Dominant Era",
      headline: `${erasByCount[0][0]} (${erasByCount[0][1].count} titles)`,
      detail: `More of your library comes from the ${erasByCount[0][0]} than any other decade.`,
    });
  }
  if (erasByHours[0] && erasByHours[0][1].hours > 0) {
    pool.push({
      label: "Most-Played Decade",
      headline: `${erasByHours[0][0]} (${erasByHours[0][1].hours.toFixed(1)}h)`,
      detail: `Your logged hours skew strongest toward ${erasByHours[0][0]} releases.`,
    });
  }
  if (withYears.length >= 2) {
    const oldest = [...withYears].sort((a, b) => (a.release_year || 9999) - (b.release_year || 9999))[0];
    const newest = [...withYears].sort((a, b) => (b.release_year || 0) - (a.release_year || 0))[0];
    pool.push({
      label: "Oldest Classic",
      headline: `${oldest.title} (${oldest.release_year})`,
      detail: `The earliest release in your archive, spanning ${ (newest.release_year || 2026) - (oldest.release_year || 2026) } years of gaming history.`,
    });
    pool.push({
      label: "Latest Release",
      headline: `${newest.title} (${newest.release_year})`,
      detail: `The most recent release currently sitting in your collection.`,
    });
    const avgYear = Math.round(withYears.reduce((a, g) => a + (g.release_year || 0), 0) / withYears.length);
    pool.push({
      label: "Median Release Year",
      headline: String(avgYear),
      detail: `Across ${withYears.length} dated titles, your library centers around ${avgYear}.`,
    });
  }

  // 53-60+: Rating Discipline, Installed Footprint, Recency & Misc
  if (ratedGames.length > 0) {
    const avgR = ratedGames.reduce((a, g) => a + (g.rating || 0), 0) / ratedGames.length;
    const minR = ratedGames[ratedGames.length - 1];
    const maxR = ratedGames[0];
    const elite = ratedGames.filter((g) => (g.rating || 0) >= 9.0);
    pool.push({
      label: "Scoring Discipline",
      headline: `${avgR.toFixed(1)}/10 Mean Rating`,
      detail: `Range spans ${minR.rating}–${maxR.rating} across ${ratedGames.length} rated worlds.`,
    });
    if (elite.length > 0) {
      pool.push({
        label: "9.0+ Hall of Honor",
        headline: `${elite.length} Masterpiece${elite.length > 1 ? "s" : ""}`,
        detail: `${elite.slice(0, 2).map((g) => g.title).join(" & ")} earned 9.0 or higher from you.`,
      });
    }
    pool.push({
      label: "Crown Jewel",
      headline: `${maxR.title} (${maxR.rating}/10)`,
      detail: `Your highest-rated world in the entire collection.`,
    });
    if (minR.id !== maxR.id) {
      pool.push({
        label: "Harshest Verdict",
        headline: `${minR.title} (${minR.rating}/10)`,
        detail: `The lowest score you've handed out so far.`,
      });
    }
  }

  pool.push({
    label: "Disk Readiness",
    headline: `${installed.length} of ${games.length} Installed`,
    detail: `${Math.round((installed.length / games.length) * 100)}% of your collection is ready to launch immediately.`,
  });

  if (totalLaunches > 0) {
    const mostLaunched = [...games].sort((a, b) => (b.launch_count || 0) - (a.launch_count || 0))[0];
    if (mostLaunched && (mostLaunched.launch_count || 0) > 0) {
      pool.push({
        label: "Most Reopened World",
        headline: `${mostLaunched.title} (${mostLaunched.launch_count}x)`,
        detail: `Out of ${totalLaunches} total launches, you keep returning to ${mostLaunched.title}.`,
      });
    }
  }

  const recentPlayed = [...games]
    .filter((g) => g.last_played_at)
    .sort((a, b) => (b.last_played_at || 0) - (a.last_played_at || 0))[0];
  if (recentPlayed?.last_played_at) {
    pool.push({
      label: "Latest Footprint",
      headline: recentPlayed.title,
      detail: `Last visited ${formatRelativeDate(recentPlayed.last_played_at)}${recentPlayed.playtime_seconds > 0 ? ` (${formatPlaytime(recentPlayed.playtime_seconds)} total)` : ""}.`,
    });
  }

  if (favorites.length > 0) {
    pool.push({
      label: "Hearted Favorites",
      headline: `${favorites.length} Starred World${favorites.length > 1 ? "s" : ""}`,
      detail: `${favorites.slice(0, 2).map((g) => g.title).join(" & ")} carry your personal favorite mark.`,
    });
  }

  if (withNotes.length > 0) {
    pool.push({
      label: "Personal Archivist",
      headline: `${withNotes.length} Annotated World${withNotes.length > 1 ? "s" : ""}`,
      detail: `You've written personal reflections on ${Math.round((withNotes.length / games.length) * 100)}% of your library.`,
    });
  }

  if (playing.length > 0) {
    pool.push({
      label: "Active Rotation",
      headline: `${playing.length} In Progress`,
      detail: `Currently juggling ${playing.slice(0, 3).map((g) => g.title).join(", ")}.`,
    });
  }

  if (backlog.length > 0) {
    const backlogPct = Math.round((backlog.length / games.length) * 100);
    pool.push({
      label: "Backlog Gravity",
      headline: `${backlog.length} Waiting (${backlogPct}%)`,
      detail: `${backlog.length} worlds are queued up for their turn on the main shelf.`,
    });
  }

  // Additional rich analytical templates (50+ total pool)
  if (totalSeconds > 0 && playedGames.length > 0) {
    const avgPerPlayed = Math.round(totalSeconds / playedGames.length);
    pool.push({
      label: "Average Depth per Game",
      headline: formatPlaytime(avgPerPlayed),
      detail: `Across ${playedGames.length} played titles, you average ${formatPlaytime(avgPerPlayed)} per world.`,
    });
  }
  if (totalSeconds > 0 && totalLaunches > 0) {
    const avgPerLaunch = Math.round(totalSeconds / totalLaunches);
    pool.push({
      label: "Average Launch Duration",
      headline: formatPlaytime(avgPerLaunch),
      detail: `Each time you hit Play, a session averages ${formatPlaytime(avgPerLaunch)}.`,
    });
  }
  if (onHold.length > 0) {
    pool.push({
      label: "Paused Journeys",
      headline: `${onHold.length} On Hold`,
      detail: `${onHold.slice(0, 2).map((g) => g.title).join(" & ")} ${onHold.length > 1 ? "are" : "is"} paused mid-way for a future return.`,
    });
  }
  const unplayedCount = games.filter((g) => (g.playtime_seconds || 0) === 0).length;
  if (unplayedCount > 0) {
    pool.push({
      label: "Untouched Shelf",
      headline: `${unplayedCount} Unlogged (${Math.round((unplayedCount / games.length) * 100)}%)`,
      detail: `${unplayedCount} titles in your archive currently sit at 0h logged playtime.`,
    });
  }
  const unratedCount = games.length - ratedGames.length;
  if (unratedCount > 0 && ratedGames.length > 0) {
    pool.push({
      label: "Rating Coverage",
      headline: `${Math.round((ratedGames.length / games.length) * 100)}% Rated`,
      detail: `${ratedGames.length} of ${games.length} worlds have your personal score (${unratedCount} still unrated).`,
    });
  }
  const avgIgdbOnly = games.filter((g) => g.igdb_rating != null && g.igdb_rating > 0);
  if (avgIgdbOnly.length > 0) {
    const meanIgdb = avgIgdbOnly.reduce((a, g) => a + (g.igdb_rating || 0), 0) / avgIgdbOnly.length / 10;
    pool.push({
      label: "Library Critical Pedigree",
      headline: `${meanIgdb.toFixed(1)}/10 IGDB Avg`,
      detail: `Across ${avgIgdbOnly.length} scored titles, your catalog averages ${meanIgdb.toFixed(1)}/10 with critics.`,
    });
    const topCritic = [...avgIgdbOnly].sort((a, b) => (b.igdb_rating || 0) - (a.igdb_rating || 0))[0];
    pool.push({
      label: "Highest Critic Acclaim",
      headline: `${topCritic.title} (${(topCritic.igdb_rating! / 10).toFixed(1)})`,
      detail: `The most critically acclaimed title in your entire collection.`,
    });
  }
  const multiGenre = games.filter((g) => (g.genres || []).length >= 3);
  if (multiGenre.length > 0) {
    pool.push({
      label: "Hybrid Worlds",
      headline: `${multiGenre.length} Multi-Genre Titles`,
      detail: `${Math.round((multiGenre.length / games.length) * 100)}% of your games blend 3 or more genres together.`,
    });
  }
  const recent2020s = withYears.filter((g) => (g.release_year || 0) >= 2020);
  if (recent2020s.length > 0) {
    pool.push({
      label: "Modern Era Share",
      headline: `${Math.round((recent2020s.length / Math.max(1, withYears.length)) * 100)}% From 2020s`,
      detail: `${recent2020s.length} titles in your library were released in 2020 or later.`,
    });
  }
  const classicPre2015 = withYears.filter((g) => (g.release_year || 9999) < 2015);
  if (classicPre2015.length > 0) {
    pool.push({
      label: "Retro & Pre-2015",
      headline: `${classicPre2015.length} Classic${classicPre2015.length > 1 ? "s" : ""}`,
      detail: `${classicPre2015.slice(0, 2).map((g) => g.title).join(" & ")} anchor your older-era catalog.`,
    });
  }
  if (studiosByHours.length >= 2 && totalSeconds > 0) {
    const top2Sec = (studiosByHours[0][1].hours + studiosByHours[1][1].hours) * 3600;
    pool.push({
      label: "Top-2 Studio Share",
      headline: `${Math.round((top2Sec / totalSeconds) * 100)}% of Playtime`,
      detail: `${studiosByHours[0][0]} and ${studiosByHours[1][0]} together drive ${Math.round((top2Sec / totalSeconds) * 100)}% of your hours.`,
    });
  }
  if (completed.length > 0 && backlog.length > 0) {
    const ratio = (completed.length / backlog.length).toFixed(1);
    pool.push({
      label: "Finish-to-Backlog Ratio",
      headline: `${ratio}x Completed vs. Backlog`,
      detail: `You've finished ${completed.length} worlds against ${backlog.length} waiting in your backlog.`,
    });
  }
  const ambientCount = games.filter((g) => Boolean(g.ambient_audio_path?.trim())).length;
  if (ambientCount > 0) {
    pool.push({
      label: "Soundtrack Curation",
      headline: `${ambientCount} Scored World${ambientCount > 1 ? "s" : ""}`,
      detail: `${ambientCount} titles in your library have custom ambient soundtracks configured.`,
    });
  }
  const platformMap = new Map<string, number>();
  for (const g of games) platformMap.set(g.platform || "PC", (platformMap.get(g.platform || "PC") || 0) + 1);
  const topPlat = Array.from(platformMap.entries()).sort((a, b) => b[1] - a[1])[0];
  if (topPlat) {
    pool.push({
      label: "Primary Platform",
      headline: `${topPlat[0]} (${Math.round((topPlat[1] / games.length) * 100)}%)`,
      detail: `${topPlat[1]} of your ${games.length} worlds live on ${topPlat[0]}.`,
    });
  }
  const highRatedCount = ratedGames.filter((g) => (g.rating || 0) >= 8.5).length;
  if (highRatedCount > 0 && ratedGames.length > 0) {
    pool.push({
      label: "8.5+ Hit Rate",
      headline: `${Math.round((highRatedCount / ratedGames.length) * 100)}% Worth 8.5+`,
      detail: `${highRatedCount} of your ${ratedGames.length} rated worlds earned an 8.5 or higher.`,
    });
  }
  const singlePlayer = games.filter((g) => (g.themes || []).some((t) => t.toLowerCase().includes("single")));
  if (singlePlayer.length > 0) {
    pool.push({
      label: "Solo Immersion",
      headline: `${singlePlayer.length} Single-Player Worlds`,
      detail: `${Math.round((singlePlayer.length / games.length) * 100)}% of your catalog emphasizes solo storytelling.`,
    });
  }
  if (games.length >= 5) {
    const longestTitle = [...games].sort((a, b) => b.title.length - a.title.length)[0];
    pool.push({
      label: "Longest Title in Archive",
      headline: longestTitle.title,
      detail: `At ${longestTitle.title.length} characters, it holds the longest name on your shelf.`,
    });
  }

  // Deterministic session shuffle -> pick 4 distinct insights, stable for this entire launcher session
  const shuffled = seededShuffle(pool, SESSION_INSIGHT_SEED);
  const picked: InsightCard[] = [];
  const seenLabels = new Set<string>();
  for (const card of shuffled) {
    if (seenLabels.has(card.label)) continue;
    seenLabels.add(card.label);
    picked.push(card);
    if (picked.length === 4) break;
  }
  return picked;
}
