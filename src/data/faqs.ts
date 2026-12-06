// The homepage's questions and answers. The FAQ section shows them, and the homepage's
// FAQPage structured data repeats the same ones, so the two can't drift.
export const faqs = [
  [
    {
      question: 'What is Enconvo?',
      answer:
        'Enconvo is an AI assistant and agent for your Mac, with Windows and Linux in open beta. It works beside your apps, understands screen and selected-text context, and helps with writing, research, app automation, dictation, and document search.',
    },
    {
      question: 'Is Enconvo free to use?',
      answer:
        'Yes. The free tier includes every core feature, with unlimited AI when you bring your own API key or run local models. Paid tiers remove creation caps (knowledge bases, workflows) and add Cloud points.',
    },
    {
      question: 'Do I need my own API key?',
      answer:
        'No. Cloud plans include a monthly point allowance with zero key setup. If you prefer your own keys or local models, that usage is free and unlimited on every tier — including the free one.',
    },
    {
      question: 'Can I use my existing ChatGPT, Claude, or Grok subscription?',
      answer:
        'Yes. Sign in with those accounts and Enconvo can use the subscriptions you already pay for, right inside the app.',
    },
  ],
  [
    {
      question: 'Which computers does Enconvo support?',
      answer:
        'Mac: macOS 14 or later, on Apple Silicon or Intel. Windows, in open beta: Windows 10 (2004) or later, or Windows 11, 64-bit. Linux, in open beta: Ubuntu 22.04, Debian 12, RHEL 9 or newer, 64-bit. The button at the top of this page downloads the right one for you.',
    },
    {
      question: 'Does Enconvo use my data for training?',
      answer:
        'No, we do not use any user data for training. All data is encrypted during transmission. Your chats and files stay on your device unless you use a feature that syncs them, and Enconvo Cloud does not store your prompts or responses in its databases. The Privacy Policy has the details.',
    },
    {
      question: 'Is Enconvo an Electron app?',
      answer:
        'No. On the Mac, Enconvo is a native macOS app. On Windows and Linux, a native shell (WinUI 3 on Windows, GTK on Linux) runs the same engine, with no Electron.',
    },
    {
      question: 'Can Enconvo work fully offline?',
      answer:
        'Yes. Run local models through Ollama or LM Studio, or MLX on the Mac, along with on-device speech recognition, and your data never leaves your computer.',
    },
  ],
  [
    {
      question: 'How do local models and Cloud differ?',
      answer:
        'Local models run on your computer through Ollama or LM Studio, or MLX on the Mac. Cloud models use online providers. Enconvo Cloud includes points for supported services; you can also bring your own API keys, with any provider charges billed separately.',
    },
    {
      question: 'What is your refund policy?',
      answer:
        'Standard, Premium and Teams licenses come with a 30-day money-back guarantee. Request a refund in Enconvo under Settings → Account, or email support@enconvo.com. Enconvo Cloud subscriptions can be canceled at any time.',
    },
    {
      question: 'Is Enconvo open source?',
      answer:
        'While Enconvo itself is not open source, all Enconvo extensions are open source and can be found on https://github.com/enconvo',
    },
    {
      question: 'Student Discount?',
      answer:
        'We offer a 30% discount for students. Please contact us by sending an email to support@enconvo.com to get your discount code.',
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
