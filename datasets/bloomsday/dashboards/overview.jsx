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
        field: "median_finish_seconds", type: "quantitative", title: "Typical finish time (h:mm)",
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
        { field: "median_hms", type: "nominal", title: "Typical finish time (h:mm:ss)" },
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

// Home-state map: one GeoJSON feature per state (see stateFeatures), drawn
// with Albers USA so Alaska and Hawaii sit in the lower left. Two layers:
//   1. every state, unshaded: Washington Bridge Granite gray (it is about 80%
//      of results and would wash out the scale), states with no finishers white;
//   2. states with finishers, other than Washington, on a log lilac ramp
//      (Wisteria Mist -> Dark Lilac). Log, not square root: Idaho alone has
//      ~100k results, and on a square-root scale nearly every other state was
//      the same pale shade. Only this layer feeds the color scale and legend,
//      so Washington's count never stretches it. Log needs counts > 0, which
//      the layer's filter guarantees.
// No text is drawn on the shapes; legend text uses the Asphalt/Basalt config.
const mapTooltip = [
  { field: "properties.name", type: "nominal", title: "State" },
  { field: "properties.finishers", type: "quantitative", title: "Finishers", format: "," },
  { field: "properties.share", type: "quantitative", title: "Share of results", format: ".1%" },
];
const mapSpec = (height) => ({
  config, width: "container", height,
  projection: { type: "albersUsa" },
  layer: [
    {
      mark: { type: "geoshape", stroke: GRANITE, strokeWidth: 0.75, tooltip: true },
      encoding: {
        color: { condition: { test: "datum.properties.code === 'WA'", value: GRANITE }, value: "#FFFFFF" },
        tooltip: mapTooltip,
      },
    },
    {
      transform: [{ filter: "datum.properties.shade > 0" }],
      mark: { type: "geoshape", stroke: "#FFFFFF", strokeWidth: 0.75, tooltip: true },
      encoding: {
        color: {
          field: "properties.shade", type: "quantitative", title: "Finishers",
          scale: { type: "log", range: [WISTERIA, DARK_LILAC], interpolate: "lab" },
          legend: { orient: "top", direction: "horizontal", gradientLength: 240, format: "~s" },
        },
        tooltip: mapTooltip,
      },
    },
  ],
});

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
      <Kpi label="Typical finish time" value={v(fmtHms(r.median_finish_seconds))} />
      <Kpi label="Typical pace (est.)"
        value={v(r.median_finish_seconds == null ? "–" : `${fmtMss(r.median_finish_seconds / COURSE_MILES)} /mi`)} />
      <Kpi label="Female finishers" value={v(fmtPct(r.pct_female))} />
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

// ---------- Home-state map ----------
// The dashboard frame has no network (the runtime strips every `url` from a
// Vega-Lite spec and blocks its loader), so the state shapes cannot come from
// a CDN. They are inlined at the end of this file (US_STATES_TOPO) and decoded
// here once. Map codes to the shapes' FIPS ids: 50 states + DC. DC is in the
// table for completeness but has no shape in US_STATES_TOPO (too small to see
// or hover), like PR, GU, VI and the military codes: those stay in the totals
// and in the bar chart.
const FIPS_TO_CODE = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT",
  "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL",
  "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD",
  "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE",
  "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
  "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD",
  "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV",
  "55": "WI", "56": "WY",
};

// Minimal TopoJSON -> GeoJSON for Polygon / MultiPolygon (what US_STATES_TOPO
// holds): undo the delta + quantize encoding, then stitch each ring from its
// arcs (a negative index ~i means arc i reversed; shared end points dropped).
let stateShapes = null;
function decodeStateShapes() {
  if (stateShapes) return stateShapes;
  const { transform: { scale: [sx, sy], translate: [tx, ty] }, arcs, objects } = US_STATES_TOPO;
  const pts = arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]);
  });
  const ring = (ids) => {
    const out = [];
    ids.forEach((i, n) => {
      const a = i < 0 ? [...pts[~i]].reverse() : pts[i];
      out.push(...(n ? a.slice(1) : a));
    });
    return out;
  };
  const poly = (rings) => rings.map(ring);
  stateShapes = objects.states.geometries.map((g) => ({
    code: FIPS_TO_CODE[g.id],
    geometry: g.type === "Polygon"
      ? { type: "Polygon", coordinates: poly(g.arcs) }
      : { type: "MultiPolygon", coordinates: g.arcs.map(poly) },
  }));
  return stateShapes;
}

// One feature per state with this selection's numbers. `shade` is the count
// for states that are shaded (finishers > 0, not Washington), else null.
function stateFeatures(stateRows, total) {
  const byCode = new Map((stateRows ?? []).map((s) => [s.home_state, s.finisher_count]));
  return decodeStateShapes().map(({ code, geometry }) => {
    const n = byCode.get(code) ?? 0;
    return {
      type: "Feature", geometry,
      properties: {
        code, name: US_STATES[code], finishers: n,
        share: total ? n / total : 0,
        shade: code !== "WA" && n > 0 ? n : null,
      },
    };
  });
}

// Map height follows the card's width (about 0.6 of it, the shape of the
// lower 48), in 20px steps so a resize does not rebuild the chart per pixel.
function useMapHeight(ref) {
  const [h, setH] = useState(400);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const obs = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w > 0) setH(Math.max(240, Math.min(460, Math.round((w * 0.6) / 20) * 20)));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return h;
}

const CANADA_MAP_NOTE = "Canadian provinces are not shown on the map; see the states and provinces chart.";

function StateMap({ givens }) {
  const box = useRef(null);
  const height = useMapHeight(box);
  const { rows, loading, error } = useQuery({ query: "home_state_map", givens });
  const r = rows?.[0] ?? {};
  const total = r.finisher_count ?? 0;
  const features = React.useMemo(() => stateFeatures(r.states, total), [rows]);
  const country = singleValue(givens?.COUNTRY);
  let body;
  if (error) body = <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  else if (loading && !rows) body = <p style={{ color: INK_2 }}>Loading…</p>;
  else {
    const wa = features.find((f) => f.properties.code === "WA")?.properties.finishers ?? 0;
    const shaded = features.some((f) => f.properties.shade != null);
    if (!shaded) {
      // Nothing to shade: another country (e.g. Canada), or Washington only.
      const msg = country === "CA"
        ? `The map shows U.S. states only. ${CANADA_MAP_NOTE}`
        : country && country !== "US"
          ? "The map shows U.S. states only, and no U.S. home states match these filters."
          : "No home states other than Washington match these filters.";
      body = <p style={{ color: INK_2 }}>{msg}</p>;
    } else {
      body = (
        <>
          <p style={{ margin: "4px 0 10px", fontSize: 13, lineHeight: 1.4, color: INK }}>
            Darker shade = more finishers. Washington ({`${Math.round((total ? wa / total : 0) * 100)}%`} of finishers) is left unshaded so differences between other states stand out. Canada, DC and U.S. territories aren't shown on the map, but are included in all totals.
          </p>
          <TipChart spec={mapSpec(height)} data={features} />
        </>
      );
    }
  }
  return <div ref={box} style={{ minWidth: 0 }}>{body}</div>;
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

// ---------- Race-day weather ----------
// race_day_weather (weather.parquet, modeled ERA5 weather via Open-Meteo) has
// one row per in-person year and follows only the Race years filter. The
// scatter joins it here, by race_year, to median_time_by_year (all filters),
// so the results source gets no join.
const OPEN_METEO_URL = "https://open-meteo.com/";
// Fewest finish times a year needs to get a point on the scatter. 1 = the same
// rule as the median chart, which shows any year that has a finish time (it has
// no larger minimum). Raise this to hide years with thin medians.
const MIN_TIMES_PER_YEAR = 1;
const TIMING = ["Chip time (2006 on)", "Likely gun time (2001-05)"];

// Dates arrive as an ISO string (dev server) or a Date / epoch number (DuckDB-WASM).
const isoDate = (v) => {
  if (v == null) return "";
  if (typeof v === "string") return v.slice(0, 10);
  const d = v instanceof Date ? v : new Date(Number(v));
  return isNaN(d) ? "" : d.toISOString().slice(0, 10);
};

const weatherTooltip = [
  { field: "race_year", type: "quantitative", title: "Race year", format: "d" },
  { field: "race_date_label", type: "nominal", title: "Race date" },
  { field: "temp_high_f", type: "quantitative", title: "High (°F)", format: ".1f" },
  { field: "temp_low_f", type: "quantitative", title: "Low (°F)", format: ".1f" },
  { field: "precip_in", type: "quantitative", title: "Precipitation (in)", format: ".2f" },
  { field: "wind_max_mph", type: "quantitative", title: "Max wind (mph)", format: ".1f" },
];

// High temperature by year. Precipitation is in the tooltip only: most race
// days are dry (0.00 in) and the wettest is 0.51 in, so bars on a second axis
// would be mostly empty and easy to misread against the temperature axis.
// `segment` breaks the line at the virtual years, as in the median chart.
function weatherSpec(showVirtualBand) {
  const line = {
    mark: { type: "line", color: LILAC, strokeWidth: 2, point: { size: 40, filled: true, color: LILAC }, tooltip: true },
    encoding: {
      x: { field: "race_year", type: "quantitative", title: "Race year", scale: { zero: false, nice: false },
           axis: { format: "d", tickMinStep: 1 } },
      y: { field: "temp_high_f", type: "quantitative", title: "High temperature (°F)", scale: { zero: false } },
      detail: { field: "segment", type: "nominal" },
      tooltip: weatherTooltip,
    },
  };
  if (!showVirtualBand) return { config, width: "container", height: 260, ...line };
  return {
    config, width: "container", height: 260,
    layer: [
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
          text: { value: ["Virtual", "races"] },
        },
      },
      line,
    ],
  };
}

// Race-day high (x) against the year's median finish time (y, h:mm). 2001-05
// are likely gun times (~20 min slower than chip times), so they get their own
// shape and color: navy squares vs lilac circles, which differ in shape and
// lightness as well as hue (readable in color-blind vision).
function weatherScatterSpec(ticks, timings) {
  const range = (all) => timings.map((t) => all[TIMING.indexOf(t)]);
  return {
    config, width: "container", height: 260,
    transform: [{ calculate: HMS_CALC("median_finish_seconds"), as: "median_hms" }],
    encoding: {
      x: { field: "temp_high_f", type: "quantitative", title: "Race-day high temperature (°F)", scale: { zero: false } },
      y: {
        field: "median_finish_seconds", type: "quantitative", title: "Typical finish time (h:mm)",
        scale: { zero: false, domain: [ticks[0], ticks[ticks.length - 1]] },
        axis: { labelExpr: HMM, values: ticks },
      },
    },
    // Tooltips name the year; no text labels, because neighbouring years'
    // labels overlap at this card's width (Vega-Lite cannot move them apart).
    layer: [
      {
        mark: { type: "point", filled: true, size: 70, opacity: 0.9, tooltip: true },
        encoding: {
          color: { field: "timing", type: "nominal", title: "Timing",
                   scale: { domain: timings, range: range([LILAC, SKY]) }, legend: { orient: "top", labelLimit: 320 } },
          shape: { field: "timing", type: "nominal", title: "Timing",
                   scale: { domain: timings, range: range(["circle", "square"]) }, legend: { orient: "top", labelLimit: 320 } },
          tooltip: [
            { field: "race_year", type: "quantitative", title: "Race year", format: "d" },
            { field: "race_date_label", type: "nominal", title: "Race date" },
            { field: "temp_high_f", type: "quantitative", title: "High (°F)", format: ".1f" },
            { field: "median_hms", type: "nominal", title: "Typical finish time (h:mm:ss)" },
            { field: "time_count", type: "quantitative", title: "Finish times", format: "," },
            { field: "timing", type: "nominal", title: "Timing" },
          ],
        },
      },
    ],
  };
}

const emptyMsg = (text) => <p style={{ color: INK_2 }}>{text}</p>;

function WeatherByYear({ weather }) {
  const { rows, loading, error } = weather;
  if (error) return <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  if (loading && !rows) return emptyMsg("Loading…");
  if (!rows?.length) return emptyMsg("No in-person race in the selected years (2020 and 2021 were virtual).");
  const data = rows.map((d) => ({
    ...d,
    race_date_label: isoDate(d.race_date),
    segment: d.race_year < 2020 ? "2001-2019" : "2022-2026",
  }));
  const years = data.map((d) => d.race_year);
  const showBand = Math.min(...years) < 2020 && Math.max(...years) > 2021;
  return <TipChart spec={weatherSpec(showBand)} data={data} />;
}

