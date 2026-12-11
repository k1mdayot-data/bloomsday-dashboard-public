# Chip timing caveat (2005-to-2006 drop in median finish time)

The median finish time drops between 2005 and 2006. The likely reason is that chip
timing began in 2006, so earlier times were probably measured from the starting gun.

Caveat text used in the model, the dashboard and the data dictionary:

> Chip timing began in 2006, so times before 2006 are likely gun time and are not directly comparable with later years.

## Where the caveat appears

- `datasets/bloomsday/results.malloy`: at the end of the descriptions for
  `finish_seconds`, `finish_minutes`, `median_finish_seconds`, `median_finish_minutes` and
  `avg_finish_seconds`. Only descriptions, not any logic.
- `datasets/bloomsday/dashboards/overview.malloy`: in the description of the
  `median_time_by_gender` query.
- `datasets/bloomsday/dashboards/overview.jsx`: the median finish time chart has a thin
  dashed coral line at 2006 labeled "Chip timing". The line appears only when the selected
  years include both 2005 or earlier and 2006 or later. The "About this data" note says:
  "Chip timing began in 2006, which likely explains the ~20-minute drop in median finish
  time between 2005 and 2006."
- `data_dictionary.md`: in the `finish_seconds` row and in the Notes.

## Current numbers (public file, no filters)

- Time statistics use in-person rows whose age group is not `Under 5`. Rows with an
  `Unknown` age group are included.
- That is 949,058 rows.
- Median finish time: 7,099 seconds (1:58:19).
