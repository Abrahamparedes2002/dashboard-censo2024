param(
    [string]$InputPath = (Join-Path $PSScriptRoot "..\ceno2024.xlsx"),
    [string]$OutputPath = (Join-Path $PSScriptRoot "..\data\censo2024.json")
)

$ErrorActionPreference = "Stop"

function ConvertTo-Slug {
    param([string]$Text)

    $normalized = $Text.Trim().ToLowerInvariant().Normalize([Text.NormalizationForm]::FormD)
    $normalized = [regex]::Replace($normalized, "\p{Mn}", "")
    $normalized = [regex]::Replace($normalized, "[^a-z0-9]+", "_").Trim("_")
    return $normalized
}

function ConvertTo-Code {
    param(
        [object]$Value,
        [int]$Width,
        [string]$Description
    )

    if ($null -eq $Value -or [string]::IsNullOrWhiteSpace([string]$Value)) {
        throw "Falta el codigo geografico de $Description."
    }

    $text = ([string]$Value).Trim()
    if ($text -match "^\d+(\.0+)?$") {
        $text = [regex]::Replace($text, "\.0+$", "")
    }
    return $text.PadLeft($Width, "0")
}

function Get-CellText {
    param([object]$Value)
    if ($null -eq $Value) {
        return ""
    }
    return ([string]$Value).Trim()
}

function Get-ColumnName {
    param([int]$Column)
    $name = ""
    while ($Column -gt 0) {
        $remainder = ($Column - 1) % 26
        $name = [char](65 + $remainder) + $name
        $Column = [math]::Floor(($Column - 1) / 26)
    }
    return $name
}

function Get-MetricCatalog {
    param(
        [string]$SheetName,
        [object[,]]$Values,
        [int]$LastColumn
    )

    $catalog = [System.Collections.Generic.List[object]]::new()
    $usedKeys = @{}
    $currentGroup = $SheetName

    for ($column = 7; $column -le $LastColumn; $column++) {
        $header = Get-CellText $Values[2, $column]
        $misspelledExcretaHeader = "ELIMINACI" + [char]0x00CD + "N DE EXCRETAS"
        if ($header -eq $misspelledExcretaHeader) {
            $header = "ELIMINACI" + [char]0x00D3 + "N DE EXCRETAS"
        }
        $subheader = Get-CellText $Values[3, $column]

        if ($header -and $header -ne "TOTAL") {
            $currentGroup = $header
        }
        if ($SheetName -eq "HOGARES" -and $subheader -like "tec_televisor__*") {
            $currentGroup = "TELEVISOR"
        }

        $group = $currentGroup
        $groupKey = ConvertTo-Slug $group
        $role = "category"
        $rawLabel = $subheader

        if ($column -eq 7) {
            $key = "total_$((ConvertTo-Slug $SheetName))"
            $label = "Total nacional"
            $group = "Total"
            $groupKey = "total"
            $role = "total"
        }
        elseif ($SheetName -eq "VIVIENDAS" -and $column -eq 30) {
            $key = "viviendas_familiares_no_ocupadas__total"
            $label = "Total de viviendas familiares no ocupadas"
            $group = "VIVIENDAS FAMILIARES NO OCUPADAS"
            $groupKey = "viviendas_familiares_no_ocupadas"
            $role = "total"
        }
        elseif ($header -eq "TOTAL" -or $subheader -match "^[a-z0-9_]+__total$") {
            $role = "total"
            if ($subheader -match "^[a-z0-9_]+__total$") {
                $key = $subheader
                $groupKey = ConvertTo-Slug $group
            }
            else {
                $key = "total_$groupKey"
            }
            $label = "Total"
            $rawLabel = "TOTAL"
        }
        elseif ($subheader -match "^[a-z0-9_]+$") {
            $key = $subheader
            if ($subheader -match "__([a-z0-9]+)$") {
                $codeLabel = $Matches[1].ToUpperInvariant()
                if ($codeLabel -eq "NA") {
                    $label = "No aplica"
                }
                elseif ($codeLabel -match "^\d+$") {
                    $label = "Categoria $codeLabel"
                }
                else {
                    $label = $codeLabel
                }
            }
            else {
                $label = $subheader
            }
        }
        elseif ($subheader) {
            $key = "${groupKey}__$(ConvertTo-Slug $subheader)"
            $label = $subheader
        }
        else {
            $key = ConvertTo-Slug $header
            $label = $header
            $group = "Indicadores individuales"
            $groupKey = "indicadores_individuales"
        }

        if ($usedKeys.ContainsKey($key)) {
            $usedKeys[$key]++
            $key = "${key}_$($usedKeys[$key])"
        }
        else {
            $usedKeys[$key] = 1
        }

        $catalog.Add([ordered]@{
            key = $key
            label = $label
            group = $group
            groupKey = $groupKey
            role = $role
            sourceColumn = (Get-ColumnName $column)
            sourceHeader = $header
            sourceSubheader = $rawLabel
            columnIndex = $column
        })
    }

    return ,$catalog
}

