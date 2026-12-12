# PROMPTS.md

Prompts I used with Claude Code (on a Google Cloud VM) to build the Bloomsday results dashboard, with notes on why each mattered. Privacy rule in every prompt: no runner names are printed, quoted, or written to any file or published. The raw CSV stays in `data/raw/` (git-ignored) and is never committed.

Note: this is the public version. Raw file paths, raw column headers and some details were removed or generalized. The reports named in the prompts (PROFILE.md, CLEANING_REPORT.md and so on) are in my private working repo and are not published. Numbers inside prompts are from the time I wrote them. The final dashboard shows 1,016,823 results and a median finish of 1:58:19 (15:52 per mile).

**Workflow:** I paste a prompt into Claude Code, it saves a report (`.md`, no names), I read the report, check the dashboard in a browser, and push to GitHub.

## The five key prompts

### 1. Profile the raw data before touching it

**Why it mattered:** Look first, fix later. The profile found the ragged rows, the time formats, and the data quirks that shaped every later step. The privacy rules were added over three drafts after I realized the raw file has names.

```
I'm building a race results dashboard. The raw CSV is in a git-ignored folder (data/raw/) and must never be committed to git. Do not modify or delete it. Some columns contain personal names. Don't print or quote any values from the name columns, and don't write any names into any file. Only report counts and statistics about them. Using DuckDB, profile the file and show me: (1) the number of rows per year, (2) any lines that don't have the expected number of fields, with a few examples (leave out the name columns), (3) null or empty counts for each column, (4) the distinct values of the gender, wheelchair and perennial-runner columns, (5) min and max of age, (6) a sample of finish time formats, including how many have two colon-separated parts versus three, and (7) whether the name format looks consistent across years (for example, a comma, extra spaces, or all caps), without showing any actual names. Don't fix anything yet. Just report. Save the findings in PROFILE.md, with no names in it.
```

### 2. Write a repeatable cleaning script with an anonymous runner key

**Why it mattered:** This turned the raw CSV into a name-free Parquet file. The `runner_key` lets me count repeat runners without publishing names. The salt lives outside the repo.

```
Using what you found in PROFILE.md, write a repeatable DuckDB cleaning script (saved in a scripts/ folder; it must contain no actual names) that reads the raw CSV in data/raw/ with proper CSV quote handling and writes a Parquet file for the dataset (use the datasets/ folder structure and the malloyyo skills; zstd compression; sorted so that unchanged input gives an identical file). Requirements: (1) lower_snake_case column names, year as integer. (2) finish_seconds from the finish time column: two colon-separated parts = MM:SS, three parts = H:MM:SS; flag finish times over 5 hours or under 20 minutes in a data_flag column. (3) Normalize gender (m to M; keep U as is). (4) age: set 0 to null and add an age_flag; add age_group. (5) Keep overall_place as nullable; don't invent values. (6) Boolean wheelchair and perennial. (7) Clean city (text before the first comma, trimmed) and keep state; add country = 'US'. (8) Add an era column: 2020 and 2021 as 'virtual_or_special', all others 'in_person' (I'll confirm this with Bloomsday). (9) Build an anonymous runner_key from fields that identify a person, with randomized integers produced with a random salt stored outside the repository, never alphabetical. (10) The published Parquet must contain NO name columns. Before writing anything to disk, show me the plan. After running, show me the row count per year, column names and types, how many distinct runner_keys there are, and how many runners appear in 3+ years. Never print names.
```

(The runner key was used only in my private working copy to count repeat runners. It is not in the public data file.)

**Follow-up (corrections from my own knowledge of the race):**

```
(2) finish_seconds from the finish time column: two colon-separated parts = MM:SS, three parts = H:MM:SS. Flag finish times under 20 minutes or over 5 hours in a data_flag column as "review", but keep every row.
(4) Keep age exactly as given, including age 0, because babies in strollers are real participants. Add age_group with a separate 'Under 5' group, and add is_stroller_age (true for age under 5), so finish-time analysis can exclude them. Don't null out age 0.
Save the report you just showed me to CLEANING_REPORT.md in the project root. Make sure it contains no names or any values from the name columns.
```

### 3. Check an assumption: is the data really U.S.-only?

**Why it mattered:** The script set `country = 'US'` on every row. I suspected some runners were from elsewhere. This prompt checked the assumption and found Canadian provinces and a few other countries.

```
The cleaning script currently sets country = 'US' on every row, which is an assumption. Check it. Report the distinct values of the state column with row counts, and list any that are not one of the 50 U.S. states, DC, or a U.S. territory (for example Canadian provinces, country names, or other codes). For those, report how many rows and how many distinct cities, without showing any names. Also report how many rows have an empty state. Then change the script so country is derived from the data: 'US' for U.S. states, DC, and territories, a country code where the state field clearly identifies one (for example Canadian provinces), and 'Unknown' where it can't be determined. Re-run the build and confirm the row count is still 1,016,823. Update CLEANING_REPORT.md with the results.
```

