# Module 4: Finding a Property Using a Survey Number

[← Previous: Finding a Property Using GPS](./03-finding-property-gps.md) | [Course Overview](./README.md) | [Next: Viewing Regional Plans and Development Restrictions →](./05-regional-plans-restrictions.md)

## Learning Objective

By the end of this module, you will be able to locate any cadastral plot across Goa's 426 revenue villages using the built-in Village + Survey Number search tool, inspect its boundaries, and handle duplicate village names or subdivision formats.

## Prerequisites

- The **Village name** and **Survey / Subdivision number** of the property (for example, from a Form I & XIV, sale deed, or panchayat notice).
- Basic familiarity with Amche Atlas ([Module 1](./01-introduction.md)).

## Step-by-Step Instructions

1. Open the Goa atlas at [https://amche.in/?atlas=goa](https://amche.in/?atlas=goa).
2. Click inside the **Search Box** at the top of the screen (or press `/` on your keyboard).
3. When the search box is focused on the Goa atlas, a dedicated **plot search row** appears directly above it with two inputs:
   - **Village:** A searchable dropdown covering Goa's 426 revenue villages. If you are already zoomed in to a village (zoom ≥ 13) with `plots` visible, this dropdown automatically defaults to the village at the center of the map.
   - **Survey no.:** Enter the survey number and optional subdivision (for example, `1`, `1/`, `1/2`, or `1/2-A`).
4. **Alternative free-text method:** You can also type the village name and survey number together directly in the main search box (for example, `Verlem 1/2`).
5. Review the matching suggestions in the dropdown below the search stack:
   - If two talukas share the same village name (for example, *Verlem* in Sanguem and *Verlem* in Quepem), the taluka is shown alongside each suggestion so you can pick the right one.
   - Small spelling typos in village names are automatically tolerated (e.g., `verlam 1/2` still suggests *Verlem*).
   - Different survey punctuation formats (`1/2-A`, `1 2-A`, `1-2A`) are normalized automatically.
6. Click the matching plot suggestion. Amche Atlas smoothly flies to the plot's center at **zoom level 18**.
7. Make sure the `plots` layer is enabled, then click inside the highlighted plot to inspect its details in the Feature Inspector.

## Practical Example

**Locate Survey No. `1/2` in Verlem village:**

1. Open [https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite](https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite).
2. Press `/` to focus the search box.
3. In the **Village** dropdown, select **Verlem** (noting the taluka shown next to the name), then type `1/2` in the **Survey no.** field—or type `Verlem 1/2` in the main search box.
4. Click the top matching result.
5. Wait for the map to fly to zoom 18, then click on the plot polygon to inspect its boundaries against the satellite image.

## Expected Outcome

You can quickly jump from a paper land record's village and survey/subdivision number directly to the exact parcel on Amche Atlas, without scrolling manually across the state.

## Common Mistakes

- **Searching only the village name in the main box:** Typing `Verlem` without a number searches general place names via Mapbox rather than querying the cadastral plot index. Either use the **Village** dropdown + **Survey no.** row, or include a number after the village name (e.g., `Verlem 1/2`).
- **Choosing the wrong taluka for duplicate village names:** Several villages in Goa share names across different talukas. Always check the taluka label in the dropdown before clicking.
- **Searching on a non-Goa atlas:** The Goa cadastral plot search is enabled only on the Goa atlas (`?atlas=goa`, which is the default on [amche.in](https://amche.in)). If you switched to another city or India atlas, switch back to Goa first.
- **Expecting legal ownership (Form I & XIV) inside the map:** Cadastral boundaries on Amche Atlas show parcel shapes and survey numbers for reference. For official occupant/tenant records (Form I & XIV), check the Government of Goa DSLR portal.

## Official Links and Resources

- **Goa Cadastral Search Technical Guide:** [docs/CADASTRAL-SEARCH.md](../CADASTRAL-SEARCH.md)
- **Goa Bhunaksha (Official Cadastral Map Portal):** [https://bhunaksha.goa.gov.in/bhunaksha/](https://bhunaksha.goa.gov.in/bhunaksha/)
- **Directorate of Settlement & Land Records (DSLR Goa):** [https://dslr.goa.gov.in/](https://dslr.goa.gov.in/)
- **Occupant Info Prior Art Reel:** [Instagram Demo](https://www.instagram.com/p/DM_gdHhTCPs/)

---

[← Previous: Finding a Property Using GPS](./03-finding-property-gps.md) | [Course Overview](./README.md) | [Next: Viewing Regional Plans and Development Restrictions →](./05-regional-plans-restrictions.md)
