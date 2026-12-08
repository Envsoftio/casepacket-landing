;(function () {
  if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches)
    return
  var root = document.documentElement
  var timer = window.setTimeout(function () {
    root.classList.remove('motion-ready')
  }, 2500)
  root.classList.add('motion-ready')
  document.addEventListener(
    'casepacket:motion-ready',
    function () {
      window.clearTimeout(timer)
    },
    { once: true },
  )
})()
