import { icon } from '../campaign-art.mjs';

// Hand-drawn silhouette glyphs use the same 24-unit grid as the map catalog.
const inlay = {
  steps: '<path d="M4 4c1-2 4-2 6 0s1 5 0 8l-6-1C3 9 2 7 4 4Zm.4 9 5 .8-1 3.4c-3 1-5-1.3-4-4.2Zm15.5-4c-2.6-2.4-6.2-.7-6.9 2.8l.5 5 6.5-.9c1.6-3.2 1.7-5.4-.1-6.9Zm0 9-5.6.5.7 3c2 1.5 5.3-.2 4.9-3.5Z"/>',
  crossed: '<path d="M2 2l4 1 10 10 2-2 1 2-2 2 3 3 1-1 2 3-3 3-3-2 1-1-3-3-2 2-2-1 2-2L3 6Zm20 0-4 1-5 5 3 3 5-5ZM7 12l-2-1-1 2 2 2-3 3-1-1-2 3 3 3 3-2-1-1 3-3 2 2 1-2-2-2 2-2-2-3Z"/>',
  star: '<path d="M12 0l1.9 8 6.6-5-4.9 7.1 8.4 1.8-8.4 1.9 4.9 7-6.6-5-1.9 8.2-1.8-8.2-7 5.1 5.1-7.1L0 12l8.3-2-5.1-7 7 5Z"/>',
  voice: '<path fill-rule="evenodd" d="M3 3h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-7 5 1-5H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 6v2h3V9Zm6 0v2h3V9Zm6 0v2h3V9Z"/>',
  more: '<circle cx="3" cy="12" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="21" cy="12" r="2.6"/>',
  tome: '<path d="M3 4c3-1 6-1 8 1v14c-2-2-5-2-8-1ZM21 4c-3-1-6-1-8 1v14c2-2 5-2 8-1Z"/><path d="M1 6v14q6-2 11 1 5-3 11-1V6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  gear: '<path fill-rule="evenodd" d="M10 1h4l.9 3.1 2 .8 3-1.4 2.5 3-1.7 2.2.8 2.1 2.5.7v3l-3.1.9-.8 1.9 1.3 2.3-2.7 2.5-2.4-1.5-2.2.6L13.5 24h-3.6L9 20.7l-2-.8-2.4 1.2-2.5-2.6L3.6 16l-.8-2.2L0 13V9.5l3.2-.7 1-2-1.5-2.4L5.6 2l2.1 1.6 1.7-.4ZM12 8a4.2 4.2 0 1 0 0 8.4A4.2 4.2 0 0 0 12 8Z"/>',
  hourglass: '<path fill-rule="evenodd" d="M4 1h16v2H4Zm2 3h12v3q0 3-4 5 4 2 4 5v3H6v-3q0-3 4-5-4-2-4-5ZM8 6q0 4 4 5 4-1 4-5Zm0 12h8q0-4-4-5-4 1-4 5Zm-4 3h16v2H4Z"/>',
  speaker: '<path d="M1 9h4l7-6v18l-7-6H1Z"/><path d="M15 8q4 4 0 8m3-11q7 7 0 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  silent: '<path d="M1 9h4l7-6v18l-7-6H1Z"/><path d="m16 9 6 6m0-6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  center: '<circle cx="12" cy="12" r="3"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  overview: '<path d="M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3Zm6-3v17m8-14v17" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"/>',
  turnLeft: '<path d="M2 3v8h8Z"/><path d="M4 9a8.5 8.5 0 1 1 .1 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  turnRight: '<path d="M22 3v8h-8Z"/><path d="M20 9a8.5 8.5 0 1 0-.1 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  door: '<path d="M4 21h16V10a8 8 0 1 0-16 0Zm12-2H8v-9a4 4 0 1 1 8 0Z" fill-rule="evenodd"/><path d="m9 10 6-3v12l-6 3Z"/>',
  pennant: '<path d="M3 1h2v22H3Zm3 2c6-2 9 4 16 1l-4 6 3 6c-6 3-10-3-15-1Z"/>',
};