function Get-NumericValue {
    param([object]$Value)
    if ($null -eq $Value -or [string]::IsNullOrWhiteSpace([string]$Value)) {
        return $null
    }
    if ($Value -is [bool]) {
        return [int]$Value
    }
    if ($Value -is [ValueType]) {
        return $Value
    }

    $number = 0.0
    if ([double]::TryParse(
        [string]$Value,
        [Globalization.NumberStyles]::Any,
        [Globalization.CultureInfo]::InvariantCulture,
        [ref]$number
    )) {
        return $number
    }
    throw "Se encontro un valor no numerico en una columna de indicadores: '$Value'."
}

$InputPath = (Resolve-Path $InputPath).Path
$outputDirectory = Split-Path -Parent $OutputPath
if (-not [IO.Path]::IsPathRooted($OutputPath)) {
    $OutputPath = Join-Path (Get-Location) $OutputPath
}
$outputDirectory = Split-Path -Parent $OutputPath
if (-not (Test-Path $outputDirectory)) {
    New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
}

$sheetDefinitions = @(
    @{ name = "PERSONAS"; lastColumn = 112; key = "personas" },
    @{ name = "VIVIENDAS"; lastColumn = 120; key = "viviendas" },
    @{ name = "HOGARES"; lastColumn = 110; key = "hogares" }
)
$lastRow = 1135
$firstDataRow = 5
$expectedParishes = 1131
$excel = $null
$workbook = $null

