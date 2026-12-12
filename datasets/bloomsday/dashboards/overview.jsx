import React, { useEffect, useRef, useState } from "react";
import { Controls, Field, Given, VegaChart, filters, givenSpecs, useGiven, useOptions, useQuery } from "@malloyyo/dashboard";

// Layout and charts for the Bloomsday overview. Every query named here is
// defined in overview.malloy and applies all six filters. The Spokane area filter is shown only when Home state is WA. The dashboard uses
// autorun=false, so `givens` only changes when the viewer presses Apply.

// ---------- Colors (Bloomsday palette) ----------
// The page is always light (Cloud White), whatever the viewer's OS theme.
// Lilac leads. Text contrast on Cloud White: Asphalt 14.0:1, Sky 8.0:1,
// Basalt 7.9:1, Dark Lilac 6.4:1, Teal 4.5:1. Lilac Bloom itself is only
// 4.1:1, so it is never used for text (bars and lines only).
// Gold, Coral, Spring Meadow, Wisteria Mist and Granite fail as text: fills,
// lines, borders and shapes only.
const CLOUD_WHITE = "#F8F9FA";  // background
const ASPHALT = "#26282A";      // body text (Course Asphalt)
const BASALT = "#4A4E54";       // secondary text, axis labels (Basalt Canyon)
const GRANITE = "#D5D8DC";      // gridlines, borders (Bridge Granite)
const SKY = "#1E4D8C";          // Male line, state and city bars (Doomsday Sky)
const LILAC = "#8B6BB7";        // lead color: in-person bars, Female line (Lilac Bloom)
const DARK_LILAC = "#685089";   // titles, KPI numbers, Apply button, chip text (Lilac mixed 25% with black)
const WISTERIA = "#C8B6E2";     // card borders, decoration only (Wisteria Mist)
const LILAC_TINT = "#F1EDF8";   // selected filter chips (Wisteria Mist mixed 75% with white)
const TEAL = "#008080";         // Unspecified gender line, Under 5 band (Spokane River Teal)
const GOLD = "#F2A900";         // virtual bars (Pavilion Gold)
const CORAL = "#E85D4A";        // 2006 chip-timing marker (Finisher Coral)
const GOLD_TINT = "#FCEECC";    // virtual-years band (Gold mixed 80% with white)
const INK = ASPHALT;
const INK_2 = BASALT;
const GRID = GRANITE;

// Age groups, youngest to oldest: the 9 non-neutral palette colors plus two
// derived ones (Light Sky = Sky mixed 55% with white; Dark Lilac = Lilac mixed
// 25% with black). The order alternates light and dark and changes hue at every
// step, so neighbouring bands in the stack differ by at least 31 CIEDE2000 units
// in normal vision and in simulated protan, deutan and tritan vision. Basalt (a
// dark gray) sits at 10-14, far from Unknown (light Bridge Granite gray).
// The legend follows AGE_ORDER, not the alphabet.
const AGE_ORDER = [
  "Under 5", "5-9", "10-14", "15-19", "20-29", "30-39",
  "40-49", "50-59", "60-69", "70-79", "80+", "Unknown",
];
const AGE_COLORS = [
  TEAL,       // Under 5  Spokane River Teal  #008080
  GOLD,       // 5-9      Pavilion Gold       #F2A900
  BASALT,     // 10-14    Basalt Canyon       #4A4E54
  "#9AAFCB",  // 15-19    Light Sky (tint)
  SKY,        // 20-29    Doomsday Sky        #1E4D8C
  CORAL,      // 30-39    Finisher Coral      #E85D4A
  "#C8B6E2",  // 40-49    Wisteria Mist
  "#685089",  // 50-59    Dark Lilac (shade)
  "#78A240",  // 60-69    Spring Meadow
  "#2E4A36",  // 70-79    Ponderosa Pine
  LILAC,      // 80+      Lilac Bloom         #8B6BB7
  GRANITE,    // Unknown  Bridge Granite (neutral gray)
];

const config = {
  background: CLOUD_WHITE,
  font: "system-ui, -apple-system, Segoe UI, sans-serif",
  view: { stroke: null },
  axis: {
    labelColor: INK_2, titleColor: INK_2, labelFontSize: 11, titleFontSize: 12,
    titleFontWeight: 500, gridColor: GRID, domainColor: GRID, tickColor: GRID,
  },
  legend: { labelColor: INK, titleColor: INK_2, labelFontSize: 12, titleFontSize: 12, titleFontWeight: 500 },
};

const yearAxis = { title: "Race year", labelAngle: -45, labelPadding: 4 };

// ---------- Chart specs ----------
const finishersSpec = {
  config, width: "container", height: 260,
  mark: { type: "bar", tooltip: true, cornerRadiusEnd: 4 },
  encoding: {
    x: { field: "race_year", type: "ordinal", axis: yearAxis },
    y: { field: "finisher_count", type: "quantitative", title: "Finishers", axis: { format: "~s" } },
    color: {
      field: "race_format_label", type: "nominal", title: "Race format",
      scale: { domain: ["In person", "Virtual"], range: [LILAC, GOLD] },
      legend: { orient: "top" },
    },
    tooltip: [
      { field: "race_year", type: "ordinal", title: "Race year" },
      { field: "race_format_label", type: "nominal", title: "Race format" },
      { field: "finisher_count", type: "quantitative", title: "Finishers", format: "," },
    ],
  },
};