// One seal per interface layer, with unique paint servers when a menu is open.
let sealId = 0;
export function lanternSeal() {
  const node = el('span', 'lantern-seal');
  const id = 'lantern-seal-' + ++sealId;
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = `<svg viewBox="0 0 108 112" focusable="false">
    <defs>
      <linearGradient id="${id}-rim" x1=".1" x2=".8" y1="0" y2="1">
        <stop stop-color="#ffeeb0"/><stop offset=".25" stop-color="#bf7841"/><stop offset=".45" stop-color="#fcd195"/><stop offset=".7" stop-color="#9e5b32"/><stop offset="1" stop-color="#f9c675"/>
      </linearGradient>
      <radialGradient id="${id}-sky"><stop stop-color="#895527"/><stop offset=".75" stop-color="#172628"/><stop offset="1" stop-color="#06141c"/></radialGradient>
      <radialGradient id="${id}-glow"><stop stop-color="#fff9bd"/><stop offset=".45" stop-color="#ffb133" stop-opacity=".9"/><stop offset="1" stop-color="#e45708" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}-glass" x2="0" y2="1"><stop stop-color="#f0801b"/><stop offset=".42" stop-color="#ffda55"/><stop offset=".9" stop-color="#f59823"/><stop offset="1" stop-color="#8d3315"/></linearGradient>
      <path id="${id}-leaf" d="M8 55q-5 10 5 14 1-8-5-14Zm-6 13q0 9 13 9-3-7-13-9Zm15-6q-5 9 1 15 4-6-1-15ZM5 79q2 8 16 6-4-6-16-6Zm16-7q-3 9 4 14 3-8-4-14ZM13 89q7 7 16 1-6-4-16-1Zm14-10q-1 11 8 14-2-7-8-14Zm-5 19q8 5 17-2-8-1-17 2Zm13-13q0 8 11 12-3-8-11-12Z"/>
    </defs>
    <circle cx="54" cy="53" r="42" fill="url(#${id}-sky)" stroke="#0c1215" stroke-width="7"/>
    <g stroke="url(#${id}-rim)" fill="none"><circle cx="54" cy="53" r="43" stroke-width="2"/><circle cx="54" cy="53" r="39" stroke-width=".65"/>
      <path d="M11 75q12 20 43 24 30-4 43-24M47 13l7-9 7 9" stroke-width="1.5"/></g>
    <g fill="url(#${id}-rim)"><use href="#${id}-leaf"/><use href="#${id}-leaf" transform="translate(108 0) scale(-1 1)"/><path d="m54 92 7 8-7 10-7-10Zm0 4-3 4 3 5 3-5Z" fill-rule="evenodd"/></g>
    <circle class="wick-glow" cx="54" cy="55" r="39" fill="url(#${id}-glow)"/>
    <g fill="#261811" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round">
      <path d="M49 28c-10-16 20-16 10 0l-3-.5c7-11-11-11-4 0ZM44 27h20l-2 6 11 6 3 5H32l3-5 11-6Z"/>
      <path d="M33 44h42l-5 30H38Z" fill="url(#${id}-glass)" stroke="#362014" stroke-width="4"/>
      <path d="M38 71h32l3 6-9 4H44l-9-4Zm7 10h18l-4 5H49Z"/>
    </g>
    <path fill="#ffef8b" d="M55 47q9 14 4 20t-12-3q-1-4 4-9l2 4Z"/>
    <path fill="#fffde6" d="M54 54q8 13 1 14-6 1-5-6Z"/>
    <path d="M43 44l3 28m19-28-3 28M39 39h29M45 32h18M39 76h30" stroke="#422215" fill="none" stroke-width="2.5"/>
    <path d="M33 45h42M37 40h20M39 73h29" stroke="#f8c36a"/>
    <g fill="#ffe9aa"><path d="m26 33 1.5 5L31 39l-3.5 1.5-1.5 5-1-5L21 39l4-1ZM82 53l1 4 3 1-3 1-1 4-1-4-3-1 3-1Z"/><circle cx="76" cy="27" r="1.5"/><circle cx="26" cy="59" r="1"/></g>
  </svg>`;
  return node;
}

export function el(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
export function glyph(name) {
  const node = el('span', 'icon');
  node.innerHTML = Object.hasOwn(inlay, name)
    ? '<svg viewBox="0 0 24 24" fill="currentColor" focusable="false">' + inlay[name] + '</svg>'
    : icon(name); // Fixed, authored SVG catalog. Never user or model markup.
  node.setAttribute('aria-hidden', 'true');
  return node;
}
export function button(label, onClick, { className = '', icon: iconName, disabled = false, key } = {}) {
  const node = el('button', 'btn ' + className);
  node.type = 'button';
  if (iconName) node.appendChild(glyph(iconName));
  node.appendChild(el('span', '', label));
  node.disabled = disabled;
  if (key) node.dataset.focus = key;
  node.addEventListener('click', onClick);
  return node;
}
export function iconButton(label, onClick, options) {
  const node = button(label, onClick, options);
  node.classList.add('icon-only');
  node.lastElementChild.classList.add('visually-hidden');
  node.title = label;
  return node;
}
export function field(label, { type = 'text', value = '', placeholder = '', name, hint, options, onChange, min, max } = {}) {
  const wrap = el('div', 'field');
  const input = options ? el('select') : el('input');
  if (!options) input.type = type;
  else for (const [optionValue, optionLabel] of options) {
    const option = el('option', '', optionLabel); option.value = optionValue; input.appendChild(option);
  }
  input.value = value;
  if (placeholder) input.placeholder = placeholder;
  if (name) { input.name = name; input.id = name; input.dataset.focus = name; }
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  const caption = el('label', '', label);
  if (name) caption.htmlFor = name;
  wrap.append(caption, input);
  if (hint) wrap.appendChild(el('small', '', hint));
  if (onChange) input.addEventListener('change', event => onChange(event.target.value));
  return { wrap, input };
}
