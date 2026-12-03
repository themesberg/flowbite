(function installTypeUIInsights(isSensitivePath) {
  if (window.enableTypeUIInsights || isSensitivePath(window.location.pathname)) return

  var consentGranted = true
  var loading = false
  var trackers = [
    {
      siteKey: 'tui_pk_TbJRza7Bwd3rUID0uGhJKLGTutmJIy1D',
      url: 'https://cdn.typeui.sh/insights/v1.js'
    },
    {
      siteKey: 'tui_pk_1p9nVTYV8MDzUSMJHE_6_XJ8dB5jyYpl',
      url: 'https://cdn-staging.typeui.sh/insights/v1.js'
    }
  ]

  trackers.forEach(function (tracker) {
    tracker.pendingEvents = []
    tracker.pendingRevenue = []
    tracker.enabled = false
  })

  function canTrack() {
    return consentGranted && !isSensitivePath(window.location.pathname)
  }

  function clearPending(tracker) {
    tracker.pendingEvents = []
    tracker.pendingRevenue = []
  }

  function loadNextTracker() {
    if (loading || !canTrack()) return
    var tracker = trackers.find(function (candidate) {
      return !candidate.instance && !candidate.failed
    })
    if (!tracker) return

    loading = true
    var previousInstance = window.TypeUIInsights
    var script = document.createElement('script')
    script.src = tracker.url
    script.async = true
    script.onload = function () {
      loading = false
      var instance = window.TypeUIInsights
      if (!instance || instance === previousInstance) {
        tracker.failed = true
        loadNextTracker()
        return
      }

      tracker.instance = instance
      instance.init({ siteKey: tracker.siteKey })
      tracker.enabled = canTrack()
      instance.setConsent(tracker.enabled)

      // Keep the production instance available under the vendor's global name.
      window.TypeUIInsights = trackers[0].instance || instance
      var events = tracker.pendingEvents
      var revenue = tracker.pendingRevenue
      clearPending(tracker)
      if (tracker.enabled) {
        events.forEach(function (event) {
          if (typeof instance.track === 'function') instance.track(event.name, event.options)
        })
        revenue.forEach(function (event) {
          if (typeof instance.trackRevenue === 'function') instance.trackRevenue(event)
        })
      }
      loadNextTracker()
    }
    script.onerror = function () {
      loading = false
      tracker.failed = true
      loadNextTracker()
    }
    document.head.appendChild(script)
  }

  function syncConsent() {
    var enabled = canTrack()
    trackers.forEach(function (tracker) {
      if (!enabled) clearPending(tracker)
      if (tracker.instance && tracker.enabled !== enabled) {
        tracker.enabled = enabled
        tracker.instance.setConsent(enabled)
      }
    })
    loadNextTracker()
  }

  window.enableTypeUIInsights = function () {
    consentGranted = true
    trackers.forEach(function (tracker) {
      tracker.failed = false
    })
    syncConsent()
  }

  window.disableTypeUIInsights = function () {
    consentGranted = false
    syncConsent()
  }

  window.trackTypeUIEvent = function (name, options) {
    if (!canTrack()) return false
    var accepted = false
    trackers.forEach(function (tracker) {
      if (tracker.instance && typeof tracker.instance.track === 'function') {
        accepted = tracker.instance.track(name, options) || accepted
      } else if (tracker.pendingEvents.length < 20) {
        tracker.pendingEvents.push({ name: name, options: options })
        accepted = true
      }
    })
    window.enableTypeUIInsights()
    return accepted
  }

  window.trackTypeUIRevenue = function (options) {
    if (!canTrack()) return false
    var accepted = false
    trackers.forEach(function (tracker) {
      if (tracker.instance && typeof tracker.instance.trackRevenue === 'function') {
        accepted = tracker.instance.trackRevenue(options) || accepted
      } else if (tracker.pendingRevenue.length < 20) {
        tracker.pendingRevenue.push(options)
        accepted = true
      }
    })
    window.enableTypeUIInsights()
    return accepted
  }

  // Run before the trackers' history callbacks so private routes are never
  // discovered during client navigation. Returning to a public route resumes
  // tracking unless it has been explicitly disabled.
  ;['pushState', 'replaceState'].forEach(function (method) {
    var original = window.history[method]
    window.history[method] = function () {
      var result = original.apply(this, arguments)
      syncConsent()
      return result
    }
  })
  window.addEventListener('popstate', syncConsent)

  syncConsent()
})(function isTypeUISensitivePath(pathname) {
  return /^\/(?:api|dashboard|login|register|activate-account|new-password|forgot-password|reset-password)(?:\/|[?#]|$)/i.test(
    pathname
  )
});
