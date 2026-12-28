// Scripted movement. CSS animations are switched off for reduced motion in styles.css; these check it here.
import type { PointerEvent } from 'react';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A shadow on the grass under a card in the air: far off and faint at first, tight and dark once it is down. */
function dropShadow(el: HTMLElement, x: number, duration: number) {
  const shadow = document.createElement('span');
  shadow.className = 'air-shadow';
  el.parentElement!.append(shadow);
  shadow.animate(
    [
      { transform: `translate(${x}px, 70px) scale(0.7)`, opacity: 0 },
      { transform: `translate(${x * 0.35}px, 46px) scale(1.1)`, opacity: 0.35, offset: 0.6 },
      { transform: 'none', opacity: 0.6 },
    ],
    { duration, easing: 'ease-out' },
  ).finished.catch(() => {}).finally(() => shadow.remove());
}

/** Moves a card that is already in place from where it was in the hand, lifting it on the way. */
export function flyFrom(el: HTMLElement, from: DOMRect) {
  if (calm()) return;
  const to = el.getBoundingClientRect();
  if (!to.width || !to.height) return;
  // Both measured from their centres, which is also what the card scales about.
  const dx = from.left + from.width / 2 - to.left - to.width / 2;
  const dy = from.top + from.height / 2 - to.top - to.height / 2;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  const duration = 420;
  el.animate(
    [
      { transform: `perspective(900px) translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
      {
        transform: `perspective(900px) translate3d(${dx * 0.3}px, ${dy * 0.25 - 26}px, 90px) rotateX(18deg) rotateZ(${dx < 0 ? 5 : -5}deg)`,
        offset: 0.6, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
      },
      { transform: 'perspective(900px) translate3d(0, 0, 0)' },
    ],
    { duration },
  );
  dropShadow(el, dx * 0.4, duration);
}

/** Brings the opponent's card in from their side of the ground. */
export function flyIn(el: HTMLElement) {
  if (calm()) return;
  const duration = 560;
  el.animate(
    [
      { transform: 'perspective(900px) translate3d(190px, -190px, 160px) rotateZ(38deg)', opacity: 0, easing: 'cubic-bezier(0.2, 0.6, 0.5, 1)' },
      { opacity: 1, offset: 0.3 },
      { transform: 'perspective(900px) translate3d(30px, -44px, 90px) rotateX(16deg) rotateZ(9deg)', offset: 0.62, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' },
      { transform: 'perspective(900px) translate3d(0, 0, 0)' },
    ],
    { duration },
  );
  dropShadow(el, 80, duration);
}

/** Slides an element to its new place from an earlier one, given as an offset. */
export function slideFrom(el: HTMLElement, dx: number, dy: number) {
  if (calm()) return;
  el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
}

export function fadeIn(el: HTMLElement) {
  if (calm()) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
}

/** Leans a card towards the mouse. Touch has no hover, so it is left flat. */
export function tilt(e: PointerEvent<HTMLElement>) {
  const card = e.currentTarget.firstElementChild as HTMLElement | null;
  if (!card || e.pointerType !== 'mouse' || e.currentTarget.ariaDisabled === 'true' || calm()) return;
  const box = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - box.left) / box.width - 0.5;
  const y = (e.clientY - box.top) / box.height - 0.5;
  card.style.transform = `perspective(500px) translateY(-6px) rotateX(${-y * 18}deg) rotateY(${x * 18}deg)`;
}
export function untilt(e: PointerEvent<HTMLElement>) {
  const card = e.currentTarget.firstElementChild as HTMLElement | null;
  if (card) card.style.transform = '';
}
