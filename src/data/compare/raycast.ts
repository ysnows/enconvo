import type { Comparison } from './types'

const docs = 'https://docs.enconvo.ai'
const manual = 'https://manual.raycast.com'

export const raycastComparison: Comparison = {
  route: '/compare/raycast',
  name: 'Enconvo vs Raycast',
  title: 'Enconvo vs Raycast: Launcher or AI Assistant? | Enconvo',
  description:
    'Enconvo and Raycast compared: AI on the free plan, your own keys, coding agents, dictation, extensions and Mac requirements, with a source for each claim.',
  other: 'Raycast',
  checked: '2026-12-25',
  answer:
    'Raycast is a launcher with AI on its paid plans, and its coding agents live in a separate app, Raycast Agents. Enconvo starts from AI: agents, dictation and text tools in any app, free with your own keys. Choose Raycast to find and open things fast. Choose Enconvo to put AI to work in your apps.',
  chooseOther: [
    'You mostly want a launcher, with clipboard history, snippets and window management for free.',
    'You want the widest choice of extensions.',
    'You want an iPhone app from the App Store.',
    'One subscription should cover all your devices.',
  ],
  chooseEnconvo: [
    'You want AI for free, with your own keys or local models.',
    'Your Mac has an Intel chip, or runs macOS 14 or 15.',
    'You use coding agents other than Claude Code and Codex, or want several of them in one team.',
    'You want dictation, meeting recording and live captions in one app.',
  ],
  rows: [
    {
      topic: 'AI on the free plan',
      enconvo: {
        text: 'Yes, with your own keys or local models',
        sources: ['pricing'],
      },
      other: {
        text: 'Not in the launcher; Raycast Agents is free for one person',
        sources: ['billing', 'agents'],
      },
    },
    {
      topic: 'Your own API keys',
      enconvo: {
        text: 'On every plan, sent straight to the provider',
        sources: ['pricing', 'privacy'],
      },
      other: {
        text: 'On paid plans. Anthropic, Google and OpenAI requests pass through Raycast’s servers; OpenRouter’s don’t',
        sources: ['keys'],
      },
    },
    {
      topic: 'Local models',
      enconvo: {
        text: 'Ollama, LM Studio and a built-in MLX engine, on every plan',
        sources: ['localModels', 'pricing'],
      },
      other: { text: 'Ollama, on paid plans', sources: ['localModels'] },
    },
    {
      topic: 'Coding agents',
      enconvo: {
        text: '10, including Claude Code, Codex, Cursor and OpenCode',
        sources: ['codingAgents'],
      },
      other: {
        text: 'Claude Code and Codex, in Raycast Agents',
        sources: ['agentModels'],
      },
    },
    {
      topic: 'Agents as a team',
      enconvo: {
        text: 'A Lead splits a request among members, each with its own model',
        sources: ['teamwork'],
      },
      other: {
        text: 'An agent can hand parts to subagents and to threads of their own',
        sources: ['threads'],
      },
    },
    {
      topic: 'App and browser control',
      enconvo: {
        text: 'Yes, with your own browser',
        sources: ['computerUse', 'browser'],
      },
      other: {
        text: 'Yes, with your own browser, in Raycast Agents',
        sources: ['agentControl'],
      },
    },
    {
      topic: 'Dictation',
      enconvo: {
        text: 'In any app, free with on-device models',
        sources: ['dictation'],
      },
      other: {
        text: 'In any app: 2,000 words free once, then a paid plan',
        sources: ['dictation', 'billing'],
      },
    },
    {
      topic: 'Meetings',
      enconvo: {
        text: 'Recording, transcripts and live captions',
        sources: ['meetings', 'captions'],
      },
      other: {
        text: 'Transcripts, with the Granola app installed',
        sources: ['calendar'],
      },
    },
    {
      topic: 'Automations',
      enconvo: {
        text: 'On a schedule or an event, such as a new email or a webhook',
        sources: ['automations'],
      },
      other: {
        text: 'On a schedule; in the launcher, on paid plans',
        sources: ['automations', 'agentAutomations'],
      },
    },
    {
      topic: 'Extensions',
      enconvo: { text: 'A smaller plugin store', sources: ['plugins'] },
      other: { text: 'Thousands in its store', sources: ['extensions'] },
    },
    {
      topic: 'Launcher tools',
      enconvo: {
        text: 'Clipboard history, quicklinks, file search',
        sources: ['clipboard', 'quicklinks', 'smartbar'],
      },
      other: {
        text: 'Clipboard history, quicklinks, snippets, calculator, emoji and window management, free',
        sources: ['billing'],
      },
    },
    {
      topic: 'Phone',
      enconvo: {
        text: 'Android app on Google Play; iPhone app in TestFlight beta',
        sources: ['phone'],
      },
      other: { text: 'iPhone app in the App Store', sources: ['ios'] },
    },
    {
      topic: 'Mac requirements',
      enconvo: {
        text: 'macOS 14 or later, on Apple silicon or Intel',
        sources: ['installation'],
      },
      other: {
        text: 'macOS 26 on Apple silicon, for Raycast 2 and for Raycast Agents',
        sources: ['new', 'agentStart'],
      },
    },
    {
      topic: 'Price',
      enconvo: {
        text: 'Free with your own keys; a lifetime license or a Cloud plan adds more',
        sources: ['pricing'],
      },
      other: {
        text: 'Free without AI; Pro for $10 a month or $96 a year, on all your devices',
        sources: ['billing'],
      },
    },
  ],
  note: {
    heading: 'You can use both',
    text: 'Keep Raycast for opening things and use Enconvo for AI. Both open with ⌥Space at first, so change the shortcut in one of them.',
    sources: ['smartbar', 'settings'],
  },
  sources: {
    enconvo: {
      pricing: '/#pricing',
      privacy: `${docs}/configuration/privacy-security`,
      localModels: `${docs}/ai/local-llm`,
      codingAgents: `${docs}/ai/coding-agents`,
      teamwork: `${docs}/ai/teamwork`,
      computerUse: `${docs}/features/computer-use`,
      browser: `${docs}/features/browser-control`,
      dictation: `${docs}/features/dictation`,
      meetings: `${docs}/features/meeting-recording`,
      captions: `${docs}/features/live-captioning`,
      automations: `${docs}/workflows/scheduled-jobs`,
      plugins: `${docs}/extensions/installing-plugins`,
      clipboard: `${docs}/features/clipboard-history`,
      quicklinks: `${docs}/features/quick-links`,
      smartbar: `${docs}/features/smartbar`,
      phone: `${docs}/integrations/iphone-app`,
      installation: `${docs}/installation`,
    },
    other: {
      billing: `${manual}/billing`,
      agents: 'https://www.raycast.com/agents',
      keys: `${manual}/ai/bring-your-own-key`,
      localModels: `${manual}/ai/local-models`,
      agentModels: `${manual}/agents/models-and-subscriptions`,
      threads: `${manual}/agents/threads`,
      agentControl: `${manual}/agents/browser-and-computer-use`,
      dictation: `${manual}/ai/dictation`,
      calendar: `${manual}/calendar`,
      automations: `${manual}/ai/automations`,
      agentAutomations: `${manual}/agents/automations`,
      extensions: `${manual}/extensions`,
      ios: 'https://www.raycast.com/ios',
      new: 'https://www.raycast.com/new',
      agentStart: `${manual}/agents/quickstart`,
      settings: `${manual}/settings`,
    },
  },
}
