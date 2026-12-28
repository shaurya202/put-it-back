const React = require('react');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

function Settings() {
  const [name, setName] = React.useState('Original');
  const [alerts, setAlerts] = React.useState(false);
  const [mode, setMode] = React.useState('Light');
  const [density, setDensity] = React.useState('Compact');
  const [volume, setVolume] = React.useState('4');
  const [sync, setSync] = React.useState(false);
  const [show, setShow] = React.useState(true);
  return h('main', null, h('h1', null, 'Settings'),
    show && h('label', null, 'Display name ', h('input', {
      id: 'display-name', value: name, onChange: event => setName(event.target.value),
    })),
    h('output', { id: 'state' }, [name, alerts, mode, density, volume, sync].join(' | ')),
    h('p', null, h('label', null, 'Alerts ', h('input', {
      type: 'checkbox', checked: alerts, onChange: event => setAlerts(event.target.checked),
    }))),
    h('p', null, h('label', null, 'Theme ', h('select', {
      value: mode, onChange: event => setMode(event.target.value),
    }, ['Light', 'Dark'].map(option => h('option', { key: option }, option))))),
    h('p', null, ['Compact', 'Comfortable'].map(option => h('label', { key: option }, option, h('input', {
      type: 'radio', name: 'density', value: option, checked: density === option,
      onChange: () => setDensity(option),
    })))),
    h('p', null, h('label', null, 'Volume ', h('input', {
      type: 'range', min: 0, max: 10, value: volume, onChange: event => setVolume(event.target.value),
    }))),
    h('button', { role: 'switch', 'aria-checked': sync, onClick: () => setSync(!sync) }, 'Sync'),
    h('p', null, h('label', null, 'Password ', h('input', { type: 'password' }))),
    h('p', null, h('label', { 'data-sensitive': '' }, 'Internal note ', h('input'))),
    h('button', { onClick: () => setShow(!show) }, 'Show or hide name'));
}

createRoot(document.getElementById('app')).render(h(Settings));
