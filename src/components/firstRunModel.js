// Pure rules of the first-run message (AC-22, AC-23).
import { t } from '../i18n'

// Not translated: it is what the user pastes into a terminal.
export const SETUP_COMMAND = 'npx github:KbWen/agent-virtual-office setup'

// AVO-243: the lines say why the office is empty. Only the plain first run offers the command.
export function firstRunContent(health) {
  if (health?.skipped?.otherProject > 0) {
    // The count is of recent status files, which may be from a session that has since ended,
    // so the line speaks of signals, not of activity.
    const title = t('hint.otherFolder', 'Agent signals are coming from another folder')
    if (!health.watching) return { title, detail: t('hint.otherFolderUnnamed', 'This office watches a different folder'), command: null }
    const detail = t('hint.otherFolderWatching', 'This office watches: {0}').replace('{0}', () => health.watching)
    return { title, detail, command: null }
  }
  if (health?.skipped?.futureClock > 0) {
    return {
      title: t('hint.clockAhead', "A session's clock is ahead of this computer"),
      detail: t('hint.clockAheadDetail', 'Its status is hidden until the clocks agree'),
      command: null,
    }
  }
  return { title: t('hint.noConnection'), detail: t('hint.runLabel', 'Run this in your project folder:'), command: SETUP_COMMAND }
}

// Plain http on the LAN has no clipboard at all, and a browser may refuse: select the text instead.
export async function copyCommand(text, { clipboard, select }) {
  try {
    if (!clipboard?.writeText) throw new Error('no clipboard')
    await clipboard.writeText(text)
    return 'copied'
  } catch {
    // Silent in the log: the caller shows the failure to the user.
    select()
    return 'selected'
  }
}

// The Help that opened by itself gives way to real activity, unless someone is using it.
export function shouldFoldHelp({ hasStatus, open, auto, focusInside }) {
  return !!(hasStatus && open && auto && !focusInside)
}
