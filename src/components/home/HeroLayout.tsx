import Head from 'next/head'
import sale from '@/styles/Sale.module.css'
import styles from '@/styles/Home.module.css'

// Next's development CSS chunks can arrive separately. Ship the small layout
// subset in the SSR head so the first paint already matches the styled Hero.
// Keep geometry in sync with Home.module.css; check-hero-first-paint.mjs
// exercises both the delayed-CSS and fully styled versions of the real markup.
const layout = `
.${styles.page} {
  background: #07080a; color: #f4f4f6;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-feature-settings: 'calt', 'kern', 'liga', 'ss03';
  -webkit-font-smoothing: antialiased;
}
.${styles.page} :is(h1, h2, h3, p, a, button, span, th) { letter-spacing: 0; }
.${styles.hero} { position: relative; z-index: 40; isolation: isolate; overflow: hidden; }
.${styles.hero} header { isolation: isolate; background: transparent; border-color: transparent; backdrop-filter: none; }
.${styles.hero} header nav { max-width: 1240px; min-height: 64px; margin: 0 auto; padding: 12px 24px; }
.${styles.hero} header nav > div > a > svg { height: 28px; }
.${styles.hero} header nav a:not([role='menuitem']) { font-weight: 500; }
.${styles.heroContent} { position: relative; z-index: 1; padding: 108px 24px 64px; }
.${styles.heroInner} { width: 100%; max-width: 1168px; margin: 0 auto; }
/* During a lifetime sale the sale bar sits in the fixed header, and the hero opens with the sale pill (Sale.module.css). */
.${styles.hero}[data-sale='true'] .${styles.heroContent} { padding-top: 148px; }
.${sale.pillRow} { display: flex; justify-content: center; margin: 0 0 26px; }
.${sale.pill} { display: inline-flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 12px 0 4px; border: 1px solid rgba(255,197,51,.32); border-radius: 999px; color: #f4f4f6; font-size: 14px; font-weight: 500; line-height: 20px; }
.${sale.pill} b { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 999px; background: #ffc533; color: #1a1403; font-size: 12px; font-weight: 600; white-space: nowrap; }
.${sale.pill} svg { width: 14px; height: 14px; flex: none; }
.${styles.heroCopy} { max-width: 820px; margin: 0 auto; text-align: center; }
.${styles.heroTitle} { font-size: 56px; font-weight: 600; line-height: 1.1; text-wrap: balance; }
:where(.${styles.heroTitleAccent}) { color: #d1e4ee; }
.${styles.heroDescription} { max-width: 680px; margin: 20px auto 0; color: #cdcdcd; font-size: 18px; line-height: 1.6; text-wrap: pretty; }
.${styles.heroActions} { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 12px; margin-top: 24px; }
.${styles.downloadButton} { min-height: 48px; padding: 12px 22px; border-radius: 10px; font-size: 14px; }
.${styles.downloadLabel} { display: none; align-items: center; gap: 8px; }
.${styles.downloadLabel}[data-for='any'] { display: inline-flex; }
html[data-os='mac'] .${styles.downloadLabel}[data-for='any'], html[data-os='windows'] .${styles.downloadLabel}[data-for='any'], html[data-os='linux'] .${styles.downloadLabel}[data-for='any'] { display: none; }
html[data-os='mac'] .${styles.downloadLabel}[data-for='mac'], html[data-os='windows'] .${styles.downloadLabel}[data-for='windows'], html[data-os='linux'] .${styles.downloadLabel}[data-for='linux'] { display: inline-flex; }
.${styles.downloadBeta} { height: 18px; padding: 0 6px; border: 1px solid rgba(7,8,10,.22); border-radius: 5px; font-size: 10px; font-weight: 700; line-height: 16px; text-transform: uppercase; }
.${styles.platforms} { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; margin-top: 14px; font-size: 12px; line-height: 16px; color: #9c9c9d; }
.${styles.platformsReq} { display: none; }
.${styles.platformsReq}[data-for='mac'] { display: inline; }
html[data-os='windows'] .${styles.platformsReq}[data-for='mac'], html[data-os='linux'] .${styles.platformsReq}[data-for='mac'] { display: none; }
html[data-os='windows'] .${styles.platformsReq}[data-for='windows'], html[data-os='linux'] .${styles.platformsReq}[data-for='linux'] { display: inline; }
.${styles.platformsDivider} { flex: none; width: 1px; height: 14px; margin: 0 6px; background: rgba(255,255,255,.16); }
.${styles.platformsLabel} { margin-inline-end: 4px; }
.${styles.platformChip} { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 10px; border: 1px solid rgba(255,255,255,.12); border-radius: 8px; color: #cdcdcd; }
.${styles.platformBeta} { font-size: 10px; font-weight: 600; text-transform: uppercase; color: #9c9c9d; }
.${styles.platformChip}[data-os-chip='mac'] { display: none; }
html[data-os='windows'] .${styles.platformChip}[data-os-chip='mac'], html[data-os='linux'] .${styles.platformChip}[data-os-chip='mac'] { display: inline-flex; }
html[data-os='windows'] .${styles.platformChip}[data-os-chip='windows'], html[data-os='linux'] .${styles.platformChip}[data-os-chip='linux'] { display: none; }
html[data-os='ios'] .${styles.platformChip}[data-os-chip='ios'], html[data-os='android'] .${styles.platformChip}[data-os-chip='android'] { border-color: rgba(255,255,255,.42); background: rgba(255,255,255,.07); color: #f4f4f6; font-weight: 500; }
.${styles.newsPillRow} { display: flex; justify-content: center; margin: 0 0 26px; }
.${styles.newsPill} { display: inline-flex; align-items: center; gap: 10px; min-height: 34px; padding-inline: 4px 12px; border: 1px solid rgba(255,255,255,.16); border-radius: 999px; color: #f4f4f6; font-size: 14px; font-weight: 500; line-height: 20px; }
.${styles.newsPill} b { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; background: #f4f4f6; color: #07080a; font-size: 12px; font-weight: 600; }
.${styles.newsPill} > svg { width: 14px; height: 14px; flex: none; }
.${styles.heroProof} { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 2px 10px; min-height: 44px; margin-top: 20px; padding: 6px 14px 6px 10px; border: 1px solid var(--home-stroke, rgba(255,255,255,.1)); border-radius: 22px; color: #cdcdcd; font-size: 13px; line-height: 18px; }
.${styles.heroProofFaces} { display: flex; align-items: center; }
.${styles.heroProofFaces} img { width: 24px; height: 24px; border: 2px solid #0b0d10; border-radius: 50%; }
.${styles.heroProofFaces} img + img { margin-left: -8px; }
.${styles.heroProofQuote} { color: #f4f4f6; font-weight: 600; }
.${styles.heroProof} svg { flex: none; }
.${styles.skipLink} { position: fixed; top: 12px; left: 12px; z-index: 60; padding: 12px 16px; border-radius: 10px; transform: translateY(-160%); }
.${styles.skipLink}:focus { transform: translateY(0); }
.${styles.showcase} { width: 100%; max-width: 1120px; margin: 28px auto 0; }
.${styles.tabScroller} { overflow-x: auto; padding: 5px; scrollbar-width: none; }
.${styles.tabScroller}::-webkit-scrollbar { display: none; }
.${styles.tabs} { display: flex; width: max-content; gap: 4px; margin: 0 auto; padding: 4px; border: 1px solid var(--home-stroke, rgba(255,255,255,.1)); border-radius: 12px; background: rgba(13,16,19,.88); }
.${styles.tab} { flex: none; min-height: 40px; padding: 8px 14px; border: 1px solid transparent; border-radius: 8px; color: #9c9c9d; font-size: 13px; font-weight: 500; white-space: nowrap; }
.${styles.tab}[aria-selected='true'] { color: #f4f4f6; border-color: var(--home-stroke-strong, rgba(255,255,255,.2)); background: rgba(255,255,255,.085); }
.${styles.scenes} { display: flex; justify-content: center; gap: 4px; min-height: 32px; margin-top: 4px; overflow-x: auto; scrollbar-width: thin; }
.${styles.scenes} button { flex: none; min-height: 32px; }
.${styles.scenesHidden} { visibility: hidden; }
.${styles.player} { position: relative; isolation: isolate; aspect-ratio: 16 / 9; margin-top: 8px; overflow: hidden; border: 1px solid var(--home-stroke-strong, rgba(255,255,255,.2)); border-radius: 12px; background: #101111; }
.${styles.player}:fullscreen { border: 0; border-radius: 0; }
.${styles.playerMedia} { position: absolute; inset: 0; width: 100%; height: 100%; }
.${styles.playerControls} { display: flex; align-items: center; gap: 12px; position: absolute; inset: auto 0 0; z-index: 10; padding: 24px 12px 8px; background: linear-gradient(transparent,rgba(0,0,0,.8)); }
.${styles.playerButton} { display: flex; flex: none; align-items: center; justify-content: center; width: 36px; height: 36px; border: 1px solid rgba(255,255,255,.18); border-radius: 8px; background: rgba(0,0,0,.4); color: #f4f4f6; }
.${styles.player} .${styles.seek} { height: 36px; background-color: transparent; background-size: 100% 4px; background-repeat: no-repeat; background-position: center; }
.${styles.soundButton} { min-height: 40px; border-radius: 8px; }
.${styles.showcaseCaption} { max-width: 680px; min-height: 40px; margin: 16px auto 0; text-align: center; font-size: 13px; line-height: 1.6; color: #9c9c9d; }
@media (max-width: 1023px) {
  .${styles.tab} { min-height: 44px; }
  .${styles.heroTitle} { font-size: 48px; }
  .${styles.scenes} { justify-content: flex-start; }
  .${styles.scenes} button:first-child { margin-left: auto; }
  .${styles.scenes} button:last-child { margin-right: auto; }
}
@media (min-width: 640px) and (max-width: 1023px) {
  .${styles.hero}[data-sale='true'] .${styles.heroContent} { padding-top: 156px; }
}
@media (max-width: 639px) {
  .${styles.heroContent} { padding: 100px 20px 48px; }
  .${sale.pillRow} { margin-bottom: 18px; }
  .${sale.pill} { gap: 8px; font-size: 13px; }
  .${styles.heroTitle} { font-size: 34px; line-height: 1.15; }
  .${styles.heroDescription} { font-size: 16px; line-height: 1.65; margin-top: 16px; }
  .${styles.heroActions} { margin-top: 20px; }
  .${styles.platforms} { margin-top: 12px; gap: 8px 6px; }
  .${styles.platformsReq} { flex-basis: 100%; }
  .${styles.platformsDivider} { display: none; }
  .${styles.platformChip} { min-height: 36px; }
  .${styles.newsPillRow} { margin-bottom: 18px; }
  .${styles.newsPill} { gap: 8px; font-size: 13px; }
  .${styles.heroProof} { margin-top: 16px; padding: 8px 14px; border-radius: 16px; }
  .${styles.heroProofFaces}, .${styles.heroProof} svg { display: none; }
  .${styles.showcase} { margin-top: 24px; }
  .${styles.tabScroller} { margin-inline: -4px; }
  .${styles.tab} { padding-inline: 12px; }
  .${styles.tabs} { margin: 0; }
  .${styles.scenes} { min-height: 36px; }
  .${styles.scenes} button { min-height: 36px; }
  .${styles.player} { border-radius: 10px; }
  .${styles.playerControls} { gap: 8px; padding: 20px 8px 4px; }
  .${styles.playerButton}, .${styles.player} .${styles.seek} { height: 44px; }
  .${styles.playerButton} { width: 44px; }
  .${styles.player} .${styles.soundButton} { top: 8px; right: 8px; min-height: 44px; padding-inline: 10px; }
  .${styles.showcaseCaption} { min-height: 62px; margin-top: 12px; font-size: 12px; }
}
`

// Set as HTML: React escapes a <style> text child, which would turn the quotes and > in these
// selectors into entities and drop the rules.
export function HeroLayout() {
  return (
    <Head>
      <style
        id="enconvo-hero-layout"
        key="enconvo-hero-layout"
        dangerouslySetInnerHTML={{ __html: layout }}
      />
    </Head>
  )
}
