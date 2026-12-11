"use strict";

const DATA_URL = "./data/censo2024_etiquetado.json";
const MODULES = {
  personas: {
    title: "Personas",
    headline: "Personas",
    subtitle: "Una mirada clara a la población de Venezuela.",
    totalKey: "total_personas",
    defaultGroups: ["sexo", "sabe_leer_y_escribir", "situacion_conyugal"],
    primaryLabel: "DEMOGRAFÍA",
    stats: [
      { label: "Población total", key: "total_personas", icon: "◉", caption: "Personas censadas" },
      { label: "Hombres", key: "HOMBRES", icon: "♂", caption: "Población masculina" },
      { label: "Mujeres", key: "MUJERES", icon: "♀", caption: "Población femenina" }
    ]
  },
  viviendas: {
    title: "Viviendas",
    headline: "Viviendas",
    subtitle: "Condiciones, tipos y servicios de las viviendas.",
    totalKey: "total_viviendas",
    defaultGroups: ["condicion_de_ocupacion", "estado_fisico_de_la_vivienda", "viviendas_familiares"],
    primaryLabel: "VIVIENDA",
    stats: [
      { label: "Viviendas totales", key: "total_viviendas", icon: "⌂", caption: "Total del territorio" },
      { label: "Ocupadas", key: "OCUPADAS", icon: "⌂", caption: "Con ocupación" },
      { label: "No ocupadas", key: "condicion_de_ocupacion__no_ocupadas", icon: "◫", caption: "Sin ocupación habitual" }
    ]
  },
  hogares: {
    title: "Hogares",
    headline: "Hogares",
    subtitle: "Estructura y características de los hogares venezolanos.",
    totalKey: "total_hogares",
    defaultGroups: ["tipo_de_hogar", "tamano_del_hogar", "tenencia_del_hogar"],
    primaryLabel: "HOGARES",
    stats: [
      { label: "Hogares totales", key: "total_hogares", icon: "⌂", caption: "Total del territorio" },
      { label: "Tipo UNI", key: "tipo_hogar__uni", icon: "01", caption: "Categoría del censo" },
      { label: "Tipo NUC", key: "tipo_hogar__nuc", icon: "02", caption: "Categoría del censo" }
    ]
  }
};

const numberFormat = new Intl.NumberFormat("es-VE", { maximumFractionDigits: 0 });
const oneDecimalFormat = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const state = {
  data: null,
  module: "personas",
  entity: "",
  municipality: "",
  parish: "",
  selectedGroupsByModule: {},
  chartTypesByModule: {},
  mapInstance: null,
  mapView: null,
  mapDataPromise: null
};

