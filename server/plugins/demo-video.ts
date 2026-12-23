import { videoResponse } from '../../scripts/static-response.mjs'

// Nitro's Node static handler returns the complete buffer even for native video seeks.
// Leave CDN responses, streams and other assets alone.
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('beforeResponse', (event, response) => {
    const path = event.path.split('?')[0] ?? ''
    if (
      !Buffer.isBuffer(response.body) ||
      (path !== '/home/CasePacket-Explainer.mp4' &&
        !/^\/_nuxt\/account-background(?:-mobile)?\.[\w-]+\.mp4$/.test(path)) ||
      (event.method !== 'GET' && event.method !== 'HEAD') ||
      getResponseStatus(event) !== 200 ||
      getResponseHeader(event, 'content-range')
    )
      return

    // Chrome sends the original strong ETag on subsequent seeks. If the file
    // changed or we cannot validate the request, return the complete video.
    const validator = getRequestHeader(event, 'if-range')
    const matches = validator?.startsWith('"') && validator === getResponseHeader(event, 'etag')
    const header =
      event.method === 'GET' && (!validator || matches)
        ? getRequestHeader(event, 'range')
        : undefined
    const { status, headers, range } = videoResponse(response.body.length, header)
    setResponseStatus(event, status)
    setResponseHeaders(event, headers)
    if (range === null) response.body = Buffer.alloc(0)
    else if (range) response.body = response.body.subarray(range.start, range.end + 1)
  })
})
