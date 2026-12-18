# Module 5: Viewing Regional Plans and Development Restrictions

[← Previous: Finding a Property Using a Survey Number](./04-finding-property-survey-number.md) | [Course Overview](./README.md) | [Next: Understanding Slope and CRZ Information →](./06-slope-and-crz.md)

## Learning Objective

By the end of this module, you will be able to overlay Goa's Regional Development Plan 2021, Taluka Land Use Plans, Outline Development Plans, and Section 39A zone-change modifications on top of survey plots, adjust opacity, and use the swipe-compare view to spot development restrictions.

## Prerequisites

- Ability to locate a property by GPS ([Module 3](./03-finding-property-gps.md)) or survey number ([Module 4](./04-finding-property-survey-number.md)).

## Step-by-Step Instructions

1. Open [https://amche.in/?atlas=goa](https://amche.in/?atlas=goa) and navigate to your village or property of interest.
2. Open the **Layer List** (`Ctrl+L`) and look under **Development Plans**:
   - `2021-regional-plan` (**Regional Development Plan for Goa 2021**): The state-wide land-use zoning plan prepared by the Goa Town & Country Planning (TCP) Department.
   - `taluka-plan` (**2.Taluka Land Use Plans 2021**): Taluka-level regional plan sheets.
   - `2011-outline-plan` (**3.Outline Development Plan 2011**): Detailed planning area zoning for major urban/planning areas.
   - `39a-landuse-change` (**Landuse Zone Changes (Under Section 39A)**): Parcels notified in the Government of Goa Gazette for spot land-use zone conversions under Section 39A of the Goa TCP Act.
3. Keep `plots` and `mapbox-satellite` turned on alongside `2021-regional-plan`.
4. **Adjust layer opacity:** In the Layer List, use the opacity slider on `2021-regional-plan` (for example, around `0.5`–`0.7`) so you can see both the colored zoning classification and the real buildings, roads, and tree cover underneath.
5. **Check the legend:** Open the layer's info/legend panel in the Layer List to decode the colors (such as Settlement, Orchard, Natural Cover, Paddy Field, Forest, Industrial, or Institutional zones).
6. **Compare before/after with swipe view:** Add `?compare=2021-regional-plan` to the URL (or enable comparison on the layer) to drag a vertical divider between the satellite/plots view and the Regional Plan.
7. **Check for Section 39A changes:** Turn on `39a-landuse-change` and click any highlighted polygon to read the applicant name, old zone, and new zone recorded from the Gazette.

## Practical Example

**Compare Regional Plan 2021 zoning and Section 39A conversions against survey plots:**

1. Open [https://amche.in/?atlas=goa&layers=local-body,plots,2021-regional-plan,39a-landuse-change,mapbox-satellite](https://amche.in/?atlas=goa&layers=local-body,plots,2021-regional-plan,39a-landuse-change,mapbox-satellite).
2. Search for a village or survey number you want to inspect.
3. Lower the opacity of `2021-regional-plan` to ~60% so the satellite imagery and plot lines remain visible.
4. Click on any `39a-landuse-change` parcel nearby to see whether a zone modification was notified for that plot.
5. Try the swipe comparison link: [https://amche.in/?atlas=goa&layers=plots,2021-regional-plan,mapbox-satellite&compare=2021-regional-plan](https://amche.in/?atlas=goa&layers=plots,2021-regional-plan,mapbox-satellite&compare=2021-regional-plan).

## Expected Outcome

You can determine the Regional Plan 2021 land-use zone of a plot, check whether a Taluka Plan, Outline Development Plan, or Section 39A zone modification applies, and visually compare zoning colors against actual ground conditions.

## Common Mistakes

- **Viewing the Regional Plan at 100% opacity without satellite context:** At full opacity, it is easy to miss whether a zoned area is currently dense forest, paddy field, or built-up land. Always blend opacity or use the `compare` slider.
- **Ignoring Outline Development Plans (ODPs) in urban planning areas:** Where a notified ODP or Town Planning Scheme applies (such as Panaji, Mapusa, Margao, or Vasco), check `2011-outline-plan` or newer official TCP notifications in addition to `2021-regional-plan`.
- **Missing recent spot conversions or corrections:** Official zoning can change through Gazette notifications (such as Section 39A or Section 16B/17(2) corrections). Always verify the latest status with the Goa TCP Department before acting on zoning information.

## Official Links and Resources

- **Goa Town & Country Planning (TCP) Department:** [https://tcp.goa.gov.in/](https://tcp.goa.gov.in/)
- **URL Swipe Comparison (`?compare=`):** [docs/API.md](../API.md)
- **Amche Atlas Goa Layers Overview:** [docs/1_intro.en.md](../1_intro.en.md)
- **Goa Foundation Public Workshop:** [Instagram Highlight](https://www.instagram.com/goa.foundation/p/DSCGElMDP00/)

---

[← Previous: Finding a Property Using a Survey Number](./04-finding-property-survey-number.md) | [Course Overview](./README.md) | [Next: Understanding Slope and CRZ Information →](./06-slope-and-crz.md)