### 4. Build the Malloy semantic model

**Why it mattered:** The model is what makes the dashboard trustworthy. The catches are written into the descriptions, the time measures exclude virtual years and stroller ages, and raw columns are hidden.

```
Build the Malloy semantic model for datasets/bloomsday/ on results.parquet. Add readable dimensions (decade, age_group, gender label, home state and country, is_local for Spokane County cities, is_in_person from era). Add these measures: finisher_count, runner_count (distinct runner_key), median_finish_seconds and avg_finish_seconds. The two time measures must only use in-person years, exclude stroller-age rows (age under 5), and say so in their descriptions. Add pct_female, pct_wheelchair, and pct_perennial. Give every public field a #" description in plain English, including the catches (virtual 2020-2021 era, stroller ages, merged runners, mostly U.S. and Canada, missing overall place). Make raw or redundant columns internal using access modifiers, and export only the sources people should use in index.malloy. After each change, run malloyyo lint and a few test queries, and check that finisher_count totals 1,016,823. Save a short summary of what you built and what the tests showed to MODEL_REPORT.md, with no names.
```

(runner_count and the runner key exist only in the private model. The public model has no runner IDs.)

### 5. Polish the dashboard after viewing it in a browser

**Why it mattered:** Two rounds of fixes came from looking at the page, not from the lint report. I combined all the remaining fixes into one prompt because they edit the same file. The prompt asks Claude Code to check what the dashboard tool supports first, and gives a fallback for each change, so it doesn't stall or silently skip anything.

```
Make the following changes to the overview dashboard in datasets/bloomsday/dashboards/overview.malloy (and results.malloy / givens.malloy only if needed). Use no names anywhere, and do not touch data/raw/.

STEP 0: Use yo_help to check the malloyyo dashboard documentation. Find out whether a filter or tile can be hidden based on another filter's value. Write down what is supported, then continue without waiting. Where hiding is not supported, use the fallback given in each item.

A. Tooltips
1. Restore hover tooltips on every chart: year, group or series, value, and race format where relevant. On the median finish time chart the tooltip shows h:mm:ss (see C).

B. Age group mix colors
2. Use a clearly distinct color for each age group, like the earlier version's varied palette, but with no repeated colors. Put the legend in age order (Under 5, 5-9, 10-14, 15-19, 20-29 ... 80+) and use neutral gray for Unknown.

C. Friendly finish times
3. The "Median finish" KPI becomes h:mm:ss (for example 1:58:30) and is labeled "Median finish time."
4. On the median finish time chart, format the axis ticks as h:mm and the tooltip as h:mm:ss. Keep the underlying value in seconds for sorting and scaling.
5. Optional: add a "Median pace (min per mile, estimated)" KPI using the 12K distance of about 7.46 miles. Label it clearly as an estimate.
6. Keep the same exclusions (in-person years only, ages 5 and up) and keep them noted on the tiles.

D. Spokane filter
7. Rename the "Spokane County?" filter to "Spokane area," with the options "Spokane County" and "Elsewhere in Washington." Show it only when Home state is WA. If hiding isn't supported, keep it visible and label it "Spokane area (Washington only)."

E. Hide charts that don't make sense
8. Hide these charts, or replace them with a one-line message if hiding isn't supported:
   - Gender share over time, when a single gender is selected.
   - Age group mix, when exactly one age group is selected.
   - Top states, when a single state is selected. If possible, show the top 15 cities in that state instead.

F. Test and report
9. Make the changes one at a time and run malloyyo lint after each one.
10. Test the filtered cases: no filters (the overall median must be 7,107 seconds, which is 1:58:27, and finishers 1,016,823), and Female + 40-49 + US + WA + 2018-2026. Also test a single age group, a single state other than WA, and Under 5 only.
11. Save a short summary to DASHBOARD_REPORT_2.md. It should cover what changed, what the docs said is supported, which fallbacks were used, and the test results. Say clearly if anything didn't work rather than skipping it.
```

**Result:** Claude Code checked the docs first and found that no tag can hide a filter or tile, so it used a custom component (`overview.jsx`) instead. The Spokane area filter now shows only when the state is WA, and the gender share, age mix and top-states charts hide for single selections (top states becomes top cities). It also restored tooltips, gave the age chart 11 distinct colors with gray for Unknown, and showed median finish time as h:mm:ss (1:58:19 overall) plus an estimated pace of 15:52 per mile. All tests matched the earlier totals (1,016,823 finishers). The hover cards could only be checked in a live browser. Known limit: city names are grouped as typed, so a few places split across spellings.

## Supporting prompts

### Fix era, the ZZ country code, and remove identifying columns

