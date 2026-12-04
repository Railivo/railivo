'use client';

import { useEffect } from 'react';

/** Fields Enter moves between. Buttons, links and file pickers keep their own Enter. */
const FIELDS = 'input, select, textarea';
const SKIP_TYPES = new Set(['hidden', 'file', 'submit', 'button', 'reset', 'image']);

function usable(el: Element): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  if (
    !(
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement
    )
  ) {
    return false;
  }
  if (el.disabled || el.tabIndex < 0) return false;
  if (el instanceof HTMLInputElement && (SKIP_TYPES.has(el.type) || el.readOnly)) return false;
  if (el instanceof HTMLTextAreaElement && el.readOnly) return false;
  // Hidden by a collapsed section or display:none.
  return el.getClientRects().length > 0;
}

/** Forms that save (server actions post); search and filter forms keep Enter to search. */
function fastForm(form: HTMLFormElement) {
  const mode = form.dataset.enter;
  if (mode === 'submit') return false;
  if (mode === 'next') return true;
  return form.method === 'post';
}

/** Brings a field to the middle of the screen, so the next one is always in view. */
export function bringIntoView(el: HTMLElement) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * Fast typing in forms: in a form that saves, Enter moves to the next field and
 * scrolls it into view, instead of saving half-filled. On the last field it moves to the save
 * button; Enter there saves. Ctrl+Enter (⌘+Enter) saves from any field. Shift+Enter goes back.
 * Textareas keep Enter for new lines. Pickers that use Enter themselves (e.g. a station list that
 * is open) stop it first, so this leaves them alone. A form can opt out with data-enter="submit".
 */
export function EnterToNext() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.altKey) return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const form = (target as HTMLInputElement).form ?? target.closest('form');
      if (!form || !fastForm(form)) return;

      if (e.ctrlKey || e.metaKey) {
        if (!target.matches(FIELDS)) return;
        e.preventDefault();
        form.requestSubmit();
        return;
      }
      if (!usable(target) || target instanceof HTMLTextAreaElement) return;
      if (moveFrom(target, e.shiftKey)) e.preventDefault();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return null;
}

/**
 * Moves from a field to the next one in its form (or back), scrolled into view; past the last
 * field, to the save button. False if the field isn't in a form that saves.
 */
export function moveFrom(field: HTMLElement, back = false): boolean {
  const form = (field as HTMLInputElement).form ?? field.closest('form');
  if (!form || !fastForm(form)) return false;
  const fields = Array.from(form.elements).filter(usable);
  const at = fields.indexOf(field as HTMLInputElement);
  if (at < 0) return false;
  const next = fields[at + (back ? -1 : 1)];
  if (next) {
    next.focus();
    if (next instanceof HTMLInputElement && /^(text|number|tel|email|search)$/.test(next.type)) {
      next.select();
    }
    bringIntoView(next);
    return true;
  }
  if (back) return true;
  const save = Array.from(form.elements).find(
    (el): el is HTMLButtonElement =>
      el instanceof HTMLButtonElement &&
      el.type === 'submit' &&
      !el.disabled &&
      el.getClientRects().length > 0,
  );
  if (save) {
    save.focus();
    bringIntoView(save);
  }
  return true;
}
