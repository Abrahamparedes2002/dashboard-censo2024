"use strict";

const DATA_URL = "./data/censo2024.json";
const MODULES = {
  personas: {
    title: "Personas",
    headline: "Personas",
    subtitle: "Una mirada clara a la población de Venezuela.",
    totalKey: "total_personas",
    defaultGroup: "sexo",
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
    defaultGroup: "condicion_de_ocupacion",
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
    defaultGroup: "tipo_de_hogar",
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
  groupByModule: {}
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
  primaryGroupControl: document.getElementById("primary-group-control"),
  primaryGroup: document.getElementById("primary-group"),
  primaryChart: document.getElementById("primary-chart"),
  sideCard: document.getElementById("side-card"),
  explorerKicker: document.getElementById("explorer-kicker"),
  explorerTitle: document.getElementById("explorer-title"),
  explorerSubtitle: document.getElementById("explorer-subtitle"),
  explorerGroupControl: document.getElementById("explorer-group-control"),
  explorerGroup: document.getElementById("explorer-group"),
  explorerChart: document.getElementById("explorer-chart"),
  themeCount: document.getElementById("theme-count"),
  themeList: document.getElementById("theme-list"),
  sidebar: document.getElementById("sidebar"),
  mobileMenu: document.getElementById("mobile-menu"),
  sidebarScrim: document.getElementById("sidebar-scrim")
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

function activeCatalog() {
  return state.data.indicatorCatalog[state.module];
}

function activeModule() {
  return MODULES[state.module];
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
  const selectedKey = state.groupByModule[state.module];
  return groups.find((group) => group.key === selectedKey) || groups[0] || null;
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

function renderGroupOptions(selectElement) {
  const groups = groupsFor(state.module);
  const selected = state.groupByModule[state.module];
  selectElement.innerHTML = groups.map((group) =>
    `<option value="${escapeHtml(group.key)}">${escapeHtml(group.label)} · ${group.items.length}</option>`
  ).join("");
  selectElement.value = selected || groups[0]?.key || "";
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

function renderCategoryChart(container, group, moduleKey = state.module) {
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

  const width = 920;
  const rowHeight = 34;
  const top = 10;
  const height = Math.max(140, top + values.length * rowHeight + 8);
  const labelX = 0;
  const barX = 255;
  const barWidth = 500;
  const valueX = 790;
  const rows = [];

  for (let index = 0; index < values.length; index++) {
    const entry = values[index];
    const y = top + index * rowHeight;
    const scaledWidth = Math.max(0, entry.value / maxValue * barWidth);
    const label = truncate(entry.label, 31);
    rows.push(`
      <g>
        <text class="svg-label" x="${labelX}" y="${y + 16}">${escapeHtml(label)}</text>
        <rect class="bar-track" x="${barX}" y="${y + 3}" width="${barWidth}" height="16" rx="5"/>
        <rect class="bar-fill" x="${barX}" y="${y + 3}" width="${scaledWidth.toFixed(2)}" height="16" rx="5">
          <title>${escapeHtml(entry.label)}: ${formatNumber(entry.value)} · clave ${escapeHtml(entry.key)}</title>
        </rect>
        <text class="svg-value" x="${valueX}" y="${y + 16}">${formatNumber(entry.value)}</text>
      </g>`);
  }

  container.innerHTML = `
    <div class="chart-scroll">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Conteos para el tema ${escapeHtml(group.label)}">
        <defs><linearGradient id="bar-gradient" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stop-color="#7c5ce0"/><stop offset="100%" stop-color="#b497ff"/></linearGradient></defs>
        ${rows.join("")}
      </svg>
    </div>
    <div class="chart-axis-caption"><span>0</span><span>Conteo de registros · valores absolutos</span><span>${formatNumber(maxValue)}</span></div>`;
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
  const deltaLabel = delta === null
    ? "No se encontró una columna TOTAL para este grupo."
    : delta >= 0
      ? `Diferencia entre el total y las subcategorías: ${formatNumber(delta)}.`
      : `Las subcategorías superan el total en ${formatNumber(Math.abs(delta))}.`;
  const topItems = [...categoryValues].sort((a, b) => b.value - a.value).slice(0, 3);

  elements.sideCard.innerHTML = `
    <div class="side-title-row">
      <div><span class="section-kicker">RESUMEN DEL TEMA</span><h2>${escapeHtml(group.label)}</h2><p>Conteos agregados para el territorio seleccionado</p></div>
      <span class="mini-tag">${categoryValues.length} CATEGORÍAS</span>
    </div>
    <div class="coverage-value">${formatNumber(totalValue)}</div>
    <p class="coverage-caption">${blockTotal ? "Total del bloque" : "Suma de las categorías disponibles"}</p>
    <div class="side-stat-list">
      <div class="side-stat"><span>Suma de subcategorías</span><strong>${formatNumber(categorySum)}</strong></div>
      ${topItems.map((item, index) => `
        <div class="side-stat"><span>${index + 1}. ${escapeHtml(truncate(item.label, 22))}</span><strong>${formatNumber(item.value)}</strong></div>`).join("")}
    </div>
    <div class="side-divider"></div>
    <div class="side-note"><span class="note-icon">i</span><span>${escapeHtml(deltaLabel)} No se infiere un porcentaje: define el denominador adecuado antes de comparar proporciones.</span></div>`;
}

function renderThemes() {
  const groups = groupsFor(state.module);
  const active = selectedGroup();
  elements.themeCount.textContent = String(groups.length).padStart(2, "0");
  elements.themeList.innerHTML = groups.map((group) => `
    <button class="theme-item${active?.key === group.key ? " is-selected" : ""}" type="button" data-group="${escapeHtml(group.key)}" aria-pressed="${active?.key === group.key}">
      <span class="theme-marker" aria-hidden="true"></span>
      <span class="theme-label">${escapeHtml(group.label)}</span>
      <span class="theme-items-count">${group.items.length} vars.</span>
    </button>`).join("");

  elements.themeList.querySelectorAll("[data-group]").forEach((button) => {
    button.addEventListener("click", () => {
      state.groupByModule[state.module] = button.dataset.group;
      renderDashboard();
    });
  });
}

function renderModule() {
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
  const group = selectedGroup();
  if (isPeople) {
    elements.primaryTitle.textContent = "Distribución por edad y sexo";
    elements.primarySubtitle.textContent = "Población por grupos quinquenales · porcentaje del total";
    elements.primaryGroupControl.hidden = true;
    elements.explorerKicker.textContent = "MÁS PERSPECTIVAS";
    elements.explorerTitle.textContent = "Explora otros indicadores";
    elements.explorerSubtitle.textContent = "Elige un tema para ver sus conteos por categoría.";
    elements.explorerGroupControl.hidden = false;
    renderPyramid();
    renderSexCard();
    renderCategoryChart(elements.explorerChart, group, "personas");
  } else {
    elements.primaryTitle.textContent = `Distribución · ${group?.label || module.title}`;
    elements.primarySubtitle.textContent = "Conteos por categoría · valores absolutos";
    elements.primaryGroupControl.hidden = false;
    elements.explorerKicker.textContent = "TEMAS DISPONIBLES";
    elements.explorerTitle.textContent = `Explora ${module.title.toLowerCase()}`;
    elements.explorerSubtitle.textContent = "Elige un tema para actualizar el gráfico principal.";
    elements.explorerGroupControl.hidden = true;
    renderCategoryChart(elements.primaryChart, group);
    renderGroupSummary(group);
    elements.explorerChart.innerHTML = `<div class="theme-prompt"><span class="prompt-orb">✳</span><div><strong>Un censo, muchas perspectivas</strong><p>Selecciona uno de los temas del catálogo para comparar categorías en el gráfico principal.</p></div></div>`;
  }
}

function renderDashboard() {
  if (!state.data) return;
  renderGroupOptions(elements.primaryGroup);
  renderGroupOptions(elements.explorerGroup);
  renderKpis();
  renderModule();
  renderThemes();
}

function setModule(moduleKey) {
  if (!MODULES[moduleKey]) return;
  state.module = moduleKey;
  if (!state.groupByModule[moduleKey]) {
    state.groupByModule[moduleKey] = MODULES[moduleKey].defaultGroup;
  }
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
  document.querySelectorAll(".module-link").forEach((button) => {
    button.addEventListener("click", () => setModule(button.dataset.module));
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

  elements.primaryGroup.addEventListener("change", () => {
    state.groupByModule[state.module] = elements.primaryGroup.value;
    renderDashboard();
  });

  elements.explorerGroup.addEventListener("change", () => {
    state.groupByModule[state.module] = elements.explorerGroup.value;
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
      state.groupByModule[moduleKey] = MODULES[moduleKey].defaultGroup;
    }
    populateGeography();
    renderDashboard();
  } catch (error) {
    showLoadError(error);
    console.error(error);
  }
}

start();
