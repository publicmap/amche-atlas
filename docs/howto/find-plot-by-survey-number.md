# How to find a plot by survey number

This guide shows how to locate a land plot in Goa on [amche.in](https://amche.in) using its **village** and **survey number**, and how to see the plot's boundary and land record details.

Part of the training material for [#196](https://github.com/publicmap/amche-atlas/issues/196).

## What you need

- The **village name** where the plot is (for example `Verlem`).
- The **survey number**, and the **subdivision** if there is one. These are usually written together as `survey/subdivision`, for example `1/2-A`. You can find them on a Form I & XIV, a sale deed, or a tax receipt.
- A phone or computer with an internet connection.

Plot search works for Goa only.

## Steps on a computer

1. **Open the Goa atlas.** Go to [amche.in/?atlas=goa](https://amche.in/?atlas=goa). The first time you open it, the site downloads the plot index in the background (about 3.5 MB), so give it a few seconds.

2. **Click the search box** at the top of the map, or press `/` on your keyboard. A row with two fields, **Village** and **Survey no.**, appears just below the search box.

3. **Pick the village.** Click **Village** and start typing the name, then choose it from the list. Each village is shown with its taluka, for example `Verlem — Sanguem`. Some village names exist in more than one taluka, so pick the one in the right taluka. The map moves to the village once you choose it.

   If you have already zoomed in on an area, the village at the centre of the map may be filled in for you. Check that it is the right one before you go on.

4. **Type the survey number** in **Survey no.**, for example `1/2-A`. Matching plots appear in a list below as you type, such as `Verlem — Survey 1/2-A — Sanguem`, and pins show where they are on the map.

   You don't have to type the whole number. Typing `1` lists survey 1 and its subdivisions first, and `1/` narrows it down further. At most five matches are shown at a time, so keep typing if you don't see your plot.

5. **Choose your plot** from the list, or press `Enter` to take the first match. The map zooms in to the plot and drops a marker on it.

6. **Read the plot details.** Click inside the plot boundary on the map. A panel opens with the survey number, occupant name, village, taluka and area from the **Survey Plot Boundaries** layer, and it requests the land record from Goa Bhunaksha. The panel also links to Goa Land Record, Form I & XIV and the Property Register, where you can get official copies.

## Steps on a phone

1. Open [amche.in/?atlas=goa](https://amche.in/?atlas=goa) and tap the search box at the top.
2. Tap **Village**. A sheet slides up from the bottom. Type part of the village name and tap the right village and taluka.
3. Tap **Survey no.** (it only becomes active once a village is chosen). Type the survey number, then tap your plot in the list.
4. The map zooms to the plot. Tap inside the plot boundary to see its details.

## Tips

- **Different ways of writing the number all work.** `1/2-A`, `1 2-A` and `1-2A` find the same plot, and capital or small letters don't matter.
- **Small spelling mistakes in the village name are fine.** Typing `verlam` will still find Verlem.
- **You can also type in the main search box**, for example `Verlem 1/2-A`, if you prefer one line. Use the Village and Survey no. fields when a village name exists in more than one taluka.
- **Plot boundaries only show when you are zoomed in.** If you can't see the outlines, zoom in closer, and check that **Survey Plot Boundaries** is switched on in the layer list.
- **Share the plot.** Once you have found it, copy the page address from your browser, or use the Share button, to send someone a link to the same view.

## If something goes wrong

| Problem | What to try |
| ------- | ----------- |
| The Village and Survey no. fields don't appear | Make sure the address has `?atlas=goa`. Plot search is not available on the other atlases. |
| "No matches found" | Check the village and taluka, then try typing only the survey number without the subdivision. |
| The plot I found is in the wrong place | Check you picked the village in the right taluka. |
| No occupant or land record details | The Bhunaksha record can take a few seconds to load, and sometimes the government site is down. Use the links in the panel to check it there. |

## Please note

The map and plot details come from the Department of Land Records, OneMap Goa GIS and Goa Bhunaksha, and are for information only. For any legal or official purpose, get a certified copy from [Goa Online](https://goaonline.gov.in/) or the [Directorate of Settlement & Land Records](https://dslr.goa.gov.in/f114new.aspx).

## See also

- [Atlas controls](../2_controls.en.md) for moving, zooming and tilting the map
- [Cadastral search technical notes](../CADASTRAL-SEARCH.md) for how plot search works behind the scenes