// Vega expressions for clock times. The value stays in seconds, so the axis
// scales and sorts on seconds; only the labels are formatted.
const two = (e) => `(${e} < 10 ? '0' : '') + ${e}`;
const HMM = `floor(datum.value / 3600) + ':' + ${two("floor(datum.value % 3600 / 60)")}`;
const HMS_CALC = (f) =>
  `floor(round(datum.${f}) / 3600) + ':' + ${two(`floor(round(datum.${f}) % 3600 / 60)`)} + ':' + ${two(`round(datum.${f}) % 60`)}`;

// Tick marks on whole 5, 10 or 15 minutes (in seconds), so the h:mm labels
// read 1:45, 1:50, 1:55 rather than the odd minutes Vega's "nice" seconds give.
function clockTicks(values) {
  const lo = Math.min(...values), hi = Math.max(...values);
  const step = hi - lo > 3600 ? 900 : hi - lo > 1500 ? 600 : 300;
  const ticks = [];
  for (let t = Math.floor(lo / step) * step; t <= Math.ceil(hi / step) * step; t += step) ticks.push(t);
  return ticks;
}

// The band, marker and their labels get one blank row of their own. Without it
// they inherit the chart's rows and are drawn once per row in the same spot,
// which makes the labels look doubled or bold.
const ONE_ROW = { values: [{}] };

function medianSpec(showVirtualBand, showChipMarker, ticks) {
  const lines = {
    transform: [{ calculate: HMS_CALC("median_finish_seconds"), as: "median_hms" }],
    mark: { type: "line", strokeWidth: 2, point: { size: 40, filled: true }, tooltip: true },
    encoding: {
      x: { field: "race_year", type: "quantitative", title: "Race year", scale: { zero: false, nice: false },
           axis: { format: "d", tickMinStep: 1 } },
      y: {
        field: "median_finish_seconds", type: "quantitative", title: "Median finish time (h:mm)",
        scale: { zero: false, domain: [ticks[0], ticks[ticks.length - 1]] },
        axis: { labelExpr: HMM, values: ticks },
      },
      color: {
        field: "gender_label", type: "nominal", title: "Gender",
        scale: { domain: ["Female", "Male"], range: [LILAC, SKY] }, legend: { orient: "top" },
      },
      // Male dashed, so the lines differ without color. Same field and title as
      // color, so Vega-Lite merges both into the one "Gender" legend.
      strokeDash: {
        field: "gender_label", type: "nominal", title: "Gender",
        scale: { domain: ["Female", "Male"], range: [[1, 0], [6, 4]] }, legend: { orient: "top" },
      },
      // One line per gender per segment, so 2019 and 2022 are never joined.
      detail: { field: "segment", type: "nominal" },
      tooltip: [
        { field: "race_year", type: "quantitative", title: "Race year", format: "d" },
        { field: "gender_label", type: "nominal", title: "Gender" },
        { field: "race_format_label", type: "nominal", title: "Race format" },
        { field: "median_hms", type: "nominal", title: "Median finish time (h:mm:ss)" },
      ],
    },
  };
  const layers = [];
  if (showVirtualBand) {
    layers.push(
      {
        data: ONE_ROW,
        mark: { type: "rect", color: GOLD_TINT },
        encoding: { x: { datum: 2019.5, type: "quantitative" }, x2: { datum: 2021.5 } },
      },
      {
        data: ONE_ROW,
        mark: { type: "text", color: INK_2, fontSize: 11, baseline: "top", dy: 4 },
        encoding: {
          x: { datum: 2020.5, type: "quantitative" },
          y: { value: 0 },
          text: { value: ["Virtual", "2020-21"] },
        },
      },
    );
  }
  // Thin marker where chip timing began: earlier times are likely gun time.
  if (showChipMarker) {
    layers.push(
      {
        data: ONE_ROW,
        mark: { type: "rule", color: CORAL, strokeWidth: 1.5, strokeDash: [4, 3] },
        encoding: { x: { datum: 2006, type: "quantitative" } },
      },
      {
        data: ONE_ROW,
        mark: { type: "text", color: INK_2, fontSize: 11, align: "left", baseline: "top", dx: 4, dy: 4 },
        encoding: {
          x: { datum: 2006, type: "quantitative" },
          y: { value: 0 },
          text: { value: "Chip timing" },
        },
      },
    );
  }
  if (!layers.length) return { config, width: "container", height: 260, ...lines };
  return { config, width: "container", height: 260, layer: [...layers, lines] };
}