const elements = {
  dataStatus: document.getElementById("data-status"),
  pageTitle: document.getElementById("page-title"),
  pageSubtitle: document.getElementById("page-subtitle"),
  scopeBadge: document.getElementById("scope-badge-text"),
  entity: document.getElementById("entity-filter"),
  municipality: document.getElementById("municipality-filter"),
  parish: document.getElementById("parish-filter"),
  reset: document.getElementById("reset-filters"),
  kpis: document.getElementById("kpi-grid"),
  primaryKicker: document.getElementById("primary-kicker"),
  primaryTitle: document.getElementById("primary-title"),
  primarySubtitle: document.getElementById("primary-subtitle"),
  primaryChart: document.getElementById("primary-chart"),
  primaryChartTypeControl: document.getElementById("primary-chart-type-control"),
  primaryChartType: document.getElementById("primary-chart-type"),
  sideCard: document.getElementById("side-card"),
  explorerKicker: document.getElementById("explorer-kicker"),
  explorerTitle: document.getElementById("explorer-title"),
  explorerSubtitle: document.getElementById("explorer-subtitle"),
  selectionCount: document.getElementById("selection-count"),
  catalogHint: document.getElementById("catalog-hint"),
  explorerChart: document.getElementById("explorer-chart"),
  themeCount: document.getElementById("theme-count"),
  themeList: document.getElementById("theme-list"),
  sidebar: document.getElementById("sidebar"),
  mobileMenu: document.getElementById("mobile-menu"),
  sidebarScrim: document.getElementById("sidebar-scrim"),
  themeToggle: document.getElementById("theme-toggle"),
  themeToggleLabel: document.getElementById("theme-toggle-label")
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatNumber(value) {
  return numberFormat.format(Number.isFinite(Number(value)) ? Number(value) : 0);
}

function formatPercent(value) {
  return `${oneDecimalFormat.format(Number.isFinite(value) ? value : 0)}%`;
}

function activeModule() {
  return MODULES[state.module];
}

function applyTheme(theme, persist = false) {
  const nextTheme = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = nextTheme;
  const isDark = nextTheme === "dark";
  elements.themeToggle.setAttribute("aria-label", `Cambiar a tema ${isDark ? "claro" : "oscuro"}`);
  elements.themeToggle.setAttribute("aria-pressed", String(!isDark));
  elements.themeToggle.querySelector(".theme-toggle-icon").textContent = isDark ? "☼" : "☾";
  elements.themeToggleLabel.textContent = isDark ? "Claro" : "Oscuro";
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#101014" : "#f4f6fb";

  if (persist) {
    try {
      localStorage.setItem("censo2024-theme", nextTheme);
    } catch (error) {
      console.warn("No se pudo guardar la preferencia de tema.", error);
    }
  }
}

function groupsFor(moduleKey) {
  const catalog = state.data.indicatorCatalog[moduleKey];
  const groups = new Map();
  for (const metric of catalog) {
    if (metric.role !== "category") continue;
    if (!groups.has(metric.groupKey)) {
      groups.set(metric.groupKey, {
        key: metric.groupKey,
        label: metric.group,
        items: []
      });
    }
    groups.get(metric.groupKey).items.push(metric);
  }
  return Array.from(groups.values());
}

function selectedGroup() {
  const groups = groupsFor(state.module);
  const selectedKeys = state.selectedGroupsByModule[state.module] || [];
  return groups.find((group) => group.key === selectedKeys[0]) || groups[0] || null;
}

function selectedGroups() {
  const groups = groupsFor(state.module);
  const selectedKeys = state.selectedGroupsByModule[state.module] || [];
  return selectedKeys
    .map((key) => groups.find((group) => group.key === key))
    .filter(Boolean);
}

function currentParishes() {
  const parishes = state.data.geography.parishes;
  if (!state.entity) return parishes;
  if (!state.municipality) {
    return parishes.filter((parish) => parish.cod_ent === state.entity);
  }
  if (!state.parish) {
    return parishes.filter((parish) => parish.cod_mun === state.municipality);
  }
  return parishes.filter((parish) => parish.cod_par === state.parish);
}

function aggregate(metricKey, moduleKey = state.module) {
  if (!metricKey) return 0;
  if (!state.entity) {
    const nationalValue = state.data.nationalTotals[moduleKey]?.[metricKey];
    if (nationalValue !== null && nationalValue !== undefined) return Number(nationalValue);
  }
  let total = 0;
  for (const parish of currentParishes()) {
    const value = parish[moduleKey]?.[metricKey];
    if (value !== null && value !== undefined && Number.isFinite(Number(value))) {
      total += Number(value);
    }
  }
  return total;
}

function aggregateGroup(group, moduleKey = state.module) {
  return group.items.map((metric) => ({
    ...metric,
    value: aggregate(metric.key, moduleKey)
  }));
}

function findGroupTotal(group, moduleKey = state.module) {
  if (!group) return null;
  const metric = state.data.indicatorCatalog[moduleKey].find(
    (item) => item.groupKey === group.key && item.role === "total"
  );
  if (!metric) return null;
  const value = aggregate(metric.key, moduleKey);
  return { metric, value };
}

function selectedLocationLabel() {
  if (state.parish) {
    const parish = state.data.geography.parishes.find((entry) => entry.cod_par === state.parish);
    return parish ? `${parish.parroquia}, ${parish.municipio}` : "Parroquia seleccionada";
  }
  if (state.municipality) {
    const municipality = state.data.geography.municipalities.find((entry) => entry.codigo === state.municipality);
    return municipality ? `${municipality.nombre}, ${entityName(state.entity)}` : "Municipio seleccionado";
  }
  if (state.entity) return entityName(state.entity);
  return "Venezuela · Total nacional";
}

function entityName(code) {
  return state.data.geography.entities.find((entry) => entry.codigo === code)?.nombre || code;
}

function renderEntityOptions() {
  const currentValue = state.entity;
  const options = ['<option value="">Todas las entidades</option>'];
  for (const entity of state.data.geography.entities) {
    options.push(`<option value="${escapeHtml(entity.codigo)}">${escapeHtml(entity.codigo)} · ${escapeHtml(entity.nombre)}</option>`);
  }
  elements.entity.innerHTML = options.join("");
  elements.entity.value = currentValue;
}

function renderMunicipalityOptions() {
  const options = ['<option value="">Todos los municipios</option>'];
  if (state.entity) {
    const municipalities = state.data.geography.municipalities
      .filter((entry) => entry.cod_ent === state.entity)
      .sort((a, b) => a.codigo.localeCompare(b.codigo, "es"));
    for (const municipality of municipalities) {
      options.push(`<option value="${escapeHtml(municipality.codigo)}">${escapeHtml(municipality.codigo)} · ${escapeHtml(municipality.nombre)}</option>`);
    }
  }
  elements.municipality.innerHTML = options.join("");
  elements.municipality.value = state.municipality;
  elements.municipality.disabled = !state.entity;
}

function renderParishOptions() {
  const options = ['<option value="">Todas las parroquias</option>'];
  if (state.municipality) {
    const parishes = state.data.geography.parishes
      .filter((entry) => entry.cod_mun === state.municipality)
      .sort((a, b) => a.cod_par.localeCompare(b.cod_par, "es"));
    for (const parish of parishes) {
      options.push(`<option value="${escapeHtml(parish.cod_par)}">${escapeHtml(parish.cod_par)} · ${escapeHtml(parish.parroquia)}</option>`);
    }
  }
  elements.parish.innerHTML = options.join("");
  elements.parish.value = state.parish;
  elements.parish.disabled = !state.municipality;
}

function renderKpis() {
  const module = activeModule();
  const parishCount = currentParishes().length;
  const cards = module.stats.map((stat, index) => {
    const value = aggregate(stat.key);
    return `
      <article class="kpi-card${index === 0 ? " kpi-accent" : ""}">
        <div class="kpi-top"><span>${escapeHtml(stat.label)}</span><span class="kpi-icon" aria-hidden="true">${escapeHtml(stat.icon)}</span></div>
        <div class="kpi-value">${formatNumber(value)}</div>
        <p class="kpi-caption">${escapeHtml(stat.caption)}</p>
      </article>`;
  });
  cards.push(`
    <article class="kpi-card">
      <div class="kpi-top"><span>Parroquias incluidas</span><span class="kpi-icon" aria-hidden="true">⌖</span></div>
      <div class="kpi-value">${formatNumber(parishCount)}</div>
      <p class="kpi-caption">${state.parish ? "Parroquia seleccionada" : "Dentro del ámbito elegido"}</p>
    </article>`);
  elements.kpis.innerHTML = cards.join("");
}

function renderPyramid() {
  const maleMetrics = state.data.indicatorCatalog.personas
    .filter((metric) => metric.groupKey === "grupos_de_edad_hombres" && metric.role === "category")
    .sort((a, b) => b.columnIndex - a.columnIndex);
  const femaleMetrics = state.data.indicatorCatalog.personas
    .filter((metric) => metric.groupKey === "grupos_de_edad_mujeres" && metric.role === "category")
    .sort((a, b) => b.columnIndex - a.columnIndex);
  const total = aggregate("total_personas", "personas");

  if (!maleMetrics.length || maleMetrics.length !== femaleMetrics.length || total <= 0) {
    elements.primaryChart.innerHTML = emptyChart("Sin datos para mostrar", "Este territorio no tiene población registrada para construir la pirámide.");
    return;
  }

  const ages = maleMetrics.map((male, index) => ({
    label: male.label,
    male: aggregate(male.key, "personas"),
    female: aggregate(femaleMetrics[index].key, "personas")
  }));
  const shares = ages.flatMap((age) => [age.male / total * 100, age.female / total * 100]);
  const maxShare = Math.max(...shares, 0.1);
  const scaleMax = niceAxisMax(maxShare * 1.08);
  const width = 920;
  const top = 36;
  const rowHeight = 24;
  const bottom = 32;
  const height = top + ages.length * rowHeight + bottom;
  const leftZero = 425;
  const rightZero = 495;
  const maxWidth = 315;
  const chartNodes = [];
  const tickCount = 4;

  for (let tick = 0; tick <= tickCount; tick++) {
    const value = scaleMax * tick / tickCount;
    const xLeft = leftZero - maxWidth * tick / tickCount;
    const xRight = rightZero + maxWidth * tick / tickCount;
    chartNodes.push(`<line class="svg-grid" x1="${xLeft}" y1="${top - 8}" x2="${xLeft}" y2="${top + ages.length * rowHeight - 3}"/>`);
    chartNodes.push(`<line class="svg-grid" x1="${xRight}" y1="${top - 8}" x2="${xRight}" y2="${top + ages.length * rowHeight - 3}"/>`);
    chartNodes.push(`<text class="svg-muted" x="${xLeft}" y="17" text-anchor="middle">${formatPercent(value)}</text>`);
    chartNodes.push(`<text class="svg-muted" x="${xRight}" y="17" text-anchor="middle">${formatPercent(value)}</text>`);
  }

  ages.forEach((age, index) => {
    const y = top + index * rowHeight;
    const malePercent = age.male / total * 100;
    const femalePercent = age.female / total * 100;
    const maleWidth = malePercent / scaleMax * maxWidth;
    const femaleWidth = femalePercent / scaleMax * maxWidth;
    const maleX = leftZero - maleWidth;
    const femaleX = rightZero;
    const maleLabelX = Math.max(26, maleX - 6);
    const femaleLabelX = femaleX + femaleWidth + 6;
    chartNodes.push(`<line x1="${leftZero}" y1="${y + 17}" x2="${leftZero}" y2="${y + 21}" stroke="#777"/>`);
    chartNodes.push(`<line x1="${rightZero}" y1="${y + 17}" x2="${rightZero}" y2="${y + 21}" stroke="#777"/>`);
    chartNodes.push(`<rect x="${maleX.toFixed(2)}" y="${y + 2}" width="${Math.max(maleWidth, 0.5).toFixed(2)}" height="14" rx="3" fill="#39a7ff"><title>${escapeHtml(age.label)} · Hombres: ${formatNumber(age.male)} (${formatPercent(malePercent)})</title></rect>`);
    chartNodes.push(`<rect x="${femaleX}" y="${y + 2}" width="${Math.max(femaleWidth, 0.5).toFixed(2)}" height="14" rx="3" fill="#f15aaf"><title>${escapeHtml(age.label)} · Mujeres: ${formatNumber(age.female)} (${formatPercent(femalePercent)})</title></rect>`);
    chartNodes.push(`<text class="svg-value" x="${maleLabelX.toFixed(2)}" y="${y + 13}" text-anchor="end">${formatPercent(malePercent)}</text>`);
    chartNodes.push(`<text class="svg-value" x="${femaleLabelX.toFixed(2)}" y="${y + 13}" text-anchor="start">${formatPercent(femalePercent)}</text>`);
    chartNodes.push(`<text class="svg-label" x="460" y="${y + 13}" text-anchor="middle">${escapeHtml(age.label)}</text>`);
  });

  const legendY = height - 8;
  chartNodes.push(`<rect x="358" y="${legendY - 11}" width="8" height="8" rx="2" fill="#39a7ff"/>`);
  chartNodes.push(`<text class="svg-label" x="371" y="${legendY - 4}">Hombres</text>`);
  chartNodes.push(`<rect x="489" y="${legendY - 11}" width="8" height="8" rx="2" fill="#f15aaf"/>`);
  chartNodes.push(`<text class="svg-label" x="502" y="${legendY - 4}">Mujeres</text>`);

  elements.primaryChart.innerHTML = `
    <div class="chart-scroll">
      <svg class="pyramid-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Pirámide de población por edad y sexo. Los porcentajes se calculan sobre el total de personas del territorio.">
        ${chartNodes.join("")}
      </svg>
    </div>
    <div class="chart-footnote"><span class="info-mark">i</span> Cada barra representa el porcentaje del total de personas del territorio seleccionado.</div>`;
}

function niceAxisMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  const fraction = value / power;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return niceFraction * power;
}