```
Make these changes to the cleaning script and re-run the build, confirming the row count is still 1,016,823: (1) Change the era value 'virtual_or_special' to 'virtual' for 2020 and 2021, since both races were fully virtual. (2) Assign the state code 'ZZ' to a country value of 'International (other)' instead of 'Unknown'. (3) Remove the race-number column from the published Parquet and add a plain row_id integer as the unique ID. Also remove the text finish time column, since finish_seconds has the same information. (4) Make sure there are still no name columns. Update CLEANING_REPORT.md and COUNTRY_CHECK.md with the new counts, and tell me which columns the Parquet now has. Don't print names.
```

### Save the country check to a file

```
Save everything you just reported to COUNTRY_CHECK.md in the project root. Include the distinct state values with row counts, the non-U.S. values with their row counts and number of distinct cities, the number of rows with an empty state, and a before-and-after row count. Counts and statistics only. Do not include any names or values from the name columns.
```

### First dashboard page

```
Build the first dashboard page for datasets/bloomsday/ using the Malloy model and givens, following the malloyyo skills. Tag the dashboard with # artifact title="..." as malloyyo requires. Filters (givens): age_group (multi-select), gender_label (dropdown), home_country (dropdown), home_state (dropdown that narrows when country changes), is_local (dropdown or checkbox), and a race year range slider. Charts, all using every filter: (1) finishers by year, with 2020-2021 clearly marked as virtual, (2) median finish time by year split by gender, in-person years only, (3) age group mix by year, (4) gender share over time, (5) top home states and provinces by finishers. Add plain-English chart titles and short notes about the catches (virtual years, stroller ages, merged runners, mostly U.S. and Canada). Use no names. Run malloyyo lint and test every chart's query. Save a summary to DASHBOARD_REPORT.md.
```

### Fix problems found in the browser

```
Fix these issues on the overview dashboard, then run malloyyo lint, test the queries, and tell me what changed. (1) The finishers-by-year chart is cut off at 2022 with "Showing limited results." Raise or remove the row limit on every tile so all 26 years show, and check that no chart is truncated. (2) Remove the raw field-name tile titles (finishers_by_year and so on) and use readable titles. Replace raw axis labels (year_label, race_year, state_label) with readable ones like "Race year" and "Home state or province." (3) On the median finish time chart, break the lines at 2020 and 2021 so they don't connect 2019 to 2022. Label the "Unspecified" series clearly, or exclude it with a note that it only appears in 2026. (4) On the age-mix chart, use an ordered color scale from youngest to oldest, order the legend by age, and give "Unknown" a neutral gray so no two groups look alike. (5) On the top states chart, make the smaller states visible: either use a log scale or show the top 15 excluding Washington, with Washington's total noted in the text. (6) Make the page title and description dark enough to read, and shorten the KPI labels so they aren't cut off. (7) Confirm that every filter starts at All or the full range on a fresh load. (8) Add autorun=false so there's an Apply button, since the median calculation is slow. Don't use any names.
```

## Later rounds (summaries, not verbatim prompts)

- **Speed.** The dashboard took about 35 seconds to load. I asked Claude Code to measure where the time went. It found that one filter expression written with many "|" alternatives was recompiled on every query, which cost about 3.3 seconds each time. Rewriting it as an "in (...)" list gave about a 10x speedup with identical results. Malloy now prints a style warning for it, and I leave the warning alone on purpose.
- **Privacy.** A re-identification audit showed that most rows are unique by year, gender, age and finish time. I tested several ways to generalize the data (rounding times, grouping places) and none reached a safe group size without making the charts meaningless. So I removed every linkage field, grouped small places, shuffled the rows, kept the private data private, and published only a minimized file.
- **Publishing.** I asked Claude Code to build the static site and test it. It found that the build tool only copies a data file when the model reads it with duckdb.table(), and my model used duckdb.sql(), so the published site would have had no data. It fixed that and also sorted the file, which halved its size.

## One thing the AI got wrong

**The first dashboard passed lint but was visibly broken.** Claude Code reported that lint passed and the queries tested fine. But when I opened the page in a browser, the finishers-by-year chart stopped at 2022 with "Showing limited results." The tiles also showed raw field names like `finishers_by_year`, the title was too faint to read, and Home country was set to US by default. The report itself admitted the charts had not been viewed in a browser. Lint only checks that the queries compile, so it can't catch problems with how a chart looks.

I fixed it by looking at screenshots and writing specific follow-up prompts. One fix then caused another problem: the polish pass lost the hover tooltips, which I had to ask for again. The lesson is to check every change in the browser and to keep a list of what must still work, like tooltips and default filters.

**Related lesson (an assumption of mine, not the AI's):** My early prompt asked for `country = 'US'` and for age 0 to be nulled. Both were wrong for this race, because Canadian runners are about 1.5% of the data and babies in strollers are real participants. I caught both from knowing the event and wrote corrections in prompts 2 and 3.

**A second one, caught by checking.** When my finisher counts for 2020 and 2021 did not match Bloomsday's published table, Claude Code first suspected that the two years' labels were swapped, because the counts matched the other year. A test on runners' ages showed the labels were correct, so the mismatch is a difference between my file and the published table that I could not explain. I kept the labels and reported the difference rather than changing the data to match.