try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $workbook = $excel.Workbooks.Open($InputPath, 0, $true)
    $excel.CalculateFull()

    $sheetData = @{}
    foreach ($definition in $sheetDefinitions) {
        $worksheet = $workbook.Worksheets.Item($definition.name)
        $lastColumnName = Get-ColumnName $definition.lastColumn
        $values = $worksheet.Range("A1:$($lastColumnName)$lastRow").Value2
        $catalog = Get-MetricCatalog $definition.name $values $definition.lastColumn
        $records = @{}
        $orderedRecords = [System.Collections.Generic.List[object]]::new()
        $nationalTotals = [ordered]@{}

        foreach ($metric in $catalog) {
            $value = Get-NumericValue $values[4, $metric.columnIndex]
            if ($definition.name -eq "VIVIENDAS" -and $metric.columnIndex -eq 30) {
                $value = 0
                for ($childColumn = 31; $childColumn -le 36; $childColumn++) {
                    $childValue = Get-NumericValue $values[4, $childColumn]
                    if ($null -ne $childValue) {
                        $value += $childValue
                    }
                }
            }
            $nationalTotals[$metric.key] = $value
        }

        for ($row = $firstDataRow; $row -le $lastRow; $row++) {
            $rawParishCode = $values[$row, 5]
            if ($null -eq $rawParishCode -or [string]::IsNullOrWhiteSpace([string]$rawParishCode)) {
                continue
            }

            $parishCode = ConvertTo-Code $rawParishCode 6 "$($definition.name), fila $row"
            $municipalityCode = ConvertTo-Code $values[$row, 3] 4 "$($definition.name), fila $row"
            $entityCode = ConvertTo-Code $values[$row, 1] 2 "$($definition.name), fila $row"
            $metrics = [ordered]@{}

            foreach ($metric in $catalog) {
                $value = Get-NumericValue $values[$row, $metric.columnIndex]
                if (
                    $definition.name -eq "VIVIENDAS" -and
                    $metric.columnIndex -eq 30 -and
                    $null -eq $value
                ) {
                    $value = 0
                    for ($childColumn = 31; $childColumn -le 36; $childColumn++) {
                        $childValue = Get-NumericValue $values[$row, $childColumn]
                        if ($null -ne $childValue) {
                            $value += $childValue
                        }
                    }
                }

                if (
                    $definition.name -eq "PERSONAS" -and
                    $parishCode -in @("020502", "020602", "050703") -and
                    $metric.columnIndex -ge 29 -and
                    $metric.columnIndex -le 66 -and
                    $null -eq $value
                ) {
                    $value = 0
                }
                $metrics[$metric.key] = $value
            }

            $parishName = Get-CellText $values[$row, 6]
            if (-not $parishName) {
                $parishName = "Sin nombre ($parishCode)"
            }

            $record = [ordered]@{
                cod_ent = $entityCode
                entidad = Get-CellText $values[$row, 2]
                cod_mun = $municipalityCode
                municipio = Get-CellText $values[$row, 4]
                cod_par = $parishCode
                parroquia = $parishName
                indicadores = $metrics
            }

            if ($records.ContainsKey($parishCode)) {
                throw "Codigo de parroquia duplicado '$parishCode' en $($definition.name)."
            }
            $records[$parishCode] = $record
            $orderedRecords.Add($record)
        }

        if ($orderedRecords.Count -ne $expectedParishes) {
            throw "$($definition.name): se esperaban $expectedParishes parroquias y se encontraron $($orderedRecords.Count)."
        }

        $sheetData[$definition.key] = @{
            name = $definition.name
            catalog = $catalog
            records = $records
            orderedRecords = $orderedRecords
            nationalTotals = $nationalTotals
        }
    }

    $parishKeys = @($sheetData.personas.records.Keys)
    foreach ($definition in $sheetDefinitions) {
        $dataset = $sheetData[$definition.key]
        foreach ($code in $parishKeys) {
            if (-not $dataset.records.ContainsKey($code)) {
                throw "La parroquia $code no aparece en la hoja $($definition.name)."
            }
        }
    }

    $parishes = [System.Collections.Generic.List[object]]::new()
    $entities = @{}
    $municipalities = @{}
    foreach ($personRecord in $sheetData.personas.orderedRecords) {
        $code = $personRecord.cod_par
        $entities[$personRecord.cod_ent] = [ordered]@{
            codigo = $personRecord.cod_ent
            nombre = $personRecord.entidad
        }
        $municipalities[$personRecord.cod_mun] = [ordered]@{
            codigo = $personRecord.cod_mun
            nombre = $personRecord.municipio
            cod_ent = $personRecord.cod_ent
        }

        $parishes.Add([ordered]@{
            cod_ent = $personRecord.cod_ent
            entidad = $personRecord.entidad
            cod_mun = $personRecord.cod_mun
            municipio = $personRecord.municipio
            cod_par = $code
            parroquia = $personRecord.parroquia
            personas = $personRecord.indicadores
            viviendas = $sheetData.viviendas.records[$code].indicadores
            hogares = $sheetData.hogares.records[$code].indicadores
        })
    }

    $totalChecks = [ordered]@{}
    foreach ($definition in $sheetDefinitions) {
        $dataset = $sheetData[$definition.key]
        $mismatches = [System.Collections.Generic.List[object]]::new()
        foreach ($metric in $dataset.catalog) {
            $national = $dataset.nationalTotals[$metric.key]
            if ($null -eq $national) {
                continue
            }
            $sum = 0.0
            $hasValue = $false
            foreach ($record in $dataset.orderedRecords) {
                $value = $record.indicadores[$metric.key]
                if ($null -ne $value) {
                    $sum += [double]$value
                    $hasValue = $true
                }
            }
            if ($hasValue -and [math]::Abs($sum - [double]$national) -gt 0.01) {
                $mismatches.Add([ordered]@{
                    indicador = $metric.key
                    columna = $metric.sourceColumn
                    sumaParroquias = $sum
                    totalNacional = $national
                })
            }
        }
        $totalChecks[$definition.key] = [ordered]@{
            columnasVerificadas = $dataset.catalog.Count
            discrepancias = $mismatches
        }
    }

    $crossSheetMismatches = [System.Collections.Generic.List[object]]::new()
    foreach ($code in $parishKeys) {
        $housingMetrics = $sheetData.viviendas.records[$code].indicadores
        $householdTotal = $sheetData.hogares.records[$code].indicadores["total_hogares"]
        $personTotal = $sheetData.personas.records[$code].indicadores["total_personas"]
        if ([double]$housingMetrics["hogares"] -ne [double]$householdTotal) {
            $crossSheetMismatches.Add("AK/$code")
        }
        if ([double]$housingMetrics["personas"] -ne [double]$personTotal) {
            $crossSheetMismatches.Add("AL/$code")
        }
    }

    $zeroStudyOption = $true
    foreach ($record in $sheetData.personas.orderedRecords) {
        if ($record.indicadores["opcion_estudio__8"] -ne 0) {
            $zeroStudyOption = $false
            break
        }
    }
    foreach ($metric in $sheetData.personas.catalog) {
        if ($metric.key -eq "opcion_estudio__8") {
            $metric["allZero"] = $zeroStudyOption
        }
    }

    $output = [ordered]@{
        schemaVersion = 1
        source = [IO.Path]::GetFileName($InputPath)
        generatedAt = [DateTime]::UtcNow.ToString("o")
        geography = [ordered]@{
            entities = @($entities.Values | Sort-Object { $_.codigo })
            municipalities = @($municipalities.Values | Sort-Object { $_.codigo })
            parishCount = $parishes.Count
            parishes = $parishes
        }
        indicatorCatalog = [ordered]@{
            personas = $sheetData.personas.catalog
            viviendas = $sheetData.viviendas.catalog
            hogares = $sheetData.hogares.catalog
        }
        percentagePolicy = [ordered]@{
            calculated = $false
            guidance = @(
                "El ETL conserva conteos absolutos; define el denominador antes de calcular porcentajes."
                "En grupos con NO APLICA, el denominador puede ser el TOTAL del universo o la suma de categorias validas."
                "En servicios y equipamiento, las subcategorias pueden sumar menos que TOTAL por falta de respuesta."
            )
        }
        nationalTotals = [ordered]@{
            personas = $sheetData.personas.nationalTotals
            viviendas = $sheetData.viviendas.nationalTotals
            hogares = $sheetData.hogares.nationalTotals
        }
        validation = [ordered]@{
            nationalTotals = $totalChecks
            viviendasHogaresAndPersonasCrossCheck = [ordered]@{
                checkedParishes = $parishKeys.Count
                mismatches = $crossSheetMismatches
            }
            zeroValueIndicator = [ordered]@{
                key = "opcion_estudio__8"
                allParishesZero = $zeroStudyOption
            }
            corrections = @(
                "Se rellenaron con ceros los codigos geograficos de VIVIENDAS."
                "La parroquia 050703 sin nombre se etiqueto como 'Sin nombre (050703)'."
                "Los nulos de PERSONAS en AC:BN se convirtieron a cero para 020502, 020602 y 050703."
                "El total vacio de VIVIENDAS FAMILIARES NO OCUPADAS se calculo como la suma de AE:AJ."
                "Se recortaron los espacios de los encabezados; los codigos tecnicos de categorias se conservaron."
            )
        }
    }

    if ($crossSheetMismatches.Count -gt 0) {
        throw "El cruce viviendas/personas/hogares presento $($crossSheetMismatches.Count) discrepancias."
    }
    foreach ($sheetKey in $totalChecks.Keys) {
        if ($totalChecks[$sheetKey].discrepancias.Count -gt 0) {
            throw "${sheetKey}: hay $($totalChecks[$sheetKey].discrepancias.Count) discrepancias entre parroquias y total nacional."
        }
    }

    $json = ConvertTo-Json -InputObject $output -Depth 100 -Compress
    [IO.File]::WriteAllText(
        $OutputPath,
        $json,
        [Text.UTF8Encoding]::new($false)
    )

    Write-Output "JSON generado: $OutputPath"
    Write-Output "Entidades: $($entities.Count); municipios: $($municipalities.Count); parroquias: $($parishes.Count)"
    Write-Output "Indicadores: PERSONAS=$($sheetData.personas.catalog.Count), VIVIENDAS=$($sheetData.viviendas.catalog.Count), HOGARES=$($sheetData.hogares.catalog.Count)"
}
finally {
    if ($workbook) {
        $workbook.Close($false)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($workbook)
    }
    if ($excel) {
        $excel.Quit()
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
    }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
