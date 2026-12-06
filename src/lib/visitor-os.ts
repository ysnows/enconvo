// Which system the visitor is on, so the Download button, the hero's platform row and the
// download page can lead with the visitor's own app. An inline script in _document sets it as
// <html data-os="…"> before the first paint: the static HTML carries every platform's label and
// CSS shows the visitor's, so nothing changes width once the page hydrates. React reads the
// same attribute after mount for what only shows on a click (the hero button's link).

import { useEffect, useState } from 'react'

export type VisitorOs = 'mac' | 'windows' | 'linux' | 'ios' | 'android'

/**
 * iPads report "Macintosh" and are told apart by their touch screen; ChromeOS reports Linux
 * in its user agent and gets no attribute, since the Linux app doesn't run there.
 */
export const VISITOR_OS_SCRIPT = `(function(){try{var n=navigator,u=n.userAgent||'',p=((n.userAgentData&&n.userAgentData.platform)||n.platform||'').toLowerCase(),o='';if(/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&(n.maxTouchPoints||0)>1))o='ios';else if(/Android/.test(u))o='android';else if(/CrOS/.test(u)||p==='chrome os'||p==='chromeos')o='';else if(/^win/.test(p)||/Windows NT/.test(u))o='windows';else if(/^mac/.test(p)||/Mac OS X/.test(u))o='mac';else if(/linux/.test(p)||/Linux|X11/.test(u))o='linux';if(o)document.documentElement.setAttribute('data-os',o)}catch(e){}})()`

/** The visitor's system as the inline script found it, or null when it found none. */
export function readVisitorOs(): VisitorOs | null {
  if (typeof document === 'undefined') return null
  const os = document.documentElement.getAttribute('data-os')
  return os === 'mac' ||
    os === 'windows' ||
    os === 'linux' ||
    os === 'ios' ||
    os === 'android'
    ? os
    : null
}

/** The visitor's system, read after mount: null on the server and in the first render. */
export function useVisitorOs() {
  const [os, setOs] = useState<VisitorOs | null>(null)
  useEffect(() => setOs(readVisitorOs()), [])
  return os
}
