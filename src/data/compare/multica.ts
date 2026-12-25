import type { Comparison } from './types'

const docs = 'https://docs.enconvo.ai'
const multica = 'https://www.multica.ai/docs'

export const multicaComparison: Comparison = {
  route: '/compare/multica',
  name: 'Enconvo vs Multica',
  title: 'Enconvo vs Multica: Which Fits Your Work? | Enconvo',
  description:
    'Enconvo and Multica compared: where agents run, which coding agents work, reviews, approvals, phone apps and prices, with a source for each claim.',
  other: 'Multica',
  checked: '2026-12-25',
  answer:
    'Multica is a shared board where a team gives issues to people and coding agents. Enconvo is an AI assistant for your Mac that also runs coding agents. Choose Multica if several people hand out work to agents. Choose Enconvo if the agents work for you, next to your own apps.',
  chooseOther: [
    'Your team plans and tracks its work in one place, and agents should take issues from there.',
    'Agents should run on servers, virtual machines or teammates’ computers.',
    'People need the board in a browser, with a role for each of them.',
    'You want to host it yourself or read its source code.',
  ],
  chooseEnconvo: [
    'You want AI in the apps you already use: dictate, rewrite selected text, ask about what is on the screen.',
    'You want to read each diff and merge it where the agent worked.',
    'Agents should also use your apps and your own browser.',
    'You want to be asked before an agent does something risky.',
  ],
  rows: [
    {
      topic: 'Made for',
      enconvo: {
        text: 'One person and their agents; a Project’s Todos can be shared',
        sources: ['projects'],
      },
      other: {
        text: 'A team of people and agents on one board, in a browser or a desktop app, with roles',
        sources: ['how', 'desktop', 'members'],
      },
    },
    {
      topic: 'Where agents run',
      enconvo: {
        text: 'On your Mac, another of your computers, or a server over SSH',
        sources: ['computers', 'ssh'],
      },
      other: {
        text: 'On any connected computer, server or virtual machine, including a teammate’s',
        sources: ['worktrees'],
      },
    },
    {
      topic: 'Coding agents',
      enconvo: {
        text: '10, including Claude Code, Codex, Cursor and OpenCode',
        sources: ['codingAgents'],
      },
      other: {
        text: '31, including Claude Code, Codex, Cursor and OpenCode',
        sources: ['providers'],
      },
    },
    {
      topic: 'Agents as a team',
      enconvo: {
        text: 'A Lead splits a request among members, each with its own model',
        sources: ['teamwork'],
      },
      other: {
        text: 'A squad’s leader picks the member who takes an issue',
        sources: ['squads'],
      },
    },
    {
      topic: 'Views of the work',
      enconvo: { text: 'List, columns, running now', sources: ['todos'] },
      other: {
        text: 'List, board, table, Gantt chart, swimlanes',
        sources: ['trackers'],
      },
    },
    {
      topic: 'Reviewing changes',
      enconvo: {
        text: 'Diffs in the app, then merge or open a pull request',
        sources: ['codingAgents', 'worktrees'],
      },
      other: {
        text: 'On the pull request; the run log stays on the issue',
        sources: ['worktrees'],
      },
    },
    {
      topic: 'Approvals',
      enconvo: {
        text: 'Asks before risky actions by default; runs with nobody there ask less',
        sources: ['security'],
      },
      other: {
        text: 'Answered automatically, because agents run unattended',
        sources: ['security'],
      },
    },
    {
      topic: 'Isolation',
      enconvo: {
        text: 'A worktree for each task if you want one; no container',
        sources: ['worktrees', 'security'],
      },
      other: {
        text: 'A folder for each run, usually a worktree; a container is yours to set up',
        sources: ['worktrees', 'security'],
      },
    },
    {
      topic: 'Voice and writing',
      enconvo: {
        text: 'Dictation and text tools in any app, meeting recording, live captions',
        sources: ['dictation', 'writing', 'meetings', 'captions'],
      },
      other: {
        text: 'Voice input in its desktop app’s own editors',
        sources: ['desktop'],
      },
    },
    {
      topic: 'Phone',
      enconvo: {
        text: 'Android app on Google Play; iPhone app in TestFlight beta',
        sources: ['phone'],
      },
      other: {
        text: 'iPhone app you build with Xcode; no Android app',
        sources: ['mobile'],
      },
    },
    {
      topic: 'Model costs',
      enconvo: {
        text: 'Your own keys, a plan you already have, local models or Enconvo Cloud',
        sources: ['credentials', 'localModels', 'pricing'],
      },
      other: {
        text: 'Billed by each coding tool, through its own plan or key',
        sources: ['agents'],
      },
    },
    {
      topic: 'Price',
      enconvo: {
        text: 'Free with your own keys; a lifetime license or a Cloud plan adds more',
        sources: ['pricing'],
      },
      other: {
        text: 'Free for up to 2 members; Pro lists at $12 a member each month, billed yearly, before offers',
        sources: ['pricing'],
      },
    },
    {
      topic: 'Source code',
      enconvo: {
        text: 'The app is closed source; many of its extensions have their code on GitHub',
        sources: ['github'],
      },
      other: {
        text: 'Source available; free to host yourself inside your organization',
        sources: ['licensing'],
      },
    },
  ],
  note: {
    heading: 'Before you give an agent access',
    text: 'Neither product puts an agent in a container for you. Unless you set up more, an agent can reach what your user account can reach. Both say so in their security pages.',
    sources: ['security'],
  },
  sources: {
    enconvo: {
      projects: `${docs}/ai/projects`,
      computers: `${docs}/integrations/other-computers`,
      ssh: `${docs}/integrations/computers-and-ssh-hosts`,
      codingAgents: `${docs}/ai/coding-agents`,
      teamwork: `${docs}/ai/teamwork`,
      todos: `${docs}/ai/todos`,
      worktrees: `${docs}/ai/worktrees`,
      security: `${docs}/configuration/security-model`,
      dictation: `${docs}/features/dictation`,
      writing: `${docs}/features/writing-tools`,
      meetings: `${docs}/features/meeting-recording`,
      captions: `${docs}/features/live-captioning`,
      phone: `${docs}/integrations/iphone-app`,
      credentials: `${docs}/configuration/credentials`,
      localModels: `${docs}/ai/local-llm`,
      pricing: '/#pricing',
      github: 'https://github.com/enconvo',
    },
    other: {
      how: `${multica}/how-multica-works`,
      worktrees: `${multica}/compare/worktree-managers`,
      providers: `${multica}/providers`,
      squads: `${multica}/squads`,
      trackers: `${multica}/compare/linear-jira`,
      security: `${multica}/security-model`,
      desktop: `${multica}/desktop-app`,
      mobile: `${multica}/mobile-app`,
      agents: `${multica}/compare/openhands-devin-factory`,
      pricing: 'https://multica.ai/pricing',
      licensing: 'https://multica.ai/licensing',
      members: `${multica}/members-roles`,
    },
  },
}
