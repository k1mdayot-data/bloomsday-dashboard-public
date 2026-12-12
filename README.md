# Bloomsday Results Dashboard, 2001-2026

An interactive dashboard of Bloomsday (Spokane, Washington) race results, built for a Gonzaga University MSBA data course. Pick race years, age group, gender, home country, home state or province, and (for Washington) Spokane area, and the charts update.

**Live dashboard:** https://k1mdayot-data.github.io/bloomsday-dashboard-public/ (link works once GitHub Pages is switched on)

## Where the data came from

The raw results file was given to me by a contact at Bloomsday for this class project. This is a student project. It is not an official Bloomsday product, and Bloomsday has not reviewed or endorsed it.

## What is in this repo, and what is not

- `datasets/bloomsday/results.parquet` is a minimized public file with 1,016,823 results and 9 columns: year, gender, age_group, city, state, country, finish_seconds, era, local_area. See `data_dictionary.md`.
- **No names, bib numbers, place numbers or runner IDs are published.** The raw file and anything that could link rows to people stay out of this repo.
- Ages are grouped. Cities with fewer than 10 results are grouped as "OTHER (SMALL PLACE)", and states with fewer than 5 results as "OTHER".
- Row order is shuffled within each year, state, city, gender and age group, so the file's order carries no information.
- Even without names, a combination of year, gender, age group, home city and finish time can point to one person. Please use the data for patterns and do not try to identify individuals. 

## Things to know when reading the charts

- 2020 and 2021 were virtual races, and 2022 was partly virtual. Time statistics use in-person years only, and ages 5 or unknown. Medians are used, not averages.
- Chip timing started in 2006, which is marked on the median time chart. See `CHIP_TIMING_NOTE.md`.
- Finishers are mostly from Washington (about 80%). About 98.4% of results are from the U.S., 1.5% from Canada, and under 0.1% are other or unknown.
- Counts here may differ from Bloomsday's published tables. The dashboard counts the rows in the file I was given.

## How it was built

- Data cleaning and the semantic model were written with DuckDB and Malloy (`datasets/bloomsday/*.malloy`), with a custom React dashboard page (`dashboards/overview.jsx`) and Vega-Lite charts, using `malloyyo`.
- The site runs entirely in the visitor's browser (DuckDB-WASM), so there is no server. The first visit downloads about 13 MB, and later visits are faster.
- Code was written with Claude Code on a Google Cloud VM. `PROMPTS.md` shows the key prompts and what went wrong along the way.

## Run it yourself

Install `malloyyo`, then from this folder run `malloyyo dashboard dev -C datasets/bloomsday` and open http://localhost:4173.

## Credits

Palette inspired by Bloomsday's colors.
