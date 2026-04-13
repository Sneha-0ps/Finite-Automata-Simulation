// ============================================
//  AUTOMATA LAB — Full Engine
//  DFA / NFA / NFA-ε Simulator + Canvas
// ============================================

// ── State ──────────────────────────────────
const canvas = document.getElementById('automata-canvas');
const ctx = canvas.getContext('2d');

let mode = 'dfa';          // 'dfa' | 'nfa' | 'nfa-e'
let currentTool = 'state'; // 'state' | 'transition' | 'select' | 'delete'
let scale = 1;
let panX = 0, panY = 0;

let states = [];           // { id, name, x, y, isStart, isAccept }
let transitions = [];      // { id, from, to, symbols[] }
let selectedStateId = null;
let selectedTransId = null;

let transitionStart = null; // state id during transition drawing
let mousePos = { x: 0, y: 0 };
let dragging = null;        // { stateId, ox, oy }
let isPanning = false;
let panStart = { x: 0, y: 0 };

let idCounter = 0;
const newId = () => `id_${++idCounter}`;

// Simulation
let simSteps = [];
let simIndex = -1;
let simTimer = null;
let simActive = false;

// ── Canvas Resize ───────────────────────────
function resizeCanvas() {
  const area = canvas.parentElement;
  canvas.width = area.clientWidth;
  canvas.height = area.clientHeight - canvas.previousElementSibling.offsetHeight;
  render();
}
window.addEventListener('resize', resizeCanvas);

// ── Coordinate Helpers ──────────────────────
function canvasToWorld(cx, cy) {
  return { x: (cx - panX) / scale, y: (cy - panY) / scale };
}
function worldToCanvas(wx, wy) {
  return { x: wx * scale + panX, y: wy * scale + panY };
}

// ── Mode Switch ─────────────────────────────
function setMode(m) {
  mode = m;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  resetSimulation();
  updateTable();
}

