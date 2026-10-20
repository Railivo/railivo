/** "2026-10-19" or an ISO timestamp → "19 Oct". Blank → "–". */
export function formatDay(date: string | null | undefined) {
  return date
    ? new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      })
    : '–';
}

/** ISO timestamp → "19 Oct, 3:45 pm" in Indian time. Blank → "–". */
export function formatDateTime(iso: string | null | undefined) {
  return iso
    ? new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '–';
}
