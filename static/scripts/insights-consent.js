// One first-party choice for both the website and its Hugo docs.
;(function () {
  const key = 'flowbite_analytics'
  // Keep the consent UI testable on local previews without sending analytics.
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const card = document.createElement('aside')
  let choice = null
  let opener = null
  let fathomLoading = false
  let lastView = null
  card.setAttribute('aria-label', 'Cookie preferences')
  card.setAttribute('data-typeui-ignore', '')
  card.className = 'fixed bottom-4 left-4 z-[120] max-h-[calc(100dvh-3rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-base border border-default bg-neutral-primary-soft bg-linear-to-b from-neutral-secondary-medium/60 to-transparent p-4 text-sm text-body shadow-lg dark:from-brand/10 sm:bottom-6 sm:left-6 sm:p-5'
  const button = 'rounded-base border px-2 py-2 font-medium focus-visible:outline-brand'
  const primary = button + ' border-transparent bg-brand text-white hover:bg-brand-strong'
  const secondary = button + ' border-default-medium bg-neutral-primary-soft text-heading hover:bg-neutral-tertiary'
  card.innerHTML = `
    <h2 class="text-base font-semibold text-heading">Cookie preferences</h2>
    <p class="mt-1.5 leading-6">Can we use cookies and similar technologies to better understand how you use Flowbite?</p>
    <div data-choices>
      <div class="mt-4 grid grid-cols-2 gap-2">
        <button type="button" data-essential class="${secondary}">Essential only</button>
        <button type="button" data-accept class="${primary}">Accept all</button>
      </div>
    </div>
    <div data-preferences hidden>
      <div class="mt-3 flex items-center justify-between border-t border-default py-3">
        <span class="font-medium text-heading">Essential</span><span class="text-xs">Always on</span>
      </div>
      <label class="flex cursor-pointer items-center justify-between border-t border-default py-3">
        <span class="font-medium text-heading">Analytics</span>
        <input type="checkbox" class="peer sr-only" role="switch">
        <span aria-hidden="true" class="relative h-5 w-9 rounded-full bg-neutral-quaternary peer-checked:bg-brand peer-focus-visible:ring-4 peer-focus-visible:ring-brand-soft after:absolute after:start-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full"></span>
      </label>
      <div class="mt-2 flex gap-2">
        <button type="button" data-back class="${secondary} grow">Back</button>
        <button type="button" data-save class="${primary} grow">Save preferences</button>
      </div>
    </div>
    <div class="mt-3 flex items-center gap-2 text-xs font-medium text-heading">
      <span data-manage>
        <button type="button" class="underline-offset-2 hover:underline focus-visible:outline-brand">Manage preferences</button>
        <span aria-hidden="true" class="ms-1 text-body">·</span>
      </span>
      <a href="/privacy-policy/" class="underline-offset-2 hover:underline focus-visible:outline-brand">Privacy policy</a>
    </div>`
  const choices = card.querySelector('[data-choices]')
  const preferences = card.querySelector('[data-preferences]')
  const toggle = card.querySelector('input')
  const manageLink = card.querySelector('[data-manage]')
  const manage = card.querySelector('[data-manage] button')
  const essential = card.querySelector('[data-essential]')
  const accept = card.querySelector('[data-accept]')
  const back = card.querySelector('[data-back]')
  const save = card.querySelector('[data-save]')

  function analyticsAllowed() {
    return !isLocal && choice === 'granted' && document.querySelector('[data-insights-prompt]')
  }

  function trackVisit() {
    if (!analyticsAllowed() || lastView === location.pathname) return
    if (window.fathom?.trackPageview) {
      lastView = location.pathname
      window.fathom.trackPageview()
    } else if (!fathomLoading) {
      fathomLoading = true
      const script = document.createElement('script')
      script.src = 'https://cdn.usefathom.com/script.js'
      script.dataset.site = 'UGPDODOP'
      script.dataset.auto = 'false'
      script.onload = trackVisit
      script.onerror = () => { fathomLoading = false }
      document.head.appendChild(script)
    }
  }

  function sync() {
    if (analyticsAllowed()) {
      window.enableTypeUIInsights?.()
      trackVisit()
    } else {
      window.disableTypeUIInsights?.()
      lastView = null
    }
    if (opener || (!choice && document.querySelector('[data-insights-prompt]'))) {
      if (!card.isConnected) document.body.appendChild(card)
    } else card.remove()
  }

  function read() {
    try {
      const value = document.cookie.split(/;\s*/).find(item => item.startsWith(key + '='))?.split('=')[1]
      choice = value === 'granted' || value === 'denied' ? value : null
    } catch { /* Storage may be disabled. */ }
    sync()
  }

  function showPreferences(show) {
    manageLink.hidden = show
    choices.hidden = show
    preferences.hidden = !show
    toggle.checked = choice === 'granted'
    if (show) toggle.focus({ preventScroll: true })
  }

  function choose(value) {
    choice = value
    try {
      document.cookie = key + '=' + value + '; Path=/; Max-Age=15552000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '')
      // Notify other open tabs. The cookie is the single source of truth.
      localStorage.setItem(key, String(Date.now()))
    } catch { /* Keep the choice in memory for this visit. */ }
    opener?.focus({ preventScroll: true })
    opener = null
    showPreferences(false)
    sync()
  }

  essential.addEventListener('click', () => choose('denied'))
  accept.addEventListener('click', () => choose('granted'))
  manage.addEventListener('click', () => showPreferences(true))
  save.addEventListener('click', () => choose(toggle.checked ? 'granted' : 'denied'))
  back.addEventListener('click', () => {
    showPreferences(false)
    manage.focus({ preventScroll: true })
  })
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-insights-settings]')
    if (!button) return
    opener = button
    sync()
    showPreferences(true)
  })
  card.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    if (opener) {
      opener.focus({ preventScroll: true })
      opener = null
      showPreferences(false)
      sync()
    } else if (!preferences.hidden) back.click()
  })
  window.addEventListener('storage', event => { if (!event.key || event.key === key) read() })
  window.addEventListener('flowbite:route', () => { opener = null; showPreferences(false); sync() })
  window.addEventListener('pageshow', event => { if (event.persisted) read() })
  read()
})()
