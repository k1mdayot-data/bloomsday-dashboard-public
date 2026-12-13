# Bloomsday results: data dictionary (public file)

File: `datasets/bloomsday/results.parquet`
One row = one finisher in one year of the race, 2001-2026 (1,016,823 rows, 9 columns).
Coverage: mostly U.S. participants (98.4%) and Canada (1.5%, mostly AB and BC), with under
0.1% from other countries or unknown. The dashboard shows the file's two placeholder country
values as one country, "Other / unknown" (see `country` below). Elite and international
fields are not fully included.

| Column | Type | Meaning |
|---|---|---|
| year | integer | Race year, 2001 to 2026 |
| gender | text | F, M, or U (unspecified, 2026 only) |
| age_group | text | Under 5, 5-9, 10-14, 15-19, then decades to 70-79, 80+, or Unknown (39 rows with no age). The Under 5 group includes strollers. Their finish time usually matches the adult pushing them, so leave this group out of finish-time analysis. |
| city | text | Home city, cleaned: upper case, every run of punctuation and spaces turned into one space, then trimmed. Different spellings (MT VERNON vs MOUNT VERNON) stay separate. Cities with fewer than 10 rows in the whole file are replaced by `OTHER (SMALL PLACE)`. Empty for 11 rows. |
| state | text | State or province code in upper case. Some values are not standard codes. Values with fewer than 5 rows in the whole file are replaced by `OTHER`. ZZ is kept as is. Empty for 45 rows. |
| country | text | Derived from state: US, CA, other country codes, or one of two placeholders: `International (other)` (state code ZZ, 316 rows) and `Unknown` (445 rows). The file keeps both values, but the model's `home_country` (and so the dashboard's Home country filter, charts and tooltips) combines them into one value, `Other / unknown` (761 rows). It is not a real country. |
| finish_seconds | integer | Finish time in seconds. Chip timing began in 2006, so times before 2006 are likely gun time and are not directly comparable with later years. |
| era | text | in_person or virtual. Virtual = 2020, 2021 (fully virtual races due to the pandemic), and the virtual part of 2022. The 2022 virtual runners were identified during cleaning, before this public file was made, as the 2022 rows with no finishing place (inferred; no source column says virtual; 5,275 rows vs 5,276 in Bloomsday's table). |
| local_area | text | Spokane area, for Washington rows only: `Spokane County` or `Elsewhere in Washington`. Empty for rows whose state is not WA (200,093 rows). Spokane County means the home city matches a list of common spellings and typos of Spokane County places, so it is approximate. **local_area was computed from the fuller private data before small places were grouped**: the state was upper-cased and trimmed, and the city was cleaned the same way as `city` but before cities with fewer than 10 rows became `OTHER (SMALL PLACE)`. So rare spellings of Spokane County places still count as Spokane County, even though their `city` now says `OTHER (SMALL PLACE)`. Counts: Spokane County 607,697, Elsewhere in Washington 209,033 (816,730 WA rows). Use this column, not `city`, for the Spokane area. |

There is no ID or key column. Rows are in a random order (shuffled with a fixed seed), so the
order of rows says nothing about bib numbers or finishing order.

## Other files

| File | Rows | Meaning |
|---|---|---|
| `datasets/bloomsday/weather.parquet` | 24 | Race-day weather, one row per in-person year (no 2020 or 2021). Columns: year (integer), race_date (date, first Sunday of May), temp_high_f, temp_low_f (°F), precip_in (inches, whole day), wind_max_mph (mph, 10 m). Modeled weather (ERA5 reanalysis via the Open-Meteo archive API) for the grid cell nearest the Spokane area, not station readings. No personal data. Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). |

## What was removed or grouped, and why

This file was minimized from a fuller private file, to lower the chance that anyone could
pick out a single person.

| Removed or changed | Why |
|---|---|
| Names and bib numbers | Never included. They identify people directly. |
| Runner ID (a key linking the same runner across years) | It would let anyone follow one person's results year by year. |
| Row number | Not needed, and a row number could follow the original file's order. |
| Overall finishing place | Place plus year points to one exact result. The time is enough for the charts. |
| Exact age | Replaced by the age group, which the charts already use. |
| Stroller flag | Same as the Under 5 age group, so not needed. |
| Wheelchair flag | A small, sensitive group that could point to individuals. It was also recorded only from 2020 on. |
| Perennial flag | Perennials are a small, publicly known group, so the flag could point to individuals. |
| Data-quality flag | Internal cleaning note, not needed for the charts. |
| Rare cities (fewer than 10 rows) grouped as `OTHER (SMALL PLACE)` | A tiny town plus year, gender and age group can point to one person. |
| Rare state values (fewer than 5 rows) grouped as `OTHER` | Same reason. These are mostly typos or unusual codes. |
| Row order shuffled | So row order cannot be used to recover bib or finish order. |

Effect on the dashboard: totals, in-person/virtual counts, median times, country counts,
the top states and the Spokane area filter are unchanged. The Spokane area filter uses
`local_area`, which was computed before small places were grouped, so the 77 Washington rows
with rare spellings of Spokane County places still count as Spokane County. The top cities
chart leaves out the `OTHER (SMALL PLACE)` group, so in some states it shows fewer than 15
cities, or a few different cities, compared with the fuller private data.

## Notes

- Virtual results (2020, 2021, and the virtual part of 2022) are not comparable to in-person results.
- The 2020 and 2021 year labels are kept as received. Their row counts (23,029 and
  21,149) do not match Bloomsday's published finisher table (20,999 and 23,029); the cause
  is unconfirmed.
- Counts may differ slightly from Bloomsday's published totals.
- Unplaced rows in 2023-2026 (about 2,100-3,500 per year) were not classified as
  virtual or in-person. They are counted as in_person.
- Chip timing began in 2006, so times before 2006 are likely gun time and are not directly comparable with later years.
- Time statistics in the model (median and average finish time) use in-person rows and leave
  out the Under 5 group (Unknown age is included): 949,058 rows with no filters.
