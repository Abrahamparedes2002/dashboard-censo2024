# Dashboard del Censo Venezuela 2024

Dashboard web interactivo para explorar los datos de las hojas `PERSONAS`, `VIVIENDAS` y `HOGARES` del archivo `ceno2024.xlsx`. La aplicación consume el JSON que genera el proceso ETL del proyecto.

## Contenido

- [Requisitos](#requisitos)
- [Iniciar el dashboard](#iniciar-el-dashboard)
- [Tema claro y oscuro](#tema-claro-y-oscuro)
- [Regenerar los datos desde Excel](#regenerar-los-datos-desde-excel)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Datos y esquema JSON](#datos-y-esquema-json)
- [Reglas geográficas y agregaciones](#reglas-geográficas-y-agregaciones)
- [Módulos del dashboard](#módulos-del-dashboard)
- [Limpieza y validaciones del ETL](#limpieza-y-validaciones-del-etl)
- [Limitaciones y decisiones](#limitaciones-y-decisiones)
- [Solución de problemas](#solución-de-problemas)

## Requisitos

Para abrir el dashboard:

- Node.js 18 o posterior.
- Un navegador moderno con soporte para JavaScript y SVG.

Para regenerar el JSON desde el XLSX:

- Windows.
- Windows PowerShell 5.1 o PowerShell 7.
- Microsoft Excel de escritorio instalado, porque el ETL lee el libro mediante Excel COM.

La interfaz no requiere `npm install`. Usa HTML, CSS, JavaScript y SVG nativos, y Leaflet 1.9.4 local para el mapa interactivo. Las fuentes DM Sans y Manrope se solicitan desde Google Fonts; si no hay conexión, se usan las fuentes de reserva del sistema.

## Iniciar el dashboard

Desde la carpeta raíz del proyecto:

```powershell
node .\scripts\serve.js
```

Abre <http://localhost:8080> en el navegador. El servidor escucha únicamente en `127.0.0.1` y entrega los archivos locales de la aplicación y el JSON. Para detenerlo, usa `Ctrl+C`.

## Tema claro y oscuro

Usa el botón `Claro` u `Oscuro` de la barra superior para cambiar al otro tema. La selección se guarda en el navegador y se conserva al volver a abrir el dashboard. El mapa, sus controles y las etiquetas de los gráficos también cambian para mantener contraste en ambos temas.

Si el puerto 8080 está ocupado, define otro antes de iniciar el servidor:

```powershell
$env:PORT = "8081"
node .\scripts\serve.js
```

Después abre `http://localhost:8081`. No abras `index.html` directamente como archivo `file://`: el navegador puede bloquear la carga del JSON. Usa el servidor local.

### Publicar en GitHub Pages

El logo, Leaflet y la geometría del mapa son recursos locales. Incluye y publica `ine.jpg`, `assets/vendor/leaflet/` y `data/venezuela-map.geojson` junto con la aplicación; si falta alguno, el logo puede aparecer roto o el mapa mostrar un error. Conserva exactamente las rutas y mayúsculas/minúsculas indicadas, ya que el alojamiento web distingue entre ellas.

## Regenerar los datos desde Excel

El XLSX de entrada esperado es `ceno2024.xlsx` en la raíz del proyecto. El proceso predeterminado genera o reemplaza `data/censo2024.json`:

```powershell
.\scripts\parse-censo.ps1
```

También se pueden pasar rutas explícitas:

```powershell
.\scripts\parse-censo.ps1 `
  -InputPath "C:\ruta\al\ceno2024.xlsx" `
  -OutputPath "C:\ruta\de\salida\censo2024.json"
```

El libro se abre en modo de solo lectura y no se modifica. El script calcula las fórmulas, extrae las tres hojas, aplica las normalizaciones descritas en [Limpieza y validaciones del ETL](#limpieza-y-validaciones-del-etl), valida los totales y solo entonces escribe el JSON. Si detecta códigos duplicados, filas faltantes o discrepancias en las sumas nacionales y cruces, termina con error en lugar de producir un archivo que parezca válido.

El dashboard consume `data/censo2024_etiquetado.json`, así que después de regenerar el JSON sin etiquetas ejecuta también el proceso de etiquetado y luego recarga el navegador para mostrar los datos nuevos.

### Generar JSON con etiquetas legibles

Con `diccionario.csv` en la raíz del proyecto, ejecuta:

```powershell
node .\scripts\etiquetar-censo.js
```

El script lee `data/censo2024.json` y escribe `data/censo2024_etiquetado.json` sin sobrescribir el original. Conserva las claves técnicas como identificadores y agrega en `labels` la etiqueta de cada categoría y el nombre de su grupo; el catálogo de indicadores también recibe esos nombres legibles. Cuando el CSV no incluye una clave, conserva la etiqueta legible del catálogo existente y la reporta como fallback. También excluye `tec_telefono_fijo__total`, la columna auxiliar que duplicaba el total de hogares, y comprueba la separación del grupo de televisor. El dashboard usa `data/censo2024_etiquetado.json`; el archivo sin etiquetas se conserva como fuente para volver a ejecutar el etiquetado. Se pueden indicar otras rutas con `--input`, `--dictionary` y `--output`.

## Estructura del proyecto

```text
.
├── ceno2024.xlsx               # Libro fuente del censo
├── diccionario.csv             # Diccionario de variables separado por |
├── index.html                  # Estructura de la interfaz web
├── styles.css                  # Estilos, estados y diseño responsive
├── app.js                      # Navegación, filtros, agregaciones y gráficos
├── README.md                   # Esta guía
├── ine.jpg                     # Logo del INE usado en la barra lateral
├── assets/
│   └── vendor/leaflet/         # Leaflet 1.9.4 y su licencia
├── data/
│   ├── censo2024.json          # Datos limpios generados por el ETL
│   ├── censo2024_etiquetado.json # Datos con etiquetas que consume la interfaz
│   └── venezuela-map.geojson   # Límites de entidades y zona en reclamación
└── scripts/
    ├── parse-censo.ps1         # ETL XLSX -> JSON y validaciones
    ├── etiquetar-censo.js      # Etiqueta el JSON usando diccionario.csv
    └── serve.js                # Servidor local sin dependencias
```

## Datos y esquema JSON

El archivo de salida contiene registros por parroquia, catálogos de indicadores y los totales nacionales:

```text
schemaVersion
source
generatedAt
geography
  entities[]
  municipalities[]
  parishCount
  parishes[]
indicatorCatalog
  personas[]
  viviendas[]
  hogares[]
percentagePolicy
nationalTotals
  personas
  viviendas
  hogares
validation
```

El archivo `censo2024_etiquetado.json` conserva esta estructura e incorpora `labels` (diccionario de claves técnicas a etiquetas legibles) y `labeling` (reporte del proceso). Las claves geográficas y los valores numéricos originales no se renombran.

Cada elemento de `geography.parishes` reúne la geografía y los indicadores de las tres hojas:

```json
{
  "cod_ent": "05",
  "entidad": "Aragua",
  "cod_mun": "0507",
  "municipio": "Libertador",
  "cod_par": "050703",
  "parroquia": "Sin nombre (050703)",
  "personas": {
    "total_personas": 0
  },
  "viviendas": {
    "total_viviendas": 2
  },
  "hogares": {
    "total_hogares": 0
  }
}
```

El ejemplo muestra únicamente algunos campos. En el JSON real, cada objeto de indicadores contiene las métricas de su hoja.

### Catálogo de indicadores

Cada entrada de `indicatorCatalog.<modulo>` describe una columna extraída:

- `key`: clave estable para leer el valor en cada parroquia y en `nationalTotals`.
- `label`: etiqueta legible disponible a partir del encabezado.
- `group` y `groupKey`: nombre visible y clave normalizada del bloque temático.
- `role`: `category` o `total`.
- `sourceColumn`, `sourceHeader`, `sourceSubheader`, `columnIndex`: trazabilidad a la columna fuente.
- `allZero`: aparece en la variable `opcion_estudio__8` para señalar que todas las parroquias tienen valor cero.

Por ejemplo, si el catálogo contiene una métrica con `key: "tipo_hogar__uni"`, el valor de una parroquia se obtiene con `parish.hogares.tipo_hogar__uni`. Los totales nacionales están en `nationalTotals.hogares.tipo_hogar__uni`.

Las claves técnicas de las columnas se conservan. Cuando el Excel solo tiene un código, el catálogo usa una etiqueta genérica como `Categoria 1`; no se inventa una descripción semántica. Para mostrar nombres más específicos hace falta un diccionario oficial de códigos.

### Tamaño y cobertura

El libro contiene tres hojas con la misma geografía: 25 entidades federales, 336 municipios y 1.131 parroquias. El catálogo extrae 106 métricas de `PERSONAS`, 114 de `VIVIENDAS` y 104 de `HOGARES` (incluyendo la columna general `TOTAL` de cada hoja).

Totales nacionales incluidos en la extracción:

| Hoja | Total |
|---|---:|
| PERSONAS | 31.623.212 |
| VIVIENDAS | 10.231.514 |
| HOGARES | 9.120.081 |

## Reglas geográficas y agregaciones

- Los códigos son las claves de los filtros: entidad `cod_ent` de 2 dígitos, municipio `cod_mun` de 4 y parroquia `cod_par` de 6.
- Los menús muestran código y nombre, pero los valores seleccionados y las relaciones padre-hijo se resuelven por código. Esto evita mezclar municipios y parroquias con nombres repetidos.
- Al cambiar la entidad se limpian municipio y parroquia; al cambiar el municipio se limpia la parroquia.
- Los filtros afectan a los tres módulos y se conservan al cambiar de módulo. El botón **Limpiar** vuelve al total nacional.
- El mapa permanente bajo el gráfico circular compara los totales de las 25 entidades federales. Sus colores son quintiles del total censal del módulo activo, y las ventanas emergentes muestran el valor exacto. Los filtros locales destacan la entidad seleccionada; no alteran los totales estatales del mapa.
- Al hacer clic en una entidad del mapa, se selecciona en el filtro geográfico y se actualizan los demás indicadores.
- El JSON no contiene coordenadas por parroquia. Por ello, el mapa no inventa puntos parroquiales ni presenta valores con una precisión geográfica que la fuente no permite.
- Cada módulo conserva tres temas seleccionados. En Viviendas y Hogares, el tema prioritario se muestra en el gráfico principal y los otros dos en gráficos secundarios. En Personas, la pirámide por edad sigue siendo el gráfico principal y los tres temas seleccionados se muestran en paneles secundarios. Al priorizar un tema nuevo, el menos reciente se reemplaza.
- Sin filtros geográficos, la aplicación lee los totales precomputados de `nationalTotals`. Con filtros, suma los registros de parroquia que pertenecen al ámbito elegido.
- Los gráficos generales y las tarjetas presentan conteos absolutos. La diferencia entre el total de un bloque y la suma de sus categorías se presenta como conteo, no se etiqueta automáticamente como falta de respuesta.
- El tipo de gráfico inicial depende del número de categorías: comparación de barras para 2; columnas para 3–6; barras horizontales para 7 o más. En cada tarjeta se puede elegir comparación (cuando hay 2 categorías), columnas, barras, líneas o área. La selección se mantiene al cambiar filtros y módulos mientras la página siga abierta.
- La pirámide y la composición por sexo de Personas calculan porcentajes sobre el total de personas del territorio seleccionado. Los gráficos de líneas, barras y columnas muestran conteos absolutos. El gráfico circular de Viviendas y Hogares usa como denominador la suma de las categorías representadas.

## Módulos del dashboard

### Personas

- Indicadores principales: población total, hombres, mujeres y parroquias incluidas.
- Pirámide de población con grupos quinquenales, desde `85 Y MAS` hasta `0-4`, hombres a la izquierda y mujeres a la derecha.
- Gráfico de composición por sexo.
- Mapa de calor por entidad federal debajo de la composición por sexo.
- Catálogo para priorizar tres grupos simultáneamente, como edad, alfabetismo, nivel educativo, opción de estudio, situación conyugal y título universitario. La pirámide por edades permanece como visualización principal.

### Viviendas

- Indicadores principales: viviendas totales, ocupadas y no ocupadas.
- Gráfico de categorías para el tema prioritario, por ejemplo condición de ocupación, estado físico, materiales o servicios.
- Gráfico circular y mapa de calor por entidad federal en el panel derecho.
- Dos gráficos secundarios muestran otros temas seleccionados en el catálogo, en el panel inferior izquierdo que antes solo mostraba un mensaje de invitación.
- El panel derecho muestra un gráfico circular y una leyenda con los conteos de las categorías del tema prioritario. Sus porcentajes usan la suma de las categorías visibles como denominador; una nota indica cualquier diferencia frente al total del bloque.

### Hogares

- Indicadores principales: hogares totales y categorías iniciales de tipo de hogar.
- Exploración simultánea de tamaño, tenencia, habitaciones, servicios, tecnología, vehículos y artefactos. El gráfico principal muestra el tema priorizado, acompañado de un gráfico circular a la derecha; el panel inferior izquierdo presenta otros dos temas seleccionados.
- El mapa por entidad permanece debajo del gráfico circular y se actualiza al cambiar entre módulos.
- Los bloques de teléfono fijo y televisor aparecen separados pese al encabezado combinado defectuoso del XLSX.

## Mapa y fuentes geográficas

- Los límites de las 25 entidades federales se basan en la capa ADM1 de Venezuela de OCHA/INE, distribuida por [geoBoundaries](https://www.geoboundaries.org/) (2020). La capa vecina de Guyana y la zona en reclamación provienen de Natural Earth.
- La Guayana Esequiba aparece con un contorno discontinuo como territorio administrado por Guyana y reclamado por Venezuela, según la capa de áreas reclamadas de Natural Earth. Se incluye como referencia geográfica, no como una entidad censal: no recibe valores ni se suma a los totales del Censo 2024.
- La geometría está simplificada para la visualización web. Las fuentes y sus atribuciones se muestran bajo el mapa; el mapa no requiere mosaicos de terceros ni conexión a un servicio de mapas.
- Leaflet 1.9.4 está guardado en `assets/vendor/leaflet/` para que el mapa cargue desde el propio proyecto. Su licencia se conserva junto a los archivos.

## Limpieza y validaciones del ETL

El proceso `scripts/parse-censo.ps1` aplica y comprueba estos casos:

1. Rellena con ceros los códigos geográficos para mantener las longitudes de 2, 4 y 6 caracteres, incluidos los códigos numéricos de `VIVIENDAS`.
2. Etiqueta la parroquia `050703` sin nombre como `Sin nombre (050703)`; no la excluye.
3. Convierte a cero los nulos de `PERSONAS` en las columnas `AC:BN` para las parroquias `020502`, `020602` y `050703`.
4. Calcula el total vacío de viviendas familiares no ocupadas (`AD`) como la suma de `AE:AJ`, tanto para cada parroquia como para el total nacional.
5. Separa los indicadores de teléfono fijo y televisor en `HOGARES`, usando las claves técnicas y los totales de cada bloque.
6. Corrige el typo de `ELIMINACIÍN DE EXCRETAS` en la etiqueta normalizada y recorta espacios finales de los encabezados.
7. Omite la fila vacía final de `VIVIENDAS`; procesa las 1.131 parroquias de cada hoja.
8. Comprueba los totales nacionales contra las sumas parroquiales en todas las columnas extraídas.
9. Comprueba que los puentes de `VIVIENDAS` (`hogares` y `personas`) coincidan con los totales de `HOGARES` y `PERSONAS` para cada código parroquial.
10. Registra que `opcion_estudio__8` es cero en todas las parroquias.

Los resultados y las correcciones aplicadas quedan resumidos en el objeto `validation` del JSON. Los campos nulos fuera de las correcciones descritas se conservan como `null`; el ETL no los sustituye silenciosamente.

## Limitaciones y decisiones

- El libro fuente ofrece códigos técnicos en varias categorías, pero no contiene un diccionario completo con sus descripciones. El dashboard conserva esas claves y utiliza etiquetas genéricas donde corresponde.
- Las subcategorías de ciertos bloques pueden sumar menos que su `TOTAL`; en otros bloques el universo del total puede diferir del universo de las categorías. Por eso el dashboard no calcula porcentajes generales automáticamente.
- Los gráficos circulares de Viviendas y Hogares muestran porcentajes sobre la suma de las categorías del tema. No deben interpretarse como porcentajes del total del bloque cuando exista una diferencia: el panel informa ambos valores y la diferencia no se etiqueta automáticamente como falta de respuesta.
- Para añadir porcentajes a otros gráficos, define explícitamente el denominador para cada indicador y documenta cómo tratar `NO APLICA` y las respuestas no clasificadas.
- La aplicación es una interfaz estática local; el JSON se carga completo en el navegador. No hay API, base de datos ni proceso de autenticación.
- El servidor incluido sirve solo los recursos permitidos para la aplicación y está pensado para desarrollo y uso local, no para publicación como servidor de producción.

## Solución de problemas

### El dashboard no carga los datos

Confirma que el servidor esté activo y abre la URL HTTP, no el archivo local:

```powershell
node .\scripts\serve.js
```

Comprueba también que exista `data/censo2024_etiquetado.json` y que sea JSON válido. Si el puerto 8080 está ocupado, usa `PORT` como se indica en [Iniciar el dashboard](#iniciar-el-dashboard).

### Cambié el XLSX, pero sigo viendo los valores anteriores

Vuelve a ejecutar el ETL, espera el mensaje de JSON generado y recarga el navegador:

```powershell
.\scripts\parse-censo.ps1
```

### El ETL indica que no encuentra Excel o una hoja

La extracción depende de Microsoft Excel de escritorio en Windows y espera que el libro conserve las hojas `PERSONAS`, `VIVIENDAS` y `HOGARES`, así como el rango de datos que valida el script.

### Un nombre aparece repetido en los filtros

Los nombres repetidos son válidos en la geografía censal. Selecciona por el código que acompaña el nombre; ese código es la clave usada para filtrar los datos.

