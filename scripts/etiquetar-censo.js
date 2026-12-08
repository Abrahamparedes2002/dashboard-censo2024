"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const defaults = {
  input: path.join(root, "data", "censo2024.json"),
  dictionary: path.join(root, "diccionario.csv"),
  output: path.join(root, "data", "censo2024_etiquetado.json")
};
const auxiliaryTelevisionTotal = "tec_telefono_fijo__total";

function parseArguments(args) {
  const paths = { ...defaults };
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    const name = { "--input": "input", "--dictionary": "dictionary", "--output": "output" }[option];
    if (!name || !args[index + 1]) {
      throw new Error(`Opción inválida o sin ruta: ${option}`);
    }
    paths[name] = path.resolve(args[index + 1]);
    index += 1;
  }
  return paths;
}

function parseDelimitedCsv(text, delimiter = "|") {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(field);
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("El CSV termina con un campo entrecomillado sin cerrar.");
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.some((value) => value !== "")) rows.push(row);
  }
  return rows;
}

function loadDictionary(filePath) {
  const text = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const [header, ...rows] = parseDelimitedCsv(text);
  if (!header) throw new Error("El diccionario CSV no contiene encabezados.");

  const indexes = new Map(header.map((name, index) => [name.trim(), index]));
  for (const required of ["variable", "etiqueta_variable", "codigo", "etiqueta"]) {
    if (!indexes.has(required)) throw new Error(`Falta la columna requerida "${required}" en el CSV.`);
  }

  const dictionary = new Map();
  for (const row of rows) {
    const value = (column) => (row[indexes.get(column)] || "").trim();
    const variable = value("variable");
    const code = value("codigo");
    const label = value("etiqueta");
    const parentLabel = value("etiqueta_variable");
    if (!variable || !code || !label || !parentLabel) continue;

    const key = `${variable}__${code}`;
    const current = dictionary.get(key);
    if (current && (current.label !== label || current.parentLabel !== parentLabel)) {
      throw new Error(`El diccionario asigna etiquetas incompatibles a "${key}".`);
    }
    if (!current) dictionary.set(key, { variable, code, label, parentLabel });
  }
  return dictionary;
}

function deleteMetric(data, key) {
  for (const parish of data.geography.parishes) {
    delete parish.hogares[key];
  }
  delete data.nationalTotals.hogares[key];
  data.indicatorCatalog.hogares = data.indicatorCatalog.hogares.filter((metric) => metric.key !== key);
}

function isReadableLabel(label) {
  return typeof label === "string" && label.trim() !== "" && !/^categor[ií]a\s+\d+$/i.test(label.trim());
}

