# Module 2: Navigating the Map: Pan, Zoom, Rotate, Tilt, and 3D

[← Previous: Introduction](./01-introduction.md) | [Course Overview](./README.md) | [Next: Finding a Property Using GPS →](./03-finding-property-gps.md)

## Learning Objective

By the end of this module, you will be able to smoothly pan, zoom, rotate, and tilt the map on both desktop and mobile devices, activate 3D terrain elevation, and use keyboard shortcuts for accessible navigation.

## Prerequisites

- Completion of [Module 1: Introduction to Amche Atlas](./01-introduction.md).
- A mouse, trackpad, touchscreen, or keyboard.

## Step-by-Step Instructions

### 1. Pan (Move Around the Map)
- **Mouse / Trackpad:** Click and drag anywhere on the map.
- **Touchscreen:** Press and drag with one finger.
- **Keyboard:** Press the `Arrow Keys` to pan up, down, left, or right.

### 2. Zoom In and Out
- **Mouse / Trackpad:** Scroll the mouse wheel or use two-finger scroll on a trackpad. You can also double-click to zoom in, or click the `+` and `-` buttons on the map.
- **Touchscreen:** Pinch two fingers together to zoom out, or spread them apart to zoom in.
- **Keyboard:** Press `+` or `=` to zoom in, and `-` to zoom out.

### 3. Rotate the Map
- **Mouse:** Right-click and drag left or right (or hold `Ctrl` + drag on macOS).
- **Touchscreen:** Place two fingers on the map and twist them clockwise or counter-clockwise.
- **Keyboard:** Hold `Shift` and press `Arrow Up` or `Arrow Down`.
- **Reset North:** Click the compass needle control at any time to snap North back to the top of the screen.

### 4. Tilt the Camera and Explore 3D Terrain
1. **Mouse:** Right-click and drag up or down to tilt the camera into a 3D perspective.
2. **Touchscreen:** Place two fingers on the map and drag upward to tilt into 3D view, or downward to return to a flat top-down view.
3. **Keyboard:** Hold `Shift` and press `Arrow Left` or `Arrow Right`.
4. **3D Terrain Controls:** When you tilt the map or open the 3D Terrain panel, Amche Atlas loads elevation data so hills, plateaus, and valleys appear in 3D. You can adjust the **terrain exaggeration** (default `1.5`, up to `3.0` or higher for dramatic relief) or pass `?terrain=1.5` in the URL.
5. **Resetting modals or overlays:** Press `Escape` to close any open panel or modal.

## Practical Example

**Inspect hill slopes and valleys around Dudhsagar Falls in 3D:**

1. Open [https://amche.in/?q=Dudhsagar+Falls&terrain=2&pitch=60](https://amche.in/?q=Dudhsagar+Falls&terrain=2&pitch=60).
2. Wait for the map to fly to Dudhsagar Falls and render the 3D terrain.
3. Right-click and drag horizontally (or use two fingers on mobile) to orbit around the valley and see how steep the Western Ghats escarpment is.
4. Click the compass icon to return North to the top, and tilt back down when you want a flat map for reading plot boundaries.

## Expected Outcome

You can move effortlessly to any area of Goa, inspect hills and valleys in 3D perspective, rotate the map to match your orientation on the ground, and quickly reset to a flat north-up view.

## Common Mistakes

- **Trying to read exact plot boundaries while heavily tilted:** A high 3D pitch is great for understanding hills and plateaus, but a flat top-down view (`pitch=0`) is much more accurate for reading survey lines and measuring distances.
- **Forgetting the map is rotated:** If roads or coastlines look unfamiliar, check the compass icon and click it once to reset North to the top.
- **Slow 3D rendering on older devices:** If 3D terrain feels sluggish on an older phone or laptop, disable terrain (set exaggeration to `0` or use `?terrain=0`) and tilt back to a flat 2D view.

## Official Links and Resources

- **Atlas Controls & Gesture Animations:** [docs/2_controls.en.md](../2_controls.en.md)
- **3D URL Parameters (`terrain`, `pitch`, `bearing`, `fog`):** [docs/API.md](../API.md)
- **Accessibility & Keyboard Navigation:** [docs/ACCESSIBILITY.md](../ACCESSIBILITY.md)
- **Amche Atlas Live App:** [https://amche.in](https://amche.in)

---

[← Previous: Introduction](./01-introduction.md) | [Course Overview](./README.md) | [Next: Finding a Property Using GPS →](./03-finding-property-gps.md)