function WeatherScatter({ weather, givens }) {
  const medians = useQuery({ query: "median_time_by_year", givens });
  const error = medians.error ?? weather.error;
  if (error) return <p style={{ color: "var(--dash-danger)" }}>{String(error.message ?? error)}</p>;
  if ((medians.loading && !medians.rows) || (weather.loading && !weather.rows)) return emptyMsg("Loading…");
  const byYear = new Map((weather.rows ?? []).map((w) => [w.race_year, w]));
  const data = [];
  for (const m of medians.rows ?? []) {
    const w = byYear.get(m.race_year);
    if (!w || w.temp_high_f == null || m.median_finish_seconds == null) continue;
    if ((m.time_count ?? 0) < MIN_TIMES_PER_YEAR) continue;
    data.push({
      race_year: m.race_year,
      race_date_label: isoDate(w.race_date),
      temp_high_f: w.temp_high_f,
      median_finish_seconds: m.median_finish_seconds,
      time_count: m.time_count,
      timing: m.race_year < 2006 ? TIMING[1] : TIMING[0],
    });
  }
  if (!data.length) return emptyMsg("No in-person finish times match these filters.");
  const ticks = clockTicks(data.map((d) => d.median_finish_seconds));
  const timings = TIMING.filter((t) => data.some((d) => d.timing === t));
  return <TipChart spec={weatherScatterSpec(ticks, timings)} data={data} />;
}

const linkStyle = { color: DARK_LILAC, textDecoration: "underline" };
const OpenMeteoLink = () => (
  <a href={OPEN_METEO_URL} target="_blank" rel="noopener noreferrer" style={linkStyle}>Weather data by Open-Meteo.com</a>
);

function WeatherSection({ givens }) {
  // One weather query, shared by both charts.
  const weather = useQuery({ query: "race_day_weather", givens });
  return (
    <section style={{ gridColumn: "1 / -1", minWidth: 0 }}>
      <h2 style={{ margin: "6px 0 0", fontSize: 18, fontWeight: 600, color: DARK_LILAC }}>Race-day weather</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(460px, 1fr))", gap: 16, marginTop: 10 }}>
        <Card title="Race-day weather by year"
          note="Spokane high temperature on race day (2020–2021 were virtual)">
          <WeatherByYear weather={weather} />
        </Card>
        <Card title="Warmer days and finish times"
          note="Typical (middle) finish time by year — in-person finishers">
          <WeatherScatter weather={weather} givens={givens} />
        </Card>
      </div>
      <p style={{ margin: "8px 0 0", fontSize: 13, lineHeight: 1.4, color: BASALT }}>
        Modeled daily weather (ERA5 via Open-Meteo) for the Spokane area on race day, not station readings or
        conditions during the race. Temperature is one of many factors; this shows a pattern, not a cause.{" "}
        <OpenMeteoLink /> (CC BY 4.0).
      </p>
    </section>
  );
}

// ---------- About this data ----------
// Every caveat lives here, in one collapsible note at the bottom of the page.
const ABOUT = [
  "Virtual years: 2020 and 2021 were virtual, and 2022 was partly virtual. These virtual-year results are not comparable with in-person times.",
  "2022 virtual runners were identified during cleaning, before the public file was made, as the 2022 rows with no finishing place (inferred; 5,275 rows vs 5,276 in Bloomsday's table). Unplaced rows in 2023-2026 were not classified and are counted as in-person.",
  "Typical finish time and pace are the median: half of finishers were faster and half were slower. They use in-person years only, ages 5+ or unknown (39 in-person rows have no age). Pace is an estimate: the median time divided by the 7.46-mile course (12 km).",
  "The lines on the typical-time chart break at the virtual years 2020-2021.",
  "The gender and age charts show each year's share of finishers. In the age chart, the youngest groups are on top and gray means age unknown.",
  "Chip timing began in 2006, which likely explains the ~20-minute drop in typical finish time between 2005 and 2006.",
  "The Under 5 group includes strollers. The 22:58:27 finish is a verified special finish.",
  "With no filters: Finishers = all 1,016,823 rows. Typical time and pace = the 949,058 in-person rows with ages 5+ or unknown.",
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
        <li style={{ marginBottom: 4 }}>
          Race-day weather: the high temperature on race day, with the line breaking at 2020-2021 because those
          were virtual. Hover for the low, precipitation and wind. The weather scatter shows one point per year
          (hover for the year), follows the current filters, and the 2001-2005 squares are likely gun times,
          before chip timing.
        </li>
        <li style={{ marginBottom: 4 }}>
          Race-day weather (weather.parquet, one row per in-person year) is modeled weather from the ERA5
          reanalysis for the grid cell nearest the Spokane area, not station readings: whole-day high, low,
          precipitation and maximum wind on the first Sunday of May. <OpenMeteoLink /> (CC BY 4.0).
        </li>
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
        {dashboard?.title ?? "Bloomsday Finishers (2001-2026)"}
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

        <Card title="Typical finish time by gender">
          <MedianChart givens={givens} />
        </Card>

        {!oneGender && (
          <Card title="Gender">
            <TipChart spec={genderShareSpec} query="gender_share_by_year" givens={givens} />
          </Card>
        )}

        {!oneAgeGroup && (
          <Card wide title="Ages by year">
            <TipChart spec={ageMixSpec} query="age_mix_by_year" givens={givens} />
          </Card>
        )}

        <WeatherSection givens={givens} />

        {oneState ? (
          <Card wide title={`Top 15 home cities in ${oneState}`}
            note="Top 15 places in the selected state. Places with fewer than 10 results in the whole file are not listed.">
            <CitiesChart givens={givens} total={overview} />
          </Card>
        ) : (
          <>
          <Card wide title="Finishers by home state">
            <StateMap givens={givens} />
          </Card>
          <Card wide title="Top 15 states and provinces outside Washington"
            note="States with fewer than 5 results, and unrecognized codes, are combined as Other.">
            <StatesChart givens={givens} />
          </Card>
          </>
        )}
      </div>

      <AboutData />
    </div>
    </div>
  );
}

