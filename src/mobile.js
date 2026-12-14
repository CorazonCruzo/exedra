// Phone controls share the room's walk keys and the typewriter's normal
// character path. The textarea is only the keyboard's editing context.
export function suffixEdit(previous, next) {
  const a = Array.from(previous), b = Array.from(next);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return { remove: a.length - i, insert: b.slice(i).join('') };
}

export function phoneControls({ t, keys, machine, leave, paste, fit, canWalk, closePanels }) {
  const $ = id => document.getElementById(id);
  const body = document.body;
  body.classList.add('phone');
  const dock = document.createElement('div');
  dock.id = 'phoneDock';
  dock.className = 'ui';
  body.append(dock);
  const button = (host, id, label, icon) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'key';
    b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg>';
    host.append(b);
    return b;
  };
  const back = button(dock, 'phoneBack', t('phone.back'), '<use href="#i-back"/>');
  const keyboard = button(dock, 'phoneKeyboard', t('phone.keyboard'),
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>');
  dock.append($('doneBtn'));
  const more = button(dock, 'phoneMore', t('phone.more'),
    '<path stroke-width="3.4" d="M5 12h.01M12 12h.01M19 12h.01"/>');
  for (const b of [$('glanceBtn'), $('pasteBtn')]) {
    b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/( · R| ?[（(]⌘V[）)])$/, ''));
  }
  $('tools').prepend($('glanceBtn'), $('fsHallBtn'));
  const expanded = on => {
    body.classList.toggle('phoneMenu', on);
    more.setAttribute('aria-expanded', String(on));
  };
  expanded(false);
  more.onclick = () => {
    closePanels();
    expanded(!body.classList.contains('phoneMenu'));
  };
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#tools, #typeTools, #phoneMore')) expanded(false);
  }, true);
  for (const id of ['tools', 'typeTools']) $(id).addEventListener('click', e => {
    if (e.target.closest('button')) expanded(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && body.classList.contains('phoneMenu')) {
      expanded(false);
      e.stopPropagation();
    }
  });

  const arrows = document.createElement('div');
  arrows.className = 'ui';
  arrows.id = 'walkPad';
  body.append(arrows);
  let timer;
  const held = new Map();
  function reveal() {
    if (!canWalk()) return;
    arrows.classList.add('shown');
    clearTimeout(timer);
    if (!held.size) timer = setTimeout(() => arrows.classList.remove('shown'), 2900);
  }
  function release(e) {
    const key = held.get(e.pointerId);
    if (!key) return;
    held.delete(e.pointerId);
    keys.release(key);
    reveal();
  }
  function stop() {
    for (const key of held.values()) keys.release(key);
    held.clear();
    arrows.classList.remove('shown');
    expanded(false);
  }
  for (const [i, name] of ['Up', 'Right', 'Down', 'Left'].entries()) {
    const key = 'Arrow' + name;
    const b = button(arrows, 'walk' + name, t('phone.' + name),
      '<path transform="rotate(' + i * 90 + ' 12 12)" d="M5 11l7-7 7 7M12 4v16"/>');
    b.onpointerdown = e => {
      if (!canWalk() || held.has(e.pointerId)) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      held.set(e.pointerId, key);
      keys.press(key);
      reveal();
    };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = release;
    b.onclick = e => {
      if (e.detail === 0 && canWalk()) { keys.press(key); keys.release(key); reveal(); }
    };
  }
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', stop);

  const field = document.createElement('textarea');
  field.id = 'phoneInput';
  field.autocapitalize = 'sentences';
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.setAttribute('aria-label', t('phone.keyboard'));
  field.tabIndex = -1;
  body.append(field);
  // A touch tap is followed by a compatibility mousedown. The canvas
  // must not steal the focus that the pointerup just gave to the keyboard.
  $('roomCanvas').addEventListener('mousedown', e => {
    if (document.activeElement === field) e.preventDefault();
  });
  let previous = '';
  // Replacements from Gboard, dictation and IME arrive as edits, often
  // without a useful keydown. Never reset the field mid-composition.
  function sync() {
    previous = machine()?.lines.at(-1) ?? '';
    field.value = previous;
    field.setSelectionRange(previous.length, previous.length);
  }
  function focus() {
    if (!machine()?.active) return;
    if (document.activeElement === field) field.blur();
    stop();
    sync();
    field.focus({ preventScroll: true });
    fit();
  }
  function close() {
    field.blur();
    field.value = previous = '';
    stop();
    fit();
  }
  field.oninput = e => {
    const tw = machine();
    if (!tw?.active) return;
    const { remove, insert } = suffixEdit(previous, field.value);
    previous = field.value;
    tw.input(remove, insert);
    // Keep only the current line between words during long sessions.
    if (!e.isComposing && previous.length > 160 && !tw.changingPage && /\s$/.test(previous)) sync();
  };
  field.onbeforeinput = e => {
    if (e.inputType === 'deleteContentBackward' && !field.value && e.cancelable) {
      e.preventDefault();
      machine()?.input(1, '');
      sync();
    }
  };
  field.onpaste = e => {
    if (!e.clipboardData) return;
    e.preventDefault();
    paste(e.clipboardData.getData('text/plain'));
    sync();
  };
  field.onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); leave(); }
  };
  back.onclick = leave;
  keyboard.onclick = () => { closePanels(); focus(); };
  window.visualViewport?.addEventListener('resize', fit);
  return { focus, close, reveal, sync, stop };
}
