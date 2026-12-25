import { SITE_DESCRIPTION, SITE_URL } from './siteMetadata'

export interface SocialPage {
  title: string
  description: string
  image: string
  imageAlt: string
}

export const brandImage = {
  image: '/og/enconvo-speak-select-ask-v3.jpg',
  imageAlt:
    'Enconvo native desktop AI assistant showing Dynamic Island, PopBar over selected text, and SmartBar.',
}

// Public pages only. Private, payment, auth, API and placeholder routes must not
// inherit a public marketing card. Images are static, versioned JPEGs.
export const socialPages: Record<string, SocialPage> = {
  '/': {
    title: 'Desktop AI Assistant & Agent (Mac, Windows, Linux) | Enconvo',
    description: SITE_DESCRIPTION,
    ...brandImage,
  },
  '/download': {
    title: 'Download for Mac, Windows & Linux | Enconvo',
    description:
      'Download Enconvo for macOS 14 or later (Apple Silicon and Intel), or for 64-bit Windows and Linux. Start free with your own keys.',
    ...brandImage,
  },
  '/use-cases': {
    title: 'AI Assistant Use Cases & Walkthroughs | Enconvo',
    description:
      'Watch real video walkthroughs of Enconvo automating desktop apps, Excel spreadsheets, research, writing, voice dictation, and multi-step AI agent workflows.',
    image: '/og/enconvo-use-cases-v2.jpg',
    imageAlt:
      'Enconvo video walkthroughs showing an AI agent working across a spreadsheet, website, and automated workflow.',
  },
  '/cloud-pricing': {
    title: 'Cloud Pricing: Models & Point Rates | Enconvo',
    description:
      'Compare live Enconvo Cloud point rates for chat LLMs, image and video generation, speech, web search, and document tools, plus Starter, Plus, Pro, and Max plans.',
    image: '/og/enconvo-cloud-pricing-v1.jpg',
    imageAlt:
      'Enconvo Cloud pricing overview displaying Chat, Images, Video, Speech, and Search point rates.',
  },
  '/affiliate': {
    title: 'Affiliate Program & Partner Payouts | Enconvo',
    description:
      'Join the Enconvo Affiliate program and earn recurring cash commissions on referred lifetime licenses and Cloud plans, paid monthly via PayPal or Wise.',
    ...brandImage,
  },
  '/changelog': {
    title: 'Releases & Changelog | Enconvo',
    description:
      'Read the latest Enconvo release notes and beta updates covering new Mac AI agent features, Windows and Linux improvements, companion updates, and fixes.',
    image: '/og/enconvo-changelog-v2.jpg',
    imageAlt:
      'Enconvo release timeline showing new features, improvements, and bug fixes across Mac and desktop updates.',
  },
  '/android': {
    title: 'Android Companion App (Google Play & APK) | Enconvo',
    description:
      'Download Enconvo for Android on Google Play or as an APK. Pair it with your Mac, Windows, or Linux computer for end-to-end encrypted mobile access to chats.',
    ...brandImage,
  },
  '/privacy': {
    title: 'Enconvo Privacy Policy',
    description: 'How Enconvo handles app permissions, data, and privacy.',
    ...brandImage,
  },
  '/terms': {
    title: 'Enconvo Terms of Use',
    description: 'Terms of use for the Enconvo apps.',
    ...brandImage,
  },
}

export function getSocialMetadata(pathname: string) {
  const page = Object.hasOwn(socialPages, pathname)
    ? socialPages[pathname]
    : undefined
  return page
    ? {
        ...page,
        url: `${SITE_URL}${pathname}`,
        image: `${SITE_URL}${page.image}`,
      }
    : null
}
