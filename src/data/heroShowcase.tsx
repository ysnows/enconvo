// Hero showcase data — Hero tabs and their sub-scenes.
// Structure and vocabulary: docs/homepage-redesign-2026-07.md + root CONTEXT.md
// ("Hero showcase", "Hero tab", "Sub-scene", "Benefit label").
// Sub-scenes without `media` render as styled placeholders until their demo
// clip is recorded; dropping a video into `media` later needs no code change.
// Posters are WebP imports (hashed, cached for good): the first one is the
// homepage's preloaded LCP image (pages/index.tsx), 88 KB for the launch film.
// Films are H.264 with the index first (`-movflags +faststart`), around 2 Mbps:
// the `-web` files are x264 CRF 23 re-encodes of the 7.5 and 5 Mbps masters.

import launchFilmPoster from '@/images/posters/enconvo-launch-film-v28c.webp'
import liveAvatarPoster from '@/images/posters/enconvo-live-avatar-fullscreen-20261020.webp'
import appSidebarPoster from '@/images/posters/app-sidebar.webp'
import popbarPoster from '@/images/posters/popbar-launch-v7-20261018.webp'
import dynamicIslandPoster from '@/images/posters/dynamic-island-everyday-v1-20261021.webp'

export interface SubSceneMedia {
    type: 'video' | 'image'
    src: string
    poster?: string
}

export interface SubScene {
    id: string
    label: string
    caption: string
    media?: SubSceneMedia
}

export interface HeroTab {
    id: string
    benefitLabel: string
    productName: string
    tagline: string
    subScenes: SubScene[]
}

export const heroTabs: HeroTab[] = [
    {
        id: 'launch-film',
        benefitLabel: 'A day with Enconvo',
        productName: 'Enconvo',
        tagline: 'An AI assistant and agent that works across your desktop apps, plugins, and browser.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'See one workday with Enconvo: AI in every app, plugins, Computer Use, and agent teams.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/enconvo-launch-film-v28c.mp4', poster: launchFilmPoster.src },
            },
        ],
    },
    {
        id: 'app-sidebar',
        benefitLabel: 'Works beside your apps',
        productName: 'App Sidebar',
        tagline: 'Dock an AI agent beside any Mac app to read the active window and act inside it.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'Run one AI sidebar beside YouTube, Finder, Notes, and Numbers to finish tasks in place.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/app-sidebar-launch-v67.mp4', poster: appSidebarPoster.src },
            },
        ],
    },
    {
        id: 'popbar',
        benefitLabel: 'Fix any text instantly',
        productName: 'PopBar',
        tagline: 'Select text in any app to translate, rewrite, fix grammar, or run custom AI actions in one click.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'Select text once to translate, edit in place, read aloud, annotate the screen, or trigger extensions.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/popbar-launch-v7-20261018.mp4', poster: popbarPoster.src },
            },
        ],
    },
    {
        id: 'dynamic-island',
        benefitLabel: 'One glance away',
        productName: 'Dynamic Island',
        tagline: 'Keep an always-ready AI bar at the top of your screen for voice, screen questions, and live status.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'Start voice commands, share your screen, doodle, or translate instantly from the top of your screen.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/dynamic-island-everyday-v1-20261021.mp4', poster: dynamicIslandPoster.src },
            },
        ],
    },
    {
        id: 'voice',
        benefitLabel: 'Dictate in any app',
        productName: 'Voice & Dictation',
        tagline: 'System-wide voice dictation into any app, powered by cloud speech or offline on-device models.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'Hold a hotkey, speak naturally, and insert accurate text wherever your cursor is.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/dictation-launch-v32-web.mp4' },
            },
        ],
    },
    {
        id: 'meeting-caption',
        benefitLabel: 'Live meeting notes',
        productName: 'Meetings & Live Captions',
        tagline: 'Record meetings, show real-time captions and translations, and generate structured meeting notes.',
        subScenes: [
            {
                id: 'launch-film',
                label: 'Launch film',
                caption: 'Caption audio from any app, translate speech live, and summarize meetings into clear notes.',
                media: { type: 'video', src: 'https://file.enconvo.com/videos/meeting-caption-launch-v21-web.mp4' },
            },
        ],
    },
    {
        id: 'ai-companion',
        benefitLabel: 'Live voice avatar',
        productName: 'Live Avatar',
        tagline: 'Have real-time voice conversations with an interactive avatar on your Mac or paired phone.',
        subScenes: [
            {
                id: 'walkthrough',
                label: 'Walkthrough',
                caption: 'Talk aloud with an interactive Enconvo Live Avatar connected to your assistant.',
                media: {
                    type: 'video',
                    src: 'https://file.enconvo.com/videos/enconvo-live-avatar-fullscreen-20261020.mp4',
                    poster: liveAvatarPoster.src,
                },
            },
        ],
    },
]