function main() {
  const paths = parseArguments(process.argv.slice(2));
  const data = JSON.parse(fs.readFileSync(paths.input, "utf8"));
  const dictionary = loadDictionary(paths.dictionary);

  if (!data.geography?.parishes?.length || !data.indicatorCatalog || !data.nationalTotals) {
    throw new Error("El JSON no tiene el esquema esperado del censo.");
  }

  const geographySnapshot = data.geography.parishes.map((parish) => [
    parish.cod_ent, parish.entidad, parish.cod_mun, parish.municipio, parish.cod_par, parish.parroquia
  ]);
  deleteMetric(data, auxiliaryTelevisionTotal);

  const catalogByKey = new Map();
  for (const metrics of Object.values(data.indicatorCatalog)) {
    for (const metric of metrics) catalogByKey.set(metric.key, metric);
  }

  const encodedKeys = new Set();
  const occurrences = new Map();
  const recordKeys = (object) => {
    for (const key of Object.keys(object || {})) {
      if (!key.includes("__")) continue;
      encodedKeys.add(key);
      occurrences.set(key, (occurrences.get(key) || 0) + 1);
    }
  };

  for (const parish of data.geography.parishes) {
    for (const module of ["personas", "viviendas", "hogares"]) recordKeys(parish[module]);
  }
  for (const totals of Object.values(data.nationalTotals)) recordKeys(totals);
  for (const metrics of Object.values(data.indicatorCatalog)) {
    for (const metric of metrics) {
      if (metric.key.includes("__")) encodedKeys.add(metric.key);
    }
  }

  const labels = {};
  const unresolved = [];
  let dictionaryMapped = 0;
  let catalogFallback = 0;

  for (const key of [...encodedKeys].sort()) {
    const dictionaryEntry = dictionary.get(key);
    const catalogEntry = catalogByKey.get(key);
    if (dictionaryEntry) {
      labels[key] = {
        variable: dictionaryEntry.variable,
        codigo: dictionaryEntry.code,
        etiqueta: dictionaryEntry.label,
        etiqueta_variable: dictionaryEntry.parentLabel
      };
      dictionaryMapped += 1;
    } else if (isReadableLabel(catalogEntry?.label)) {
      labels[key] = {
        variable: key.slice(0, key.indexOf("__")),
        codigo: key.slice(key.indexOf("__") + 2),
        etiqueta: catalogEntry.label,
        etiqueta_variable: catalogEntry.group || ""
      };
      catalogFallback += 1;
    } else {
      unresolved.push(key);
    }
  }

  for (const metrics of Object.values(data.indicatorCatalog)) {
    const parentLabelsByGroup = new Map();
    for (const metric of metrics) {
      const labelInfo = labels[metric.key];
      if (labelInfo?.etiqueta_variable && metric.groupKey) {
        parentLabelsByGroup.set(metric.groupKey, labelInfo.etiqueta_variable);
      }
    }
    for (const metric of metrics) {
      const labelInfo = labels[metric.key];
      if (labelInfo) metric.label = labelInfo.etiqueta;
      if (metric.groupKey && parentLabelsByGroup.has(metric.groupKey)) {
        metric.group = parentLabelsByGroup.get(metric.groupKey);
      }
    }
  }

  data.labels = labels;
  data.labeling = {
    dictionaryFile: path.basename(paths.dictionary),
    mappedFromDictionary: dictionaryMapped,
    labeledFromExistingCatalog: catalogFallback,
    unresolvedKeys: unresolved,
    excludedAuxiliaryColumns: [{
      key: auxiliaryTelevisionTotal,
      reason: "Columna auxiliar asignada al teléfono fijo que repite el total de hogares; el total de televisor se conserva en total_televisor."
    }]
  };

  const phoneMetrics = data.indicatorCatalog.hogares.filter((metric) => metric.groupKey === "tecnologia_telefono_fijo");
  const televisionMetrics = data.indicatorCatalog.hogares.filter((metric) => metric.groupKey === "televisor");
  const geographyAfter = data.geography.parishes.map((parish) => [
    parish.cod_ent, parish.entidad, parish.cod_mun, parish.municipio, parish.cod_par, parish.parroquia
  ]);
  if (JSON.stringify(geographySnapshot) !== JSON.stringify(geographyAfter)) {
    throw new Error("El etiquetado modificó datos geográficos.");
  }
  if (phoneMetrics.some((metric) => metric.key === auxiliaryTelevisionTotal || metric.role !== "category")) {
    throw new Error("El grupo de teléfono fijo contiene la columna auxiliar o un total incorrecto.");
  }
  if (televisionMetrics.filter((metric) => metric.role === "category").length !== 2 ||
      !televisionMetrics.some((metric) => metric.key === "total_televisor" && metric.role === "total")) {
    throw new Error("No se pudieron separar las dos categorías y el total válido de televisores.");
  }
  if (unresolved.length > 0) {
    throw new Error(`Hay claves codificadas sin etiqueta legible: ${unresolved.join(", ")}`);
  }

  fs.mkdirSync(path.dirname(paths.output), { recursive: true });
  fs.writeFileSync(paths.output, `${JSON.stringify(data)}\n`, "utf8");

  const occurrenceCount = [...occurrences.values()].reduce((sum, count) => sum + count, 0);
  console.log(`Archivo generado: ${paths.output}`);
  console.log(`Claves únicas con "__" etiquetadas: ${dictionaryMapped + catalogFallback}`);
  console.log(`  Coincidencias exactas con CSV: ${dictionaryMapped}`);
  console.log(`  Etiquetas legibles conservadas desde el catálogo: ${catalogFallback}`);
  console.log(`Ocurrencias de claves codificadas en los datos: ${occurrenceCount}`);
  console.log(`Claves sin etiqueta legible: ${unresolved.length}`);
  console.log(`Columna auxiliar excluida: ${auxiliaryTelevisionTotal}`);
  console.log(`Grupos de teléfono fijo/televisor verificados: ${phoneMetrics.length} y ${televisionMetrics.length} indicadores.`);
}

try {
  main();
} catch (error) {
  console.error(`Error al etiquetar el JSON: ${error.message}`);
  process.exitCode = 1;
}
