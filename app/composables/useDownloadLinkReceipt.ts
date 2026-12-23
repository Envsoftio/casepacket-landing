// Only a successful send counts. The daily quota also includes failed attempts.
const receiptLifetime = 60 * 60 * 1000

export function useDownloadLinkReceipt(accountId: string, viewerId: Ref<string | undefined>) {
  const sentAt = ref(0)
  const linkSent = computed(() => sentAt.value > 0)
  const key = computed(
    () => viewerId.value && `casepacket:download-link:${viewerId.value}:${accountId}`,
  )

  onMounted(() => {
    watch(
      key,
      (name) => {
        sentAt.value = 0
        if (!name) return
        try {
          const timestamp = Number(sessionStorage.getItem(name))
          const age = Date.now() - timestamp
          if (age >= 0 && age < receiptLifetime) sentAt.value = timestamp
          else if (timestamp) sessionStorage.removeItem(name)
        } catch {
          // The current page still works when browser storage is disabled.
        }
      },
      { immediate: true },
    )

    watch(
      sentAt,
      (timestamp, _, onCleanup) => {
        if (!timestamp) return
        const timer = setTimeout(
          () => {
            sentAt.value = 0
          },
          timestamp + receiptLifetime - Date.now(),
        )
        onCleanup(() => clearTimeout(timer))
      },
      { immediate: true },
    )
  })

  function rememberDelivery() {
    sentAt.value = Date.now()
    try {
      if (key.value) sessionStorage.setItem(key.value, String(sentAt.value))
    } catch {
      // Keep the in-memory acknowledgement.
    }
  }
  return { linkSent, rememberDelivery }
}