const ageMixSpec = {
  config, width: "container", height: 300,
  mark: { type: "bar", tooltip: true, stroke: CLOUD_WHITE, strokeWidth: 1 },
  encoding: {
    x: { field: "race_year", type: "ordinal", axis: yearAxis },
    y: {
      field: "finisher_count", type: "quantitative", stack: "normalize",
      title: "Share of finishers", axis: { format: "%" },
    },
    color: {
      field: "age_group", type: "nominal", title: "Age group",
      scale: { domain: AGE_ORDER, range: AGE_COLORS },
      legend: { orient: "right" },
    },
    // Youngest on top, matching the legend read top to bottom.
    order: { field: "age_sort", type: "quantitative", sort: "descending" },
    tooltip: [
      { field: "race_year", type: "ordinal", title: "Race year" },
      { field: "age_group", type: "nominal", title: "Age group" },
      { field: "race_format_label", type: "nominal", title: "Race format" },
      { field: "age_share", type: "quantitative", title: "Share of the year", format: ".1%" },
      { field: "finisher_count", type: "quantitative", title: "Finishers", format: "," },
    ],
  },
};

const genderShareSpec = {
  config, width: "container", height: 260,
  mark: { type: "line", strokeWidth: 2, point: { size: 40, filled: true }, tooltip: true },
  encoding: {
    x: { field: "race_year", type: "quantitative", title: "Race year", scale: { zero: false, nice: false },
         axis: { format: "d", tickMinStep: 1 } },
    y: { field: "gender_share", type: "quantitative", title: "Share of finishers", axis: { format: "%" } },
    color: {
      field: "gender_series", type: "nominal", title: "Gender",
      scale: { domain: ["Female", "Male", "Unspecified (2026 only)"], range: [LILAC, SKY, TEAL] },
      legend: { orient: "top" },
    },
    // Female solid, Male dashed, Unspecified dotted: one merged legend (same field and title).
    strokeDash: {
      field: "gender_series", type: "nominal", title: "Gender",
      scale: { domain: ["Female", "Male", "Unspecified (2026 only)"], range: [[1, 0], [6, 4], [2, 2]] },
      legend: { orient: "top" },
    },
    tooltip: [
      { field: "race_year", type: "quantitative", title: "Race year", format: "d" },
      { field: "gender_series", type: "nominal", title: "Gender" },
      { field: "race_format_label", type: "nominal", title: "Race format" },
      { field: "gender_share", type: "quantitative", title: "Share of the year", format: ".1%" },
      { field: "finisher_count", type: "quantitative", title: "Finishers", format: "," },
    ],
  },
};

const statesSpec = {
  config, width: "container", height: 380,
  mark: { type: "bar", tooltip: true, color: SKY, cornerRadiusEnd: 4 },
  encoding: {
    y: { field: "state_label", type: "nominal", sort: "-x", title: "Home state or province" },
    x: { field: "finisher_count", type: "quantitative", title: "Finishers", axis: { format: "~s" } },
    tooltip: [
      { field: "state_label", type: "nominal", title: "Home state or province" },
      { field: "finisher_count", type: "quantitative", title: "Finishers", format: "," },
    ],
  },
};

// ---------- Tooltips ----------
// The runtime's Vega view has no tooltip plugin: on hover it only sets a
// `title` attribute on the chart's <svg>, which the browser shows late (or not
// at all inside the sandboxed frame). TipChart watches for that attribute,
// removes it, and draws the same text right away as a small card by the pointer.
const tipStyle = {
  position: "absolute", zIndex: 30, pointerEvents: "none", whiteSpace: "pre-line",
  background: CLOUD_WHITE, color: INK, border: `1px solid ${GRANITE}`, borderRadius: 6,
  boxShadow: "0 2px 8px rgba(0,0,0,0.15)", padding: "6px 9px", fontSize: 12, lineHeight: 1.45,
  maxWidth: 260,
};