function renderCategoryChart(container, group, moduleKey = state.module, compact = false) {
  if (!group || !group.items.length) {
    container.innerHTML = emptyChart("Sin categorías", "No hay categorías desglosadas disponibles para este tema.");
    return;
  }

  const values = aggregateGroup(group, moduleKey);
  const maxValue = Math.max(...values.map((entry) => entry.value), 0);
  if (!maxValue) {
    container.innerHTML = emptyChart("Sin valores en este ámbito", "Prueba con otra entidad, municipio o parroquia.");
    return;
  }

  const chartType = getChartType(moduleKey, group);
  if (chartType === "line" || chartType === "area") {
    renderLineChart(container, group, values, compact, chartType);
  } else if (chartType === "compare" && values.length === 2) {
    renderComparisonChart(container, group, values, compact);
  } else if (chartType === "bar") {
    renderHorizontalBarChart(container, group, values, compact);
  } else if (values.length <= 6) {
    renderColumnChart(container, group, values, compact);
  } else {
    renderHorizontalBarChart(container, group, values, compact);
  }
}

function renderComparisonChart(container, group, values, compact) {
  const width = 720;
  const chartHeight = 126;
  const labelX = 12;
  const barX = 190;
  const barWidth = 405;
  const valueX = 615;
  const maxValue = Math.max(...values.map((entry) => entry.value), 1);
  const colors = ["#9b7bf4", "#55b6df"];
  const rows = values.map((entry, index) => {
    const y = 16 + index * 52;
    const scaledWidth = entry.value / maxValue * barWidth;
    return `
      <g>
        <text class="svg-label" x="${labelX}" y="${y + 15}">${escapeHtml(truncate(entry.label, 23))}</text>
        <rect class="bar-track" x="${barX}" y="${y}" width="${barWidth}" height="19" rx="6"/>
        <rect x="${barX}" y="${y}" width="${scaledWidth.toFixed(2)}" height="19" rx="6" fill="${colors[index]}">
          <title>${escapeHtml(entry.label)}: ${formatNumber(entry.value)} · clave ${escapeHtml(entry.key)}</title>
        </rect>
        <text class="svg-value" x="${valueX}" y="${y + 14}">${formatNumber(entry.value)}</text>
      </g>`;
  });
  renderChartFrame(container, group, values.length, chartHeight, rows, compact, "Comparación de dos categorías");
}

