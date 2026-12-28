const changes = [
  { label: 'Layout density', before: 'Compact', after: 'Comfortable', row: 'density-row' },
  { label: 'Email alerts', before: 'On', after: 'Off', row: 'alerts-row' },
];

const byId = id => document.getElementById(id);
const revert = byId('revert');
const keep = byId('keep');
const reset = byId('reset');
const values = byId('values');
const rows = Array.from(document.querySelectorAll('.session-row'));
let current = 0;
const play = byId('play-demo');
const frame = byId('recording-frame');
let stopTimer;

function stopPreview() {
  clearTimeout(stopTimer);
  stopTimer = undefined;
  frame.src = './revert-preview.png';
  play.textContent = 'Play 10-second demo';
}

play.addEventListener('click', () => {
  if (stopTimer !== undefined) {
    stopPreview();
    return;
  }
  frame.src = './revert-demo.gif';
  play.textContent = 'Stop demo';
  stopTimer = setTimeout(stopPreview, 10300);
});

function draw() {
  const change = changes[current];
  for (const item of changes) byId(item.row).classList.toggle('highlighted', item === change);
  rows.forEach((row, index) => {
    row.classList.toggle('reviewed', index < current);
    row.classList.toggle('current', index === current);
  });
  byId('step').textContent = change ? `${current + 1} of ${changes.length}` : '';
  byId('control').textContent = change?.label ?? 'All caught up.';
  if (change) {
    const before = document.createElement('del');
    const after = document.createElement('b');
    before.textContent = change.before;
    after.textContent = change.after;
    values.replaceChildren(before, ' → ', after);
  } else {
    values.textContent = 'Both changes reviewed.';
  }
  revert.hidden = keep.hidden = !change;
  reset.hidden = Boolean(change);
}

function next(restore) {
  if (restore && current === 0) byId('density').firstChild.textContent = 'Compact ';
  if (restore && current === 1) {
    byId('alerts').classList.add('on');
    byId('alerts-value').textContent = 'On';
  }
  current += 1;
  draw();
  if (reset.hidden === false) reset.focus();
}

revert.addEventListener('click', () => next(true));
keep.addEventListener('click', () => next(false));
reset.addEventListener('click', () => {
  current = 0;
  byId('density').firstChild.textContent = 'Comfortable ';
  byId('alerts').classList.remove('on');
  byId('alerts-value').textContent = 'Off';
  draw();
  revert.focus();
});

draw();