function TipChart(props) {
  const wrap = useRef(null);
  const pos = useRef({ x: 0, y: 0, w: 0 });
  const [tip, setTip] = useState(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      pos.current = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
      setTip((t) => (t ? { ...t, ...pos.current } : t));
    };
    const onLeave = () => setTip(null);
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        const t = m.target;
        if (!t.hasAttribute || !t.hasAttribute("title")) continue;
        const text = t.getAttribute("title");
        t.removeAttribute("title"); // no second, native tooltip
        setTip(text ? { text, ...pos.current } : null);
      }
    });
    obs.observe(el, { attributes: true, attributeFilter: ["title"], subtree: true });
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      obs.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  const flip = tip && tip.x > tip.w - 240;
  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <VegaChart {...props} />
      {tip && (
        <div style={{ ...tipStyle, top: tip.y + 14, ...(flip ? { right: tip.w - tip.x + 14 } : { left: tip.x + 14 }) }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}

const citiesSpec = {
  config, width: "container", height: 380,
  mark: { type: "bar", tooltip: true, color: SKY, cornerRadiusEnd: 4 },
  encoding: {
    y: { field: "city_label", type: "nominal", sort: "-x", title: "Home city" },
    x: { field: "finisher_count", type: "quantitative", title: "Finishers", axis: { format: "~s" } },
    tooltip: [
      { field: "city_label", type: "nominal", title: "Home city" },
      { field: "finisher_count", type: "quantitative", title: "Finishers", format: "," },
    ],
  },
};

// ---------- Layout pieces ----------
const fmtInt = (n) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
const fmtPct = (n) => (n == null ? "–" : `${(n * 100).toFixed(1)}%`);
// Seconds -> "1:58:27" (h:mm:ss) and seconds -> "15:53" (m:ss).
const pad2 = (n) => String(n).padStart(2, "0");
const fmtHms = (sec) => {
  if (sec == null) return "–";
  const t = Math.round(sec);
  return `${Math.floor(t / 3600)}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}`;
};
const fmtMss = (sec) => {
  if (sec == null) return "–";
  const t = Math.round(sec);
  return `${Math.floor(t / 60)}:${pad2(t % 60)}`;
};
// Bloomsday is a 12 km course: 12 / 1.609344 = about 7.46 miles.
const COURSE_MILES = 12 / 1.609344;

const card = {
  background: CLOUD_WHITE, color: INK, border: `1px solid ${WISTERIA}`,
  borderRadius: 8, padding: "14px 16px",
};

function Card({ title, note, wide, children }) {
  return (
    <section style={{ ...card, gridColumn: wide ? "1 / -1" : "auto", minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: DARK_LILAC }}>{title}</h2>
      {note && <p style={{ margin: "4px 0 10px", fontSize: 13, lineHeight: 1.4, color: BASALT }}>{note}</p>}
      {children}
    </section>
  );
}

function Kpi({ label, value, hint }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 500, color: INK }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 600, color: DARK_LILAC, marginTop: 2 }}>{value}</div>
      {hint && <div style={{ fontSize: 12, color: BASALT, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

// `overview` is the result of the page's one "overview" query (see Dashboard).
function Kpis({ overview }) {
  const { rows, loading, error } = overview;
  if (error) return <p style={{ color: "var(--dash-danger)" }}>Could not load totals: {String(error.message ?? error)}</p>;
  const r = rows?.[0] ?? {};
  const v = (f) => (loading ? "…" : f);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
      <Kpi label="Finishers" value={v(fmtInt(r.finisher_count))} />
      <Kpi label="Median finish time" value={v(fmtHms(r.median_finish_seconds))} hint="In person, ages 5+ or unknown" />
      <Kpi label="Median pace (est.)"
        value={v(r.median_finish_seconds == null ? "–" : `${fmtMss(r.median_finish_seconds / COURSE_MILES)} /mi`)}
        hint="Median time ÷ 7.46 mi" />
      <Kpi label="Female share" value={v(fmtPct(r.pct_female))} />
    </div>
  );
}

function MedianChart({ givens }) {
  const { rows, loading, error } = useQuery({ query: "median_time_by_gender", givens });
  if (error) return <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  if (loading && !rows) return <p style={{ color: INK_2 }}>Loading…</p>;
  if (!rows?.length) return <p style={{ color: INK_2 }}>No in-person finish times match these filters.</p>;
  const years = rows.map((d) => d.race_year);
  const showBand = Math.min(...years) < 2020 && Math.max(...years) > 2021;
  const ticks = clockTicks(rows.map((d) => d.median_finish_seconds).filter((v) => v != null));
  const showChip = Math.min(...years) < 2006 && Math.max(...years) >= 2006;
  return <TipChart spec={medianSpec(showBand, showChip, ticks)} data={rows} />;
}

function StatesChart({ givens }) {
  const { rows, loading, error } = useQuery({ query: "top_home_states", givens });
  if (error) return <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  if (loading && !rows) return <p style={{ color: INK_2 }}>Loading…</p>;
  const r = rows?.[0] ?? {};
  const wa = r.washington_finishers ?? 0;
  const share = r.finisher_count ? wa / r.finisher_count : 0;
  return (
    <>
      {wa > 0 && (
        <p style={{ margin: "0 0 8px", fontSize: 13, lineHeight: 1.4, color: INK }}>
          <strong>Washington is not shown:</strong> {fmtInt(wa)} finishers ({fmtPct(share)}).
        </p>
      )}
      {r.states?.length
        ? <TipChart spec={statesSpec} data={r.states} />
        : <p style={{ color: INK_2 }}>No home states other than Washington match these filters.</p>}
    </>
  );
}

// ---------- Filters ----------
// True when a filter value picks exactly one plain value (not a list, wildcard
// or negation). filters.values() returns null for anything but exact matches.
function singleValue(src) {
  const vals = src ? filters.values(src) : null;
  return vals && vals.length === 1 ? vals[0] : null;
}

// ---------- Race years control ----------
// The runtime's built-in year slider stacks its two thumbs on top of each
// other when both ends sit on the same year: only the top thumb can be grabbed,
// and it can only move one way, so the range cannot be widened again. This
// control has no overlap: two dropdowns over a FIXED 2001-2026 list (never
// taken from the filtered data). "From" only offers years up to "To" and "To"
// only years from "From", so they can't cross, but both may be the same year.
// Like every control here it edits the draft; Apply runs it.
const YEAR_MIN = 2001;
const YEAR_MAX = 2026;
const ALL_YEARS = filters.between(YEAR_MIN, YEAR_MAX); // "[2001 to 2026]", same as the model default
const yearList = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

const ctlLabel = {
  color: "var(--dash-muted)", marginBottom: 2, fontSize: 11, fontWeight: 500,
  textTransform: "uppercase", letterSpacing: ".03em",
};
const ctlInput = {
  fontSize: 13, padding: "4px 7px", borderRadius: 6, border: "1px solid var(--dash-border)",
  background: "var(--dash-control-bg)", color: "var(--dash-fg)",
};
const ctlButton = { ...ctlInput, cursor: "pointer", padding: "4px 10px" };

// ---------- Filter bar layout ----------
// The runtime's <select> is only as wide as its current text, so with
// flex-wrap the line breaks used to move with the selection (e.g. "All" or
// "Idaho (ID)" vs "Washington (WA)"). Every control now has a FIXED width, wide
// enough for its longest option at 13px (text width from Helvetica/Arial
// metrics +8% for Segoe UI / SF, plus ~36px of padding, border and arrow), so
// the layout depends only on the window width, never on what is picked:
//   Age group   180  multiselect (runtime minimum); chips wrap inside the box,
//                    so it grows taller, never wider
//   Gender      120  "Unspecified" (~68px of text)
//   Country     175  "United Kingdom (GB)" (~124px)
//   State       250  "Newfoundland and Labrador (NL)" (~193px; the longest
//                    label, longer than "District of Columbia (DC)" ~144px)
//   Spokane     195  "Elsewhere in Washington" (~147px)
// With 12px gaps the five slots take 968px; the filter area at the page's
// 1200px maximum is ~989px, so at full width they sit on one line. Longer
// text (e.g. a value from a shared link that is not in the list) is cut with
// an ellipsis instead of widening the box.
const W = { AGE_GROUP: 180, GENDER: 120, COUNTRY: 175, STATE: 250, LOCAL_AREA: 195, YEAR: 72 };
const fixedSelect = (width) => ({
  width, minWidth: width, maxWidth: width, boxSizing: "border-box",
  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
});
const slot = (width) => ({ width, flex: "0 0 auto" });

function YearRange() {
  const years = useGiven("YEAR_RANGE");
  const r = (years.value && filters.numberRange(years.value)) || { lo: YEAR_MIN, hi: YEAR_MAX };
  const lo = Math.max(YEAR_MIN, Math.min(r.lo, YEAR_MAX));
  const hi = Math.max(lo, Math.min(r.hi, YEAR_MAX));
  const setRange = (a, b) => years.set(filters.between(a, b));
  return (
    <div>
      <div style={ctlLabel}>Race years</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <select aria-label="From year" style={{ ...ctlInput, ...fixedSelect(W.YEAR) }} value={lo}
          onChange={(e) => setRange(Number(e.target.value), hi)}>
          {yearList(YEAR_MIN, hi).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span style={{ fontSize: 13, color: BASALT }}>to</span>
        <select aria-label="To year" style={{ ...ctlInput, ...fixedSelect(W.YEAR) }} value={hi}
          onChange={(e) => setRange(lo, Number(e.target.value))}>
          {yearList(lo, YEAR_MAX).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" style={ctlButton} onClick={() => years.set(ALL_YEARS)}>All years</button>
      </div>
    </div>
  );
}

// ---------- Home country and Home state / province controls ----------
// The runtime's <Given> dropdown is a flat list in the order its suggest query
// returns (givens.malloy sorts by number of results) and cannot group options.
// CodeSelect keeps everything else the same: the options still come from the
// same suggest query (so states still narrow to the chosen country), "All" is
// first and means no filter, and each option's value is filters.oneOf(code),
// exactly what <Given> stores. So queries, the WA check and Reset all filters
// see the same code. Only the text shown changes: "Washington (WA)".
const COUNTRY_NAMES = {
  AU: "Australia", CA: "Canada", CR: "Costa Rica", ES: "Spain", FR: "France",
  GB: "United Kingdom", HK: "Hong Kong", IE: "Ireland", KE: "Kenya", MX: "Mexico",
  NZ: "New Zealand", TR: "Türkiye", US: "United States",
};

// State codes are grouped by the code alone (the filter is on the code). Note
// the state code CA is California; Canada is the COUNTRY code CA.
const US_STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
const CANADA = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick",
  NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories",
  NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec",
  SK: "Saskatchewan", YT: "Yukon",
};
// The "Other" group, in this fixed order (not A-Z): U.S. territories, military
// mail, then the two placeholders. OTHER is the model's group of state values
// with fewer than 5 rows; it is shown as "Other (small groups)" with no code.
const OTHER_STATES = {
  PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa",
  MP: "Northern Mariana Islands", AA: "Armed Forces Americas",
  AE: "Armed Forces Europe", AP: "Armed Forces Pacific", ZZ: "International (other)",
};
const OTHER_ORDER = ["PR", "GU", "VI", "AS", "MP", "AA", "AE", "AP", "ZZ", "OTHER"];
const STATE_NAMES = { ...US_STATES, ...CANADA, ...OTHER_STATES };
// Only these codes are listed. Every other stored code (numbers, "-", "B.",
// two-letter codes that are not states, ...) is left out of the dropdown but
// still counts in every total and chart. Keep in step with
// home_state_recognized in results.malloy (the states chart's "Other" bar).
const stateListed = (c) => Object.hasOwn(STATE_NAMES, c) || c === "OTHER";
// Placeholders, not places: if a country has nothing else, the list shows
// only "All" and a hint (for example Country = Other / unknown, whose only
// listed codes are ZZ and OTHER).
const statePlace = (c) => c !== "ZZ" && c !== "OTHER";
const stateLabel = (c) => (c === "OTHER" ? "Other (small groups)" : codeLabel(STATE_NAMES, c));
const STATE_GROUPS = [
  ["U.S. states and DC", (c) => Object.hasOwn(US_STATES, c)],
  ["Canada", (c) => Object.hasOwn(CANADA, c)],
  ["Other", (c) => OTHER_ORDER.includes(c), OTHER_ORDER], // always last
];
// Countries A-Z by name, then "Other / unknown" last. It is the model's merge
// of the file's two placeholder values (see home_country in results.malloy).
const COUNTRY_LAST = ["Other / unknown"];

// Option text: "Name (CODE)" when the code is known, else the code as stored.
const codeLabel = (names, code) => (Object.hasOwn(names, code) ? `${names[code]} (${code})` : code);
const byText = (a, b) => a.text.localeCompare(b.text, "en", { sensitivity: "base", numeric: true });
// Sort A-Z by text, except codes in `order` (fixed, in that order) go after.
const byTextThen = (order = []) => (a, b) => {
  const ia = order.indexOf(a.code), ib = order.indexOf(b.code);
  if (ia !== -1 || ib !== -1) return (ia === -1 ? -1 : ib === -1 ? 1 : ia - ib);
  return byText(a, b);
};
const hintStyle = { marginTop: 3, fontSize: 11, lineHeight: 1.3, color: BASALT, whiteSpace: "normal" };

// Options (all optional):
//   names     code -> name, for "Name (CODE)" option text
//   label     code -> option text (overrides names)
//   keep      code -> false leaves the code out of the list (it still counts)
//   groups    [[title, test(code), order?], ...]; a code goes in the first
//             group whose test passes. With `order` (a list of codes) that
//             group keeps that fixed order; otherwise A-Z. Empty groups are
//             not drawn.
//   last      codes moved to the end of a flat list, in that order
//   hasChoice items -> false when nothing worth picking is left; then only
//             "All" is listed, with `emptyHint` under the box
function CodeSelect({ given, names = {}, label, keep, groups, last, hasChoice, emptyHint, width }) {
  const { value, set, spec } = useGiven(given);
  const { options, loading } = useOptions(given);
  const current = value ?? "";
  const textOf = label ?? ((code) => codeLabel(names, code));
  let items = (loading ? [] : options)
    .map((o) => String(o))
    .filter((code) => !keep || keep(code))
    .map((code) => ({ code, value: filters.oneOf(code), text: textOf(code) }))
    .sort(byTextThen(last));
  const empty = !loading && hasChoice && !hasChoice(items.map((o) => o.code));
  if (empty) items = [];
  // Like <Given>: keep the current pick selectable while the list loads or if
  // it is not in the list (for example a value from a shared link).
  const extra = current !== "" && !items.some((o) => o.value === current)
    ? { value: current, text: (filters.values(current) ?? [current]).map(textOf).join(", ") }
    : null;
  const option = (o) => <option key={o.value} value={o.value}>{o.text}</option>;
  let body;
  if (groups) {
    const buckets = groups.map(([title, , order]) => ({ title, order, list: [] }));
    for (const o of items) {
      const i = groups.findIndex(([, test]) => test(o.code));
      if (i !== -1) buckets[i].list.push(o);
    }
    body = buckets.filter((b) => b.list.length).map((b) => (
      <optgroup key={b.title} label={b.title}>
        {(b.order ? [...b.list].sort((x, y) => b.order.indexOf(x.code) - b.order.indexOf(y.code)) : b.list).map(option)}
      </optgroup>
    ));
  } else {
    body = items.map(option);
  }
  return (
    <Field label={spec?.tags?.label ?? given}>
      <select value={current} onChange={(e) => set(e.target.value)}
        style={{ ...ctlInput, ...(width ? fixedSelect(width) : null) }}>
        <option value="">All</option>
        {body}
        {extra && option(extra)}
      </select>
      {empty && emptyHint && <div style={{ ...hintStyle, ...(width ? { width } : null) }}>{emptyHint}</div>}
    </Field>
  );
}

// The runtime's own Reset only throws away edits that were not applied yet, so
// it is greyed out right after Apply and never brings back the defaults. Its
// Apply/Reset logic is not exposed to dashboards, so this button puts every
// filter's draft back to its model default (no filters, years 2001-2026);
// pressing Apply then runs it. It is always enabled.
const FILTER_NAMES = ["AGE_GROUP", "GENDER", "COUNTRY", "STATE", "LOCAL_AREA", "YEAR_RANGE"];
const FALLBACK_DEFAULTS = { YEAR_RANGE: ALL_YEARS };

function ResetAll({ applied }) {
  const setters = {};
  const drafts = {};
  for (const name of FILTER_NAMES) {
    // Fixed list, same order every render, so calling the hook in a loop is safe.
    const g = useGiven(name); // eslint-disable-line react-hooks/rules-of-hooks
    setters[name] = g.set;
    drafts[name] = g.value ?? "";
  }
  const dflt = (name) => {
    const spec = givenSpecs().find((s) => s.name === name);
    return spec?.default ?? FALLBACK_DEFAULTS[name] ?? "";
  };
  const atDefaults = FILTER_NAMES.every((n) => drafts[n] === dflt(n));
  const appliedDefaults = FILTER_NAMES.every((n) => (applied?.[n] ?? dflt(n)) === dflt(n));
  // The hint sits to the RIGHT of the button (last item in the years row), so
  // showing it never changes the row's height or moves anything.
  return (
    <div>
      <div style={ctlLabel}>&nbsp;</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" style={{ ...ctlButton, whiteSpace: "nowrap" }}
          onClick={() => FILTER_NAMES.forEach((n) => setters[n](dflt(n)))}>
          Reset all filters
        </button>
        {atDefaults && !appliedDefaults && (
          <span style={{ fontSize: 11, color: DARK_LILAC, whiteSpace: "nowrap" }}>Press Apply to show all data</span>
        )}
      </div>
    </div>
  );
}

// The Spokane area filter only means something for Washington, so it is shown
// only while Home state is WA. It follows the draft value, so it appears as
// soon as WA is picked (before Apply). Leaving WA clears it, so a hidden
// filter can never keep narrowing the page.
function FilterBar({ applied }) {
  const state = useGiven("STATE");
  const local = useGiven("LOCAL_AREA");
  const isWA = singleValue(state.value) === "WA";
  useEffect(() => {
    if (!isWA && local.value) local.set("");
  }, [isWA, local.value]);
  // Two rows inside the runtime's <Controls> (whose Apply/Reset pair stays at
  // its top right, level with the first row):
  //   1. Race years + Reset all filters. On top, so nothing in row 2 (more
  //      age-group chips, the Spokane filter) can ever move it.
  //   2. The filters, each in a fixed-width slot. The Spokane area slot is
  //      always there; it is empty unless Home state is WA, so showing the
  //      filter fills a reserved space instead of pushing anything.
  // Narrow windows wrap row 2 at the same place whatever is selected, because
  // every slot (the empty Spokane one too) has a fixed width.
  return (
    <Controls>
      <div style={{ flex: "1 1 100%", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <YearRange />
          <ResetAll applied={applied} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div style={slot(W.AGE_GROUP)}><Given name="AGE_GROUP" style={{ width: W.AGE_GROUP, boxSizing: "border-box" }} /></div>
          <div style={slot(W.GENDER)}><Given name="GENDER" style={fixedSelect(W.GENDER)} /></div>
          <div style={slot(W.COUNTRY)}><CodeSelect given="COUNTRY" names={COUNTRY_NAMES} last={COUNTRY_LAST} width={W.COUNTRY} /></div>
          <div style={slot(W.STATE)}>
            <CodeSelect given="STATE" label={stateLabel} keep={stateListed} groups={STATE_GROUPS}
              hasChoice={(codes) => codes.some(statePlace)}
              emptyHint="No states or provinces to choose for this country." width={W.STATE} />
          </div>
          <div style={slot(W.LOCAL_AREA)} aria-hidden={isWA ? undefined : true}>
            {isWA && <Given name="LOCAL_AREA" style={fixedSelect(W.LOCAL_AREA)} />}
          </div>
        </div>
      </div>
    </Controls>
  );
}

function CitiesChart({ givens, total }) {
  const { rows, loading, error } = useQuery({ query: "top_home_cities", givens });
  // `total` is the KPI tiles' "overview" result (same filters), reused so the
  // query runs once. Its finisher count tells "every place is rare" apart
  // from "nothing matches" when the cities chart has no bars.
  if (error) return <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  if (loading && !rows) return <p style={{ color: INK_2 }}>Loading…</p>;
  if (!rows?.length) {
    const any = (total?.rows?.[0]?.finisher_count ?? 0) > 0;
    return <p style={{ color: INK_2 }}>{any ? "Too few places to list for this selection." : "No home cities match these filters."}</p>;
  }
  return <TipChart spec={citiesSpec} data={rows} />;
}

// ---------- About this data ----------
// Every caveat lives here, in one collapsible note at the bottom of the page.
const ABOUT = [
  "Virtual years: 2020 and 2021 were virtual, and 2022 was partly virtual. These virtual-year results are not comparable with in-person times.",
  "2022 virtual runners were identified during cleaning, before the public file was made, as the 2022 rows with no finishing place (inferred; 5,275 rows vs 5,276 in Bloomsday's table). Unplaced rows in 2023-2026 were not classified and are counted as in-person.",
  "Time stats (median time and pace) use in-person years, ages 5+ or unknown (39 in-person rows have no age), and medians.",
  "Chip timing began in 2006, which likely explains the ~20-minute drop in median finish time between 2005 and 2006.",
  "The Under 5 group includes strollers. The 22:58:27 finish is a verified special finish.",
  "The pace KPI is an estimate: median time ÷ 7.46 miles (12 km).",
  "With no filters: Finishers = all 1,016,823 rows. Median and pace = the 949,058 in-person rows with ages 5+ or unknown.",
  "This public data has no names, bib numbers, finish places or runner IDs. Ages are grouped, and very small places are grouped as 'Other'.",
  "Place names are cleaned (case, punctuation, spacing), so COEUR D'ALENE and COEUR D ALENE count as one place. Other spelling differences are not merged.",
  "Counts come from the results file and may differ slightly from Bloomsday's published totals. The 2020 and 2021 counts differ more; the cause is unconfirmed.",
  "Countries: about 98.4% U.S., 1.5% Canada (mostly AB and BC), under 0.1% other or unknown. \"Other / unknown\" is not a real country: it groups the international placeholder (state code ZZ) with finishers whose country could not be told from their state.",
  "No runner names are shown.",
];

function AboutData() {
  return (
    <details style={{ ...card, marginTop: 16 }}>
      <summary style={{ cursor: "pointer", fontSize: 16, fontWeight: 600, color: DARK_LILAC }}>About this data</summary>
      <ul style={{ margin: "10px 0 0", paddingLeft: 20, fontSize: 13, lineHeight: 1.5, color: INK }}>
        {ABOUT.map((t) => <li key={t} style={{ marginBottom: 4 }}>{t}</li>)}
      </ul>
    </details>
  );
}

// ---------- Page ----------
// Full-width light surface. Setting the runtime's --dash-* theme variables here
// keeps the filter controls light too, even when the viewer's OS is in dark mode.
const PAGE_THEME = {
  background: CLOUD_WHITE, color: ASPHALT, minHeight: "100vh",
  "--dash-bg": CLOUD_WHITE, "--dash-fg": ASPHALT, "--dash-muted": BASALT,
  "--dash-border": GRANITE, "--dash-accent": DARK_LILAC, "--dash-accent-fg": CLOUD_WHITE,
  "--dash-control-bg": "#FFFFFF", "--dash-controls-bg": CLOUD_WHITE,
  "--dash-chip-bg": LILAC_TINT, "--dash-chip-fg": DARK_LILAC, "--dash-panel-bg": CLOUD_WHITE,
};

export default function Dashboard({ dashboard, givens }) {
  // Tiles that only compare values of a filter are hidden when that filter is
  // down to one value. These read the APPLIED givens, like the charts do.
  const g = givens ?? {};
  const oneGender = singleValue(g.GENDER);
  const oneAgeGroup = singleValue(g.AGE_GROUP);
  const oneState = singleValue(g.STATE);
  // One "overview" query for the page: the KPI tiles show it, and the cities
  // chart reuses its total (the runtime does not merge identical queries).
  const overview = useQuery({ query: "overview", givens });
  return (
    <div style={PAGE_THEME}>
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "20px 24px 40px", color: ASPHALT }}>
      <h1 style={{ margin: "0 0 6px", fontSize: 26, fontWeight: 700, color: DARK_LILAC }}>
        {dashboard?.title ?? "Bloomsday Finishers, 2001-2026"}
      </h1>
      <p style={{ margin: "0 0 16px", fontSize: 15, lineHeight: 1.5, color: ASPHALT, maxWidth: 900 }}>
        Who ran Bloomsday from 2001 to 2026, how fast, and where they came from.
      </p>

      <FilterBar applied={givens} />

      <div style={{ marginTop: 16 }}>
        <Kpis overview={overview} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(460px, 1fr))", gap: 16, marginTop: 16 }}>
        <Card wide title="Finishers by year"
          note="Lilac bars are in-person results. Gold bars are the virtual-year results.">
          <TipChart spec={finishersSpec} query="finishers_by_year" givens={givens} />
        </Card>

        <Card title="Median finish time by gender"
          note="In person, ages 5+ or unknown. The line breaks at the virtual years.">
          <MedianChart givens={givens} />
        </Card>

        {!oneGender && (
          <Card title="Gender share"
            note="Share of each year's finishers.">
            <TipChart spec={genderShareSpec} query="gender_share_by_year" givens={givens} />
          </Card>
        )}

        {!oneAgeGroup && (
          <Card wide title="Age mix by year"
            note="Share of each year's finishers, youngest on top. Gray = age unknown.">
            <TipChart spec={ageMixSpec} query="age_mix_by_year" givens={givens} />
          </Card>
        )}

        {oneState ? (
          <Card wide title={`Top 15 home cities in ${oneState}`}
            note="Top 15 places in the selected state. Places with fewer than 10 results in the whole file are not listed.">
            <CitiesChart givens={givens} total={overview} />
          </Card>
        ) : (
          <Card wide title="Top 15 states and provinces outside Washington"
            note="State values with fewer than 5 results in the whole file are grouped as OTHER. Codes that are not a recognizable state or province are combined as Other.">
            <StatesChart givens={givens} />
          </Card>
        )}
      </div>

      <AboutData />
    </div>
    </div>
  );
}
