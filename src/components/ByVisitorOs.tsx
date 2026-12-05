import type { ReactNode } from 'react'

/**
 * Shows `mac` to every visitor except those on Windows or Linux, who see `windows` or `linux`.
 * The choice is made by CSS from <html data-os>, which _document sets before the first paint,
 * so the server renders all three and nothing changes once the page hydrates. Each one sits in
 * a `display: contents` box, so it lays out as if the box weren't there.
 */
export function ByVisitorOs({
  mac,
  windows,
  linux,
}: {
  mac: ReactNode
  windows: ReactNode
  linux: ReactNode
}) {
  return (
    <>
      <span className="contents [html[data-os=linux]_&]:hidden [html[data-os=windows]_&]:hidden">
        {mac}
      </span>
      <span className="hidden [html[data-os=windows]_&]:contents">
        {windows}
      </span>
      <span className="hidden [html[data-os=linux]_&]:contents">{linux}</span>
    </>
  )
}
