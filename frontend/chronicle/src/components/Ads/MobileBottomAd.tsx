import { X } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import { AdSlot, type AdPlacement } from "./AdSlot"
import { mobileAdOccupiedHeight } from "./mobileBottomAdLayout"

const MOBILE_AD_OFFSET_PROPERTY = "--mobile-ad-offset"
const MOBILE_AD_OWNER_ATTRIBUTE = "data-mobile-ad-offset-owner"

interface MobileBottomAdProps {
  placement: AdPlacement
  hostname?: string
  previewEnabled?: boolean
}

export function MobileBottomAd(props: MobileBottomAdProps) {
  // Filter and selection changes update the query string within the same visit.
  const { pathname } = useLocation()
  return <MobileBanner key={pathname} {...props} />
}

function MobileBanner({ placement, hostname, previewEnabled }: MobileBottomAdProps) {
  const [dismissed, setDismissed] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)
  const ownerID = useId()

  useEffect(() => {
    if (dismissed) return
    const shell = shellRef.current
    if (!shell) return

    const root = document.documentElement
    const updateOffset = () => {
      // The provider needs a measurable frame while pending, but it occupies no visible space.
      const height = shell.querySelector('[data-ad-rendered="false"]') ? 0 : mobileAdOccupiedHeight(shell)
      if (height > 0) {
        root.setAttribute(MOBILE_AD_OWNER_ATTRIBUTE, ownerID)
        root.style.setProperty(MOBILE_AD_OFFSET_PROPERTY, `${height}px`)
      } else if (root.getAttribute(MOBILE_AD_OWNER_ATTRIBUTE) === ownerID) {
        root.removeAttribute(MOBILE_AD_OWNER_ATTRIBUTE)
        root.style.removeProperty(MOBILE_AD_OFFSET_PROPERTY)
      }
    }
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateOffset)
    const observeAdElements = () => {
      observer?.observe(shell)
      for (const element of shell.querySelectorAll<HTMLElement>("*")) observer?.observe(element)
      updateOffset()
    }
    const mutationObserver =
      typeof MutationObserver === "undefined" ? undefined : new MutationObserver(observeAdElements)

    observeAdElements()
    mutationObserver?.observe(shell, { childList: true, subtree: true, attributes: true })
    window.addEventListener("resize", updateOffset)

    return () => {
      observer?.disconnect()
      mutationObserver?.disconnect()
      window.removeEventListener("resize", updateOffset)
      if (root.getAttribute(MOBILE_AD_OWNER_ATTRIBUTE) === ownerID) {
        root.removeAttribute(MOBILE_AD_OWNER_ATTRIBUTE)
        root.style.removeProperty(MOBILE_AD_OFFSET_PROPERTY)
      }
    }
  }, [ownerID, dismissed])

  if (dismissed) return null

  return (
    <>
      <div
        ref={shellRef}
        data-mobile-bottom-ad=""
        className="fixed inset-x-0 bottom-0 z-40 pointer-events-none empty:hidden pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <AdSlot
          placement={placement}
          format="mobile-banner"
          mobileBannerControl={
            <button
              type="button"
              aria-label="Close ad"
              onClick={() => setDismissed(true)}
              className="group pointer-events-auto ml-auto flex size-11 items-end justify-center focus-visible:outline-none"
            >
              <span className="flex h-7 w-9 items-center justify-center rounded-t-xl border border-b-0 border-white/20 bg-zinc-900 text-white/90 shadow-sm group-hover:bg-zinc-700 group-focus-visible:ring-2 group-focus-visible:ring-primary">
                <X aria-hidden="true" className="size-4" />
              </span>
            </button>
          }
          hostname={hostname}
          previewEnabled={previewEnabled}
        />
      </div>
      <div
        aria-hidden="true"
        data-mobile-bottom-ad=""
        className="h-[var(--mobile-ad-offset,0px)] lg:hidden"
      />
    </>
  )
}
