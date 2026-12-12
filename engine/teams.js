// Team rating: the average of the team's three best pilot ratings is the main
// number; the average of every member's rating is shown under it.
import { START_RATING } from './ratings.js';

/**
 * teams: [{ id, name }], members: Map teamId -> [memberKey], ratingOf: Map memberKey -> rating
 * Members without a rating yet count at the starting rating.
 */
export function teamRatings(teams, members, ratingOf, { top = 3 } = {}) {
  return teams
    .map((t) => {
      const ratings = (members.get(t.id) || []).map((k) => ratingOf.get(k) ?? START_RATING).sort((a, b) => b - a);
      const best = ratings.slice(0, top);
      return {
        teamId: t.id,
        rating: best.length ? Math.round(best.reduce((n, r) => n + r, 0) / best.length) : null,
        average: ratings.length ? Math.round(ratings.reduce((n, r) => n + r, 0) / ratings.length) : null,
        members: ratings.length,
        counted: best.length,
      };
    })
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.average ?? -1) - (a.average ?? -1))
    .map((t, i) => ({ ...t, rank: t.rating == null ? null : i + 1 }));
}
