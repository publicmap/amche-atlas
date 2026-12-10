const KEY = 'amche-map-footer';

export function footerEnabled() {
    const param = new URLSearchParams(window.location.search).get('footer');
    try {
        if (param === '1') localStorage.removeItem(KEY);
        else if (param === '0') localStorage.setItem(KEY, '0');
        return localStorage.getItem(KEY) !== '0';
    } catch {
        return param !== '0';
    }
}
