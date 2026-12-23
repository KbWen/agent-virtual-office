// Identity colors MIRROR src/config/characters.json (the `agentcortex` pack) -- this page is
// plain static HTML with no bundler, so it cannot import the JSON. Only `designer` used to
// match; every other role showed a different colour here than the office itself did, so the
// same agent read as two people across the two views. tests/bridgeUiRoleColors.test.js pins
// the mirror to the canonical file.
const AGENTS = [
  { id: 'pm', name: 'PM', color: '#378ADD' },
  { id: 'arch', name: 'Architect', color: '#7F77DD' },
  { id: 'dev', name: 'Developer', color: '#1D9E75' },
  { id: 'qa', name: 'QA', color: '#BA7517' },
  { id: 'ops', name: 'DevOps', color: '#D85A30' },
  { id: 'res', name: 'Researcher', color: '#5DCAA5' },
  { id: 'gate', name: 'Gatekeeper', color: '#E24B4A' },
  { id: 'designer', name: 'Designer', color: '#E8688A' },
]

const state = {}
AGENTS.forEach(a => { state[a.id] = null })

// Free text that came with the URL: a task per role, plus one label and source for all.
let tasks = {}
let urlLabel = null
let urlSource = null

function forgetUrlText() {
  tasks = {}
  urlLabel = null
  urlSource = null
}

function clearActiveButtons() {
  document.querySelectorAll('.agent-btns button').forEach(b => {
    b.className = b.className.replace(/active-[\w-]+/g, '').trim()
  })
}

function createAgentCard(agent) {
  const card = document.createElement('div')
  card.className = 'agent-card'

  const name = document.createElement('div')
  name.className = 'agent-name'
  name.style.color = agent.color
  name.textContent = agent.name
  card.appendChild(name)

  const buttons = document.createElement('div')
  buttons.className = 'agent-btns'
  const labels = {
    working: 'work',
    blocked: 'block',
    done: 'done',
    planning: 'plan',
    'awaiting-approval': 'wait',
  }
  for (const status of ['working', 'blocked', 'done', 'planning', 'awaiting-approval']) {
    const btn = document.createElement('button')
    btn.dataset.agent = agent.id
    btn.dataset.status = status
    btn.type = 'button'
    btn.textContent = labels[status] || status
    btn.addEventListener('click', () => toggle(agent.id, status, btn))
    buttons.appendChild(btn)
  }
  card.appendChild(buttons)

  return card
}

function toggle(agentId, status, btn) {
  delete tasks[agentId]
  if (state[agentId] === status) {
    state[agentId] = null
    btn.className = btn.className.replace(/active-[\w-]+/g, '').trim()
  } else {
    state[agentId] = status
    btn.parentElement.querySelectorAll('button').forEach(b => {
      b.className = b.className.replace(/active-[\w-]+/g, '').trim()
    })
    btn.classList.add('active-' + status)
  }
  sendCurrent()
}

function sendCurrent() {
  const agents = []
  for (const [id, status] of Object.entries(state)) {
    if (status) agents.push({ role: id, task: tasks[id] || null, status, label: urlLabel })
  }
  const workflow = document.getElementById('workflowInput').value || null
  const msg = { type: 'office-status', agents, workflow, activeCount: agents.length, source: urlSource }
  window.officeBridge.send(msg)
  logMessage(msg)
}

function clearAll() {
  for (const id of Object.keys(state)) state[id] = null
  forgetUrlText()
  clearActiveButtons()
  document.getElementById('workflowInput').value = ''
  window.officeBridge.stop()
}

function preset(name) {
  for (const id of Object.keys(state)) state[id] = null
  forgetUrlText()
  clearActiveButtons()

  const presets = {
    'solo-dev': { dev: 'working', workflow: 'Solo Development' },
    'full-sprint': { pm: 'working', arch: 'working', dev: 'working', qa: 'working', ops: 'working', workflow: 'Full Sprint' },
    'code-review': { dev: 'done', qa: 'working', gate: 'working', workflow: 'Code Review' },
    'deploy': { dev: 'done', qa: 'done', ops: 'working', gate: 'working', workflow: 'Deployment' },
    'blocked': { dev: 'blocked', pm: 'working', workflow: 'Bug Investigation' },
    'research': { res: 'working', arch: 'working', workflow: 'Research Phase' },
    'done': { pm: 'done', arch: 'done', dev: 'done', qa: 'done', ops: 'done', res: 'done', gate: 'done', workflow: 'Sprint Complete!' },
  }

  const p = presets[name]
  if (!p) return

  document.getElementById('workflowInput').value = p.workflow || ''
  for (const [id, status] of Object.entries(p)) {
    if (id === 'workflow') continue
    state[id] = status
    const btn = document.querySelector(`button[data-agent="${id}"][data-status="${status}"]`)
    if (btn) btn.classList.add('active-' + status)
  }
  sendCurrent()
}

function logMessage(msg) {
  const log = document.getElementById('log')
  const time = new Date().toLocaleTimeString()
  const agents = (msg.agents || []).map(a => `${a.role}=${a.status}`).join(', ')
  const entry = document.createElement('div')
  entry.className = 'entry'

  const timeNode = document.createElement('span')
  timeNode.className = 'time'
  timeNode.textContent = time
  entry.appendChild(timeNode)
  entry.appendChild(document.createTextNode(` ${agents}`))
  if (msg.workflow) entry.appendChild(document.createTextNode(` | ${msg.workflow}`))

  log.prepend(entry)
  while (log.children.length > 50) log.removeChild(log.lastChild)
}

// A query only fills the form. Sending on load would let any page that opens or frames this URL
// change what an open office shows.
function applyUrlParams() {
  if (!window.location.search) return

  const params = new URLSearchParams(window.location.search)
  for (const [k, v] of params.entries()) {
    if (AGENTS.find(a => a.id === k) && v) {
      const isStatus = ['working', 'blocked', 'done', 'planning', 'awaiting-approval'].includes(v)
      // 'idle' is a status without a button; any other text is a task being worked on.
      state[k] = isStatus || v === 'idle' ? v : 'working'
      if (state[k] !== v) tasks[k] = v
      const btn = document.querySelector(`button[data-agent="${k}"][data-status="${state[k]}"]`)
      if (btn) btn.classList.add('active-' + state[k])
    }
    if (k === 'workflow') document.getElementById('workflowInput').value = v
    if (k === 'label') urlLabel = v
    if (k === 'source') urlSource = v
  }
  document.getElementById('statusText').textContent = 'Form filled from the URL. Press Send to broadcast it.'
}

// The controls must not be clickable through a frame put there by another site (the production
// server already forbids framing; the dev server does not).
function framedByAnotherOrigin() {
  try {
    for (let w = window; w.parent !== w; w = w.parent) {
      if (w.parent.location.origin !== window.location.origin) return true
    }
    return false
  } catch (_) {
    return true // reading a cross-origin parent throws, which is the answer
  }
}

document.getElementById('agentsGrid').append(...AGENTS.map(createAgentCard))
document.getElementById('sendBtn').addEventListener('click', sendCurrent)
document.getElementById('clearBtn').addEventListener('click', clearAll)
document.querySelectorAll('[data-preset]').forEach(btn => {
  btn.addEventListener('click', () => preset(btn.dataset.preset))
})
applyUrlParams()

if (framedByAnotherOrigin()) {
  document.querySelectorAll('button').forEach(b => { b.disabled = true })
  document.getElementById('statusText').textContent = 'Disabled: this page is inside a frame from another site. Open it in its own tab.'
}
