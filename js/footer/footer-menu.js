import { el, icon } from '../console/find-rows.js';

/** The menu button at the end of the bar: the same as the map console's home button. */
export function menuButton() {
    const button = el('button', 'footer-menu');
    button.type = 'button';
    button.title = 'Menu';
    button.setAttribute('aria-label', 'Menu');
    button.appendChild(icon('list'));
    button.addEventListener('click', () => {
        const home = document.querySelector('.console-home');
        if (home) home.click();
        else window.amche?.openNavMenu?.();
    });
    return button;
}
