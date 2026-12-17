(function installTypeUIInsights(isSensitivePath) {
  if (window.enableTypeUIInsights || isSensitivePath(window.location.pathname)) return

  var consentGranted = false
  var loading = false
  var enabled = false
  var tracker = null
  var pending = { track: [], trackRevenue: [] }

  function canTrack() {
    return consentGranted && !isSensitivePath(window.location.pathname)
  }

  function syncConsent() {
    var allowed = canTrack()
    if (!allowed) {
      pending.track = []
      pending.trackRevenue = []
    }
    if (enabled === allowed || loading) return

    if (!tracker && !window.TypeUIInsights) {
      loading = true
      var script = document.createElement('script')
      script.src = 'https://cdn.typeui.sh/insights/v1.js'
      script.async = true
      script.onload = function () {
        loading = false
        // Consent or the active route may have changed during the download.
        if (window.TypeUIInsights) syncConsent()
      }
      script.onerror = function () { loading = false }
      document.head.appendChild(script)
      return
    }

    if (!tracker) {
      tracker = window.TypeUIInsights
      tracker.init({ siteKey: 'tui_pk_TbJRza7Bwd3rUID0uGhJKLGTutmJIy1D' })
    }
    enabled = allowed
    tracker.setConsent(allowed)
    if (!allowed) return

    Object.keys(pending).forEach(function (method) {
      var queue = pending[method]
      pending[method] = []
      queue.forEach(function (args) { send(method, args) })
    })
  }

  function send(method, args) {
    if (!canTrack()) return false
    if (tracker) {
      return typeof tracker[method] === 'function' && tracker[method].apply(tracker, args)
    }
    if (pending[method].length >= 20) return false
    pending[method].push(args)
    syncConsent()
    return true
  }

  window.enableTypeUIInsights = function () {
    consentGranted = true
    syncConsent()
  }

  window.disableTypeUIInsights = function () {
    consentGranted = false
    syncConsent()
  }

  window.trackTypeUIEvent = function (name, options) {
    return send('track', [name, options])
  }

  window.trackTypeUIRevenue = function (options) {
    return send('trackRevenue', [options])
  }

  // Update consent before TypeUI handles client-side navigation to private pages.
  ;['pushState', 'replaceState'].forEach(function (method) {
    var original = window.history[method]
    window.history[method] = function () {
      var result = original.apply(this, arguments)
      syncConsent()
      return result
    }
  })
  window.addEventListener('popstate', syncConsent)
})(function isTypeUISensitivePath(pathname) {
  return /^\/(?:api|dashboard|login|register|activate-account|new-password|forgot-password|reset-password)(?:\/|[?#]|$)/i.test(
    pathname
  )
});