// ── Tool Switch ─────────────────────────────
function setTool(t) {
  currentTool = t;
  document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tool-${t}`).classList.add('active');
  transitionStart = null;
  canvas.style.cursor = t === 'state' ? 'crosshair' : t === 'select' ? 'default' : 'pointer';

  const hints = {
    state: 'Click empty space to add a state',
    transition: 'Click source state, then destination state to draw a transition',
    select: 'Click and drag states to move them',
    delete: 'Click a state or transition to delete it'
  };
  document.getElementById('canvas-hint').textContent = hints[t];
  render();
}

// ── State CRUD ──────────────────────────────
function addState(wx, wy) {
  const name = `q${states.length}`;
  const st = { id: newId(), name, x: wx, y: wy, isStart: states.length === 0, isAccept: false };
  states.push(st);
  updateAlphabet();
  updateTable();
  render();
  return st;
}

function deleteState(id) {
  states = states.filter(s => s.id !== id);
  transitions = transitions.filter(t => t.from !== id && t.to !== id);
  if (selectedStateId === id) { selectedStateId = null; hideStateEditor(); }
  updateAlphabet();
  updateTable();
  render();
}

function deleteTransition(id) {
  transitions = transitions.filter(t => t.id !== id);
  if (selectedTransId === id) { selectedTransId = null; hideTransEditor(); }
  updateAlphabet();
  updateTable();
  render();
}

// ── Transition CRUD ─────────────────────────
let pendingTrans = null;

function beginTransition(fromId) {
  transitionStart = fromId;
}

function endTransition(toId) {
  pendingTrans = { from: transitionStart, to: toId };
  const fromName = getState(transitionStart)?.name;
  const toName = getState(toId)?.name;
  document.getElementById('modal-desc').textContent = `From: ${fromName}  →  To: ${toName}`;
  document.getElementById('modal-symbol').value = '';
  const overlay = document.getElementById('modal-overlay');
  overlay.classList.add('open');
  setTimeout(() => document.getElementById('modal-symbol').focus(), 50);
  transitionStart = null;
}

function confirmTransition() {
  const raw = document.getElementById('modal-symbol').value.trim();
  const symbols = parseSymbols(raw);
  if (!symbols.length) { alert('Enter at least one symbol'); return; }

  // Check if transition between same pair already exists
  const existing = transitions.find(t => t.from === pendingTrans.from && t.to === pendingTrans.to);
  if (existing) {
    // merge symbols
    symbols.forEach(s => { if (!existing.symbols.includes(s)) existing.symbols.push(s); });
  } else {
    transitions.push({ id: newId(), from: pendingTrans.from, to: pendingTrans.to, symbols });
  }

  pendingTrans = null;
  closeModal();
  updateAlphabet();
  updateTable();
  render();
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  pendingTrans = null;
}

function parseSymbols(raw) {
  if (!raw) return [];
  return raw.split(',').map(s => s.trim()).filter(s => s.length > 0);
}

// ── Helpers ─────────────────────────────────
const getState = id => states.find(s => s.id === id);
const getTrans = id => transitions.find(t => t.id === id);
const EPSILON = 'ε';
const STATE_R = 28;

// ── Canvas Events ────────────────────────────
canvas.addEventListener('mousedown', onMouseDown);
canvas.addEventListener('mousemove', onMouseMove);
canvas.addEventListener('mouseup', onMouseUp);
canvas.addEventListener('dblclick', onDblClick);
canvas.addEventListener('wheel', onWheel, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

function getHitState(wx, wy) {
  return states.slice().reverse().find(s => dist(s.x, s.y, wx, wy) <= STATE_R);
}
function getHitTransition(wx, wy) {
  for (let t of transitions) {
    const mid = getTransMidpoint(t);
    if (dist(mid.x, mid.y, wx, wy) < 18) return t;
  }
  return null;
}
function dist(x1, y1, x2, y2) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

function onMouseDown(e) {
  const rect = canvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const { x: wx, y: wy } = canvasToWorld(cx, cy);

  if (e.button === 1 || (e.button === 0 && e.altKey)) {
    isPanning = true;
    panStart = { x: e.clientX - panX, y: e.clientY - panY };
    canvas.style.cursor = 'grabbing';
    return;
  }

  const hitState = getHitState(wx, wy);
  const hitTrans = !hitState ? getHitTransition(wx, wy) : null;

  if (currentTool === 'state') {
    if (!hitState) {
      addState(wx, wy);
    } else {
      selectState(hitState.id);
    }
  } else if (currentTool === 'transition') {
    if (hitState) {
      if (!transitionStart) {
        beginTransition(hitState.id);
        render();
      } else {
        endTransition(hitState.id);
      }
    } else {
      transitionStart = null;
      render();
    }
  } else if (currentTool === 'select') {
    if (hitState) {
      dragging = { stateId: hitState.id, ox: wx - hitState.x, oy: wy - hitState.y };
      selectState(hitState.id);
    } else if (hitTrans) {
      selectTrans(hitTrans.id);
    } else {
      isPanning = true;
      panStart = { x: e.clientX - panX, y: e.clientY - panY };
      canvas.style.cursor = 'grabbing';
      deselect();
    }
  } else if (currentTool === 'delete') {
    if (hitState) deleteState(hitState.id);
    else if (hitTrans) deleteTransition(hitTrans.id);
  }
}

function onMouseMove(e) {
  const rect = canvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  mousePos = canvasToWorld(cx, cy);

  if (isPanning) {
    panX = e.clientX - panStart.x;
    panY = e.clientY - panStart.y;
    render();
    return;
  }
  if (dragging) {
    const st = getState(dragging.stateId);
    if (st) {
      st.x = mousePos.x - dragging.ox;
      st.y = mousePos.y - dragging.oy;
      render();
    }
  }
  if (currentTool === 'transition' && transitionStart) {
    render();
  }
}

function onMouseUp(e) {
  if (isPanning) {
    isPanning = false;
    canvas.style.cursor = currentTool === 'select' ? 'default' : 'crosshair';
  }
  dragging = null;
}

function onDblClick(e) {
  const rect = canvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const { x: wx, y: wy } = canvasToWorld(cx, cy);
  const hitState = getHitState(wx, wy);
  if (hitState) {
    selectState(hitState.id);
    showStateEditor(hitState.id);
  }
}

function onWheel(e) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  zoom(delta, e.clientX, e.clientY);
}

// ── Zoom / Pan ───────────────────────────────
function zoom(delta, cx, cy) {
  const rect = canvas.getBoundingClientRect();
  const ox = (cx ?? rect.width / 2) - rect.left;
  const oy = (cy ?? rect.height / 2) - rect.top;
  const oldScale = scale;
  scale = Math.max(0.3, Math.min(3, scale + delta));
  panX = ox - (ox - panX) * (scale / oldScale);
  panY = oy - (oy - panY) * (scale / oldScale);
  document.getElementById('zoom-label').textContent = Math.round(scale * 100) + '%';
  render();
}

function resetView() {
  scale = 1; panX = 0; panY = 0;
  document.getElementById('zoom-label').textContent = '100%';
  render();
}

// ── Selection ────────────────────────────────
function deselect() {
  selectedStateId = null;
  selectedTransId = null;
  hideStateEditor();
  hideTransEditor();
  render();
}

function selectState(id) {
  selectedStateId = id;
  selectedTransId = null;
  hideTransEditor();
  showStateEditor(id);
  render();
}

function selectTrans(id) {
  selectedTransId = id;
  selectedStateId = null;
  hideStateEditor();
  showTransEditor(id);
  render();
}

// ── State Editor UI ──────────────────────────
function showStateEditor(id) {
  const st = getState(id);
  if (!st) return;
  document.getElementById('state-props').style.display = 'none';
  const ed = document.getElementById('state-editor');
  ed.style.display = 'block';
  document.getElementById('state-name-input').value = st.name;
  document.getElementById('is-start').checked = st.isStart;
  document.getElementById('is-accept').checked = st.isAccept;
}

function hideStateEditor() {
  document.getElementById('state-props').style.display = 'block';
  document.getElementById('state-editor').style.display = 'none';
}

function applyStateProps() {
  if (!selectedStateId) return;
  const st = getState(selectedStateId);
  const newName = document.getElementById('state-name-input').value.trim();
  const newStart = document.getElementById('is-start').checked;
  const newAccept = document.getElementById('is-accept').checked;
  if (newName) st.name = newName;
  if (newStart) {
    states.forEach(s => s.isStart = false);
    st.isStart = true;
    document.getElementById('is-start').checked = true;
  } else {
    st.isStart = false;
  }
  st.isAccept = newAccept;
  updateAlphabet();
  updateTable();
  render();
}

function updateStateProps() { /* live update if needed */ }

// ── Trans Editor UI ──────────────────────────
function showTransEditor(id) {
  const t = getTrans(id);
  if (!t) return;
  document.getElementById('trans-props').style.display = 'none';
  const ed = document.getElementById('trans-editor');
  ed.style.display = 'block';
  document.getElementById('trans-symbol-input').value = t.symbols.join(',');
}

function hideTransEditor() {
  document.getElementById('trans-props').style.display = 'block';
  document.getElementById('trans-editor').style.display = 'none';
}

function applyTransProps() {
  if (!selectedTransId) return;
  const t = getTrans(selectedTransId);
  const raw = document.getElementById('trans-symbol-input').value.trim();
  const symbols = parseSymbols(raw);
  if (!symbols.length) { alert('Enter at least one symbol'); return; }
  t.symbols = symbols;
  updateAlphabet();
  updateTable();
  render();
}

// ── Alphabet ─────────────────────────────────
function updateAlphabet() {
  const syms = new Set();
  transitions.forEach(t => t.symbols.forEach(s => { if (s !== EPSILON) syms.add(s); }));
  const sorted = [...syms].sort();
  document.getElementById('alphabet-display').textContent = sorted.length ? sorted.join(', ') : '—';
}

// ── Transition Table ─────────────────────────
function updateTable() {
  const wrap = document.getElementById('table-wrap');
  if (states.length === 0) {
    wrap.innerHTML = '<p class="hint-text">Build automaton to see table</p>';
    return;
  }
  const syms = new Set();
  transitions.forEach(t => t.symbols.forEach(s => syms.add(s)));
  const symArr = [...syms].sort((a, b) => a === EPSILON ? -1 : b === EPSILON ? 1 : a.localeCompare(b));

  let html = '<table class="trans-table"><thead><tr><th>State</th>';
  symArr.forEach(s => html += `<th>${s}</th>`);
  html += '</tr></thead><tbody>';

  states.forEach(st => {
    let prefix = '';
    if (st.isStart) prefix += '→';
    if (st.isAccept) prefix += '*';
    html += `<tr><td class="state-cell">${prefix}${st.name}</td>`;
    symArr.forEach(sym => {
      const targets = transitions
        .filter(t => t.from === st.id && t.symbols.includes(sym))
        .map(t => getState(t.to)?.name || '?');
      html += `<td class="target-cell">${targets.length ? targets.join(',') : '—'}</td>`;
    });
    html += '</tr>';
  });

  html += '</tbody></table>';
  wrap.innerHTML = html;
}

// ════════════════════════════════════════════
//  RENDERING
// ════════════════════════════════════════════

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(panX, panY);
  ctx.scale(scale, scale);

  drawTransitions();
  drawStates();

  // Draw in-progress transition line
  if (currentTool === 'transition' && transitionStart) {
    const src = getState(transitionStart);
    if (src) {
      ctx.beginPath();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#00e5ff88';
      ctx.lineWidth = 2 / scale;
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(mousePos.x, mousePos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

// ── Draw all transitions ─────────────────────
function drawTransitions() {
  // Group by (from,to) pair sorted so we don't double-draw
  const drawn = new Set();
  transitions.forEach(t => {
    const key = [t.from, t.to].sort().join('_');
    const reverse = transitions.find(r => r.from === t.to && r.to === t.from);
    drawTransition(t, !!reverse, drawn.has(key));
    drawn.add(key);
  });
}

function drawTransition(t, hasBidirectional, alreadyDrawn) {
  const src = getState(t.from);
  const dst = getState(t.to);
  if (!src || !dst) return;

  const isSelected = t.id === selectedTransId;
  const isActive = simActive && simSteps[simIndex]?.transId === t.id;

  const color = isActive ? '#ff6b35' : isSelected ? '#00e5ff' : '#4a5068';
  const lineW = (isActive || isSelected ? 2.5 : 1.8) / scale;

  ctx.save();

  if (t.from === t.to) {
    // Self-loop
    drawSelfLoop(src, t, color, lineW, isSelected, isActive);
  } else {
    drawArrow(src, dst, t, color, lineW, hasBidirectional, isSelected, isActive);
  }

  ctx.restore();
}

function drawSelfLoop(st, t, color, lineW, isSelected, isActive) {
  const lx = st.x;
  const ly = st.y - STATE_R - 10;
  const loopR = 20;

  // Draw the loop as a full circle sitting on top of the state
  ctx.beginPath();
  ctx.arc(lx, ly - loopR, loopR, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  ctx.stroke();

  // Arrowhead — pointing right at the top-right of the loop where it meets the state
  // Arrowhead — pointing down into the state
  const arrowX = lx + 4;
  const arrowY = ly;
  drawArrowHead(arrowX, arrowY, Math.PI / 2, color, lineW);

  // Label above the loop
  const label = t.symbols.join(',');

  // Background pill behind label
  ctx.font = `bold ${Math.max(11, 13 / scale)}px 'Space Mono', monospace`;
  const tw = ctx.measureText(label).width;
  const pad = 5;
  ctx.fillStyle = '#0d0f14cc';
  ctx.beginPath();
  ctx.roundRect(lx - tw / 2 - pad, ly - loopR * 2 - 20, tw + pad * 2, 18, 4);
  ctx.fill();

  // Label text
  ctx.fillStyle = isActive ? '#ff6b35' : isSelected ? '#00e5ff' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly - loopR * 2 - 11);
}

function drawArrow(src, dst, t, color, lineW, curved, isSelected, isActive) {
  const dx = dst.x - src.x;
  const dy = dst.y - src.y;
  const angle = Math.atan2(dy, dx);
  const d = Math.sqrt(dx * dx + dy * dy);

  // Start/end points on circle edge
  const sx = src.x + Math.cos(angle) * (STATE_R + 2);
  const sy = src.y + Math.sin(angle) * (STATE_R + 2);
  const ex = dst.x - Math.cos(angle) * (STATE_R + 8);
  const ey = dst.y - Math.sin(angle) * (STATE_R + 8);

  const midX = (sx + ex) / 2;
  const midY = (sy + ey) / 2;
  const perpX = -dy / d * (curved ? 40 : 0);
  const perpY = dx / d * (curved ? 40 : 0);
  const cpX = midX + perpX;
  const cpY = midY + perpY;

  ctx.beginPath();
  if (curved) {
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cpX, cpY, ex, ey);
  } else {
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  ctx.stroke();

  // Arrowhead at end
  const arrowAngle = curved
    ? Math.atan2(ey - cpY, ex - cpX)
    : angle;
  drawArrowHead(ex, ey, arrowAngle, color, lineW);

  // Label at curve midpoint or line midpoint
  const lx = curved ? cpX : midX;
  const ly = curved ? cpY : midY;

  const label = t.symbols.join(',');
  ctx.font = `${Math.max(9, 12 / scale)}px 'Space Mono', monospace`;

  // Background pill
  const tw = ctx.measureText(label).width;
  const pad = 5;
  ctx.fillStyle = '#0d0f14cc';
  ctx.beginPath();
  ctx.roundRect(lx - tw / 2 - pad, ly - 9, tw + pad * 2, 18, 4);
  ctx.fill();

  ctx.fillStyle = isActive ? '#ff6b35' : isSelected ? '#00e5ff' : '#e8eaf0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly);
}

function drawArrowHead(x, y, angle, color, lineW) {
  const size = 10 / scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size / 2);
  ctx.lineTo(-size, size / 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function getTransMidpoint(t) {
  const src = getState(t.from);
  const dst = getState(t.to);
  if (!src || !dst) return { x: 0, y: 0 };
  if (t.from === t.to) return { x: src.x, y: src.y - STATE_R * 2 - 10 };
  const hasBidi = transitions.some(r => r.from === t.to && r.to === t.from);
  const dx = dst.x - src.x;
  const dy = dst.y - src.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const mx = (src.x + dst.x) / 2;
  const my = (src.y + dst.y) / 2;
  if (hasBidi) {
    const perpX = -dy / d * 40;
    const perpY = dx / d * 40;
    return { x: mx + perpX, y: my + perpY };
  }
  return { x: mx, y: my };
}

// ── Draw all states ──────────────────────────
function drawStates() {
  states.forEach(drawState);
}

function drawState(st) {
  const isSelected = st.id === selectedStateId;
  const isActive = simActive && (simSteps[simIndex]?.currentStates || []).includes(st.id);
  const isStart = st.isStart;
  const isAccept = st.isAccept;

  // Glow for active
  if (isActive) {
    ctx.save();
    ctx.shadowBlur = 30 / scale;
    ctx.shadowColor = '#ff6b35';
  }

  // Outer ring for accept states
  if (isAccept) {
    ctx.beginPath();
    ctx.arc(st.x, st.y, STATE_R + 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#39ff14';
    ctx.lineWidth = 2 / scale;
    ctx.stroke();
  }

  // Main circle
  ctx.beginPath();
  ctx.arc(st.x, st.y, STATE_R, 0, Math.PI * 2);
  ctx.fillStyle = isActive ? '#ff6b3520' : isSelected ? '#00e5ff15' : '#1a1e28';
  ctx.fill();
  ctx.strokeStyle = isActive ? '#ff6b35' : isSelected ? '#00e5ff' : isStart ? '#00e5ff88' : '#353c52';
  ctx.lineWidth = (isActive || isSelected ? 2.5 : 1.5) / scale;
  ctx.stroke();

  if (isActive) ctx.restore();

  // Start arrow
  if (isStart) {
    const arrowLen = 30;
    const sx = st.x - STATE_R - arrowLen;
    const sy = st.y;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(st.x - STATE_R - 2, sy);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2 / scale;
    ctx.stroke();
    drawArrowHead(st.x - STATE_R - 2, sy, 0, '#00e5ff', 2);
  }

  // Label
  ctx.font = `bold ${Math.max(10, 14 / scale)}px 'Space Mono', monospace`;
  ctx.fillStyle = isActive ? '#ff6b35' : isSelected ? '#00e5ff' : '#e8eaf0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(st.name, st.x, st.y);
}

// ════════════════════════════════════════════
//  SIMULATION ENGINE
// ════════════════════════════════════════════

function getStartState() {
  return states.find(s => s.isStart);
}

function epsilonClosure(stateIds) {
  const closure = new Set(stateIds);
  const queue = [...stateIds];
  while (queue.length) {
    const cur = queue.shift();
    transitions
      .filter(t => t.from === cur && t.symbols.includes(EPSILON))
      .forEach(t => {
        if (!closure.has(t.to)) {
          closure.add(t.to);
          queue.push(t.to);
        }
      });
  }
  return [...closure];
}

function getNextStates(stateId, symbol) {
  return transitions
    .filter(t => t.from === stateId && t.symbols.includes(symbol))
    .map(t => ({ stateId: t.to, transId: t.id }));
}

function buildSimSteps(inputStr) {
  const steps = [];
  const startSt = getStartState();
  if (!startSt) return [];

  if (mode === 'dfa') {
    return buildDFASteps(inputStr, startSt);
  } else {
    return buildNFASteps(inputStr, startSt, mode === 'nfa-e');
  }
}

function buildDFASteps(inputStr, startSt) {
  const steps = [];
  let curId = startSt.id;

  // Initial
  steps.push({ currentStates: [curId], transId: null, symbol: null, stepNum: 0, description: `Start at ${startSt.name}` });

  for (let i = 0; i < inputStr.length; i++) {
    const sym = inputStr[i];
    const nexts = getNextStates(curId, sym);
    if (!nexts.length) {
      steps.push({ currentStates: [], transId: null, symbol: sym, stepNum: i + 1, description: `No transition on '${sym}' from ${getState(curId)?.name} — DEAD`, dead: true });
      break;
    }
    const next = nexts[0];
    steps.push({ currentStates: [next.stateId], transId: next.transId, symbol: sym, stepNum: i + 1, description: `Read '${sym}': ${getState(curId)?.name} → ${getState(next.stateId)?.name}` });
    curId = next.stateId;
  }

  const lastStep = steps[steps.length - 1];
  if (!lastStep.dead) {
    const finalSt = getState(lastStep.currentStates[0]);
    lastStep.isLast = true;
    lastStep.accepted = finalSt?.isAccept || false;
  }
  return steps;
}

function buildNFASteps(inputStr, startSt, withEpsilon) {
  const steps = [];
  let curIds = withEpsilon ? epsilonClosure([startSt.id]) : [startSt.id];

  const stateNames = ids => ids.map(id => getState(id)?.name || '?').join(',');
  steps.push({ currentStates: curIds, transId: null, symbol: null, stepNum: 0, description: withEpsilon ? `Start: ε-closure({${startSt.name}}) = {${stateNames(curIds)}}` : `Start at {${stateNames(curIds)}}` });

  for (let i = 0; i < inputStr.length; i++) {
    const sym = inputStr[i];
    const nextSet = new Set();
    const transIds = [];
    curIds.forEach(cid => {
      const nexts = getNextStates(cid, sym);
      nexts.forEach(n => { nextSet.add(n.stateId); transIds.push(n.transId); });
    });

    let nextIds = [...nextSet];
    if (withEpsilon && nextIds.length) {
      nextIds = epsilonClosure(nextIds);
    }

    if (!nextIds.length) {
      steps.push({ currentStates: [], transId: null, symbol: sym, stepNum: i + 1, description: `Read '${sym}': no transitions — DEAD`, dead: true });
      break;
    }

    const desc = withEpsilon
      ? `Read '${sym}': {${stateNames(curIds)}} → ε-closure = {${stateNames(nextIds)}}`
      : `Read '${sym}': {${stateNames(curIds)}} → {${stateNames(nextIds)}}`;
    steps.push({ currentStates: nextIds, transId: transIds[0], symbol: sym, stepNum: i + 1, description: desc });
    curIds = nextIds;
  }

  const lastStep = steps[steps.length - 1];
  if (!lastStep.dead) {
    lastStep.isLast = true;
    lastStep.accepted = lastStep.currentStates.some(id => getState(id)?.isAccept);
  }
  return steps;
}

// ── Simulation Control ───────────────────────
function startSimulation() {
  resetSimulation();
  const input = document.getElementById('sim-input').value;
  simSteps = buildSimSteps(input);
  if (!simSteps.length) {
    alert('Add states and a start state first!');
    return;
  }
  simActive = true;
  simIndex = 0;
  renderSimStep();

  const speed = parseInt(document.getElementById('sim-speed').value);
  simTimer = setInterval(() => {
    if (simIndex < simSteps.length - 1) {
      simIndex++;
      renderSimStep();
    } else {
      clearInterval(simTimer);
      showFinalResult();
    }
  }, speed);
}

function stepSimulation() {
  if (!simActive) {
    clearInterval(simTimer);
    const input = document.getElementById('sim-input').value;
    simSteps = buildSimSteps(input);
    if (!simSteps.length) { alert('Add states and a start state first!'); return; }
    simActive = true;
    simIndex = 0;
  } else {
    clearInterval(simTimer);
    if (simIndex < simSteps.length - 1) simIndex++;
  }
  renderSimStep();
  if (simIndex === simSteps.length - 1) showFinalResult();
}

function resetSimulation() {
  clearInterval(simTimer);
  simActive = false;
  simIndex = -1;
  simSteps = [];
  document.getElementById('trace-box').innerHTML = '<p class="hint-text">Run a simulation to see the trace</p>';
  setResult('waiting', '◈', 'Awaiting input');
  render();
}

function renderSimStep() {
  const step = simSteps[simIndex];
  if (!step) return;

  render(); // Redraws canvas with active states highlighted

  // Add to trace
  addTraceStep(step);

  if (step.isLast) {
    showFinalResult();
  }
}

function addTraceStep(step) {
  const box = document.getElementById('trace-box');
  if (simIndex === 0) box.innerHTML = '';

  const stNames = step.currentStates.map(id => getState(id)?.name || '?');

  const div = document.createElement('div');
  div.className = 'trace-step' + (step.dead ? ' dead' : '') + (step.accepted ? ' accept-path' : '');
  div.innerHTML = `
    <span style="color:var(--text-muted);min-width:20px">${step.stepNum}</span>
    ${step.symbol !== null ? `<span class="trace-sym">${step.symbol}</span>` : ''}
    <span class="trace-states">{${stNames.join(',')}}</span>
    <span class="trace-via" style="margin-left:auto">${step.description}</span>
  `;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;

  // Remove current class from prev
  box.querySelectorAll('.trace-step').forEach(el => el.classList.remove('current'));
  div.classList.add('current');
}

function showFinalResult() {
  const lastStep = simSteps[simSteps.length - 1];
  if (!lastStep) return;

  if (lastStep.dead) {
    setResult('rejected', '✕', 'REJECTED — Dead State');
  } else if (lastStep.accepted) {
    setResult('accepted', '✓', 'ACCEPTED');
  } else {
    setResult('rejected', '✕', 'REJECTED — Not Accept State');
  }
}

function setResult(cls, icon, text) {
  document.getElementById('result-display').innerHTML = `
    <div class="result-inner ${cls}">
      <span class="result-icon">${icon}</span>
      <span class="result-text">${text}</span>
    </div>
  `;
}

// ── Speed display ────────────────────────────
document.getElementById('sim-speed').addEventListener('input', e => {
  document.getElementById('speed-label').textContent = (e.target.value / 1000).toFixed(1) + 's';
});

// ════════════════════════════════════════════
//  EXAMPLE LOADER
// ════════════════════════════════════════════

function loadExample() {
  clearAll();
  if (mode === 'dfa') loadDFAExample();
  else if (mode === 'nfa') loadNFAExample();
  else loadNFAEpsilonExample();
}

function loadDFAExample() {
  // DFA: strings over {0,1} ending in '1'
  const cx = canvas.width / 2 - panX;
  const cy = canvas.height / 2 - panY;
  const w = canvasToWorld(canvas.width / 2, canvas.height / 2);

  const q0 = { id: newId(), name: 'q0', x: w.x - 120, y: w.y, isStart: true, isAccept: false };
  const q1 = { id: newId(), name: 'q1', x: w.x + 120, y: w.y, isStart: false, isAccept: true };
  states.push(q0, q1);

  transitions.push(
    { id: newId(), from: q0.id, to: q0.id, symbols: ['0'] },
    { id: newId(), from: q0.id, to: q1.id, symbols: ['1'] },
    { id: newId(), from: q1.id, to: q0.id, symbols: ['0'] },
    { id: newId(), from: q1.id, to: q1.id, symbols: ['1'] }
  );

  document.getElementById('sim-input').value = '1011';
  updateAlphabet(); updateTable(); render();
}

function loadNFAExample() {
  const w = canvasToWorld(canvas.width / 2, canvas.height / 2);
  const q0 = { id: newId(), name: 'q0', x: w.x - 180, y: w.y, isStart: true, isAccept: false };
  const q1 = { id: newId(), name: 'q1', x: w.x, y: w.y, isStart: false, isAccept: false };
  const q2 = { id: newId(), name: 'q2', x: w.x + 180, y: w.y, isStart: false, isAccept: true };
  states.push(q0, q1, q2);

  transitions.push(
    { id: newId(), from: q0.id, to: q0.id, symbols: ['0', '1'] },
    { id: newId(), from: q0.id, to: q1.id, symbols: ['1'] },
    { id: newId(), from: q1.id, to: q2.id, symbols: ['0', '1'] }
  );

  document.getElementById('sim-input').value = '0101';
  updateAlphabet(); updateTable(); render();
}

function loadNFAEpsilonExample() {
  const w = canvasToWorld(canvas.width / 2, canvas.height / 2);
  const q0 = { id: newId(), name: 'q0', x: w.x - 200, y: w.y, isStart: true, isAccept: false };
  const q1 = { id: newId(), name: 'q1', x: w.x, y: w.y - 60, isStart: false, isAccept: false };
  const q2 = { id: newId(), name: 'q2', x: w.x, y: w.y + 60, isStart: false, isAccept: false };
  const q3 = { id: newId(), name: 'q3', x: w.x + 200, y: w.y, isStart: false, isAccept: true };
  states.push(q0, q1, q2, q3);

  transitions.push(
    { id: newId(), from: q0.id, to: q1.id, symbols: [EPSILON] },
    { id: newId(), from: q0.id, to: q2.id, symbols: [EPSILON] },
    { id: newId(), from: q1.id, to: q3.id, symbols: ['a'] },
    { id: newId(), from: q2.id, to: q3.id, symbols: ['b'] }
  );

  document.getElementById('sim-input').value = 'a';
  updateAlphabet(); updateTable(); render();
}

// ── Clear All ────────────────────────────────
function clearAll() {
  states = [];
  transitions = [];
  selectedStateId = null;
  selectedTransId = null;
  transitionStart = null;
  resetSimulation();
  updateAlphabet();
  updateTable();
  hideStateEditor();
  hideTransEditor();
  render();
}

// ── Init ─────────────────────────────────────
resizeCanvas();
setTool('state');


panX = 50;
panY = 50;

render();


if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
