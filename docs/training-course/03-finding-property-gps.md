# Module 3: Finding a Property Using GPS

[← Previous: Navigating the Map](./02-navigating-the-map.md) | [Course Overview](./README.md) | [Next: Finding a Property Using a Survey Number →](./04-finding-property-survey-number.md)

## Learning Objective

By the end of this module, you will be able to use your smartphone or laptop GPS inside Amche Atlas to pinpoint your live location on the ground, follow your movement as you walk a site, and identify the exact survey plot underneath you.

## Prerequisites

- A smartphone (recommended for field visits) or laptop with Location Services enabled.
- Permission granted to your browser to access your device's location.
- Familiarity with turning layers on and off ([Module 1](./01-introduction.md)).

## Step-by-Step Instructions

1. Open [https://amche.in](https://amche.in) on your phone or laptop (you can also bookmark [https://amche.in/?geolocate=true](https://amche.in/?geolocate=true) to trigger GPS automatically on load).
2. Ensure the `plots` (Survey Plot Boundaries) and `mapbox-satellite` layers are turned on in the **Layer List**.
3. Tap or click the **Geolocate** button (the target/crosshair icon on the map controls).
4. When your browser asks *"Allow amche.in to access your location?"*, choose **Allow** (or **Allow While Using the Site**).
5. Amche Atlas will zoom in closely (up to zoom level 18) and display a blue dot showing your current position, surrounded by a translucent **accuracy circle** showing the margin of error.
6. Walk around the property or boundary:
   - While GPS tracking is active, the map follows your movement and shows your heading arrow on supported devices.
   - Tap the **Geolocate** button again to toggle movement lock off if you want to pan freely while keeping your location dot visible.
7. Tap directly on your blue location dot (or the plot around it) to open the **Feature Inspector** and read the **village name, survey number, and subdivision number** for the plot you are standing on.

## Practical Example

**Check which survey number you are standing on during a field visit:**

1. Stand inside an open area of the property (away from dense concrete roofs for better satellite reception).
2. Open [https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite&geolocate=true](https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite&geolocate=true) on your phone.
3. Approve the browser's location permission prompt and wait 5–10 seconds for the blue accuracy circle to shrink.
4. Tap the plot polygon beneath your blue dot to view the survey and subdivision details, then take a screenshot or use the **Share** button to save the exact location.

## Expected Outcome

Your live GPS position appears on top of Goa's satellite imagery and survey plot boundaries, and you can identify the survey number of the land you are physically standing on.

## Common Mistakes

- **Checking GPS indoors or under heavy tree cover:** Phone GPS accuracy degrades indoors (sometimes off by 20–50 meters), which can place your blue dot in a neighboring plot. Step into an open area and wait until the accuracy circle shrinks before reading the plot boundary.
- **Using desktop Wi-Fi geolocation for precise plot boundaries:** Laptops without a GPS chip estimate location from your internet provider or Wi-Fi router, which can be hundreds of meters off. Always use a smartphone outdoors for field verification.
- **Accidently blocking location permissions:** If you clicked "Block" when prompted, tap the lock/settings icon in your browser's address bar, reset Location permission to **Allow**, and reload the page.
- **Assuming GPS + cadastral overlay replaces a licensed land survey:** Both phone GPS (±3–10 m) and digitized cadastral maps have small alignment tolerances. Use this for quick field orientation, not for marking legal boundary stones.

## Official Links and Resources

- **Geolocation Control Guide:** [docs/2_controls.en.md](../2_controls.en.md)
- **URL Parameter `?geolocate=true`:** [docs/API.md](../API.md)
- **Goa Directorate of Settlement & Land Records (DSLR):** [https://dslr.goa.gov.in/](https://dslr.goa.gov.in/)
- **Goa Bhunaksha Portal:** [https://bhunaksha.goa.gov.in/bhunaksha/](https://bhunaksha.goa.gov.in/bhunaksha/)

---

[← Previous: Navigating the Map](./02-navigating-the-map.md) | [Course Overview](./README.md) | [Next: Finding a Property Using a Survey Number →](./04-finding-property-survey-number.md)