function renderColumnChart(container, group, values, compact) {
  const width = 720;
  const height = 190;
  const left = 34;
  const right = 18;
  const top = 14;
  const baseline = 131;
  const chartWidth = width - left - right;
  const band = chartWidth / values.length;
  const barWidth = Math.min(54, band * 0.48);
  const maxValue = Math.max(...values.map((entry) => entry.value), 1);
  const colors = ["#a78bfa", "#8b74e8", "#7761d2", "#6658ba", "#716bdd", "#52a9da"];
  const nodes = [`<line class="svg-axis" x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}"/>`];

  values.forEach((entry, index) => {
    const center = left + band * index + band / 2;
    const heightValue = Math.max(2, entry.value / maxValue * (baseline - top));
    const x = center - barWidth / 2;
    const y = baseline - heightValue;
    nodes.push(`
      <g>
        <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${heightValue.toFixed(2)}" rx="5" fill="${colors[index % colors.length]}">
          <title>${escapeHtml(entry.label)}: ${formatNumber(entry.value)} · clave ${escapeHtml(entry.key)}</title>
        </rect>
        <text class="svg-value" x="${center.toFixed(2)}" y="${Math.max(10, y - 5).toFixed(2)}" text-anchor="middle">${formatNumber(entry.value)}</text>
        <text class="svg-label" x="${center.toFixed(2)}" y="${baseline + 17}" text-anchor="middle">${escapeHtml(truncate(entry.label, 14))}</text>
      </g>`);
  });

  renderChartFrame(container, group, values.length, height, nodes, compact, "Gráfico de columnas");
}

function renderHorizontalBarChart(container, group, values, compact) {
  const width = 920;
  const rowHeight = compact ? 29 : 34;
  const top = 10;
  const height = Math.max(118, top + values.length * rowHeight + 8);
  const labelX = 0;
  const barX = compact ? 230 : 255;
  const barWidth = compact ? 430 : 500;
  const valueX = compact ? 685 : 790;
  const maxValue = Math.max(...values.map((entry) => entry.value), 1);
  const rows = [];

  for (let index = 0; index < values.length; index++) {
    const entry = values[index];
    const y = top + index * rowHeight;
    const scaledWidth = Math.max(0, entry.value / maxValue * barWidth);
    const label = truncate(entry.label, compact ? 27 : 31);
    rows.push(`
      <g>
        <text class="svg-label" x="${labelX}" y="${y + 14}">${escapeHtml(label)}</text>
        <rect class="bar-track" x="${barX}" y="${y + 2}" width="${barWidth}" height="15" rx="5"/>
        <rect class="bar-fill" x="${barX}" y="${y + 2}" width="${scaledWidth.toFixed(2)}" height="15" rx="5">
          <title>${escapeHtml(entry.label)}: ${formatNumber(entry.value)} · clave ${escapeHtml(entry.key)}</title>
        </rect>
        <text class="svg-value" x="${valueX}" y="${y + 14}">${formatNumber(entry.value)}</text>
      </g>`);
  }

  renderChartFrame(container, group, values.length, height, rows, compact, "Gráfico de barras");
}