// ---------- U.S. state shapes (for the home-state map) ----------
// From us-atlas@3.0.1 states-10m.json (U.S. Census Bureau cartographic
// boundaries, ISC license; the copy that ships in malloyyo's node_modules).
// Kept: the 50 states (DC and territories dropped). Simplified (Douglas-Peucker,
// 0.03 degrees, under a pixel at this page's width; no segment longer than 1
// degree, so straight borders such as the 49th parallel stay straight), islets
// under ~40 km2 dropped, and re-quantized. Aleutian longitudes east of 180 are
// written as lon - 360 so the grid stays fine. Every state's area is within
// ~2% of the original. Inlined because the chart frame cannot fetch anything
// (see StateMap). ids are FIPS codes (see FIPS_TO_CODE).
const US_STATES_TOPO = {"type":"Topology","transform":{"scale":[0.0060282113,0.0026218954],"translate":[-187.5401,18.917276]},"objects":{"states":{"type":"GeometryCollection","geometries":[{"type":"MultiPolygon","id":"01","arcs":[[[0]],[[1,2,3,4,5]]]},{"type":"MultiPolygon","id":"02","arcs":[[[6]],[[7]],[[8]],[[9]],[[10]],[[11]],[[12]],[[13]],[[14]],[[15]],[[16]],[[17]],[[18]],[[19]],[[20]],[[21]],[[22]],[[23]],[[24]],[[25]],[[26]],[[27]],[[28]],[[29]],[[30]],[[31]],[[32]],[[33]],[[34]],[[35]],[[36]],[[37]],[[38]],[[39]],[[40]],[[41]],[[42]],[[43]],[[44]],[[45]],[[46]],[[47]],[[48]],[[49]],[[50]],[[51]],[[52]],[[53]],[[54]],[[55]],[[56]],[[57]],[[58]],[[59]],[[60]],[[61]],[[62]],[[63]],[[64]],[[65]],[[66]],[[67]],[[68]],[[69]],[[70]],[[71]],[[72]],[[73]],[[74]],[[75]],[[76]],[[77]],[[78]],[[79]],[[80]],[[81]],[[82]]]},{"type":"Polygon","id":"04","arcs":[[83,84,85,86,87]]},{"type":"Polygon","id":"08","arcs":[[88,89,90,91,92,93]]},{"type":"MultiPolygon","id":"12","arcs":[[[94]],[[95]],[[96]],[[97]],[[98,99,-4]]]},{"type":"Polygon","id":"13","arcs":[[100,101,102,103,-99,-3]]},{"type":"Polygon","id":"18","arcs":[[104,105,106,107,108]]},{"type":"Polygon","id":"20","arcs":[[109,110,111,-91]]},{"type":"MultiPolygon","id":"23","arcs":[[[112]],[[113]],[[114]],[[115,116]]]},{"type":"MultiPolygon","id":"25","arcs":[[[117]],[[118]],[[119,120,121,122,123,124,125,126]]]},{"type":"Polygon","id":"27","arcs":[[127,128,129,130,131]]},{"type":"Polygon","id":"34","arcs":[[132,133,134,135,136,137,138,139]]},{"type":"MultiPolygon","id":"37","arcs":[[[140]],[[141]],[[142,143,144,-102,145]]]},{"type":"Polygon","id":"38","arcs":[[146,-132,147,148]]},{"type":"Polygon","id":"40","arcs":[[-92,-112,149,150,151,152]]},{"type":"Polygon","id":"42","arcs":[[153,154,-135,155,156,157,158]]},{"type":"Polygon","id":"46","arcs":[[159,-148,-131,160,161,162]]},{"type":"Polygon","id":"48","arcs":[[-152,163,164,165,166,167,168]]},{"type":"Polygon","id":"56","arcs":[[-163,169,-89,170,171,172]]},{"type":"Polygon","id":"09","arcs":[[-126,173,174,175]]},{"type":"Polygon","id":"29","arcs":[[176,177,178,179,180,181,182,-150,-111,183]]},{"type":"Polygon","id":"54","arcs":[[184,-158,185,186,187]]},{"type":"Polygon","id":"17","arcs":[[188,189,190,-109,191,-178]]},{"type":"Polygon","id":"35","arcs":[[-93,-153,-169,192,-87]]},{"type":"Polygon","id":"05","arcs":[[-183,193,194,195,-166,164,-164,-151]]},{"type":"MultiPolygon","id":"06","arcs":[[[196]],[[197]],[[198]],[[199]],[[200]],[[201,202,203,-84,204]]]},{"type":"Polygon","id":"10","arcs":[[-156,-134,205,206]]},{"type":"MultiPolygon","id":"15","arcs":[[[207]],[[208]],[[209]],[[210]],[[211]],[[212]],[[213]],[[214]]]},{"type":"Polygon","id":"19","arcs":[[-130,215,-189,-177,216,-161]]},{"type":"MultiPolygon","id":"21","arcs":[[[-192,-108,217,-188,218,219,-179]],[[220,-181]]]},{"type":"MultiPolygon","id":"24","arcs":[[[221,222]],[[223]],[[-157,-207,224,225,226,227,-229,229,-186]]]},{"type":"MultiPolygon","id":"26","arcs":[[[230]],[[231]],[[232]],[[233,234,-106]],[[235]],[[236,237,238,239,240,241]]]},{"type":"Polygon","id":"28","arcs":[[-195,242,-6,243,244]]},{"type":"Polygon","id":"30","arcs":[[245,-149,-160,-173,246]]},{"type":"Polygon","id":"33","arcs":[[247,-116,248,-121,249]]},{"type":"MultiPolygon","id":"36","arcs":[[[250,-138]],[[251,252,-127,-176,253,-136,-155]]]},{"type":"Polygon","id":"39","arcs":[[-235,254,-159,-185,-218,-107]]},{"type":"Polygon","id":"41","arcs":[[255,256,257,202,-203,-202,258]]},{"type":"Polygon","id":"47","arcs":[[-182,-221,-180,-220,259,-146,-101,-2,-243,-194]]},{"type":"Polygon","id":"49","arcs":[[260,-171,-94,-86,261]]},{"type":"MultiPolygon","id":"51","arcs":[[[-226,262]],[[-187,-230,-264,-228,264,-143,-260,-219]]]},{"type":"MultiPolygon","id":"53","arcs":[[[265]],[[266]],[[267]],[[268,-256,269]]]},{"type":"MultiPolygon","id":"55","arcs":[[[270]],[[271]],[[272]],[[273]],[[274,-242,240,-240,238,-238,275,-190,-216,-129]]]},{"type":"Polygon","id":"31","arcs":[[-162,-217,-184,-110,-90,-170]]},{"type":"Polygon","id":"45","arcs":[[-145,276,-103]]},{"type":"Polygon","id":"16","arcs":[[-269,277,-247,-172,-261,278,-257]]},{"type":"Polygon","id":"32","arcs":[[-203,-258,-279,-262,-85,-204]]},{"type":"Polygon","id":"50","arcs":[[279,-250,-120,-253]]},{"type":"MultiPolygon","id":"22","arcs":[[[280]],[[281]],[[282]],[[-196,-245,283,-167]]]},{"type":"MultiPolygon","id":"44","arcs":[[[-123,284]],[[-174,-125,285]]]}]}},"arcs":[[[16457,4317],[34,18],[9,-13],[-43,-5]],[[16479,6132],[89,3],[133,-4],[77,0],[131,-3]],[[16909,6128],[9,-105],[25,-269],[7,-97],[29,-335],[37,-171],[-6,-38],[18,-23],[-28,-48],[1,-47],[-14,-67],[15,-122],[-10,-127],[17,-70]],[[17009,4609],[-147,-3],[-104,0],[-80,2],[-99,-1],[-5,-57],[37,-66],[-7,-56],[14,-35],[-26,-59]],[[16592,4334],[-80,-21],[41,25],[-25,45],[-1,79],[-16,26],[-9,-15],[-12,-124],[-21,24],[-22,-5]],[[16447,4368],[-4,190],[-3,138],[-6,253],[5,93],[15,302],[20,367],[4,53],[18,329],[-17,39]],[[6099,15415],[17,29],[9,-6],[-17,-39],[-9,16]],[[5882,15801],[17,26],[5,37],[18,-10],[-16,-21],[-3,-24],[-21,-8]],[[5660,14931],[17,29],[25,-20],[-10,28],[4,18],[34,1],[-17,18],[9,18],[26,-9],[-8,19],[27,13],[-18,13],[45,29],[-9,34],[16,21],[40,5],[-7,-39],[-23,-40],[3,-27],[21,3],[1,23],[26,-26],[12,15],[7,-10],[-10,-39],[5,-7],[6,24],[20,7],[-2,-38],[-18,-29],[-19,8],[-6,26],[-13,-8],[8,-33],[-36,-2],[-10,-18],[-9,37],[-6,-38],[-31,-32],[-100,26]],[[5637,15437],[24,9],[11,-14],[-3,-16],[-25,-6],[-7,27]],[[5504,14350],[23,27],[21,2],[15,-25],[21,5],[-13,-22],[-46,-6],[-21,19]],[[5435,14665],[11,5],[3,25],[28,50],[49,32],[41,-4],[0,-37],[15,-19],[13,32],[-7,24],[31,-4],[-44,24],[-1,42],[48,25],[13,-18],[4,-43],[9,4],[2,43],[21,-12],[4,15],[-22,12],[-12,19],[4,14],[70,-39],[-35,50],[70,-25],[4,17],[22,4],[-28,-55],[-4,-27],[11,-12],[0,31],[9,14],[10,-16],[16,39],[14,-7],[24,27],[-3,-15],[17,-5],[-24,-11],[11,-12],[-3,-16],[34,-9],[-14,-18],[-24,12],[-9,-16],[10,-3],[-5,-17],[15,-3],[-15,-29],[21,21],[31,-13],[-23,-39],[-8,-36],[-90,34],[-5,-15],[52,-34],[-5,-23],[-31,-22],[-15,23],[-25,1],[-10,-12],[29,-15],[-45,-20],[57,-21],[-57,-28],[2,-16],[-16,-17],[-17,34],[20,36],[-5,8],[-31,-49],[-26,7],[-3,-11],[15,-2],[6,-21],[-24,-27],[1,-22],[-48,-46],[-29,0],[13,38],[37,37],[-1,12],[-20,-7],[15,50],[17,17],[-4,10],[-82,-119],[-2,28],[-35,28],[-1,67],[-8,27],[-36,19],[8,10],[-5,20]],[[5430,14309],[47,65],[22,-19],[-57,-57],[-12,11]],[[5274,14077],[26,33],[5,-10],[-5,-47],[-21,4],[-5,20]],[[5108,14158],[11,23],[8,-19],[-8,-21],[-11,17]],[[5012,14350],[41,14],[15,-17],[-56,3]],[[4752,14077],[16,25],[16,-19],[-32,-6]],[[4681,13723],[7,20],[12,-9],[-5,-19],[-14,8]],[[4658,13743],[7,27],[-6,15],[18,0],[3,-33],[-22,-9]],[[4625,13835],[10,-7],[13,31],[4,-45],[-6,-20],[8,-10],[-27,-3],[-2,54]],[[4527,13735],[29,41],[-16,6],[-3,25],[13,16],[16,-14],[-8,30],[18,-5],[11,38],[7,-8],[-10,-39],[15,5],[-2,-20],[-20,-8],[-46,-92],[-4,25]],[[4511,13925],[35,9],[-1,-26],[-34,17]],[[4426,13883],[25,33],[11,-8],[-2,-15],[14,17],[24,-19],[15,8],[5,-21],[-6,-20],[-37,31],[13,-58],[-7,-19],[-27,30],[-22,-35],[-6,76]],[[4389,15131],[4,43],[62,43],[-33,-89],[-32,-12],[-1,15]],[[4288,13845],[27,13],[-5,-17],[-22,4]],[[4253,13807],[12,23],[47,-43],[-18,15],[-14,-19],[-27,24]],[[4165,13735],[17,22],[16,-9],[0,-27],[-14,-25],[-19,39]],[[4123,17036],[24,20],[33,-16],[-1,-16],[-44,-5],[-12,17]],[[4098,13553],[1,16],[78,-39],[-18,-19],[-42,23],[-10,-10],[-13,19],[4,10]],[[3702,13419],[50,6],[-20,-19],[-30,13]],[[3626,13476],[7,18],[19,1],[8,-7],[-14,-11],[26,-15],[1,-14],[-14,1],[-11,-26],[-13,8],[-2,26],[10,11],[-17,8]],[[3557,13436],[19,29],[53,-34],[-35,-36],[-28,3],[-9,38]],[[3334,15749],[99,0],[6,10],[-4,13],[20,22],[22,-4],[15,28],[19,-14],[37,32],[12,-44],[33,8],[33,-19],[-7,-49],[10,-25],[-8,-13],[14,-36],[13,3],[-6,-27],[-73,-18],[-17,-19],[5,-21],[-15,-2],[-37,38],[-34,-1],[-119,83],[-1,23],[-17,32]],[[3266,13120],[66,48],[42,8],[2,23],[14,-3],[-10,34],[26,12],[-11,11],[3,13],[27,7],[5,-22],[9,2],[-4,16],[8,11],[-40,8],[-19,27],[18,45],[64,26],[10,-21],[-10,-13],[14,-18],[21,16],[10,34],[9,-19],[7,9],[12,-20],[-5,-19],[-52,-50],[1,-13],[75,47],[-13,-40],[-63,-42],[7,-15],[-10,0],[-2,-20],[-10,5],[-4,-23],[-12,8],[-2,-24],[-48,2],[-97,-75],[-38,25]],[[3220,17826],[25,28],[139,84],[52,39],[50,34],[119,74],[103,50],[131,44],[131,-9],[-24,-3],[-2,-36],[-18,-25],[7,-41],[-44,-37],[30,2],[25,-49],[70,9],[98,2],[60,-23],[41,19],[50,-22],[59,92],[48,-20],[34,9],[-19,36],[-69,26],[-65,-20],[6,64],[-50,67],[-50,16],[-24,48],[26,36],[24,-3],[37,-59],[15,-3],[-10,-51],[82,-79],[41,15],[6,16],[-27,1],[-71,74],[15,63],[20,30],[31,0],[-54,34],[-114,-28],[-32,20],[-23,2],[-2,-16],[-137,41],[-13,10],[1,32],[-13,53],[-31,71],[-34,40],[-140,107],[-43,37],[-110,47],[-43,50],[-100,25],[89,47],[13,44],[6,77],[-4,39],[147,-8],[85,13],[93,14],[119,81],[61,93],[3,87],[23,76],[111,144],[77,53],[98,-13],[79,31],[99,69],[94,90],[79,31],[37,-30],[48,-4],[148,34],[44,28],[115,129],[40,25],[7,-22],[75,-20],[9,-27],[16,14],[59,-16],[9,-33],[-53,-43],[-24,-2],[7,-48],[48,-5],[26,20],[-4,25],[28,24],[25,-11],[2,20],[-16,14],[21,18],[13,-15],[-2,21],[9,7],[69,-46],[8,-13],[-7,-11],[6,-52],[36,3],[31,-25],[46,45],[108,14],[55,-15],[113,-23],[6,-11],[-47,-40],[9,-31],[119,-21],[-10,-14],[6,-8],[-32,-9],[-5,-7],[12,-9],[53,2],[51,-24],[43,30],[78,12],[26,-28],[83,39],[67,3],[111,-44],[30,7],[22,-24],[0,-15],[21,-6],[24,17],[1,-21],[15,19],[71,-55],[72,8],[14,-24],[29,-4],[17,15],[102,-3],[69,-4],[74,-52],[76,-27],[55,3],[27,26],[95,32],[104,12],[126,-68],[16,-22],[161,-84],[71,-19],[0,-2953],[1,-318],[-1,-291],[78,-31],[10,32],[80,-47],[48,59],[102,6],[-19,-101],[28,-37],[54,-32],[7,-38],[17,-26],[159,-191],[17,-97],[-4,-31],[116,96],[40,3],[19,45],[-1,69],[29,0],[11,23],[-20,28],[146,77],[37,-38],[37,-52],[-6,-54],[17,-54],[43,-13],[3,-22],[19,-23],[15,0],[17,-36],[-4,-22],[16,-7],[-4,-15],[13,-23],[68,-50],[76,-114],[-13,-17],[47,-89],[17,-58],[71,-149],[65,-150],[-19,-46],[53,-17],[-13,-67],[42,-26],[-4,-20],[10,-58],[43,5],[82,-79],[50,-15],[27,-38],[26,-11],[6,-38],[30,-17],[24,8],[17,-47],[-2,-30],[-23,-57],[4,-70],[24,-114],[-59,-138],[-59,-77],[-16,39],[-7,-21],[-19,23],[-1,54],[-10,11],[5,33],[-18,42],[37,38],[-9,52],[9,40],[-6,62],[-52,109],[-4,-11],[29,-48],[23,-96],[-11,-40],[11,-50],[-5,-10],[-12,36],[0,-47],[-22,-34],[-22,15],[16,60],[-15,-3],[6,-24],[-5,-14],[-24,-18],[-13,36],[-7,-15],[-49,62],[0,25],[32,27],[-12,15],[-1,38],[15,22],[-11,0],[3,39],[-25,-6],[10,-32],[-8,-48],[-12,-23],[-10,4],[4,-31],[-6,-14],[-29,24],[-22,77],[12,-10],[4,25],[16,12],[7,48],[-4,33],[16,26],[5,30],[-13,-4],[-26,-48],[8,-37],[-5,-14],[-20,1],[-15,-29],[-2,33],[-11,8],[-8,42],[-19,-6],[0,-15],[-16,38],[-2,40],[20,9],[12,38],[17,4],[10,-24],[4,21],[-9,55],[23,-14],[9,-30],[-1,33],[-25,27],[-2,17],[-13,-3],[-20,26],[2,47],[-52,64],[-8,26],[17,14],[-6,19],[-23,-18],[-39,40],[-16,-9],[-32,25],[-5,24],[9,24],[30,-6],[6,16],[-32,13],[-10,52],[8,27],[-15,-3],[-18,23],[4,34],[82,-43],[-66,68],[-2,31],[-10,-5],[-1,-22],[-12,1],[-56,103],[-7,46],[4,38],[16,14],[-7,32],[-22,-38],[7,-21],[-8,-19],[-80,19],[-24,57],[-3,36],[-32,72],[11,0],[-7,57],[-11,-18],[1,-19],[-21,43],[-10,88],[-31,82],[-25,7],[17,-12],[24,-70],[-29,50],[-26,15],[42,-68],[2,-60],[37,-120],[-7,-7],[21,-94],[-7,-40],[7,-21],[-37,16],[-25,64],[-33,11],[-46,-18],[2,26],[-17,12],[18,12],[-3,40],[-30,75],[8,8],[-2,30],[-18,24],[9,-43],[-7,-41],[-16,-2],[-41,33],[-9,49],[-14,-29],[-48,21],[-1,-17],[77,-45],[18,-35],[-17,-32],[39,25],[30,-112],[-37,-25],[-7,4],[5,15],[-10,5],[-9,-30],[-26,7],[-8,-39],[-17,2],[-5,25],[-36,41],[-28,0],[-94,88],[-1,16],[-40,44],[-1,34],[-41,55],[-122,89],[-156,111],[22,38],[23,-12],[12,37],[-13,2],[-7,63],[24,46],[-8,19],[-40,-83],[-88,-51],[-96,19],[-89,51],[-10,19],[31,4],[6,23],[-17,57],[-31,9],[31,-56],[-39,-23],[-156,46],[-61,3],[-164,-40],[-50,4],[-65,-77],[25,55],[37,39],[27,0],[-43,46],[-6,-27],[-31,37],[-62,12],[28,17],[-36,9],[20,59],[-9,5],[-25,-19],[-12,-40],[-23,4],[-57,53],[-61,6],[27,20],[15,25],[-9,3],[-58,-47],[-39,-6],[0,-17],[36,9],[8,-26],[-94,-46],[-7,16],[28,25],[-32,-1],[-1,18],[22,36],[22,-9],[109,49],[-16,7],[0,23],[-18,-22],[16,38],[-57,-36],[35,47],[-4,12],[-68,-36],[-32,4],[-6,19],[75,26],[13,21],[-63,-21],[-18,23],[-23,-25],[-2,19],[19,7],[-8,32],[23,49],[57,2],[-4,12],[-54,-1],[-59,-70],[-14,4],[12,11],[-13,55],[10,10],[-13,3],[-8,-8],[7,-37],[-8,-34],[-23,11],[-2,-22],[-16,-15],[-19,30],[-4,-23],[-5,4],[7,63],[-8,4],[-11,-43],[3,-46],[-11,-3],[1,16],[-16,11],[-5,-15],[10,-21],[-67,-10],[5,41],[26,67],[29,40],[6,33],[-55,-100],[-17,25],[-2,-26],[-28,-75],[-13,9],[-4,-15],[15,-9],[-3,-30],[6,-2],[11,27],[28,-5],[3,-30],[-27,-25],[-13,-25],[0,-20],[41,45],[24,-57],[-14,-63],[-32,20],[-16,-32],[31,-4],[36,-41],[16,-28],[-9,-25],[-64,-23],[5,17],[-15,22],[5,20],[-10,20],[-17,-75],[-11,23],[-20,-33],[-20,16],[-18,-13],[-9,17],[-29,-5],[-5,9],[14,25],[-5,4],[-16,-12],[-18,-58],[-17,-13],[-6,5],[16,46],[-9,56],[-9,2],[-2,-36],[7,-17],[-36,-56],[17,-25],[-3,-25],[-16,11],[-8,41],[5,13],[-6,25],[-11,2],[-1,-118],[-16,38],[-30,20],[16,-25],[-1,-21],[-69,-97],[-6,-28],[-7,1],[-2,23],[21,78],[-27,-57],[-7,3],[-6,47],[-14,-17],[10,-20],[-3,-26],[-24,0],[-28,-46],[4,-14],[-9,-13],[-9,-4],[-10,30],[-8,-32],[-33,-3],[-17,26],[-31,-45],[-24,-2],[-4,25],[-36,12],[-2,23],[17,41],[62,25],[0,14],[40,27],[18,-2],[-6,22],[36,53],[-22,-3],[-64,-55],[-58,41],[-3,15],[28,96],[47,69],[6,56],[14,10],[5,60],[-23,68],[63,29],[108,93],[30,-53],[33,-14],[20,36],[18,3],[127,-52],[-14,30],[-85,27],[-79,67],[25,21],[37,66],[45,24],[-31,18],[-43,-42],[-7,-46],[-11,-10],[-80,3],[-33,19],[-60,-44],[-23,-51],[-52,-13],[-52,-57],[14,-57],[-23,8],[-29,-23],[-13,-30],[-35,-34],[-3,-24],[16,-19],[-54,-64],[-31,3],[2,-22],[27,-40],[-22,-59],[-84,-20],[-12,-20],[43,9],[4,-16],[-9,-38],[-27,-22],[-17,12],[3,-11],[-7,-6],[-11,6],[5,36],[-13,23],[2,-39],[-5,-18],[-19,3],[-3,-11],[9,-10],[-5,-17],[-29,-3],[10,-31],[-5,-10],[-65,-27],[15,-14],[-14,-11],[-10,-48],[-14,-12],[14,-8],[3,-39],[16,20],[60,1],[13,-26],[37,-15],[24,-42],[-16,-5],[-9,-39],[-31,-39],[-52,-16],[-3,-31],[-23,-10],[10,-43],[-28,-7],[-1,-15],[11,-15],[-22,-47],[5,-8],[-22,-17],[-21,19],[1,-31],[-20,-15],[-22,13],[-15,-20],[-31,4],[-20,-22],[8,-17],[-5,-17],[-40,-15],[9,-26],[-4,-13],[-51,18],[-3,-44],[-15,-9],[-2,-31],[-51,5],[4,-47],[-32,13],[-54,-56],[-3,-14],[8,-4],[28,21],[2,-16],[-12,-20],[11,-23],[-34,-51],[-3,-24],[-38,-5],[-9,-27],[-12,25],[-27,-49],[-14,-2],[3,-16],[-10,-9],[-30,36],[-13,-5],[7,-30],[-17,-3],[-8,-22],[18,-30],[-36,-6],[-10,25],[-51,-30],[-5,-16],[39,2],[4,-17],[-10,-16],[-39,18],[-3,-23],[-45,-2],[-15,-43],[47,-18],[-20,-31],[35,6],[-33,-25],[-14,-21],[1,-17],[-14,11],[10,-22],[-4,-16],[-10,12],[-1,-17],[-15,26],[0,31],[-11,-20],[2,-45],[-33,17],[-10,-26],[-77,-25],[-6,-31],[-10,15],[3,26],[-13,-6],[6,-44],[-9,-23],[3,-15],[-33,-37],[1,17],[14,2],[-5,51],[11,23],[-34,17],[-13,-28],[-23,3],[-5,-27],[-21,-24],[-38,3],[3,-24],[-24,-49],[-13,39],[-25,-18],[18,-4],[-1,-22],[-19,-4],[-14,29],[-61,-64],[-45,1],[6,52],[18,46],[-28,5],[-28,-43],[2,-42],[-36,-78],[-24,8],[14,-45],[-15,-13],[-21,31],[-7,-20],[6,-16],[-11,-15],[-36,12],[-9,24],[19,2],[-12,15],[-5,35],[-19,20],[-16,-32],[24,-32],[-7,-15],[8,-48],[-13,10],[-31,-27],[-22,29],[-6,30],[-31,4],[-5,-19],[31,-38],[-56,-54],[10,-18],[21,8],[21,-43],[-27,6],[-20,27],[-14,-13],[1,-22],[-28,-17],[-62,8],[-45,-18],[-37,-63],[-64,-1],[-17,62],[39,31],[38,99],[23,-10],[74,55],[60,4],[18,-36],[2,-37],[16,8],[-4,30],[18,-10],[-9,13],[-4,61],[34,22],[38,0],[6,23],[-8,10],[26,15],[16,32],[10,-17],[13,16],[-3,27],[-12,-3],[54,90],[76,77],[162,52],[6,-4],[-12,-24],[8,0],[-2,-16],[-17,-6],[-2,-28],[23,-32],[25,0],[-17,18],[-6,38],[50,-8],[4,-28],[29,-10],[4,7],[-8,13],[16,5],[-61,58],[38,113],[88,101],[144,117],[18,-22],[30,1],[4,20],[-9,30],[9,40],[42,78],[51,46],[50,71],[17,8],[5,-24],[11,-5],[-4,48],[-17,10],[22,185],[38,36],[-33,22],[4,52],[12,35],[62,77],[25,102],[-12,0],[-19,-41],[-69,-36],[-101,-60],[-15,2],[-32,57],[-24,12],[13,76],[-7,-1],[-15,-33],[-24,-18],[-1,-38],[-14,-27],[26,-80],[-32,-36],[-25,11],[-67,144],[-32,18],[9,22],[-9,14],[-15,-3],[-4,-28],[-9,2],[1,-21],[-17,-10],[-13,34],[-27,-1],[-1,19],[-13,-6],[-15,20],[11,15],[-10,30],[-54,-41],[-30,-51],[-8,18],[-21,-11],[-56,-40],[-6,-30],[-63,-43],[-20,32],[-49,5],[29,15],[19,-9],[18,42],[-9,105],[-26,38],[-12,46],[17,42],[41,42],[-64,149],[-2,24],[-45,85],[-19,-9],[2,-37],[-12,-25],[-27,4],[-106,-66],[-97,-6],[-38,23],[-8,33],[14,6],[-11,22],[-32,21],[-52,83],[-25,3],[-47,50],[27,40],[-65,-13],[-10,17],[7,11],[19,0],[50,55],[-12,25],[19,8],[-16,2],[19,49],[-21,-15],[-27,27],[40,21],[0,15],[-28,4],[-8,25],[-20,14],[-13,-37],[-37,10],[-5,64],[-32,9],[-17,44],[29,27],[-28,25],[-27,-8],[0,-15],[-13,7],[-5,29],[5,48],[2,-31],[55,15],[-33,22],[-13,33],[74,12],[-17,43],[-1,43],[108,171],[14,45],[29,17],[-6,38],[15,62],[33,43],[-8,15],[35,43],[64,19],[51,-18],[69,-67],[43,8],[39,56],[26,9],[65,98],[-5,19],[38,-9],[7,-25],[148,22],[61,102],[0,24],[-31,97],[-3,56],[-48,62],[-40,9],[6,32],[16,11],[59,-13],[-6,15],[43,30],[1,37],[-67,78],[-29,-54],[-25,-10],[-25,14],[-35,-31],[-48,-11],[-11,-23],[-51,-34],[-12,-23],[-3,-32],[-26,-23],[-12,66],[-30,16],[2,11],[-24,27],[-23,-20],[46,-26],[1,-16],[-24,-30],[-13,27],[-57,36],[-110,0],[-126,-50],[-122,39],[-80,18],[-29,26],[-12,31],[0,25],[12,12],[-3,20],[-44,39],[0,20],[-34,39],[43,-10],[29,25],[-1,18],[21,20],[-23,20],[-152,27],[-112,67],[-9,30]],[[3067,12947],[16,9],[-1,19],[11,0],[6,31],[12,10],[4,53],[27,35],[42,-5],[-12,23],[12,59],[56,34],[36,-17],[-11,-32],[3,-19],[-72,-55],[-37,-79],[-41,-32],[-2,-17],[-9,7],[-48,-39],[8,15]],[[2949,12991],[14,22],[-3,-30],[-11,8]],[[2944,14379],[53,-7],[-29,-21],[-24,28]],[[2909,12941],[38,18],[18,-11],[-10,-35],[-18,17],[-26,-5],[-2,16]],[[2879,12894],[2,23],[20,-6],[-4,-18],[-18,1]],[[2840,14590],[43,22],[-2,-18],[-19,-20],[-22,16]],[[2771,12847],[27,37],[18,-9],[-7,-28],[-30,-23],[-9,7],[1,16]],[[2692,12806],[10,14],[10,-12],[-7,-18],[-12,-1],[-1,17]],[[2605,17022],[16,41],[0,49],[12,1],[10,-41],[116,-41],[69,48],[35,-5],[31,-27],[8,-47],[31,-18],[73,-33],[122,-23],[-29,-57],[-86,2],[-26,-29],[-6,-38],[-11,-15],[-18,8],[-14,46],[-19,21],[-53,18],[-17,40],[-32,27],[-90,26],[-60,-45],[-46,23],[-14,27],[-2,42]],[[2475,12732],[28,35],[24,-13],[-1,-14],[-36,-25],[-13,-1],[-2,18]],[[2401,15861],[4,22],[21,16],[5,-36],[20,-23],[90,-52],[-63,3],[-77,70]],[[2238,12669],[41,-11],[48,18],[2,-19],[90,-4],[-87,-25],[-75,12],[-19,29]],[[2026,12628],[39,3],[31,31],[35,-3],[21,12],[1,14],[26,3],[-8,13],[26,-1],[7,23],[-33,11],[44,43],[33,-35],[-12,-38],[-20,3],[-3,-15],[18,-33],[-43,1],[-11,-31],[-151,-1]],[[1922,12612],[23,4],[9,-30],[-32,26]],[[1881,12648],[24,12],[14,-27],[-12,-12],[9,-18],[-30,-5],[-5,50]],[[1875,12552],[3,18],[44,7],[-2,-18],[-13,0],[7,-17],[-17,10],[-9,-22],[-13,22]],[[1750,12477],[20,39],[-6,30],[19,2],[5,20],[-8,22],[6,15],[19,-5],[12,19],[7,-29],[-13,-26],[55,5],[4,-21],[-4,-29],[-30,2],[-26,-34],[-14,10],[0,-24],[-14,-3],[-11,28],[-11,-36],[-10,15]],[[1632,12506],[70,29],[12,15],[2,42],[7,5],[18,-18],[-15,-32],[-2,-41],[-19,-10],[-22,20],[-39,-14],[-1,-14],[-11,18]],[[1545,12572],[46,14],[16,-34],[39,11],[-30,-24],[-5,-33],[-17,-20],[0,-20],[-5,18],[-26,11],[27,17],[-2,21],[-43,39]],[[1438,12540],[8,17],[12,-12],[0,-20],[-20,15]],[[1165,12611],[30,16],[18,-20],[-5,-23],[-21,-15],[-22,19],[0,23]],[[1023,12479],[46,-8],[54,-77],[39,-14],[-34,-7],[-51,70],[-54,36]],[[993,12610],[24,-13],[-14,-17],[-10,30]],[[787,12578],[47,34],[13,52],[18,-11],[-24,-46],[13,-18],[-33,3],[-12,-34],[-22,20]],[[149,12772],[44,39],[24,2],[-13,-25],[6,-34],[-61,18]],[[0,12972],[28,28],[79,-3],[54,-62],[-34,9],[-15,-27],[-38,-9],[-44,63],[-30,1]],[[9299,13743],[36,19],[12,-31],[-26,-23],[-22,35]],[[9272,13776],[16,41],[-8,14],[2,35],[38,-34],[-5,-65],[-43,9]],[[9235,13901],[6,22],[31,-44],[-17,-68],[-13,24],[-7,66]],[[9120,14288],[14,23],[12,-13],[-15,-19],[-11,9]],[[9043,14231],[5,17],[5,-7],[20,-54],[-26,16],[-4,28]],[[9036,14280],[23,38],[33,0],[19,-25],[-11,-18],[3,-27],[-35,-13],[-32,45]],[[8939,14001],[6,27],[11,-10],[-12,-34],[-5,17]],[[8917,13937],[9,38],[25,-8],[-11,-25],[5,-5],[34,43],[21,-14],[-12,-31],[-19,-6],[9,-20],[-26,-23],[-6,-32],[-13,26],[10,20],[-1,25],[-25,12]],[[8912,14130],[21,40],[23,10],[-13,5],[-1,15],[14,4],[-21,20],[8,10],[-6,28],[14,16],[69,-14],[21,-50],[-3,-23],[70,-77],[27,-54],[2,-41],[17,-9],[10,-38],[26,-35],[-62,45],[-16,-34],[15,12],[34,-19],[6,-9],[-23,-5],[5,-12],[19,7],[29,-53],[-18,-24],[20,-4],[10,27],[5,-7],[-3,-53],[-31,-44],[36,9],[4,-90],[-12,-35],[-22,-3],[-24,10],[-10,24],[-23,0],[27,27],[-44,43],[12,50],[-16,-16],[9,42],[-6,13],[-3,-18],[-16,-7],[8,-33],[-11,-19],[-28,18],[8,30],[-11,33],[-30,16],[38,-135],[14,-9],[-2,19],[14,6],[17,-21],[2,-41],[-23,17],[14,-56],[-33,11],[-1,19],[-47,78],[-1,28],[-12,23],[17,3],[-16,11],[2,39],[-37,-7],[-5,14],[3,27],[20,10],[7,-21],[10,7],[-8,9],[4,13],[29,17],[-17,31],[8,4],[-9,10],[2,22],[-14,-7],[-29,29],[7,8],[-4,28],[-16,6],[4,-18],[-6,-5],[-29,32],[24,22],[22,-18],[17,11],[-10,22],[-23,5],[4,49],[-37,-47],[-16,27]],[[8891,14110],[15,7],[2,-17],[-11,-14],[-6,24]],[[8821,14110],[35,3],[9,24],[-5,-33],[-25,-26],[-11,6],[5,9],[-8,17]],[[8813,14467],[44,42],[17,-14],[17,-44],[24,-8],[6,9],[-18,14],[-9,44],[-20,26],[26,26],[130,-35],[18,-24],[10,-46],[19,-11],[47,-80],[-46,-34],[-54,15],[3,-16],[-13,-17],[-36,18],[-16,-22],[-25,4],[-8,39],[-18,-21],[8,-9],[-1,-30],[-14,-1],[5,-27],[-21,-87],[-21,2],[-8,-34],[-16,23],[-11,85],[17,92],[-21,9],[3,25],[-12,19],[-6,68]],[[8722,15060],[39,-49],[4,-43],[24,13],[63,-14],[-2,-29],[47,-105],[2,-47],[12,-19],[3,-22],[-6,0],[-25,55],[-6,37],[-17,30],[-13,0],[18,-45],[-7,-7],[34,-56],[-1,-20],[14,-37],[-11,2],[9,-42],[-15,-21],[-22,8],[-10,-45],[-57,-67],[-17,1],[-8,73],[22,34],[-10,10],[0,23],[19,-4],[-24,47],[-21,79],[5,41],[-13,102],[-22,45],[-8,72]],[[8600,14663],[27,34],[-2,22],[21,21],[45,-48],[50,-11],[6,-42],[-24,4],[19,-23],[35,-199],[-6,-213],[-23,25],[-42,117],[15,24],[-26,-1],[-8,29],[-17,9],[-6,29],[-32,1],[-11,32],[23,-4],[-2,34],[15,30],[-23,28],[22,57],[-32,-4],[-24,49]],[[8574,14617],[1,37],[15,3],[36,-51],[24,7],[-10,-27],[-14,-5],[-16,-52],[-31,-8],[-4,36],[16,32],[-13,1],[-4,27]],[[8454,14879],[3,57],[32,27],[-5,47],[19,-1],[7,-37],[17,20],[27,-9],[31,33],[48,-45],[-26,-51],[3,-16],[40,57],[71,-37],[9,-26],[-2,-21],[-13,-15],[-28,14],[37,-44],[-27,-10],[28,-6],[20,-100],[-43,-14],[-81,80],[-19,1],[-2,-10],[31,-21],[-13,-10],[-2,-48],[-18,-29],[-30,16],[-38,69],[-7,-12],[-11,14],[-13,70],[-45,57]],[[6889,15820],[44,-4],[-14,-13],[-30,17]],[[6672,16005],[40,7],[-10,-17],[-30,10]],[[6642,15918],[2,29],[17,5],[13,-29],[-29,-18],[-3,13]],[[6571,15587],[7,30],[34,37],[-2,14],[49,45],[13,39],[16,14],[4,37],[16,11],[3,-14],[14,1],[-10,-17],[24,-4],[-97,-139],[18,-18],[-11,-14],[-78,-22]],[[6568,15762],[26,89],[13,-10],[-2,22],[26,28],[-9,-55],[-12,-13],[12,-13],[-23,-81],[-31,33]],[[6556,15946],[9,10],[20,-22],[-14,-15],[-15,27]],[[12080,5264],[32,14],[10,34],[-9,71],[-23,1],[-8,22],[5,68],[-9,14],[6,21],[-5,17],[11,3],[22,53],[5,55],[-7,88],[22,70],[45,57],[-7,34],[-35,41],[-14,97],[-27,62],[0,49]],[[12094,6135],[4,31],[-6,7],[12,14],[0,24],[-17,114],[3,45],[-9,72],[8,26],[-13,42],[-2,40],[30,23],[34,-3],[22,-49],[14,3],[17,65],[0,308]],[[12191,6897],[119,0],[132,0],[186,0],[58,1],[99,-2],[140,0],[96,0]],[[13021,6896],[0,-554],[0,-77],[0,-313],[0,-247],[0,-37],[0,-933]],[[13021,4735],[-158,1],[-76,-1],[-103,0],[-213,156],[-127,88],[-60,45],[-220,154],[1,47],[15,39]],[[13021,8423],[144,0],[92,0],[194,0],[40,-1],[81,-1],[144,1],[134,1]],[[13850,8423],[167,0],[164,0],[0,-381]],[[14181,8042],[1,-330],[0,-416],[1,-45],[0,-357]],[[14183,6894],[-159,3]],[[14024,6897],[-121,-1],[-101,-2],[-110,0],[-20,1],[-179,0],[-112,2],[-91,0],[-136,-1],[-133,0]],[[13021,6896],[1,203],[-3,284],[1,240],[0,609],[1,191]],[[17653,2208],[31,30],[4,-10],[-35,-20]],[[17539,2156],[11,34],[50,59],[23,-22],[10,-31],[-26,-20],[-18,7],[-29,-31],[-21,4]],[[17505,2146],[24,8],[-16,-19],[-8,11]],[[17464,2968],[14,-75],[27,-19],[-13,-11],[-17,26],[-11,79]],[[17009,4609],[24,-111],[81,-8],[155,-18],[123,-17],[80,-11],[7,-80],[22,4],[6,79],[-6,66],[15,30],[84,-45]],[[17600,4498],[-1,-79],[31,-263],[53,-268],[61,-201],[8,-47],[-13,-37],[6,-102],[31,-136],[21,-137],[37,-223],[-8,-203],[-8,-187],[-4,-41],[-5,30],[-19,-47],[-7,-59],[6,-31],[-10,-22],[0,-16],[12,13],[19,63],[-30,-127],[-50,-97],[27,57],[9,54],[-13,13],[-32,-27],[-16,13],[-45,-26],[-10,17],[-5,23],[7,60],[-26,117],[-10,1],[-6,33],[-40,46],[-11,-17],[-30,201],[-31,65],[0,-21],[-8,-4],[-13,75],[15,-6],[7,52],[-4,60],[-16,-16],[4,-48],[-20,-27],[-3,41],[-75,272],[6,-16],[22,42],[29,87],[-3,25],[-13,6],[3,-37],[-13,10],[0,45],[-23,24],[-5,-31],[16,-14],[6,-36],[-8,-43],[-13,-2],[-3,-33],[-1,41],[-18,55],[-2,135],[13,-61],[-2,50],[20,97],[1,97],[-8,9],[-3,50],[7,21],[-21,65],[2,27],[-32,11],[-9,-18],[-4,48],[-15,13],[-12,55],[-26,32],[-3,58],[-21,20],[-16,62],[-64,83],[-41,-2],[-16,-34],[4,-41],[-32,4],[-57,-68],[-6,19],[-13,-26],[-21,1],[18,-36],[53,54],[-59,-68],[-29,35],[-21,-7],[-11,70],[5,14],[7,-72],[7,45],[-21,54],[-82,110],[-63,48],[-75,10],[-127,-42]],[[16909,6128],[24,-1],[81,2],[109,1]],[[17123,6130],[116,-1],[85,5]],[[17324,6134],[-2,-23],[-34,-57],[-2,-41],[55,-80],[21,1],[27,-124],[26,-79],[34,-41],[18,-32],[8,-46],[45,-65],[-2,-45],[28,-49],[4,-28],[42,-51],[-3,-22],[14,-41],[2,-85],[36,-59],[13,-69],[-6,-14],[7,-51],[37,-30]],[[17692,5003],[8,-4],[-3,-21],[-15,-5],[-3,-15],[6,-3],[-10,-20],[-12,8],[-2,-18],[6,-4],[-5,-19],[-22,-19],[12,-9],[-1,-28],[-4,-20],[-17,-9],[14,-11],[-14,-43],[-5,-76],[-18,-28],[-4,-45],[-11,-14],[14,0],[-6,-102]],[[16591,8693],[21,-12],[-4,-13],[33,-8],[67,52]],[[16708,8712],[53,0],[118,0],[163,0],[0,-24]],[[17042,8688],[1,-79],[0,-453],[-2,-143],[-1,-313]],[[17040,7700],[-13,-22],[11,-33],[-5,-25],[13,-10],[-8,-15],[4,-15],[-28,-4],[-30,-34],[-17,18],[-32,-11],[6,-65],[-32,-38],[-11,-53],[-26,-9],[-13,-44],[-2,-52],[-21,-25],[-36,37],[-1,31],[-17,21],[8,-23],[-23,-12],[2,-20],[-11,-3],[2,-43],[-14,-3],[-7,-30],[-2,25],[-18,2],[-7,29],[-35,-26],[-9,-42],[-11,-10],[-5,20],[-37,38],[-20,-10],[-17,24],[-4,-22],[7,-21],[-8,-13],[-7,1],[-1,28],[-25,-10],[-12,19],[-6,-14],[6,-29],[-7,-16],[-14,11]],[[16507,7202],[-6,0],[-2,12],[7,-3],[-10,30],[14,-3],[-8,10],[8,22],[-4,28],[12,6],[1,12],[-7,-6],[13,24],[-11,39],[11,19],[12,-9],[19,77],[14,13],[5,49],[21,39],[-9,45],[6,36],[-10,14],[-11,67],[11,20],[-4,36],[11,13],[0,248],[1,177],[0,392],[0,84]],[[14181,8042],[153,0],[62,0],[157,-1],[162,1],[97,0],[166,-1],[157,0],[165,0]],[[15300,8041],[29,-47],[34,5],[9,-61],[-14,6],[-24,-81],[37,-60],[-5,-8],[13,-52],[40,-24],[-3,-159],[-1,-268],[0,-272],[-1,-124]],[[15414,6896],[-148,1],[-117,-1],[-100,0],[-130,0],[-124,0],[-154,1],[-153,1],[-88,-2],[-125,-1],[-92,-1]],[[19747,9628],[4,27],[15,-29],[-9,-15],[-10,17]],[[19673,9610],[20,28],[9,-45],[-17,-17],[-12,34]],[[19670,9663],[14,51],[-6,-55],[-6,-9],[-2,13]],[[19382,9208],[-21,26],[3,37],[-29,59],[5,65],[-6,110],[0,30],[-7,282],[-9,248]],[[19318,10065],[13,15],[25,-44],[12,77],[25,-19],[-14,51],[28,58],[28,25],[-6,23],[26,37],[3,18],[-12,9],[0,22],[13,49],[-9,14],[14,56],[25,32],[10,107],[128,291],[8,-1],[22,-11],[-1,-65],[24,-30],[111,67],[74,-109],[0,-179],[1,-250],[6,-10],[-9,-13],[8,-23],[-9,-11],[1,-44],[59,-29],[5,-39],[-14,-4],[13,-43],[-11,-37],[24,-59],[9,24],[22,-11],[28,-94],[1,-39],[-46,-79],[-9,-2],[1,41],[-16,-9],[7,-20],[-22,-28],[-13,2],[10,-25],[-13,-19],[-11,34],[-14,-15],[-4,20],[-15,-49],[-25,-4],[-7,-30],[-9,24],[-13,-4],[-8,-44],[6,-11],[-34,5],[-10,35],[17,18],[-18,17],[-2,-22],[0,21],[-15,-19],[8,-47],[-15,-40],[5,-4],[-7,-10],[3,-41],[-9,-3],[0,47],[-10,15],[-3,21],[9,17],[-11,13],[4,8],[-17,-3],[8,67],[-17,-23],[-20,-1],[9,-27],[-25,-95],[11,-10],[-8,-9],[6,-19],[-6,-12],[-16,1],[-24,-46],[4,29],[-14,-9],[3,21],[-11,-3],[-12,-45],[-7,16],[-10,-25],[-7,8],[-2,-22],[-8,17],[-8,-30],[-16,-15],[-3,27],[-10,2],[-12,-27],[-28,-13],[-9,-53],[-8,10],[-18,-25],[3,-22],[-9,-30],[-22,-15],[-12,-72],[-13,-28]],[[19452,8541],[25,-6],[18,28],[9,-44],[-25,-4],[-27,26]],[[19360,8557],[11,0],[27,49],[20,-36],[6,13],[-1,-28],[-43,-2],[-10,-16],[-10,20]],[[18957,9088],[133,-7]],[[19090,9081],[119,-7],[75,-4],[43,62],[36,4]],[[19363,9136],[6,-68],[30,-12],[-9,-30],[-36,-14],[7,-16],[-27,-37],[6,-24],[-7,3],[-1,-26],[20,10],[27,-39],[13,-45],[-10,-39],[25,-22],[1,-44],[22,-27],[25,-11],[43,36],[-5,46],[-7,-10],[-3,49],[-9,12],[-8,-16],[-7,20],[20,-3],[25,-59],[6,-84],[-10,-56],[-1,47],[-59,-12],[-99,-87],[48,52],[6,64],[-16,9],[-6,-31],[-26,-13],[-7,-40],[-28,-7]],[[19312,8612],[-1,62],[-11,6]],[[19300,8680],[-5,13]],[[19295,8693],[-17,27],[-9,91],[-69,-4]],[[19200,8807],[-159,11],[-10,-15],[0,15],[-111,5]],[[18920,8823],[-3,14],[40,251]],[[14981,11474],[50,0],[158,0],[137,-1],[0,147],[32,-5],[22,-29],[24,-157],[-2,-40],[9,-14],[62,-16],[7,-19],[65,-9],[6,-42],[55,12],[-1,15],[20,15],[60,-1],[59,-31],[0,-16],[-14,-14],[34,-6],[24,-87],[15,9],[-5,28],[7,15],[34,1],[19,-49],[38,-12],[1,-32],[25,-3],[-2,-24],[53,15],[61,62],[8,-4],[12,-52],[105,5],[42,-48],[64,11],[-80,-70],[-94,-49],[-54,-56],[-102,-164],[-102,-129],[14,-31]],[[15847,10599],[-13,16],[-20,-18],[6,-6],[-7,-14],[-13,5],[0,-224],[-9,-23],[-15,3],[-46,-50],[-11,-48],[-14,-16],[-3,-55],[27,-15],[13,-38],[-19,-57],[2,-70],[-9,-19],[9,-46],[-10,-64],[44,-77],[37,-9],[14,-38],[43,-29],[16,-63],[50,-67],[23,-10],[32,-87],[-5,-37],[10,-67]],[[15979,9376],[-122,0],[-133,0],[-69,0],[-133,0],[-107,0],[-186,0],[-119,0]],[[15110,9376],[0,398],[1,33],[-1,256],[-6,21],[-32,21],[-29,74],[46,84],[3,42]],[[15092,10305],[-6,151],[-20,41],[-13,86],[6,103],[-10,13],[-6,245],[-45,202],[-6,155],[11,53],[-22,120]],[[18576,7900],[8,21]],[[18584,7921],[16,44]],[[18600,7965],[47,38],[0,22],[68,75],[-41,94],[-15,6],[-1,46],[-21,15],[-2,44],[5,33],[21,35],[-15,39],[28,44],[23,76],[22,27]],[[18719,8559],[131,-137],[-23,-118]],[[18827,8304],[-4,-11]],[[18823,8293],[-22,-11],[-10,-50]],[[18791,8232],[12,-23],[32,-11],[2,14],[1,-64],[-19,-198],[-40,-126],[-50,-80],[-38,-107],[-17,0],[14,83],[-27,22],[-20,-5],[-14,37],[-47,61],[4,46],[-7,10]],[[18577,7891],[-1,9]],[[18549,6491],[10,-6],[8,-40],[-9,3],[-9,43]],[[18501,6160],[5,20],[74,58],[10,107],[-7,82],[10,-65],[-11,-139],[-81,-63]],[[17561,6740],[140,-11],[118,-7],[101,0],[167,0],[44,1],[157,0],[63,3],[18,-1],[156,0]],[[18525,6725],[21,-151],[35,-140],[-32,83],[-21,157],[-24,43],[-8,-7],[4,-20],[16,-12],[20,-135],[-20,66],[-7,4],[1,-22],[9,-13],[-19,8],[-28,43],[21,-54],[-19,-13],[-13,24],[6,-34],[-40,33],[26,-31],[-46,-36],[-16,14],[-7,40],[4,49],[-10,-49],[9,-70],[28,-8],[22,15],[6,-16],[50,20],[8,-14],[-8,-39],[3,-72],[16,112],[23,0],[14,-52],[-1,-75],[-27,-21],[-42,-93],[-57,17],[-16,52],[18,1],[3,15],[-29,-15],[9,-47],[-75,39],[11,-20],[77,-44],[5,-23],[-16,-63],[-39,-51],[-30,37],[1,-21],[35,-32],[46,36],[2,21],[13,-37],[11,-1],[-5,24],[11,-9],[2,-28],[-21,-29],[-19,-68],[-10,6],[-6,33],[1,-27],[-10,-2],[25,-21],[76,161],[5,-6],[-58,-105],[-25,-75],[-2,22],[-21,18],[-59,-12],[-87,-93],[-45,-97],[-22,-119],[-36,24],[-60,-24]],[[18082,5696],[-118,227],[-70,137],[-37,0],[-150,5],[3,45],[-25,65],[-18,-24],[0,40],[-96,9],[-125,3],[-3,13],[-61,-56],[-58,-26]],[[17123,6130],[5,90],[13,15],[18,-7],[14,21],[0,41],[22,41],[19,18],[47,2],[55,75],[27,3],[15,38],[-1,20],[14,-2],[32,56],[3,-37],[9,-6],[34,62],[23,16],[14,-20],[17,9],[20,66],[19,21],[15,-8],[-6,25],[10,71]],[[13850,11474],[112,-1],[192,0],[126,0],[55,0],[115,1],[95,-1],[80,0],[84,1],[153,0],[119,0]],[[15092,10305],[-125,0],[-111,0],[-71,0],[-150,2],[-114,0],[-107,1],[-151,0],[-73,0],[-174,0],[-165,0]],[[13851,10308],[0,927],[-1,239]],[[15414,6896],[0,-190]],[[15414,6706],[12,-152],[19,-270],[-3,-267],[-2,-55],[-4,-347]],[[15436,5615],[-37,18],[-10,26],[-16,-3],[-17,44],[-43,38],[-11,-33],[-40,2],[-10,21],[-39,-38],[-17,20],[-35,-19],[-5,-30],[-20,2],[-11,-28],[-11,33],[-33,26],[7,19],[-15,5],[-5,-28],[-10,-3],[-19,15],[-7,35],[-12,-4],[2,-24],[-10,-18],[-7,6],[6,-14],[-12,-38],[-14,35],[6,10],[-7,31],[-7,-20],[-31,-16],[-3,31],[-16,-3],[-16,36],[-30,-51],[-22,10],[3,40],[-23,6],[-3,57],[-11,-15],[-32,16],[-20,-36],[-27,39],[-19,-10],[-37,32],[-34,-2],[-12,72],[-20,20],[-2,-30],[-20,14],[-32,-11],[-36,73],[-12,-7],[0,740],[-73,0],[-107,0],[-89,0],[-105,0],[-125,0]],[[14023,6706],[1,191]],[[17753,8795],[55,45],[12,27],[9,-8],[50,48]],[[17879,8907],[0,-104],[147,0],[46,1],[100,-1],[144,1],[129,-1],[164,1],[16,-51],[31,-26],[0,-73],[16,-49],[40,-18],[7,-28]],[[18600,7965],[-41,8],[-21,-38]],[[18538,7935],[-129,0],[-71,-1],[-90,0],[-140,1],[-182,0]],[[17926,7935],[-99,0],[-74,0],[0,350]],[[17753,8285],[0,510]],[[13848,9947],[3,361]],[[15110,9376],[-24,0],[-1,-19],[13,-21],[0,-36],[-9,-2],[3,-27],[14,-1],[7,-39],[-12,-27],[-6,-75],[-15,-31],[1,-25],[19,-29],[3,-43],[8,-10]],[[15111,8991],[-27,6],[-17,39],[4,17],[-73,45],[-15,28],[-104,9],[-10,-28],[-19,-12],[-74,70],[-5,20],[-67,0],[-111,-1],[-91,1],[-127,-1],[-160,1],[-106,0],[-85,0],[-174,1]],[[13850,9186],[-1,115],[0,599],[-1,47]],[[15436,5615],[22,-36],[28,18],[24,-16]],[[15510,5581],[0,0]],[[15510,5581],[0,-202]],[[15510,5379],[0,-392],[36,-83],[-2,-67],[16,-29],[23,-133],[12,4],[2,-61],[-8,-7],[7,-29],[-5,-40],[-31,-109],[7,-38],[-11,-41],[10,-17],[3,-56],[-8,-23],[6,-6],[-38,-102],[15,-41]],[[15544,4109],[-49,-17],[-77,-68],[-22,-38],[-9,3],[18,38],[30,19],[-9,18],[-37,-9],[13,55],[0,25],[-10,9],[-19,-40],[-9,-7],[-3,15],[-11,-15],[4,-22],[-6,-16],[18,-24],[3,-72],[-34,-51],[-10,6],[-1,-29],[3,-9],[53,82],[0,15],[16,-5],[-109,-178],[-70,-76],[-89,-95],[-109,-194],[-49,-183],[-12,-105],[4,-136],[31,-272],[-21,175],[-14,5],[11,9],[-16,120],[6,175],[47,214],[27,69],[79,95],[3,24],[-43,-35],[-4,33],[-10,4],[-6,-71],[-22,-39],[-17,24],[-19,-20],[-10,-22],[12,-7],[15,19],[4,-25],[-26,-80],[-11,17],[-41,3],[-3,-12],[22,-6],[2,-36],[19,-17],[-26,-144],[-16,-17],[-7,6],[9,6],[-3,21],[-21,-35],[17,-16],[19,13],[-9,-174],[6,-75],[27,-129],[-3,-47],[4,-24],[20,-9],[1,-42],[-21,0],[-13,-10],[-3,-32],[-12,3],[-34,66],[-91,13],[-44,63],[-32,5],[-24,48],[-47,14],[-31,170],[-30,69],[2,86],[-16,24],[8,38],[-4,58],[-61,90],[-9,69],[-60,116],[-13,73],[6,10],[-27,61],[-8,62],[-18,45],[-3,60],[-17,28],[-3,28],[-36,46],[-8,35],[-33,23],[1,40],[-7,-20],[-20,70],[-22,16],[-27,-13],[-56,8],[-42,35],[-8,-5],[-6,-37],[-47,-9],[-23,-84],[-14,-120],[-16,-10],[-21,-75],[-27,-1],[-85,105],[-41,24],[-38,74],[-40,47],[-29,109],[-5,120],[-24,58],[-11,82],[-49,75],[-30,20],[-92,195],[-42,38],[-29,102],[-24,19]],[[13439,4907],[-18,32],[3,51],[197,0],[149,0],[134,0],[109,0],[0,397],[1,83],[2,186],[1,76],[0,497],[0,142],[0,335],[6,0]],[[13850,9186],[0,-763]],[[13021,8423],[-81,-1],[-85,0],[-166,0],[0,144],[0,239]],[[12689,8805],[0,221],[1,53],[0,358],[-1,311]],[[12689,9748],[-1,200],[115,0],[41,1],[52,0],[122,-1],[132,0],[188,0],[94,-2],[120,2],[78,0],[150,-1],[68,0]],[[19200,8807],[0,-226],[-7,-2],[-3,-35]],[[19190,8544],[-55,2],[-33,-24],[-50,-5],[-34,-2],[-2,20],[-37,-56],[-8,7],[-79,-69]],[[18892,8417],[-12,44],[41,42],[-12,32],[11,288]],[[15224,8264],[100,-3],[94,-2],[93,1],[78,2],[154,4],[151,9],[33,-59],[1,-18],[17,-13]],[[15945,8185],[-16,-76],[24,-170],[108,-191],[6,-55],[-5,-12],[8,-49],[14,-22],[29,35],[49,-43],[-17,-48],[5,-43],[-31,-103],[3,-48],[44,-76],[24,-17],[-2,-33],[18,8],[31,-45],[-1,-13],[25,-23],[7,-41],[-8,-2],[1,-17],[15,-53],[-16,-42],[11,-18],[13,-76],[14,-18],[6,9],[-9,14],[8,4],[15,-35],[7,4]],[[16325,6890],[2,-36],[-10,-31],[10,-12],[-14,-22],[7,-19],[-17,-39],[-10,25],[-8,-4],[-8,-46]],[[16277,6706],[-5,-13],[-6,12]],[[16266,6705],[0,29],[-12,0],[3,-29]],[[16257,6705],[5,-47],[-17,-25],[13,-21],[-27,0],[16,-51],[-22,-45]],[[16225,6516],[-107,-2],[49,105],[3,44],[-13,14],[-1,28],[-208,0],[-193,0],[-83,0],[-133,1],[-125,0]],[[15300,8041],[-18,18],[4,26],[-14,25],[-1,26],[-22,25],[-13,60],[7,27],[-19,-4],[0,20]],[[17409,7439],[45,10],[5,49],[20,16],[-8,68],[13,17],[19,72],[14,-14],[9,-45],[13,27],[5,-8],[2,36],[-7,24],[11,6],[-2,32],[13,35],[18,-2],[2,27],[15,25],[14,-24],[29,19],[55,87],[8,36],[-7,16],[13,42],[-2,20],[8,-4],[3,64],[23,93],[1,55],[-12,42],[24,25]],[[17926,7935],[-1,-197],[32,36],[32,66],[24,-12],[29,69],[21,-33],[31,-7],[8,12],[-4,16],[8,0],[-7,10],[25,1],[17,29],[29,-36],[29,0],[-9,-17],[18,-36],[10,-54]],[[18218,7782],[-18,-72],[-86,127],[1,-45],[-17,-57],[6,-12],[-32,-77],[-33,-34],[-12,-43],[-21,33],[-36,-136],[-16,-31],[-28,18],[-10,35],[-18,16],[-7,-61],[-20,-48],[4,-15],[-22,-33],[-9,-57],[-47,-105],[-6,-24],[12,-25],[-18,-24],[5,-21],[-29,-33],[-6,22],[-43,-41],[-15,21],[1,-31],[-11,-15],[-51,-28],[-22,40],[-32,-50],[-21,-2],[-41,60],[-2,29],[-8,7],[10,22],[-7,10]],[[17513,7102],[-25,8],[-29,43],[-8,43],[-27,57],[7,18],[-29,60],[11,48],[-4,60]],[[15945,8185],[8,6],[1,45],[-7,12],[8,22],[40,28],[5,58],[20,36],[3,67],[-27,55],[11,67],[97,41],[20,26],[5,58],[22,25],[3,117],[-36,38],[-7,44],[-37,52],[0,16]],[[16074,8998],[27,-1],[165,-2],[140,-2],[140,-2]],[[16546,8991],[-6,-72],[25,-86],[26,-140]],[[16507,7202],[-21,-52],[16,-56],[-3,-17],[-66,-33],[-6,-39],[15,-51],[-6,-29],[-87,59],[-30,-59],[-3,-18],[9,-17]],[[13439,4907],[-128,0],[-151,0],[0,-171],[-139,-1]],[[16225,6516],[13,-44],[-15,8],[-5,-16],[12,-12],[-43,-42],[4,-22],[14,-11],[-15,-13],[4,-34],[-19,15],[-4,-57],[-5,29],[-13,-22],[-2,-15],[8,12],[9,-12],[-5,-30],[-10,-3],[15,-27],[-7,-14],[9,-19],[-13,-2],[-11,-41],[-15,4],[-2,-16]],[[16129,6132],[11,-32],[-30,-29],[-9,20],[5,-56],[-9,-6],[-2,30],[-6,-9],[1,-29],[13,-11],[-8,-17],[-6,22],[-6,-7],[8,-49],[-8,-17],[4,-27],[-15,-19],[0,-21],[-6,1],[1,17],[-11,0],[2,-24],[-16,-14],[-2,-24],[-15,5],[22,-22],[-25,-9],[14,-23],[-5,-20],[-14,-2],[4,-15],[-19,1],[11,-20],[-10,-26],[13,-26],[-25,-6],[0,-20],[18,-20],[-31,8],[15,-37],[-17,-14],[8,-20],[-8,-26],[10,5],[0,17],[8,-9],[-14,-28],[6,-7],[16,28],[-11,-61],[7,-22],[9,10],[-8,-49],[-18,-11],[14,-20],[-8,-19]],[[15987,5373],[-130,1],[-92,2],[-93,2],[-162,1]],[[11436,5554],[38,-27],[11,-28],[-3,-14],[-24,11],[-3,35],[-19,23]],[[11435,5383],[42,-80],[-22,9],[-20,71]],[[11274,5478],[25,-20],[-20,2],[-5,18]],[[11217,5782],[39,-22],[27,5],[-33,-28],[-25,8],[-8,37]],[[11163,5753],[34,13],[11,-35],[-24,-18],[-21,40]],[[10505,8803],[144,1],[118,2],[105,-1],[160,-4],[117,0],[55,1]],[[11204,8802],[0,0]],[[11204,8802],[0,-475],[1,-11],[-1,-376],[0,-281],[84,-133],[105,-170],[134,-221],[112,-190],[187,-324],[139,-249],[129,-237]],[[12080,5264],[-248,-41],[-151,-29],[-7,52],[-13,-1],[-6,58],[5,20],[-13,95],[-29,81],[-97,151],[-14,12],[-14,-23],[-26,15],[4,38],[-25,75],[-44,-14],[-54,38],[-14,17],[-10,46],[-47,56],[-52,-2],[-45,25],[-54,-9],[-9,31],[-16,9],[2,116],[-10,18],[6,83],[-37,32],[-7,16],[6,43],[-8,33],[-16,5],[-26,66],[-15,9],[-35,87],[-6,44],[-62,110],[-10,103],[-6,5],[6,24],[10,-12],[10,30],[5,46],[-13,49],[-13,17],[-27,-8],[-50,91],[1,63],[-19,62],[0,99],[18,11],[7,-83],[53,-52],[-11,19],[-10,65],[-27,41],[1,46],[-17,22],[27,31],[-6,23],[-15,15],[-16,-12],[-2,-30],[9,-17],[-9,-23],[11,-18],[-11,5],[4,-24],[-9,-5],[-58,79],[-21,-8],[10,57],[-3,37],[-16,19],[-11,57],[-33,44],[-68,148],[7,39],[-22,116],[10,76],[-14,104],[-38,75],[-5,28],[-42,60],[-8,68],[50,225],[-8,44],[16,113],[-17,115],[-15,16],[7,82]],[[18584,7921],[-16,-24],[7,-23],[-4,-39],[31,-78],[0,-72],[15,-54],[20,-45],[16,-2],[8,-134]],[[18661,7450],[-107,4],[-1,23],[-15,430],[0,28]],[[5223,315],[36,89],[-11,99],[16,9],[34,-51],[66,-60],[20,-43],[-1,-45],[14,1],[4,-38],[29,-46],[-29,-65],[-25,-28],[-27,-4],[-37,-51],[-26,-82],[-35,47],[-6,31],[6,86],[-28,151]],[[5116,764],[10,41],[8,2],[19,-53],[25,21],[16,-7],[19,-40],[18,-12],[3,-27],[-12,-27],[-52,-28],[-11,8],[-4,69],[-28,15],[-11,38]],[[5115,616],[21,28],[6,-10],[1,-20],[-8,-6],[-20,8]],[[5056,758],[27,4],[15,-36],[-5,-22],[-22,-11],[-15,65]],[[5015,833],[7,46],[92,-24],[-27,-42],[-72,20]],[[4854,1015],[26,3],[26,48],[19,-59],[2,-37],[10,-19],[9,19],[-2,-21],[14,-41],[-26,-15],[-14,18],[-37,-1],[-27,105]],[[4604,1187],[9,42],[25,32],[30,3],[17,-33],[-5,-70],[-20,-35],[-26,9],[-30,52]],[[4528,1118],[28,59],[0,-41],[-22,-41],[-6,23]],[[15979,9376],[2,-58],[24,-38],[-20,-45],[6,-86],[15,-64],[57,-39],[11,-48]],[[15224,8264],[-3,28],[-17,24],[13,68],[-12,60],[0,39],[7,6],[-14,8],[-1,33],[8,13],[-12,9],[3,47],[-12,4],[2,25],[-16,-3],[-5,58],[9,45],[-16,40],[6,25],[-18,15],[-6,41],[-13,18],[4,24],[-14,44],[5,39],[-11,17]],[[17040,7700],[10,15],[26,-27],[26,15],[3,-22],[17,-11],[18,-85],[44,-7],[48,-60],[23,28],[35,-39],[26,8],[22,41],[22,11],[7,-62],[21,-14],[21,-52]],[[17513,7102],[-64,-104],[-61,-57],[0,-28],[-24,-25],[-2,-34],[-32,-13],[-11,-42],[-89,-54]],[[17230,6745],[-144,-2],[-157,7],[-90,6],[-79,8],[-14,0],[-87,-4],[-122,-3],[0,12],[-36,5],[2,-69],[-156,2],[-70,-1]],[[16266,6705],[-9,0]],[[18504,7260],[-8,0]],[[18496,7260],[4,33],[4,-33]],[[18487,7326],[8,30],[7,-48],[-15,18]],[[18661,7450],[-32,-161]],[[18629,7289],[-64,-13],[-7,-17]],[[18558,7259],[-19,9],[-18,-21],[3,44],[10,10],[-10,0],[8,28],[-22,1],[3,19],[15,9],[-11,21],[9,36],[-18,-43],[-5,49],[-10,-56],[-12,2],[-21,35],[-13,64],[12,4],[3,13],[-10,15],[12,20],[35,-24],[-39,65],[-14,-19],[12,63],[13,-11],[-2,40],[-22,-8],[-6,-22],[12,68],[4,-17],[19,6],[3,36],[-10,-3],[1,-27],[-7,6],[-6,44],[15,66],[13,21],[18,-2],[-7,8],[11,22],[-6,2],[7,40],[-21,-7],[-3,-16],[9,-19],[-27,-36],[-5,37],[-5,-57],[-3,31],[-9,5],[3,-34],[-8,-11],[7,-7],[-17,-24],[-22,26],[9,-32],[16,-18],[-2,-30],[8,-16],[-14,-15],[-3,-59],[-11,-19],[7,-87],[22,-68],[-14,-12],[16,-12],[-4,-15],[13,-46],[0,-39],[-20,48],[-6,-22],[-19,42],[-34,8],[-5,43],[-7,-6],[4,-30],[-13,14],[-16,59],[-31,-33],[-7,9],[-5,38],[25,59]],[[18316,7521],[-1,14],[15,17],[1,28]],[[18318,7635],[12,22],[22,-38],[-21,-39]],[[18318,7635],[-67,71],[10,41],[-17,28],[-26,7]],[[17068,10277],[49,-35],[-11,-19],[-13,6],[-25,48]],[[16906,10176],[10,62],[11,-2],[1,-55],[-11,-15],[-11,10]],[[16833,10001],[15,0],[-4,-32],[-11,32]],[[16708,8712],[33,51],[43,134],[23,134],[-1,160],[-51,230],[17,65],[-13,99],[41,113],[8,85],[-6,47],[28,19],[8,67],[8,-6],[9,26],[21,-7],[32,90],[12,9],[2,-12],[-11,-11],[5,-40],[-14,-27],[8,6],[0,-24],[-8,-30],[9,-31],[13,79],[7,7],[-17,-88],[8,-5],[23,70],[4,129],[26,33],[49,14],[-29,32],[-5,37],[30,52],[-12,19],[35,-5],[5,16],[51,-52],[41,-7],[27,-55],[19,1],[56,-54],[17,2],[20,-33],[-6,-9],[24,-85],[-21,18],[-9,-14],[2,-36],[20,-22],[7,-64],[-9,-143],[-35,-35],[-7,-73],[-49,-37],[-13,-79],[8,-30],[43,-26],[30,47],[-5,17],[11,43],[3,-17],[11,11],[3,9],[-13,10],[82,58],[29,-31],[16,-53],[20,-239],[18,-98],[-18,-137],[-27,-35],[-5,31],[15,26],[-28,-5],[2,-34],[-16,-16],[-3,-52],[-28,-26],[-11,-32],[0,-56],[-52,-106],[-1,-29]],[[17267,8702],[-52,-4],[-99,-6],[-74,-4]],[[16304,11045],[99,100],[39,20],[-41,-69],[-55,-39],[15,-6],[-35,-24],[-22,18]],[[16112,10545],[64,42],[39,55],[59,8],[49,55],[30,9],[9,30],[86,114],[68,36],[30,-3],[14,-27],[-41,-5],[3,-16],[-48,-56],[-3,-24],[-32,-63],[-9,-82],[20,44],[38,36],[-23,-51],[34,33],[44,-11],[37,-41],[15,-52],[20,-20],[5,-36],[55,13],[22,-35],[16,14],[15,-15],[-1,40],[9,6],[1,-28],[10,-9],[74,80],[109,3],[51,32],[37,2],[-13,-28],[-5,-65],[6,-16],[37,-15],[28,15],[6,-26],[37,36],[41,8],[1,-113],[-17,-1],[-5,-21],[21,1],[16,-18],[-7,-14],[14,-24],[19,-15],[18,9],[-10,33],[40,-5],[18,-40],[-6,-21],[-100,18],[-43,-17],[-47,45],[-14,-40],[6,-36],[-7,-6],[-44,67],[-83,31],[-30,-51],[-33,3],[-4,-18],[-26,17],[-34,-9],[-14,-58],[-37,-32],[-5,-38],[-17,24],[15,43],[7,-1],[8,43],[-18,-22],[-23,8],[-9,-50],[-21,-19],[-9,63],[-7,-50],[-18,-18],[-26,-90],[-47,-115],[3,-11]],[[16580,9984],[-25,39],[14,66],[-32,-11]],[[16537,10078],[0,0]],[[16537,10078],[-2,36],[12,24],[3,38],[-9,25],[8,4],[-17,31],[-42,24],[10,17],[-4,23],[-68,36],[-26,-11],[-71,57],[-171,76],[-16,63],[-22,14]],[[16122,10535],[0,0]],[[16122,10535],[-10,10]],[[16129,6132],[137,0],[93,0],[120,0]],[[16447,4368],[-13,-19],[-83,27],[-53,-33],[-4,27],[-22,-72],[-13,-2]],[[16259,4296],[-15,16],[-11,87],[-28,80],[21,118],[-4,12],[-99,-1],[-79,0],[-135,0],[12,26],[-10,16],[6,25],[-9,35],[21,5],[-10,46],[5,13],[12,-24],[-8,58],[19,18],[-18,16],[3,12],[16,-9],[1,35],[23,19],[-18,3],[5,31],[12,-16],[13,58],[15,13],[0,16],[-11,9],[10,-5],[16,42],[-27,-9],[1,26],[21,15],[8,-10],[2,31],[16,23],[-19,-1],[0,37],[-20,9],[2,19],[19,-13],[-16,25],[13,22],[-4,12],[-19,-19],[-2,18],[17,32],[-19,9],[1,24],[16,42],[-5,23],[-7,-1],[1,-22],[-14,-1],[8,32]],[[11860,11474],[139,-1],[138,1],[113,-1],[113,0],[208,0],[125,0],[138,0],[196,0],[84,0],[173,0],[136,1],[85,-1],[175,0],[68,0],[99,1]],[[12689,9748],[-12,7],[-44,100],[-17,-18],[-6,-43],[9,-21],[-39,7],[-20,-19],[-7,21],[-40,-17],[-29,19],[-11,-12],[-6,-35],[-66,14],[-10,-48],[-26,36],[-22,123],[-19,19],[-15,-15],[-19,31],[-7,31],[8,5],[-1,38],[-20,26],[-27,77],[-5,73],[-11,0],[4,31],[-16,7],[-14,32],[-24,-56],[-19,-5],[-2,-19],[-14,-14],[-19,39],[-15,0],[-2,29],[11,28],[-11,24],[29,44],[-7,18],[3,16],[-11,9],[3,36],[-10,11],[1,16],[11,3],[-4,35],[8,8],[15,142],[-47,-7],[-1,25],[-12,13],[-12,-17],[0,24],[-30,38],[3,23],[-20,20],[-46,108],[-72,64],[22,22],[-19,22],[9,22],[-6,39],[-53,106],[-1,92],[1,299]],[[19249,9953],[18,73],[-8,12],[26,25],[9,-20],[17,-1],[7,23]],[[19382,9208],[-19,-72]],[[19090,9081],[-16,48],[6,42],[13,18],[10,215],[30,75],[28,122],[-6,38],[6,50],[37,13],[39,56],[-4,20],[8,28],[-12,46],[22,62],[-8,29],[6,10]],[[18823,8293],[-2,-35],[-30,-26]],[[17879,8907],[102,108],[16,52],[33,36],[-13,65],[-14,12],[1,30],[-11,5],[5,25],[-4,45],[96,43],[115,-13],[43,-40],[123,28],[63,81],[20,-3],[15,23],[-4,88],[-12,13],[29,23],[-13,29],[-13,-5],[-6,26],[-9,1],[10,64],[67,64],[100,179],[79,68],[82,-9],[165,7]],[[18944,9952],[-6,-66],[8,-19],[-10,-58],[16,-74],[-7,-26],[4,-38],[-13,-32],[-8,-55],[15,-104],[-14,-70],[6,-8],[4,21],[11,0],[9,-26],[-2,-309]],[[18892,8417],[-17,-28],[-1,-26],[-8,1],[5,-20],[11,29],[38,29],[42,-16],[15,23],[84,7],[59,67],[7,-1],[-16,-19],[38,-44],[24,31],[14,-7],[-116,-92],[-105,-69],[-122,-34],[2,13],[-13,-1],[-6,44]],[[17267,8702],[86,-84],[16,29],[59,-79],[78,51],[45,-10],[75,103],[127,83]],[[10615,10428],[13,4],[17,-47],[42,15],[35,-39],[15,-46],[9,-117],[82,-43],[75,63],[79,-1],[20,-13],[6,-25],[19,18],[28,-4],[44,39],[25,-19],[45,12],[40,38],[50,12],[16,26],[74,3],[23,25],[97,1],[149,-1],[98,-1]],[[11716,10328],[25,-69],[38,-30],[12,-51],[-36,-110],[-8,-67],[-20,-44],[-3,-58],[-11,-32],[-19,-16],[-33,-133],[9,-23],[-4,-18],[40,-19],[13,-33],[-14,-26],[7,-38],[-15,-67],[0,-690]],[[11697,8804],[-99,-1],[-162,-1],[-16,-1],[-85,0],[-131,1]],[[10505,8803],[-21,36],[-12,60],[-4,73],[8,48],[-27,104],[16,61],[9,117],[24,75],[18,156],[12,328],[19,194],[3,145],[-9,109],[10,12],[1,36],[-12,63],[25,-31],[-2,13],[24,0],[28,26]],[[17230,6745],[162,-3],[126,0],[43,-2]],[[12192,8801],[37,-2],[156,5],[114,0],[3,-1],[117,1],[70,1]],[[12191,6897],[0,292],[0,243],[0,105],[0,544],[1,49],[0,205],[0,88],[0,378]],[[18629,7289],[-19,-58],[-16,-5],[-11,-25],[-23,-132],[-23,-59],[-6,-47],[-21,-20],[3,-12],[-6,-2],[-7,89],[33,181],[22,27],[-12,16],[15,17]],[[18331,7580],[0,31],[-13,24]],[[18316,7521],[-20,0],[-11,-55],[-1,-41],[9,-20],[37,26],[13,-71],[40,-29],[18,4],[17,-47],[46,-52],[-12,-29],[1,-45],[-6,-15],[7,-8],[-11,-9],[-18,21],[-7,-9],[-12,48],[-53,78],[47,-87],[13,-49],[40,-21],[-9,-22],[15,-9],[-2,-65],[-23,35],[-5,-13],[16,-36],[-24,-9],[17,-9],[-1,-25],[17,-13],[-1,-48],[-21,-12],[-32,57],[-5,39],[-18,-11],[-19,26],[-12,-11],[33,-31],[10,19],[5,-61],[28,-33],[1,-22],[21,11],[6,-15],[-1,28],[10,2],[45,-16],[21,-142]],[[10785,10848],[8,58],[6,-36],[12,-11],[-26,-11]],[[10744,11179],[18,67],[13,-3],[14,-37],[-36,-24],[22,-19],[8,-65],[2,31],[25,-24],[-1,-49],[-15,32],[-13,-8],[-10,24],[-1,49],[-26,26]],[[10672,11320],[16,10],[21,-24],[-11,23],[22,35],[29,-19],[-11,-17],[6,-21],[-5,-51],[-12,-4],[-46,36],[-9,32]],[[11697,11473],[-2,-333],[0,-247],[0,-409],[-4,-15],[24,-77],[-10,-30],[11,-34]],[[10615,10428],[-29,16],[-25,-23],[-24,29],[-10,-19],[2,141],[8,-20],[1,-78],[10,0],[-5,45],[7,-12],[8,27],[-11,38],[21,31],[-43,11],[-7,61],[8,-15],[37,31],[-43,36],[0,-37],[-10,-7],[0,80],[-8,57],[-15,26],[-17,147],[-33,57],[-8,36],[-10,68],[12,65],[-9,22],[122,-86],[121,-19],[19,24],[16,-37],[20,4],[7,-36],[8,19],[-8,24],[19,13],[-7,-21],[6,-17],[11,23],[5,-33],[-9,-4],[19,-46],[-14,-7],[-14,-63],[-9,-3],[3,43],[-56,-173],[40,13],[2,13],[-26,-21],[-10,9],[25,74],[35,34],[12,48],[18,22],[-5,32],[13,-14],[8,-61],[-13,0],[10,-42],[-8,-30],[8,-18],[-13,-69],[4,-16],[-9,-26],[-16,25],[5,32],[-9,-14],[-4,-21],[18,-27],[-12,-29],[-21,49],[7,32],[-4,8],[-7,-35],[1,-39],[30,-25],[14,29],[10,53],[15,-19],[3,20],[16,11],[-16,87],[13,12],[-14,19],[20,111],[13,8],[0,23],[-22,35],[-6,41],[-13,-16],[17,-50],[-23,29],[-3,45],[21,0],[6,14],[-6,15],[-17,14],[-7,29],[-17,-11],[-2,26],[-8,-6],[16,22],[24,-19],[-5,36],[13,13],[-13,22],[2,36],[-8,9],[-17,-15],[6,-14],[-11,13],[4,18],[-11,4],[-1,21],[-12,18],[3,19],[-7,5],[9,18],[110,0],[58,-2],[86,1],[85,0],[113,0],[101,0],[98,0],[106,0],[194,-1]],[[16686,10082],[3,27],[19,-6],[-14,-42],[-8,21]],[[16072,10682],[24,12],[-7,-15],[-17,3]],[[16052,10720],[21,12],[16,-22],[-20,-19],[-17,29]],[[16049,10629],[29,34],[9,-10],[-18,-11],[3,-12],[-22,-13],[-1,12]],[[15847,10599],[32,-6],[51,25],[106,78],[20,-28],[-22,-50],[5,-24],[-16,-37],[33,19],[3,18],[32,-43],[21,-6]],[[16580,9984],[-6,-45],[-35,-17],[2,-16],[-26,-65],[-10,-58],[19,-12],[26,39],[27,76],[29,21],[9,-10],[-4,15],[27,100],[20,9],[11,39],[13,-1],[-1,-29],[-10,-1],[-1,-47],[-12,-12],[-14,-69],[-18,-32],[-26,-92],[-12,-88],[4,-54],[-21,-28],[-15,-86],[5,-77],[-34,-169],[3,-84],[21,-88],[-9,-64],[4,-48]],[[18082,5696],[-29,-19],[-37,-62],[-33,-90],[-10,-91],[-22,-28],[-6,-32],[-36,0],[-6,-21],[7,-18],[-25,-38],[-21,-19],[-12,10],[9,-18],[-3,-19],[-19,-30],[-55,-49],[-23,7],[7,-40],[-4,-25],[-31,-27],[-12,27],[-7,-7],[15,-35],[-29,-40],[-8,-29]],[[11697,11473],[163,1]],[[12192,8801],[-126,4],[-85,-3],[-174,0],[-110,2]],[[18944,9952],[134,-1],[37,-2],[134,4]],[[16366,4247],[11,-45],[-8,-68],[5,64],[-8,49]],[[16290,4250],[25,39],[-6,-26],[9,-20],[-9,-16],[-2,15],[-17,8]],[[15846,4071],[28,14],[23,-27],[-18,-32],[-33,45]],[[16259,4296],[-25,-28],[-6,-30],[-17,5],[-7,-14],[3,-23],[19,5],[2,-30],[17,-3],[5,47],[16,32],[19,-9],[-10,-29],[10,-26],[16,32],[9,-8],[-17,-33],[11,-9],[-18,-7],[8,-22],[6,8],[-4,-20],[-14,12],[-7,-50],[-16,27],[7,-41],[-30,9],[11,-23],[-14,16],[7,-19],[-6,-16],[18,-15],[10,-41],[33,1],[12,-30],[6,14],[15,-55],[18,-9],[-14,-5],[8,-12],[-5,-17],[-6,8],[-6,-46],[-19,35],[-27,-58],[23,96],[-6,8],[-12,-30],[-42,63],[-33,11],[-63,-89],[-14,69],[-12,9],[-4,-21],[-5,43],[-8,-21],[-16,8],[2,-30],[-7,1],[-14,-43],[-16,-6],[-4,-25],[-9,5],[-16,47],[-43,18],[-19,28],[11,23],[25,-41],[-3,34],[-13,34],[-20,-15],[-3,46],[-18,-16],[-12,23],[-3,39],[-16,0],[4,39],[-38,-10],[-4,18],[8,28],[-23,2],[-24,-36],[-14,5],[16,-23],[-6,-10],[5,-20],[15,1],[-51,-33],[-141,92],[-84,-9],[-26,-22]],[[19312,8612],[-11,-15],[-9,62],[1,-52],[-17,-13],[14,71],[10,15]],[[19295,8693],[-10,-28],[-1,26],[-16,30],[3,-42],[-13,6],[7,-38],[-7,-3],[5,-41],[-11,-39],[-62,-20]]]};
