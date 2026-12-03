/**
 * Shared TCV-spreading rule used by the Revenue grid and the Dashboard/Reports KPIs.
 *
 * A project's TCV is spread evenly over every calendar month it touches,
 * counting both the start and the end month:
 *   1 Oct 2026 – 30 Sep 2027  → 12 months
 *   1 Jul 2026 – 31 Aug 2026  →  2 months
 *   1 Nov 2026 – 30 Nov 2026  →  1 month
 * No end date (or end before start) → treated as a 12-month contract.
 *
 * The months counted here are exactly the months the callers fill
 * (start <= monthEnd && end >= monthStart), so rate × months = TCV.
 */
function contractMonths(start, end) {
  const effectiveEnd = (end && end >= start)
    ? end
    : new Date(start.getFullYear(), start.getMonth() + 12, start.getDate() - 1);
  return Math.max(1,
    (effectiveEnd.getFullYear() - start.getFullYear()) * 12 +
    (effectiveEnd.getMonth()    - start.getMonth()) + 1
  );
}

function monthlyRate(tcv, start, end) {
  if (!tcv || !start) return null;
  return Math.round(tcv / contractMonths(start, end));
}

module.exports = { contractMonths, monthlyRate };
