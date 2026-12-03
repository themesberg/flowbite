import { watchBlackFridayCampaign } from './black-friday-campaign.js'

const dismissalKey = 'flowbite:black-friday-bundle-2026:banner-dismissed'
let dismissedInMemory = false

export function isAnnouncementDismissed() {
  if (dismissedInMemory) return true

  try {
    return window.localStorage.getItem(dismissalKey) === 'true'
  } catch {
    return false
  }
}

export function dismissAnnouncement() {
  dismissedInMemory = true

  try {
    window.localStorage.setItem(dismissalKey, 'true')
  } catch {
    // Keep the banner dismissible when browser storage is unavailable.
  }
}

export function initializeDocsAnnouncementBanner() {
  const banner = document.getElementById('banner')
  const closeButton = banner?.querySelector('[data-dismiss-announcement]')
  if (!closeButton) return

  const header = banner.closest('header')
  const content = document.getElementById('content-wrapper')
  const sidebar = document.getElementById('navWrapper')
  const tableOfContents = document.getElementById('toc')

  const updateHeaderSpacing = () => {
    if (!header) return

    const headerHeight = `${header.getBoundingClientRect().height}px`
    if (content) content.style.marginTop = headerHeight
    if (sidebar) sidebar.style.top = headerHeight
    if (tableOfContents) tableOfContents.style.top = headerHeight
  }

  const hideBanner = () => {
    banner.remove()
    updateHeaderSpacing()
  }

  const stopWatching = watchBlackFridayCampaign((isActive) => {
    banner.style.display = isActive && !isAnnouncementDismissed() ? '' : 'none'
    updateHeaderSpacing()
  })

  closeButton.addEventListener('click', () => {
    dismissAnnouncement()
    stopWatching()
    hideBanner()
  })

  updateHeaderSpacing()

  if (header && 'ResizeObserver' in window) {
    const observer = new window.ResizeObserver(updateHeaderSpacing)
    observer.observe(header)
  } else {
    window.addEventListener('resize', updateHeaderSpacing)
  }
}
