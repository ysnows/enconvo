// The homepage's questions and answers. The FAQ section shows them, and the homepage's
// FAQPage structured data repeats the same ones, so the two can't drift.
export const faqs = [
  [
    {
      question: 'What is Enconvo?',
      answer:
        'Enconvo is a native AI assistant and agent for Mac (Windows and Linux in open beta) that works inside your apps with cloud AI, your API keys, or local models. Using surfaces like App Sidebar, SmartBar, PopBar, and Dynamic Island, it reads active screen or selected-text context to write, dictate, summarize meetings, search your knowledge base, and automate multi-step tasks.',
    },
    {
      question: 'How is Enconvo different from a chatbot in a browser?',
      answer:
        'Enconvo runs natively on your computer alongside every app, so you do not have to copy and paste context into a browser tab. Its agents read selected text or the active window, edit text in place with PopBar, dictate into any cursor, search local documents, and operate desktop apps or browsers using Computer Use, Browser Use, plugins, and MCP servers.',
    },
    {
      question: 'Which platforms and devices does Enconvo support?',
      answer:
        'Enconvo runs natively on Mac (macOS 14 or later, Apple Silicon and Intel), with 64-bit Windows (Windows 10 2004 or later and Windows 11) and 64-bit Linux (Ubuntu 22.04, Debian 12, RHEL 9, or newer) in open beta. Companion apps for iPhone (TestFlight beta) and Android (Google Play and APK) pair with your computer so you can continue chats remotely.',
    },
    {
      question: 'How do I install Enconvo?',
      answer:
        'Download the installer for your system from the Enconvo download page and sign in with a free account. On Mac, open the Apple Silicon or Intel DMG and drag Enconvo into Applications. On Windows, run the 64-bit beta installer; on Linux, install the DEB, RPM, or portable tar.gz package. To pair a phone, scan the QR code in Settings → Connections.',
    },
  ],
  [
    {
      question: 'Is Enconvo free to use?',
      answer:
        'Yes, Enconvo has a free forever plan with core features included and unlimited AI usage when you bring your own API keys or run local models. Free accounts get 5,000 one-time Cloud points, 1 device, and monthly limits of 60 minutes of meetings, 60 minutes of live captions, and 5 minutes of Live Talk. They can also have 1 knowledge base, 1 workflow, 1 active scheduled task, and 1 running IM bot.',
    },
    {
      question: 'How do Enconvo pricing and Cloud points work?',
      answer:
        'Enconvo separates the desktop app from AI usage. Buy a one-time Lifetime License (Standard, Premium, or Teams) to unlock all desktop features on your own keys, or subscribe to an Enconvo Cloud plan (Plus, Pro, or Max) for monthly Cloud points with no key setup. Licenses and Cloud plans stack. Subscription points reset monthly, while purchased top-up points never expire.',
    },
    {
      question: 'Which AI models and providers does Enconvo support?',
      answer:
        'Enconvo supports 20+ AI providers for chat, image and video generation, speech, and transcription, including OpenAI, Anthropic Claude, Google Gemini, xAI Grok, DeepSeek, MiniMax, Moonshot, Mistral, OpenRouter, Azure OpenAI, Groq, Together AI, and Fireworks. You can use Enconvo Cloud, connect your own API keys, sign in with existing ChatGPT, Claude, or Grok subscriptions, or run local models.',
    },
    {
      question: 'Can Enconvo work offline with local models?',
      answer:
        'Yes, Enconvo works offline when you choose local models and on-device speech recognition. You can run local LLMs through Ollama or LM Studio, or MLX on Apple Silicon Macs, keeping inference on your computer. Features that rely on online services, such as cloud models, web search, or remote MCP servers, still require an internet connection.',
    },
  ],
  [
    {
      question: 'How does Enconvo handle privacy and where does my data go?',
      answer:
        'Desktop chats, knowledge bases, settings, and API keys stay on your computer unless you enable Sync or call an online service. Chats in the iPhone and Android apps themselves sync through Enconvo’s servers, encrypted at rest, and the iPhone app’s connection to your computer is end-to-end encrypted. Own-key requests go directly to your chosen provider. Enconvo Cloud does not store prompts or responses in its databases, and Enconvo does not sell your data or train AI models on it.',
    },
    {
      question: 'Is Enconvo an Electron app?',
      answer:
        'No, Enconvo is not built on Electron. On Mac, it is a native macOS app written with Swift, SwiftUI, and AppKit for low memory overhead and tight integration with macOS accessibility, audio, and window controls. On Windows and Linux open beta, native shells (WinUI 3 on Windows and GTK on Linux) host the same extension runtime without bundling Electron.',
    },
    {
      question: 'Is Enconvo open source, and can I build extensions?',
      answer:
        'The core Enconvo desktop app is closed source, while all Enconvo extensions are open source on GitHub at github.com/enconvo. You can also extend Enconvo with custom Skills, visual Workflows, and any Model Context Protocol (MCP) server over HTTP, SSE, or stdio, giving your AI agents access to local tools and external services.',
    },
    {
      question: 'What is Enconvo’s refund policy and student discount?',
      answer:
        'Every Standard, Premium, and Teams Lifetime License includes a 30-day money-back guarantee. Request a refund inside Enconvo under Settings → Account or by emailing support@enconvo.com. Enconvo Cloud subscriptions can be canceled anytime under Manage billing and stay active through the end of the paid period. Students can email support@enconvo.com for a 30% discount code.',
    },
  ],
]

/** FAQPage structured data for the questions as the page shows them, in its language. */
export function faqPageStructuredData(
  pageUrl: string,
  locale: string,
  t: (source: string) => string
) {
  return {
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    url: pageUrl,
    inLanguage: locale,
    mainEntity: faqs.flat().map((faq) => ({
      '@type': 'Question',
      name: t(faq.question),
      acceptedAnswer: { '@type': 'Answer', text: t(faq.answer) },
    })),
  }
}
