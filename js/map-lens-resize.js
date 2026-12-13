/**
 * Sideways drags on the magnifying lens (js/map-lens-control.js): the grip on
 * its frame resizes it around its middle, its ×factor badge sets its
 * magnification. The focus grip on the frame's left side slides along the
 * frame as it is dragged up or down, like a focusing ring, and where it sits
 * sets where the glass starts to bend (a double click gives that back to the
 * magnification).
 */
const MIN_SIZE = 120;
const PX_PER_LEVEL = 60;
const MIN_FLAT = 0.1;
const MAX_FLAT = 0.95;
const FOCUS_ARC = Math.PI / 3;

// Calls move(startValue, dx, event) as `element` is dragged, where
// startValue is what start() gave when the drag began.
function horizontalDrag(element, start, move) {
    let from = null;
    const end = (e) => {
        if (!from) return;
        from = null;
        element.classList.remove('is-dragging');
        element.releasePointerCapture?.(e.pointerId);
    };
    element.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        from = { x: e.clientX, value: start() };
        element.classList.add('is-dragging');
        element.setPointerCapture?.(e.pointerId);
    });
    element.addEventListener('pointermove', (e) => {
        if (!from) return;
        e.preventDefault();
        move(from.value, e.clientX - from.x, e);
    });
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
    ['mousedown', 'click', 'dblclick', 'touchstart'].forEach((type) => element.addEventListener(type, (e) => e.stopPropagation()));
}

// onSize gets the lens's new diameter in CSS pixels, kept between MIN_SIZE
// and what fits in the map (maxSize).
export function lensResizeHandle(lens, maxSize, onSize) {
    const handle = document.createElement('div');
    handle.className = 'map-lens-resize';
    handle.title = 'Drag to resize the lens';
    handle.setAttribute('aria-label', 'Lens size');
    horizontalDrag(handle, () => lens.offsetWidth, (size, dx) => {
        onSize(Math.round(Math.max(MIN_SIZE, Math.min(size + 2 * dx, maxSize()))));
    });
    return handle;
}

// The ×factor badge: dragging right magnifies more, one doubling every
// PX_PER_LEVEL pixels. onLevels gets the new number of doublings.
export function lensMagnifier(levels, onLevels) {
    const badge = document.createElement('div');
    badge.className = 'map-lens-zoom';
    badge.title = 'Drag sideways to change the magnification';
    badge.setAttribute('aria-label', 'Magnification');
    horizontalDrag(badge, levels, (from, dx) => onLevels(from + dx / PX_PER_LEVEL));
    return badge;
}

// The inner frame: a ring around the part of the lens shown undistorted,
// shown while the pointer is over the lens and while the focus grip moves.
export function lensInnerRing() {
    const ring = document.createElement('div');
    ring.className = 'map-lens-inner';
    return ring;
}

// The focus grip's angle up from the frame's left (9 o'clock), within
// FOCUS_ARC either way: the top end is the largest undistorted middle.
function angleOf(flat) {
    const share = (flat - MIN_FLAT) / (MAX_FLAT - MIN_FLAT);
    return (share * 2 - 1) * FOCUS_ARC;
}

// The focus grip, sliding along the frame as it is dragged. onFlat gets the
// new undistorted share of the radius, or null on a double click.
export function lensFocusGrip(lens, onFlat) {
    const grip = document.createElement('div');
    grip.className = 'map-lens-focus';
    grip.title = 'Drag up or down to set where the lens bends; double-click to reset';
    grip.setAttribute('aria-label', 'Lens focus');
    horizontalDrag(grip, () => null, (from, dx, e) => {
        const box = lens.getBoundingClientRect();
        const x = e.clientX - (box.left + box.width / 2);
        const y = e.clientY - (box.top + box.height / 2);
        const angle = Math.max(-FOCUS_ARC, Math.min(FOCUS_ARC, Math.atan2(-y, -x)));
        const share = (angle / FOCUS_ARC + 1) / 2;
        onFlat(MIN_FLAT + share * (MAX_FLAT - MIN_FLAT));
    });
    grip.addEventListener('dblclick', () => onFlat(null));
    return grip;
}

// Puts the focus grip on the frame (a lens `size` across) where `flat` has it,
// turned to lie along the frame.
export function placeFocusGrip(grip, size, flat) {
    const angle = angleOf(Math.max(MIN_FLAT, Math.min(MAX_FLAT, flat)));
    const radius = size / 2;
    grip.style.left = `${radius - radius * Math.cos(angle)}px`;
    grip.style.top = `${radius - radius * Math.sin(angle)}px`;
    grip.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
}
