// Shared by the Next.js site and the static documentation pages.
export const BLACK_FRIDAY_CAMPAIGN = {
  href: '/black-friday/',
  startsAt: '2026-11-21T00:00:00+02:00',
  // December 3 is included, using Flowbite's Europe/Bucharest timezone.
  endsAt: '2026-12-04T00:00:00+02:00',
  deadline: 'December 3, 2026 at 23:59 EET'
}

export function isBlackFridayActive(now = Date.now()) {
  return (
    now >= Date.parse(BLACK_FRIDAY_CAMPAIGN.startsAt) &&
    now < Date.parse(BLACK_FRIDAY_CAMPAIGN.endsAt)
  )
}

export function watchBlackFridayCampaign(onChange) {
  let timer

  const update = () => {
    window.clearTimeout(timer)
    const now = Date.now()
    const startsAt = Date.parse(BLACK_FRIDAY_CAMPAIGN.startsAt)
    const endsAt = Date.parse(BLACK_FRIDAY_CAMPAIGN.endsAt)
    onChange(isBlackFridayActive(now))

    if (now < endsAt) {
      const nextBoundary = now < startsAt ? startsAt : endsAt
      timer = window.setTimeout(update, Math.min(nextBoundary - now, 60_000))
    }
  }

  update()
  document.addEventListener('visibilitychange', update)
  window.addEventListener('pageshow', update)

  return () => {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', update)
    window.removeEventListener('pageshow', update)
  }
}
