// Fits the installed app to the iPhone's screen. Two kinds of installed icon exist:
//  - added before 1.6 (status bar "black-translucent"): the page runs under the status bar. iOS 26 blurs the top
//    of it and may start the window one status bar too short. css/app.css asks for the full window; until iOS
//    grants it, the page ends above a strip that is taller than the home-indicator area, so the app needs no
//    bottom padding of its own there.
//  - added since 1.6 (status bar "default"): the page starts below the status bar and reaches the bottom edge.
//    Nothing to correct; the window is shorter than the screen only because the status bar is not part of it.
const installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

function insets() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.append(probe);
  const cs = getComputedStyle(probe), out = { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  probe.remove();
  return out;
}
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

/** The numbers behind the decision, separate from the DOM so they can be tested. Returns { under, sb } with sb = null for "leave it". */
export function fitFor({ installed, screenW, screenH, w, h, top, bottom }) {
  const under = installed && top > 8;
  const gap = Math.round(screenH - h), portrait = Math.abs(w - screenW) < 2;
  return { under, sb: under && portrait && gap > 8 && gap < 90 ? Math.max(0, Math.round(bottom - gap)) : null };
}

export function fitScreen() {
  if (typing()) return;                            // the keyboard would disturb the numbers
  const { top, bottom } = insets(), root = document.documentElement;
  const f = fitFor({ installed, screenW: screen.width, screenH: screen.height, w: window.innerWidth, h: window.innerHeight, top, bottom });
  root.classList.toggle('under-bar', f.under);
  if (f.sb == null) root.style.removeProperty('--sb'); else root.style.setProperty('--sb', f.sb + 'px');
}
// iOS grants the full window a moment after the start and announces it with a resize.
window.addEventListener('resize', fitScreen);
window.addEventListener('orientationchange', () => setTimeout(fitScreen, 600));