function renderLineChart(container, group, values, compact, chartType) {
  const width = 920;
  const height = 190;
  const left = 55;
  const right = 18;
  const top = 18;
  const baseline = 143;
  const plotWidth = width - left - right;
  const plotHeight = baseline - top;
  const maxValue = niceAxisMax(Math.max(...values.map((entry) => entry.value), 1));
  const step = values.length > 1 ? plotWidth / (values.length - 1) : 0;
  const points = values.map((entry, index) => ({
    ...entry,
    x: left + step * index,
    y: baseline - entry.value / maxValue * plotHeight
  }));
  const color = chartType === "area" ? "#55c8b0" : "#b69aff";
  const nodes = [];

  for (let tick = 0; tick <= 4; tick++) {
    const value = maxValue * tick / 4;
    const y = baseline - plotHeight * tick / 4;
    nodes.push(`<line class="svg-grid" x1="${left}" y1="${y.toFixed(2)}" x2="${width - right}" y2="${y.toFixed(2)}"/>`);
    nodes.push(`<text class="svg-muted" x="${left - 8}" y="${(y + 3).toFixed(2)}" text-anchor="end">${escapeHtml(formatCompactCount(value))}</text>`);
  }

  if (chartType === "area" && points.length) {
    const areaPath = `M ${points[0].x.toFixed(2)} ${baseline} ${points.map((point) => `L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ")} L ${points[points.length - 1].x.toFixed(2)} ${baseline} Z`;
    nodes.push(`<path d="${areaPath}" fill="${color}" fill-opacity=".16"/>`);
  }

  if (points.length > 1) {
    nodes.push(`<path d="${points.map((point, index) => `${index ? "L" : "M"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  const labelStep = Math.max(1, Math.ceil(values.length / 9));
  points.forEach((point, index) => {
    nodes.push(`<circle cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="3.5" fill="${color}" stroke="#191920" stroke-width="2"><title>${escapeHtml(point.label)}: ${formatNumber(point.value)} · clave ${escapeHtml(point.key)}</title></circle>`);
    if (index % labelStep === 0 || index === points.length - 1) {
      nodes.push(`<text class="svg-label" x="${point.x.toFixed(2)}" y="${baseline + 17}" text-anchor="middle">${escapeHtml(truncate(point.label, 14))}</text>`);
    }
  });

  renderChartFrame(container, group, values.length, height, nodes, compact, chartType === "area" ? "Gráfico de área" : "Gráfico de líneas");
}

function renderChartFrame(container, group, count, height, nodes, compact, chartType) {
  const width = chartType === "Gráfico de barras" || chartType === "Gráfico de líneas" || chartType === "Gráfico de área" ? 920 : 720;
  container.innerHTML = `
    <div class="chart-scroll${compact ? " compact-chart-scroll" : ""}">
      <svg class="${compact ? "compact-chart-svg" : ""}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(chartType)} para ${escapeHtml(group.label)}">
        ${chartType === "Gráfico de barras" ? '<defs><linearGradient id="bar-gradient" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stop-color="#7c5ce0"/><stop offset="100%" stop-color="#b497ff"/></linearGradient></defs>' : ""}
        ${nodes.join("")}
      </svg>
    </div>
    <div class="chart-axis-caption"><span>${count} categorías</span><span>${escapeHtml(chartType)} · conteos absolutos</span></div>`;
}

function truncate(value, limit) {
  const text = String(value ?? "");
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function formatCompactCount(value) {
  if (value >= 1000000) {
    return `${oneDecimalFormat.format(value / 1000000)} M`;
  }
  if (value >= 10000) {
    return `${oneDecimalFormat.format(value / 1000)} mil`;
  }
  return formatNumber(value);
}

function emptyChart(title, description) {
  return `<div class="chart-empty"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(description)}</span></div>`;
}

function renderSexCard() {
  const men = aggregate("HOMBRES", "personas");
  const women = aggregate("MUJERES", "personas");
  const total = aggregate("total_personas", "personas");
  if (!total) {
    elements.sideCard.innerHTML = `<div class="side-title-row"><div><h2>Distribución por sexo</h2><p>No hay población registrada en este ámbito.</p></div></div>${emptyChart("Sin datos", "Selecciona otro territorio.")}`;
    return;
  }

  const menShare = men / total * 100;
  const womenShare = women / total * 100;
  const circumference = 2 * Math.PI * 43;
  const womenLength = circumference * womenShare / 100;
  const menLength = circumference * menShare / 100;
  elements.sideCard.innerHTML = `
    <div class="side-title-row">
      <div><span class="section-kicker">COMPOSICIÓN</span><h2>Distribución por sexo</h2><p>Proporción sobre el total de personas</p></div>
      <span class="mini-tag">PERSONAS</span>
    </div>
    <div class="sex-ring-wrap">
      <svg class="sex-ring" viewBox="0 0 120 120" role="img" aria-label="Hombres ${formatPercent(menShare)}, mujeres ${formatPercent(womenShare)}">
        <circle class="ring-track" cx="60" cy="60" r="43"/>
        <circle class="ring-women" cx="60" cy="60" r="43" stroke-dasharray="${womenLength.toFixed(2)} ${circumference.toFixed(2)}"/>
        <circle class="ring-men" cx="60" cy="60" r="43" stroke-dasharray="${menLength.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-womenLength).toFixed(2)}"/>
        <text class="ring-total" x="60" y="58">${escapeHtml(formatCompactCount(total))}</text>
        <text class="ring-caption" x="60" y="72">PERSONAS</text>
      </svg>
    </div>
    <div class="legend-list">
      <div class="legend-row"><span class="legend-name"><i class="legend-swatch" style="background:var(--blue)"></i>Hombres</span><span class="legend-value">${formatNumber(men)} · ${formatPercent(menShare)}</span></div>
      <div class="legend-row"><span class="legend-name"><i class="legend-swatch" style="background:var(--pink)"></i>Mujeres</span><span class="legend-value">${formatNumber(women)} · ${formatPercent(womenShare)}</span></div>
    </div>
    <div class="side-divider"></div>
    <div class="side-note"><span class="note-icon">↗</span><span>Las proporciones se recalculan al cambiar la entidad, el municipio o la parroquia.</span></div>`;
}

function renderGroupSummary(group) {
  if (!group) {
    elements.sideCard.innerHTML = emptyChart("Sin resumen", "No hay un tema seleccionado.");
    return;
  }
  const categoryValues = aggregateGroup(group);
  const categorySum = categoryValues.reduce((sum, entry) => sum + entry.value, 0);
  const blockTotal = findGroupTotal(group);
  const totalValue = blockTotal ? blockTotal.value : categorySum;
  const delta = blockTotal ? totalValue - categorySum : null;
  const circumference = 2 * Math.PI * 43;
  const colors = ["#a78bfa", "#55b6df", "#f15aaf", "#55c8b0", "#f6b95d", "#8c91ff", "#ef806d", "#78c48d", "#bc8fe3", "#5eafc7", "#e7a5cb", "#c5bd71", "#8f9eae"];
  let offset = 0;
  const segments = categoryValues.map((item, index) => {
    const share = categorySum ? item.value / categorySum : 0;
    const length = circumference * share;
    const segment = item.value > 0
      ? `<circle class="pie-segment" cx="60" cy="60" r="43" stroke="${colors[index % colors.length]}" stroke-dasharray="${length.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"><title>${escapeHtml(item.label)}: ${formatNumber(item.value)} · ${formatPercent(share * 100)}</title></circle>`
      : "";
    offset += length;
    return segment;
  }).join("");
  const differenceNote = delta === null
    ? "No se encontró un total del bloque para esta selección."
    : delta > 0
      ? `${formatNumber(delta)} del total del bloque no están en las categorías representadas.`
      : delta < 0
        ? `Las categorías superan el total del bloque en ${formatNumber(Math.abs(delta))}.`
        : "Las categorías coinciden con el total del bloque.";

  elements.sideCard.innerHTML = `
    <div class="side-title-row">
      <div><span class="section-kicker">DISTRIBUCIÓN</span><h2>${escapeHtml(group.label)}</h2><p>Proporción de las categorías registradas</p></div>
      <span class="mini-tag">${categoryValues.length} CATEGORÍAS</span>
    </div>
    <div class="pie-ring-wrap">
      <svg class="pie-ring" viewBox="0 0 120 120" role="img" aria-label="Distribución de ${categoryValues.length} categorías; suma representada ${formatNumber(categorySum)}">
        <circle class="ring-track" cx="60" cy="60" r="43"/>
        ${segments}
        <text class="ring-total" x="60" y="58">${escapeHtml(formatCompactCount(categorySum))}</text>
        <text class="ring-caption" x="60" y="72">CATEGORÍAS</text>
      </svg>
    </div>
    <div class="legend-list pie-legend">
      ${categoryValues.map((item, index) => `
        <div class="legend-row"><span class="legend-name"><i class="legend-swatch" style="background:${colors[index % colors.length]}"></i>${escapeHtml(truncate(item.label, 25))}</span><span class="legend-value">${formatNumber(item.value)} · ${formatPercent(categorySum ? item.value / categorySum * 100 : 0)}</span></div>`).join("")}
    </div>
    <div class="side-divider"></div>
    <div class="side-note"><span class="note-icon">i</span><span>Porcentajes calculados sobre la suma de las categorías visibles (${formatNumber(categorySum)}), no sobre el total del bloque (${formatNumber(totalValue)}). ${escapeHtml(differenceNote)}</span></div>`;
}

function disposeCensusMap() {
  if (!state.mapInstance) return;
  state.mapInstance.off("moveend");
  state.mapView = {
    center: state.mapInstance.getCenter(),
    zoom: state.mapInstance.getZoom()
  };
  state.mapInstance.remove();
  state.mapInstance = null;
}

function renderMapPanel() {
  const module = activeModule();
  const location = selectedLocationLabel();
  elements.sideCard.insertAdjacentHTML("beforeend", `
    <section class="map-panel" aria-labelledby="census-map-title">
      <header class="map-heading">
        <div>
          <span class="section-kicker">DISTRIBUCIÓN GEOGRÁFICA</span>
          <h3 id="census-map-title">Mapa de calor por entidad federal</h3>
          <p>Totales de ${escapeHtml(module.title.toLowerCase())} en las 1.131 parroquias.</p>
        </div>
        <span class="map-scope" title="${escapeHtml(location)}">${escapeHtml(location)}</span>
      </header>
      <div class="census-map" id="census-map" role="region" aria-label="Mapa interactivo de Venezuela y la Guayana Esequiba"></div>
      <div class="map-legend" id="map-legend" aria-label="Escala de totales por entidad"></div>
      <p class="map-note">Los colores comparan por quintiles el total de cada entidad, independiente del filtro local. Haz clic en una entidad para filtrar el dashboard. La Guayana Esequiba se muestra como área en reclamación y no contiene datos censales en este conjunto.</p>
      <div class="map-attribution">Límites: <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">OCHA/INE · geoBoundaries (2020)</a>. Área en reclamación: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>.</div>
    </section>`);
  renderCensusMap();
}

async function loadMapData() {
  if (!state.mapDataPromise) {
    state.mapDataPromise = fetch("./data/venezuela-map.geojson", { cache: "no-cache" }).then(async (response) => {
      if (!response.ok) {
        throw new Error(`No se pudo cargar el mapa geográfico (HTTP ${response.status}).`);
      }
      const mapData = await response.json();
      const entityCount = mapData.features?.filter((feature) => feature.properties?.kind === "entity").length;
      const claimCount = mapData.features?.filter((feature) => feature.properties?.kind === "claim").length;
      if (mapData.type !== "FeatureCollection" || entityCount !== state.data.geography.entities.length || claimCount !== 1) {
        throw new Error("La geometría del mapa no coincide con las entidades del censo o la capa en reclamación.");
      }
      return mapData;
    });
  }
  return state.mapDataPromise;
}

function entityTotalsForMap() {
  const metricKey = activeModule().totalKey;
  const totals = new Map(state.data.geography.entities.map((entity) => [entity.codigo, 0]));
  for (const parish of state.data.geography.parishes) {
    const value = Number(parish[state.module]?.[metricKey] || 0);
    totals.set(parish.cod_ent, (totals.get(parish.cod_ent) || 0) + value);
  }
  const summedTotal = Array.from(totals.values()).reduce((sum, value) => sum + value, 0);
  const nationalTotal = Number(state.data.nationalTotals[state.module]?.[metricKey]);
  if (summedTotal !== nationalTotal) {
    throw new Error(`Los totales geográficos de ${activeModule().title.toLowerCase()} no coinciden con el total nacional.`);
  }
  return totals;
}

function mapQuantileBreaks(values) {
  const sortedValues = [...values].sort((a, b) => a - b);
  return [0.2, 0.4, 0.6, 0.8].map((quantile) => sortedValues[Math.floor((sortedValues.length - 1) * quantile)]);
}

async function renderCensusMap() {
  const container = elements.sideCard.querySelector("#census-map");
  if (!container) return;

  try {
    if (typeof L === "undefined") {
      throw new Error("Leaflet no está disponible. Comprueba los recursos locales del mapa.");
    }

    const mapData = await loadMapData();
    if (!container.isConnected) return;

    const entities = mapData.features.filter((feature) => feature.properties.kind === "entity");
    const neighbors = mapData.features.filter((feature) => feature.properties.kind === "neighbor");
    const claims = mapData.features.filter((feature) => feature.properties.kind === "claim");
    const entityTotals = entityTotalsForMap();
    const quantiles = mapQuantileBreaks(Array.from(entityTotals.values()));
    const isLightTheme = document.documentElement.dataset.theme === "light";
    const colors = isLightTheme
      ? ["#f0eafe", "#dfd0f8", "#c8b1ef", "#a487df", "#7858bd"]
      : ["#29233e", "#43346a", "#644b9d", "#8d69ca", "#c5a7f5"];
    const colorForValue = (value) => {
      const index = quantiles.findIndex((limit) => value <= limit);
      return colors[index < 0 ? colors.length - 1 : index];
    };
    const map = L.map(container, {
      attributionControl: false,
      minZoom: 3,
      maxZoom: 8,
      zoomSnap: 0.5,
      scrollWheelZoom: false
    });
    state.mapInstance = map;

    L.geoJSON({ type: "FeatureCollection", features: neighbors }, {
      interactive: false,
      style: isLightTheme
        ? { color: "#8993a3", weight: 1, fillColor: "#dce2eb", fillOpacity: 0.75 }
        : { color: "#637181", weight: 1, fillColor: "#303b47", fillOpacity: 0.58 }
    }).addTo(map);

    const claimLayer = L.geoJSON({ type: "FeatureCollection", features: claims }, {
      style: isLightTheme
        ? { color: "#8e5aaa", weight: 2, dashArray: "5 5", fillColor: "#c7a2dc", fillOpacity: 0.4 }
        : { color: "#f0b5ff", weight: 2, dashArray: "5 5", fillColor: "#a66bd1", fillOpacity: 0.3 }
    }).addTo(map);
    claimLayer.eachLayer((layer) => {
      layer.bindTooltip("Guayana Esequiba · administrada por Guyana y reclamada por Venezuela · sin datos censales", {
        className: "map-tooltip map-claim-tooltip",
        sticky: true
      });
    });

    const entitiesLayer = L.geoJSON({ type: "FeatureCollection", features: entities }, {
      style: (feature) => {
        const selected = feature.properties.cod_ent === state.entity;
        return {
          color: selected ? (isLightTheme ? "#3d2c61" : "#f5eefe") : (isLightTheme ? "#fff" : "#7f72a1"),
          weight: selected ? 2 : (isLightTheme ? 1.1 : 0.8),
          fillColor: colorForValue(entityTotals.get(feature.properties.cod_ent) || 0),
          fillOpacity: selected ? 0.96 : 0.83
        };
      },
      onEachFeature: (feature, layer) => {
        const entity = state.data.geography.entities.find((item) => item.codigo === feature.properties.cod_ent);
        const value = entityTotals.get(feature.properties.cod_ent) || 0;
        if (!entity) return;
        layer.bindTooltip(`${escapeHtml(entity.nombre)} · ${formatNumber(value)}`, {
          className: "map-tooltip",
          sticky: true
        });
        layer.bindPopup(`<strong>${escapeHtml(entity.nombre)}</strong><br>${escapeHtml(activeModule().title)}: ${formatNumber(value)}<br><span>Haz clic para filtrar por entidad.</span>`);
        layer.on("click", () => {
          state.entity = entity.codigo;
          state.municipality = "";
          state.parish = "";
          populateGeography();
          renderDashboard();
        });
      }
    }).addTo(map);

    const bounds = entitiesLayer.getBounds();
    if (claimLayer.getBounds().isValid()) bounds.extend(claimLayer.getBounds());
    if (state.mapView) {
      map.setView(state.mapView.center, state.mapView.zoom);
    } else {
      map.fitBounds(bounds, { padding: [12, 12], maxZoom: 5 });
    }
    map.on("moveend", () => {
      state.mapView = { center: map.getCenter(), zoom: map.getZoom() };
    });
    L.control.scale({ imperial: false, maxWidth: 75 }).addTo(map);
    requestAnimationFrame(() => map.invalidateSize());

    const allValues = Array.from(entityTotals.values()).sort((a, b) => a - b);
    const legend = document.getElementById("map-legend");
    legend.innerHTML = `
      <span class="map-legend-min">${formatCompactCount(allValues[0])}</span>
      <span class="map-legend-ramp">${colors.map((color, index) => {
        const lower = index === 0 ? 0 : quantiles[index - 1] + 1;
        const upper = index < quantiles.length ? quantiles[index] : allValues[allValues.length - 1];
        return `<i style="background:${color}" title="${formatNumber(lower)} – ${formatNumber(upper)}" aria-label="${formatNumber(lower)} a ${formatNumber(upper)}"></i>`;
      }).join("")}</span>
      <span class="map-legend-max">${formatCompactCount(allValues[allValues.length - 1])}</span>`;
  } catch (error) {
    if (container.isConnected) {
      container.innerHTML = `<div class="map-error" role="alert"><strong>No se pudo mostrar el mapa</strong><span>${escapeHtml(error instanceof Error ? error.message : String(error))}</span></div>`;
    }
    console.error("Error al mostrar el mapa censal:", error);
  }
}

function renderThemes() {
  const groups = groupsFor(state.module);
  const selectedKeys = state.selectedGroupsByModule[state.module] || [];
  elements.themeCount.textContent = String(groups.length).padStart(2, "0");
  elements.selectionCount.textContent = `${selectedKeys.length} de 3 temas`;
  elements.themeList.innerHTML = groups.map((group) => `
    <button class="theme-item${selectedKeys.includes(group.key) ? " is-selected" : ""}" type="button" data-group="${escapeHtml(group.key)}" aria-pressed="${selectedKeys.includes(group.key)}">
      <span class="theme-marker" aria-hidden="true"></span>
      <span class="theme-label">${escapeHtml(group.label)}</span>
      <span class="theme-items-count">${group.items.length} vars.</span>
    </button>`).join("");

  elements.themeList.querySelectorAll("[data-group]").forEach((button) => {
    button.addEventListener("click", () => {
      const selected = state.selectedGroupsByModule[state.module];
      const selectedIndex = selected.indexOf(button.dataset.group);
      if (selectedIndex === 0) {
        return;
      }
      if (selectedIndex > 0) {
        selected.splice(selectedIndex, 1);
        selected.unshift(button.dataset.group);
      } else {
        selected.unshift(button.dataset.group);
        selected.length = Math.min(selected.length, 3);
      }
      renderDashboard();
    });
  });
}

function renderSupplementalCharts(groups) {
  if (!groups.length) {
    elements.explorerChart.innerHTML = emptyChart("No hay temas para comparar", "Elige un tema en el catálogo.");
    return;
  }

  elements.explorerChart.innerHTML = groups.map((group, index) => `
    <article class="mini-chart-card">
      <header class="mini-chart-heading">
        <div><span class="section-kicker">COMPARACIÓN ${String(index + 1).padStart(2, "0")}</span><h3>${escapeHtml(group.label)}</h3></div>
        ${renderChartTypeControl(group, state.module, true)}
      </header>
      <div class="mini-chart-content" data-chart-group="${escapeHtml(group.key)}"></div>
    </article>`).join("");

  elements.explorerChart.querySelectorAll(".mini-chart-content[data-chart-group]").forEach((container) => {
    const group = groups.find((entry) => entry.key === container.dataset.chartGroup);
    renderCategoryChart(container, group, state.module, true);
  });
}

function defaultChartType(group) {
  return group.items.length === 2 ? "compare" : group.items.length <= 6 ? "column" : "bar";
}

function getChartType(moduleKey, group) {
  return state.chartTypesByModule[moduleKey]?.[group.key] || defaultChartType(group);
}

function chartTypeOptions(group) {
  const options = [];
  if (group.items.length === 2) options.push(["compare", "Comparación"]);
  options.push(["column", "Columnas"], ["bar", "Barras"], ["line", "Líneas"], ["area", "Área"]);
  return options;
}

function renderChartTypeControl(group, moduleKey, compact = false) {
  const selectedType = getChartType(moduleKey, group);
  return `<label class="chart-type-control${compact ? " mini-chart-type-control" : ""}">
    ${compact ? "" : "<span>Tipo de gráfico</span>"}
    <span class="select-wrap compact"><select data-chart-type data-chart-group="${escapeHtml(group.key)}" aria-label="Tipo de gráfico para ${escapeHtml(group.label)}">${chartTypeOptions(group).map(([value, label]) => `<option value="${value}"${selectedType === value ? " selected" : ""}>${label}</option>`).join("")}</select><span class="select-chevron">⌄</span></span>
  </label>`;
}

function renderModule() {
  disposeCensusMap();
  const module = activeModule();
  elements.pageTitle.innerHTML = `${escapeHtml(module.headline)} <span>en cifras</span>`;
  elements.pageSubtitle.textContent = module.subtitle;
  elements.primaryKicker.textContent = module.primaryLabel;
  elements.scopeBadge.textContent = selectedLocationLabel();
  elements.dataStatus.textContent = `${formatNumber(state.data.geography.parishCount)} parroquias disponibles`;

  document.querySelectorAll(".module-link").forEach((button) => {
    const selected = button.dataset.module === state.module;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  const isPeople = state.module === "personas";
  const groups = selectedGroups();
  const group = selectedGroup();
  if (isPeople) {
    elements.primaryChartTypeControl.hidden = true;
    elements.primaryTitle.textContent = "Distribución por edad y sexo";
    elements.primarySubtitle.textContent = "Población por grupos quinquenales · porcentaje del total";
    elements.explorerKicker.textContent = "MÁS PERSPECTIVAS";
    elements.explorerTitle.textContent = "Más perspectivas seleccionadas";
    elements.explorerSubtitle.textContent = "Tres temas adicionales, comparados en simultáneo.";
    elements.catalogHint.textContent = "Elige un tema para priorizarlo; al elegir otro se reemplaza el último.";
    renderPyramid();
    renderSexCard();
    renderSupplementalCharts(groups);
  } else {
    elements.primaryChartTypeControl.hidden = !group;
    if (group) {
      elements.primaryChartType.innerHTML = chartTypeOptions(group).map(([value, label]) => `<option value="${value}"${getChartType(state.module, group) === value ? " selected" : ""}>${label}</option>`).join("");
    }
    elements.primaryTitle.textContent = `Distribución · ${group?.label || module.title}`;
    elements.primarySubtitle.textContent = "Tema prioritario · conteos por categoría";
    elements.explorerKicker.textContent = "COMPARACIONES";
    elements.explorerTitle.textContent = `Otros temas de ${module.title.toLowerCase()}`;
    elements.explorerSubtitle.textContent = "Dos temas adicionales junto al indicador principal.";
    elements.catalogHint.textContent = "Elige un tema para llevarlo al gráfico principal.";
    renderCategoryChart(elements.primaryChart, group);
    renderGroupSummary(group);
    renderSupplementalCharts(groups.slice(1));
  }
  renderMapPanel();
}

function renderDashboard() {
  if (!state.data) return;
  renderKpis();
  renderModule();
  renderThemes();
}

function setModule(moduleKey) {
  if (!MODULES[moduleKey]) return;
  state.module = moduleKey;
  renderDashboard();
  closeMobileNavigation();
}

function closeMobileNavigation() {
  elements.sidebar.classList.remove("is-open");
  elements.sidebarScrim.classList.remove("is-open");
  elements.mobileMenu.setAttribute("aria-expanded", "false");
}

function populateGeography() {
  renderEntityOptions();
  renderMunicipalityOptions();
  renderParishOptions();
}

function bindEvents() {
  applyTheme(document.documentElement.dataset.theme);
  elements.themeToggle.addEventListener("click", () => {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme, true);
    renderDashboard();
  });

  document.querySelectorAll(".module-link").forEach((button) => {
    button.addEventListener("click", () => setModule(button.dataset.module));
  });

  elements.primaryChartType.addEventListener("change", () => {
    const group = selectedGroup();
    if (!group) return;
    state.chartTypesByModule[state.module] ||= {};
    state.chartTypesByModule[state.module][group.key] = elements.primaryChartType.value;
    renderModule();
  });

  elements.explorerChart.addEventListener("change", (event) => {
    const select = event.target.closest("[data-chart-type]");
    if (!select) return;
    state.chartTypesByModule[state.module] ||= {};
    state.chartTypesByModule[state.module][select.dataset.chartGroup] = select.value;
    renderModule();
  });

  elements.entity.addEventListener("change", () => {
    state.entity = elements.entity.value;
    state.municipality = "";
    state.parish = "";
    renderMunicipalityOptions();
    renderParishOptions();
    renderDashboard();
  });

  elements.municipality.addEventListener("change", () => {
    state.municipality = elements.municipality.value;
    state.parish = "";
    renderParishOptions();
    renderDashboard();
  });

  elements.parish.addEventListener("change", () => {
    state.parish = elements.parish.value;
    renderDashboard();
  });

  elements.reset.addEventListener("click", () => {
    state.entity = "";
    state.municipality = "";
    state.parish = "";
    populateGeography();
    renderDashboard();
  });

  elements.mobileMenu.addEventListener("click", () => {
    const isOpen = elements.sidebar.classList.toggle("is-open");
    elements.sidebarScrim.classList.toggle("is-open", isOpen);
    elements.mobileMenu.setAttribute("aria-expanded", String(isOpen));
  });

  elements.sidebarScrim.addEventListener("click", closeMobileNavigation);
}

async function loadData() {
  const response = await fetch(DATA_URL, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`No se pudo cargar ${DATA_URL} (HTTP ${response.status}).`);
  }
  const data = await response.json();
  if (
    !data?.geography?.parishes?.length ||
    !data?.indicatorCatalog?.personas ||
    !data?.indicatorCatalog?.viviendas ||
    !data?.indicatorCatalog?.hogares
  ) {
    throw new Error("El JSON no tiene el esquema esperado para los tres módulos del censo.");
  }
  return data;
}

function showLoadError(error) {
  elements.dataStatus.textContent = "No se pudieron cargar los datos";
  const message = escapeHtml(error instanceof Error ? error.message : String(error));
  document.querySelector(".page-content").innerHTML = `
    <section class="error-panel" role="alert">
      <h2>No se pudo abrir el dashboard</h2>
      <p>${message}<br><br>Inicia el servidor local con <code>node .\\scripts\\serve.js</code> y abre <code>http://localhost:8080</code>.</p>
    </section>`;
}

async function start() {
  bindEvents();
  try {
    state.data = await loadData();
    for (const moduleKey of Object.keys(MODULES)) {
      const availableGroups = groupsFor(moduleKey);
      const configuredGroups = MODULES[moduleKey].defaultGroups;
      const initialSelection = configuredGroups
        .filter((key) => availableGroups.some((group) => group.key === key))
        .slice(0, 3);
      for (const group of availableGroups) {
        if (initialSelection.length === 3) break;
        if (!initialSelection.includes(group.key)) initialSelection.push(group.key);
      }
      state.selectedGroupsByModule[moduleKey] = initialSelection;
    }
    populateGeography();
    renderDashboard();
  } catch (error) {
    showLoadError(error);
    console.error(error);
  }
}

start();
