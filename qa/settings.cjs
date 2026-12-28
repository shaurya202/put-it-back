const React = require('react');
const { createRoot } = require('react-dom/client');
const { createPortal } = require('react-dom');
const h = React.createElement;

function Settings() {
  const [name, setName] = React.useState('Original');
  const [alerts, setAlerts] = React.useState(false);
  const [mode, setMode] = React.useState('Light');
  const [density, setDensity] = React.useState('Compact');
  const [volume, setVolume] = React.useState('4');
  const [sync, setSync] = React.useState(false);
  const [show, setShow] = React.useState(true);
  const [description, setDescription] = React.useState('Original description');
  const [language, setLanguage] = React.useState('English');
  const [languageOpen, setLanguageOpen] = React.useState(false);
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
    h('div', {
      role: 'textbox', 'aria-label': 'Description', contentEditable: 'plaintext-only',
      suppressContentEditableWarning: true, onInput: event => setDescription(event.currentTarget.innerText),
    }, 'Original description'),
    h('div', { role: 'textbox', 'aria-label': 'Formatted notes', contentEditable: true, suppressContentEditableWarning: true },
      h('strong', null, 'Formatted')),
    h('button', {
      id: 'language', role: 'combobox', 'aria-label': 'Language', 'aria-controls': 'language-options',
      'aria-expanded': languageOpen, onClick: () => setLanguageOpen(!languageOpen),
      onKeyDown: event => {
        if (event.key === 'ArrowDown') setLanguageOpen(true);
        if (event.key === 'Escape') setLanguageOpen(false);
      },
    }, language),
    languageOpen && createPortal(h('div', { role: 'listbox', id: 'language-options' },
      ['English', 'Spanish'].map(option => h('button', {
        key: option, role: 'option', 'aria-selected': option === language,
        onClick: () => {
          setLanguage(option);
          setLanguageOpen(false);
          document.getElementById('language').focus();
        },
      }, option))), document.body),
    h('output', { id: 'custom-state' }, [description, language].join(' | ')),
    h('p', null, h('label', null, 'Password ', h('input', { type: 'password' }))),
    h('p', null, h('label', { 'data-sensitive': '' }, 'Internal note ', h('input'))),
    h('button', { onClick: () => setShow(!show) }, 'Show or hide name'));
}

createRoot(document.getElementById('app')).render(h(Settings));
