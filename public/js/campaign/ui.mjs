import { icon } from '../campaign-art.mjs';

export function el(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
export function glyph(name) {
  const node = el('span', 'icon');
  node.innerHTML = icon(name); // Fixed, authored SVG catalog; never user/model markup.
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
