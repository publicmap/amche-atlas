# Module 6: Understanding Slope and Coastal Regulation Zone (CRZ) Information

[← Previous: Regional Plans & Restrictions](./05-regional-plans-restrictions.md) | [Course Overview](./README.md) | [Next: Importing Printed Maps Using MapWarper →](./07-importing-printed-maps-mapwarper.md)

## Learning Objective

By the end of this module, you will be able to inspect hill-slope restrictions—including Regulated Development Slopes (RDS) and No Development Slopes (NDS)—as well as Coastal Regulation Zone (CRZ) and Coastal Zone Management Plan (CZMP) layers on Amche Atlas.

## Prerequisites

- Familiarity with searching plots ([Module 4](./04-finding-property-survey-number.md)), adjusting layer opacity ([Module 5](./05-regional-plans-restrictions.md)), and tilting into 3D terrain ([Module 2](./02-navigating-the-map.md)).

## Step-by-Step Instructions

### Part A: Inspecting Slope Zoning (RDS & NDS)
1. Open [https://amche.in/?atlas=goa](https://amche.in/?atlas=goa) and navigate to a hilly village or plot.
2. In the **Layer List** under **Regulatory**, enable:
   - `slope` (**Slope Zoning**): A slope-classification grid computed from NASA NASADEM 30m (state-wide) and ISRO CartoDEM 2.5m (for Bardez taluka).
   - `plot-slopes` (**Plots with No Development Slopes**): Highlights survey plots where at least 25% of the plot area falls under No Development Slopes (gradient greater than 1:4, or 25% slope).
3. Click any highlighted plot in `plot-slopes` to open the **Feature Inspector**, which reports:
   - **RDS-1 % (10–20% slope)** and **RDS-2 % (20–25% slope)** — Regulated Development Slopes.
   - **NDS-1 % (25–35% slope)** and **NDS-2 % (35%+ slope)** — No Development Slopes.
   - **NDS Area (m²)** and **Total Area (m²)**.
4. Tilt the map into 3D (`Shift + Arrow Left/Right` or two-finger drag) with 3D terrain enabled to visualize the hillside gradient alongside the slope overlay.

### Part B: Inspecting Coastal Regulation Zone (CRZ / CZMP) Layers
1. Navigate to a coastal village, estuary, or khazan area (such as Anjuna, Benaulim, Aldona, or Divar).
2. In the **Layer List**, toggle the coastal layers you need:
   - `2019-czmp-lines` (**CZMP 2019 Hazard Lines**): Shows the High Tide Line (HTL), Low Tide Line (LTL), and Composite Hazard Line.
   - `2019-czmp-khazan` (**Draft Goa CZMP 2019 Khazan Lands**): Highlights low-lying tidal khazan lands.
   - `draft-2019-czmp` (**Draft Goa CZMP 2019 (1:4K)**) and `draft-2019-czmp-landuse` (**Draft Goa CZMP 2019 Coastal Landuse Map (1:25K)**): Detailed coastal zoning sheets prepared under the CRZ 2019 Notification.
   - `2011-czmp` (**Notified Goa CZMP 2011**): The previously notified CZMP 2011 maps for comparison.
3. Keep `plots` enabled on top of the CRZ layers so you can see whether a parcel crosses the HTL setback, hazard line, or khazan boundary.

## Practical Example

**Check both hillside slope and coastal restrictions:**

1. **Slope check:** Open [https://amche.in/?atlas=goa&layers=plots,slope,plot-slopes,mapbox-satellite&terrain=1.5](https://amche.in/?atlas=goa&layers=plots,slope,plot-slopes,mapbox-satellite&terrain=1.5). Zoom into a plateau edge (for example, around Alto Porvorim or Guirim) and click a colored circle from `plot-slopes` to read its NDS percentage.
2. **Coastal check:** Open [https://amche.in/?atlas=goa&layers=plots,2019-czmp-lines,2019-czmp-khazan,draft-2019-czmp,mapbox-satellite](https://amche.in/?atlas=goa&layers=plots,2019-czmp-lines,2019-czmp-khazan,draft-2019-czmp,mapbox-satellite). Zoom into a coastal stretch (for example, Benaulim or Aldona) and inspect how the HTL and khazan boundaries align with survey plots.

## Expected Outcome

You can identify whether a plot has Regulated or No Development Slopes, read its steep-slope area breakdown, and check whether coastal plots intersect CRZ hazard lines, CZMP 2011/2019 zones, or khazan lands.

## Common Mistakes

- **Confusing percent slope with degrees:** A 25% slope (1:4 gradient) is approximately 14 degrees, not 25 degrees. The `plot-slopes` inspector reports slope bands in **percentage gradient** (`10-20%`, `20-25%`, `25-35%`, `35%+`).
- **Relying solely on 30m satellite elevation for small plots:** NASA NASADEM has a 30 m × 30 m grid resolution, which can smooth over small cliffs or terraces. For legal determinations, a physical contour survey by a licensed surveyor is required.
- **Mixing up Draft CZMP 2019 and Notified CZMP 2011:** Always check the layer title in the Layer List (`draft-2019-czmp` vs. `2011-czmp`) so you know whether you are reading a draft map or a notified plan.

## Official Links and Resources

- **Goa Town & Country Planning (TCP) Department:** [https://tcp.goa.gov.in/](https://tcp.goa.gov.in/)
- **Amche Atlas Available Regulatory Layers:** [docs/1_intro.en.md](../1_intro.en.md)
- **South Goa Community Workshop (Benaulim):** [Instagram Recap](https://www.instagram.com/p/DUfkTBQjAdR/)
- **Amche Atlas Live App:** [https://amche.in](https://amche.in)

---

[← Previous: Regional Plans & Restrictions](./05-regional-plans-restrictions.md) | [Course Overview](./README.md) | [Next: Importing Printed Maps Using MapWarper →](./07-importing-printed-maps-mapwarper.md)
