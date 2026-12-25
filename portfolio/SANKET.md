<table>
<tr>
<td width="40%" valign="top">

<img src="sanket-cover.jpg" alt="SANKET home page: One slope. One signal." width="100%">

</td>
<td width="60%" valign="top">

# SANKET – Landslide Early Warning System

Developed a web platform that warns district officers when rainfall makes a hillside likely to slide. It monitors 105 landslide hotspots across 21 Indian districts using live weather and terrain data.

**Key Components:**

- **Landslide Confidence Model:**<br>
  Trained a gradient-boosted model on 948 recorded landslides in India, using rainfall, soil moisture, temperature, wind and terrain.

- **Live Risk Dashboard:**<br>
  Compares recent rainfall with published regional thresholds and shows each district as Normal, Watch, Warning or Danger on a map.

- **Road Blockage Detection:**<br>
  Applied a pretrained image segmentation model to field photos to estimate how much of a road is blocked.

- **Field Reporting:**<br>
  Lets field officers report cracks, slides and blocked roads with a photo and GPS location, even without a network connection.

Implemented a FastAPI backend and a React frontend, with role-based sign-in through Supabase and admin approval for new accounts. Trained the model on 2007–2016 events and tested it only on 2017–2024 events, so the score reflects years it had never seen.

**Result:** Built and deployed a working early-warning system. The model reached a ROC-AUC of 0.88 on unseen events, compared with 0.85 for the rainfall threshold rule alone.

<a href="https://sanket-2-two.vercel.app"><kbd>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Check it out!&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</kbd></a>

</td>
</tr>
</table>
