# =============================================================================
#  ACTUALIZAR CATALOGO DE VINILO
#  Uso: doble clic en "actualizar.bat", o ejecutar este script directamente.
#
#  Que hace:
#   1. Busca el Excel mas reciente en la carpeta configurada
#   2. Lo lee en solo lectura, con un Excel propio e invisible (no toca
#      ninguna ventana de Excel que este abierta)
#   3. Muestra cuantos discos entran y salen; si salen demasiados, frena y
#      pide confirmacion antes de publicar
#   4. Convierte los datos a JSON, genera fichas y paginas
#   5. Hace commit y push a GitHub -> el sitio se actualiza solo (~1 min)
# =============================================================================

param(
  [string]$ExcelPath = "",
  # Modo agregar (lo usa agregar.bat): el Excel trae solo una o unas pocas
  # publicaciones que Drapi no bajo en la ultima descarga. Se SUMAN al
  # catalogo publicado; no se saca ningun disco. El archivo tiene que
  # llamarse AGREGAR*.xlsx, asi nunca se confunde con el Excel completo.
  [switch]$Agregar
)

$ErrorActionPreference = "Stop"

# -- Configuracion ------------------------------------------------------------
$EXCEL_FOLDER   = "C:\Users\Pablo\Documents\Claude_Trabajo"
# Este programa vive en vinylshop\_PABLO\Programas; el sitio es vinylshop,
# dos carpetas mas arriba. Los otros programas (generar-*.ps1) estan al lado.
$SITE_FOLDER    = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PROG_FOLDER    = $PSScriptRoot
$JSON_OUT       = Join-Path $SITE_FOLDER "data\records.json"
$SUBG_LIBRETA   = Join-Path $SITE_FOLDER "data\subgeneros.json"

# Las columnas se detectan automáticamente por nombre al abrir el Excel.
# Ver función Build-ColMap más abajo.
$REQUIRED_COLS = @("Id","Título","Descripción","Precio","Estado",
                   "Fecha Creación","Imagen 1","Imagen 10","Visitas",
                   "Nombre del artista","Nombre del artista del album",
                   "Nombre del álbum","Compañía productora",
                   "Año de lanzamiento","Cantidad de canciones",
                   "Origen","Género","Cantidad de piezas")

function Write-Step($msg) { Write-Host "`n  -> $msg" -ForegroundColor Cyan }
function Write-OK($msg)   { Write-Host "    OK $msg" -ForegroundColor Green }
function Write-Err($msg)  { Write-Host "`n  ERROR: $msg" -ForegroundColor Red }

# Construye un mapa nombre-de-columna -> número-de-columna leyendo la fila 1.
# Los headers con prefijo "Atributo + salto de linea" quedan solo con el nombre real.
function Build-ColMap($ws) {
    $map  = @{}
    $last = $ws.UsedRange.Columns.Count
    for ($c = 1; $c -le $last; $c++) {
        $raw = "$($ws.Cells.Item(1, $c).Value2)".Trim()
        $key = ($raw -replace "(?s)^Atributo[\r\n\s]+", "").Trim()
        if ($key -and -not $map.ContainsKey($key)) { $map[$key] = $c }
        if ($raw -and -not $map.ContainsKey($raw))  { $map[$raw] = $c }
    }
    return $map
}

# Cuantos discos salen del catalogo de golpe antes de frenar y pedir
# confirmacion. En una corrida normal salen pocos (lo vendido desde la
# anterior). Muchos juntos suele ser un Excel incompleto o filtrado: sin este
# freno, todos esos discos se marcarian "Vendido" y se publicarian asi.
$UMBRAL_BAJAS = 30

# Compara el catalogo nuevo con el de la corrida anterior, por Id de ML.
# Devuelve los que entran y los que salen (salen = vendidos o pausados en ML).
function Get-CambiosCatalogo($actuales, $previos) {
    $idDe = { param($x) if ("$($x.url)" -match 'MLA-?(\d+)') { $Matches[1] } else { '' } }
    $nuevos = @{}
    foreach ($x in $actuales) { $i = & $idDe $x; if ($i) { $nuevos[$i] = $x } }
    $viejos = @{}
    foreach ($x in $previos)  { $i = & $idDe $x; if ($i) { $viejos[$i] = $x } }
    $entran = New-Object System.Collections.Generic.List[object]
    $salen  = New-Object System.Collections.Generic.List[object]
    foreach ($i in $nuevos.Keys) { if (-not $viejos.ContainsKey($i)) { $entran.Add($nuevos[$i]) } }
    foreach ($i in $viejos.Keys) { if (-not $nuevos.ContainsKey($i)) { $salen.Add($viejos[$i]) } }
    # Se devuelve un objeto (no las listas sueltas) para que PowerShell no
    # desarme una lista de un solo elemento: .Count tiene que dar siempre bien.
    return [pscustomobject]@{ Entran = $entran; Salen = $salen }
}

# Landings de genero hechas a mano que muestran el total del catalogo ("3.800+
# Discos en total", "Mas de 3.800 titulos"). Se mantienen al dia igual que el
# subtitulo de index.html: redondeado para abajo a la centena, asi nunca
# exagera y el archivo solo cambia al cruzar una centena. Se toca UNICAMENTE
# el numero pegado a esas etiquetas; ningun otro numero de la pagina.
$LANDINGS_CON_TOTAL = @('rock-nacional.html', 'brasil.html', 'melodico.html',
                        'cumbia-cuarteto.html', 'tango.html', 'folklore.html')

function Update-TotalEnLanding([string]$html, [string]$totalTxt) {
    $html = [regex]::Replace($html, 'Más de [\d\.]+ títulos', "Más de $totalTxt títulos")
    $patron = '(<div class="stat-value"[^>]*>)[\d\.]+(<span[^>]*>\+</span></div>\s*<div class="stat-label">Discos (?:disponibles|en total)</div>)'
    return [regex]::Replace($html, $patron, { param($m) $m.Groups[1].Value + $totalTxt + $m.Groups[2].Value })
}

function Get-Col($map, $name) {
    $trimmed = $name.Trim()
    if ($map.ContainsKey($trimmed)) { return $map[$trimmed] }
    # búsqueda tolerante a acentos/espacios extra
    foreach ($k in $map.Keys) { if ($k.Trim() -ieq $trimmed) { return $map[$k] } }
    return 0
}

# -- Encabezado ---------------------------------------------------------------
Write-Host ""
Write-Host "  ================================================" -ForegroundColor Yellow
if ($Agregar) {
    Write-Host "     AGREGAR DISCOS AL CATALOGO                  " -ForegroundColor Yellow
} else {
    Write-Host "     ACTUALIZAR CATALOGO DE VINILO               " -ForegroundColor Yellow
}
Write-Host "  ================================================" -ForegroundColor Yellow

# -- Paso 1: localizar el Excel -----------------------------------------------
$FILTRO_EXCEL = if ($Agregar) { "AGREGAR*.xlsx" } else { "RV*.xlsx" }
Write-Step "Buscando el Excel mas reciente ($FILTRO_EXCEL)..."

if ($ExcelPath -and (Test-Path $ExcelPath)) {
    $xlFile = $ExcelPath
} else {
    $xlFile = Get-ChildItem $EXCEL_FOLDER -Filter $FILTRO_EXCEL -Recurse -ErrorAction SilentlyContinue |
              Sort-Object LastWriteTime -Descending |
              Select-Object -ExpandProperty FullName -First 1

    if (-not $xlFile) {
        Write-Err "No se encontro ningun archivo $FILTRO_EXCEL en: $EXCEL_FOLDER"
        Read-Host "`n  Presiona Enter para salir"
        exit 1
    }
}

$xlName = Split-Path $xlFile -Leaf
Write-OK "Excel encontrado: $xlName"
Write-OK "Fecha: $((Get-Item $xlFile).LastWriteTime.ToString('dd/MM/yyyy HH:mm'))"

if ($Agregar) {
    $dias = [int]((Get-Date) - (Get-Item $xlFile).LastWriteTime).TotalDays
    if ($dias -gt 7) { Write-Host "    OJO: este Excel es de hace $dias dias. Si no es el que querias agregar, cancela." -ForegroundColor Yellow }
}

Write-Host ""
$confirmar = Read-Host "  Es este el archivo correcto? (S para continuar, cualquier otra tecla cancela)"
if ($confirmar -notmatch '^[sS]$') {
    Write-Host "`n  Cancelado. No se hizo ningun cambio." -ForegroundColor Yellow
    Read-Host "`n  Presiona Enter para cerrar"
    exit 0
}

# -- Paso 2: leer el Excel ----------------------------------------------------
# Antes aca se cerraban a la fuerza TODOS los Excel abiertos (Stop-Process
# -Force): si habia otra planilla sin guardar, se perdia. Ahora el script usa
# un Excel propio e invisible y abre el archivo en solo lectura, asi que no
# toca ninguna ventana abierta y puede leer el archivo aunque este abierto.
Write-Step "Leyendo datos del Excel (puede tardar 1-2 minutos)..."

$excel = New-Object -ComObject Excel.Application
# Windows crea un Excel nuevo, sin libros. Si por alguna razon se engancho a un
# Excel que ya estaba abierto (tendria libros), no se lo usa: esconderlo o
# cerrarlo podria hacer perder trabajo. Se avisa y se sale sin tocar nada.
if ($excel.Workbooks.Count -gt 0) {
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
    Write-Err "No se pudo abrir un Excel aparte para leer el archivo."
    Write-Host "  Guarda y cerra Excel, y volve a correr la actualizacion. No se hizo ningun cambio." -ForegroundColor Yellow
    Read-Host "`n  Presiona Enter para salir"
    exit 1
}
$excel.Visible       = $false
$excel.DisplayAlerts = $false

try {
    # Open(archivo, UpdateLinks = 0, ReadOnly = $true)
    $wb = $excel.Workbooks.Open($xlFile, 0, $true)
    $ws = $wb.Sheets.Item(1)
    $rows = $ws.UsedRange.Rows.Count

    # --- Detectar columnas por nombre ---
    Write-Step "Detectando columnas en el Excel..."
    $map = Build-ColMap $ws

    $C_ID       = Get-Col $map "Id"
    $C_TITULO   = Get-Col $map "Título"
    $C_DESC     = Get-Col $map "Descripción"
    $C_PRECIO   = Get-Col $map "Precio"
    $C_ESTADO   = Get-Col $map "Estado"
    $C_FECHA    = Get-Col $map "Fecha Creación"
    $C_IMG1     = Get-Col $map "Imagen 1"
    $C_IMG10    = Get-Col $map "Imagen 10"
    $C_VISITAS  = Get-Col $map "Visitas"
    $C_ARTISTA  = Get-Col $map "Nombre del artista"
    $C_ART_ALB  = Get-Col $map "Nombre del artista del album"
    $C_ALBUM    = Get-Col $map "Nombre del álbum"
    $C_COMPANIA = Get-Col $map "Compañía productora"
    $C_ANIO     = Get-Col $map "Año de lanzamiento"
    $C_CANCIONES= Get-Col $map "Cantidad de canciones"
    $C_ORIGEN   = Get-Col $map "Origen"
    $C_GENERO   = Get-Col $map "Género"
    $C_DISCOS   = Get-Col $map "Cantidad de piezas"

    # Validar que ninguna columna crítica falte
    $missing = @()
    $colCheck = @{
        "Id"=$C_ID; "Título"=$C_TITULO; "Precio"=$C_PRECIO; "Estado"=$C_ESTADO
        "Fecha Creación"=$C_FECHA; "Imagen 1"=$C_IMG1; "Imagen 10"=$C_IMG10
        "Visitas"=$C_VISITAS; "Nombre del artista"=$C_ARTISTA
        "Nombre del álbum"=$C_ALBUM; "Año de lanzamiento"=$C_ANIO
        "Origen"=$C_ORIGEN; "Género"=$C_GENERO
    }
    foreach ($entry in $colCheck.GetEnumerator()) {
        if ($entry.Value -eq 0) { $missing += $entry.Key }
    }
    if ($missing.Count -gt 0) {
        Write-Err "No se encontraron estas columnas en el Excel:"
        $missing | ForEach-Object { Write-Host "      - $_" -ForegroundColor Red }
        Write-Host "`n  Revisa que el Excel sea el correcto y que tenga la configuracion de Drapi habitual." -ForegroundColor Yellow
        $wb.Close($false)
        Read-Host "`n  Presiona Enter para salir"
        exit 1
    }

    Write-OK "Columnas detectadas correctamente ($($map.Count) columnas en total)"
    Write-OK "Filas en el Excel: $($rows - 1)"

    $records = [System.Collections.Generic.List[object]]::new()
    $skipped = 0

    for ($r = 2; $r -le $rows; $r++) {
        $estado = $ws.Cells.Item($r, $C_ESTADO).Value2
        if ($estado -ne "Activa") { $skipped++; continue }

        $imgs = @()
        for ($c = $C_IMG1; $c -le $C_IMG10; $c++) {
            $v = $ws.Cells.Item($r, $c).Value2
            # Drapi exporta las imagenes con http:// -> se fuerza https para
            # evitar advertencias de contenido mixto en el sitio
            if ($v) { $imgs += "$v" -replace '^http://', 'https://' }
        }

        $mlId = "$($ws.Cells.Item($r, $C_ID).Value2)"
        $url  = if ($mlId -match "^MLA(\d+)") { "https://articulo.mercadolibre.com.ar/MLA-$($Matches[1])" } else { "" }

        $artista = "$($ws.Cells.Item($r, $C_ARTISTA).Value2)".Trim()
        if (-not $artista) { $artista = "$($ws.Cells.Item($r, $C_ART_ALB).Value2)".Trim() }

        $precio   = $ws.Cells.Item($r, $C_PRECIO).Value2
        $visitas  = $ws.Cells.Item($r, $C_VISITAS).Value2
        $fechaRaw = $ws.Cells.Item($r, $C_FECHA).Value2
        $fechaStr = ""
        if ($fechaRaw) {
            try {
                if ($fechaRaw -is [double] -or $fechaRaw -is [int]) {
                    $fechaStr = [DateTime]::FromOADate($fechaRaw).ToString("yyyy-MM-ddTHH:mm:ss")
                } else {
                    $fechaStr = "$fechaRaw".Trim()
                }
            } catch { $fechaStr = "$fechaRaw".Trim() }
        }

        $rec = [ordered]@{
            titulo    = "$($ws.Cells.Item($r, $C_TITULO).Value2)".Trim()
            artista   = $artista
            album     = "$($ws.Cells.Item($r, $C_ALBUM).Value2)".Trim()
            compania  = "$($ws.Cells.Item($r, $C_COMPANIA).Value2)".Trim()
            anio      = "$($ws.Cells.Item($r, $C_ANIO).Value2)".Trim()
            canciones = "$($ws.Cells.Item($r, $C_CANCIONES).Value2)".Trim()
            origen    = "$($ws.Cells.Item($r, $C_ORIGEN).Value2)".Trim()
            genero    = "$($ws.Cells.Item($r, $C_GENERO).Value2)".Trim()
            discos    = "$($ws.Cells.Item($r, $C_DISCOS).Value2)".Trim()
            precio    = if ($precio)  { [int]$precio  } else { 0 }
            visitas   = if ($visitas) { [int]$visitas } else { 0 }
            fecha     = $fechaStr
            url       = $url
            imagenes  = $imgs
            desc      = "$($ws.Cells.Item($r, $C_DESC).Value2)".Trim()
        }
        $records.Add($rec)
    }

    $wb.Close($false)
} finally {
    # Cierra solo el Excel propio del script (ver arriba): el del usuario,
    # si hay uno abierto, no se toca.
    $excel.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
}

Write-OK "Discos activos: $($records.Count)  (omitidos: $skipped)"

New-Item -ItemType Directory -Force (Split-Path $JSON_OUT) | Out-Null

# Catalogo de la corrida anterior, ANTES de pisarlo. Lo que estaba aca y ya no
# esta en $records son los discos que se vendieron: con eso se marcan sus fichas.
$recordsPrevios = $null
if (Test-Path $JSON_OUT) {
    try {
        $recordsPrevios = Get-Content $JSON_OUT -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
        Write-Host "    (No se pudo leer el catalogo anterior; no se marcaran bajas esta vez)" -ForegroundColor Yellow
    }
}

$idsAgregados = @()
$discosAgregados = @()
if ($Agregar) { $idsAgregados = @($records | ForEach-Object { if ("$($_.url)" -match 'MLA-?(\d+)') { $Matches[1] } }) }

# --- Modo agregar: los discos del Excel chico se SUMAN al catalogo publicado ---
# Si el disco ya estaba (por ejemplo, con otro precio) se reemplaza con el dato
# nuevo; si estaba marcado vendido, Sync-Fichas lo saca de vendidos solo al
# verlo de nuevo en el catalogo. No se saca ningun disco.
if ($Agregar) {
    if (-not $recordsPrevios) {
        Write-Err "No se pudo leer el catalogo publicado (data\records.json): no hay a que agregarle."
        Read-Host "`n  Presiona Enter para salir"
        exit 1
    }
    if ($records.Count -eq 0) {
        Write-Err "El Excel no trae ninguna publicacion ACTIVA. No se agrego nada."
        Write-Host "  Si la publicacion esta pausada en ML, primero activala y volve a bajarla." -ForegroundColor Yellow
        Read-Host "`n  Presiona Enter para salir"
        exit 0
    }
    $idDe = { param($x) if ("$($x.url)" -match 'MLA-?(\d+)') { $Matches[1] } else { '' } }
    $porId = @{}
    foreach ($x in $records) { $i = & $idDe $x; if ($i) { $porId[$i] = $x } }

    # El catalogo publicado se pasa al mismo formato que arma este script
    # ([ordered]@{}), para que todos los discos se comporten igual despues.
    $unidos = [System.Collections.Generic.List[object]]::new()
    $reemplazados = 0
    foreach ($p in $recordsPrevios) {
        $i = & $idDe $p
        if ($i -and $porId.ContainsKey($i)) {
            $unidos.Add($porId[$i]); $porId.Remove($i); $reemplazados++
        } else {
            $o = [ordered]@{}
            foreach ($prop in $p.PSObject.Properties) { $o[$prop.Name] = $prop.Value }
            $unidos.Add($o)
        }
    }
    foreach ($x in $records) { $i = & $idDe $x; if ($i -and $porId.ContainsKey($i)) { $unidos.Add($x) } }

    Write-Host ""
    Write-OK "Este Excel trae $($records.Count) discos: $($records.Count - $reemplazados) nuevos y $reemplazados que ya estaban"
    $discosAgregados = @($records)
    $records = $unidos
}

# --- Freno de seguridad: cuantos discos entran y cuantos salen ---
# Va ANTES de escribir cualquier archivo: si se cancela aca, no cambia nada.
if ($recordsPrevios) {
    $cambios = Get-CambiosCatalogo $records $recordsPrevios
    if (-not $Agregar) { Write-OK "Entran $($cambios.Entran.Count) discos nuevos  |  Salen $($cambios.Salen.Count) (vendidos o pausados)" }

    if ($cambios.Salen.Count -gt $UMBRAL_BAJAS) {
        Write-Host ""
        Write-Host "  ================================================" -ForegroundColor Red
        Write-Host "     ATENCION: SALEN $($cambios.Salen.Count) DISCOS DE GOLPE" -ForegroundColor Red
        Write-Host "  ================================================" -ForegroundColor Red
        Write-Host "  Lo normal es que salgan pocos. Tantos juntos suele ser un Excel" -ForegroundColor Yellow
        Write-Host "  incompleto o filtrado. Si seguis, TODOS estos se van a mostrar" -ForegroundColor Yellow
        Write-Host "  como VENDIDOS en el sitio." -ForegroundColor Yellow
        Write-Host ""
        Write-Host "  Algunos de los que salen:" -ForegroundColor White
        $cambios.Salen | Select-Object -First 15 | ForEach-Object {
            Write-Host "     - $($_.artista) - $($_.album)" -ForegroundColor Gray
        }
        if ($cambios.Salen.Count -gt 15) {
            Write-Host "     ... y $($cambios.Salen.Count - 15) mas" -ForegroundColor Gray
        }
        Write-Host ""
        $ok = Read-Host "  Escribi SI para publicar igual (cualquier otra cosa cancela sin cambiar nada)"
        if ($ok -notmatch '^\s*s[ií]\s*$') {
            Write-Host "`n  Cancelado. No se hizo ningun cambio en el sitio." -ForegroundColor Yellow
            Read-Host "`n  Presiona Enter para cerrar"
            exit 0
        }
    }
}

# --- Subgeneros (la libreta de Respira, data\subgeneros.json) ---
# El Excel de ML nunca los trae. Los discos que ya estan conservan el suyo; por
# los nuevos se abre una pagina y elige Pablo: el programa solo sugiere. Va ANTES de escribir el catalogo.
# Si algo falla no frena la publicacion: quedan los de la corrida anterior.
Write-Step "Revisando subgeneros..."
try {
    . (Join-Path $PROG_FOLDER "subgeneros.ps1")
    Sync-Subgeneros $records $recordsPrevios $SUBG_LIBRETA (Join-Path $PROG_FOLDER "subgeneros-pagina.html") $idsAgregados
} catch {
    Write-Host "`n  AVISO: no se pudieron revisar los subgeneros." -ForegroundColor Yellow
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host "  El catalogo se publica igual, con los subgeneros de antes. Avisale a Claude." -ForegroundColor Yellow
    $subgPrevio = @{}
    foreach ($p in $recordsPrevios) { if ("$($p.url)" -match 'MLA-?(\d+)') { $subgPrevio[$Matches[1]] = @("$($p.genero)", "$($p.subgenero)") } }
    foreach ($x in $records) {
        $v = if ("$($x.url)" -match 'MLA-?(\d+)') { $subgPrevio[$Matches[1]] } else { $null }
        $x.subgenero = if ($v -and $v[0] -eq $x.genero) { $v[1] } else { '' }
    }
}

# --- Mantiene al dia el "Mas de N discos" que Google muestra como subtitulo ---
# Se redondea para abajo a la centena, asi el numero nunca miente (si hay 3929
# dice "mas de 3.900") y solo cambia el archivo cuando se cruza una centena.
$indexPath = Join-Path $SITE_FOLDER "index.html"
if (Test-Path $indexPath) {
    $redondeado = [math]::Floor($records.Count / 100) * 100
    $textoNuevo = "Más de " + ('{0:N0}' -f $redondeado -replace ',', '.') + " discos"
    $indexHtml  = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)
    $patron     = 'Más de [\d\.]+ discos'
    $coincidencias = ([regex]::Matches($indexHtml, $patron)).Count
    if ($coincidencias -gt 0) {
        $indexNuevo = [regex]::Replace($indexHtml, $patron, $textoNuevo)
        if ($indexNuevo -ne $indexHtml) {
            [System.IO.File]::WriteAllText($indexPath, $indexNuevo, [System.Text.Encoding]::UTF8)
            Write-OK "Subtitulo de Google actualizado: `"$textoNuevo`""
        }
    } else {
        Write-Host "    (No se encontro el texto del subtitulo en index.html; se deja como esta)" -ForegroundColor Yellow
    }
}

# --- El mismo total en las landings de genero ---
# Se respeta la codificacion de cada archivo (con o sin BOM) para no generar
# cambios fantasma ni romper acentos.
$totalLanding = '{0:N0}' -f ([math]::Floor($records.Count / 100) * 100) -replace ',', '.'
foreach ($lp in $LANDINGS_CON_TOTAL) {
    $rutaLp = Join-Path $SITE_FOLDER $lp
    if (-not (Test-Path $rutaLp)) { continue }
    $bytes  = [System.IO.File]::ReadAllBytes($rutaLp)
    $conBom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
    $htmlLp = [System.IO.File]::ReadAllText($rutaLp, [System.Text.Encoding]::UTF8)
    $nuevoLp = Update-TotalEnLanding $htmlLp $totalLanding
    if ($nuevoLp -ne $htmlLp) {
        [System.IO.File]::WriteAllText($rutaLp, $nuevoLp, (New-Object System.Text.UTF8Encoding($conBom)))
        Write-OK "Total actualizado en $lp`: $totalLanding"
    }
}

# Guarda en cada disco el nombre de archivo de su ficha, para que el catalogo
# pueda enlazarla directamente (asi el clic derecho / abrir en pestana nueva
# funciona, y Google encuentra las fichas siguiendo enlaces del sitio).
. (Join-Path $PROG_FOLDER "generar-fichas.ps1")
. (Join-Path $PROG_FOLDER "generar-hubs.ps1")
[void](Set-MapaCanonico $records)
$mapaArt   = Get-ArtistasConPagina -Records $records -SiteFolder $SITE_FOLDER
$conteoArt = Get-ConteoPorArtista $records
foreach ($rec in $records) {
    $rec.ficha = Get-FichaNombre $rec
    # A donde lleva el nombre del artista: su pagina, el catalogo filtrado, o
    # nada si tiene un solo disco.
    $rec.artistaUrl  = Get-ArtistaUrl $rec $mapaArt $conteoArt
    $rec.artistaSlug = Get-ArtistaSlug $rec
    # Colecciones por tipo de edicion (compilados, maxis...), para el filtro
    # del catalogo. Se calculan una sola vez aca, no en el navegador.
    $rec.tipos = @(Get-TiposDe $rec)
}

$json = $records | ConvertTo-Json -Depth 3
[System.IO.File]::WriteAllText($JSON_OUT, $json, [System.Text.Encoding]::UTF8)

$jsonSizeKB = [math]::Round((Get-Item $JSON_OUT).Length / 1KB, 0)
Write-OK "JSON guardado: data/records.json ($jsonSizeKB KB)"

# Portada por bloques: saca los vendidos de la rotacion y suma los nuevos. Si
# falla no frena nada: el sitio saltea solo los discos que ya no estan.
$PORTADA_JSON = Join-Path $SITE_FOLDER "data\portada.json"
$TURNOS_JSON  = Join-Path $SITE_FOLDER "data\portada-turnos.json"
if (Test-Path $PORTADA_JSON) {
    try {
        . (Join-Path $PROG_FOLDER "portada.ps1")
        Write-OK "Portada: $(Sync-Turnos $records $PORTADA_JSON $TURNOS_JSON) bloques"
    } catch {
        Write-Host "`n  AVISO: no se pudo actualizar la portada por bloques." -ForegroundColor Yellow
        Write-Host "  $($_.Exception.Message)" -ForegroundColor Yellow
        Write-Host "  El catalogo se publica igual. Avisale a Claude." -ForegroundColor Yellow
    }
}

# Las paginas de compartir (/d/*.html) ya NO se generan aca: las escribe
# generar-fichas.ps1 junto con las fichas. El generador viejo las borraba
# cuando el disco se vendia, y eso dejaba en error 404 los links que ya se
# habian mandado por WhatsApp. Ahora nunca se borran: rebotan a la ficha,
# que muestra "Vendido".

# Fichas indexables por disco (/disco/*.html) + sitemaps.
# Va dentro de try/catch a proposito: si esto fallara, el catalogo se publica
# igual. Nunca debe impedir que se actualice el sitio.
Write-Step "Generando fichas de disco y sitemaps (puede tardar ~1 minuto)..."
try {
    . (Join-Path $PROG_FOLDER "generar-fichas.ps1")
    $fichas = Sync-Fichas -Records $records -SiteFolder $SITE_FOLDER -PreviousRecords $recordsPrevios
    Write-OK "Fichas: $($fichas.Activas) a la venta, $($fichas.Vendidas) vendidas ($($fichas.NuevasBajas) nuevas)"

    # Paginas de artista y de decada
    . (Join-Path $PROG_FOLDER "generar-hubs.ps1")
    $hubs = Sync-Hubs -Records $records -SiteFolder $SITE_FOLDER
    Write-OK "Paginas de artista: $($hubs.Artistas) ($($hubs.ArtistasNuevas) nuevas)  |  de decada: $($hubs.Decadas)"
    if ($hubs.Colecciones) { Write-OK "Colecciones: $($hubs.Colecciones)" }
    Build-SitemapHubs -SiteFolder $SITE_FOLDER -Urls (@($hubs.UrlsArtista) + @($hubs.UrlsDecada) + @($hubs.UrlsColeccion))
    Write-OK "Sitemaps actualizados"
} catch {
    Write-Host "`n  AVISO: no se pudieron generar las fichas de disco." -ForegroundColor Yellow
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host "  El catalogo se publica igual. Avisale a Claude para que lo revise." -ForegroundColor Yellow
}

# -- Paso 3: commit y push ----------------------------------------------------
Write-Step "Subiendo cambios a GitHub..."

Push-Location $SITE_FOLDER
try {
    $gitCheck = git rev-parse --is-inside-work-tree 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Err "Esta carpeta no es un repositorio git."
        Read-Host "`n  Presiona Enter para salir"
        exit 1
    }

    $fecha   = Get-Date -Format "dd/MM/yyyy HH:mm"
    $mensaje = if ($Agregar) { "Agregado de discos $fecha ($($records.Count) discos)" }
               else          { "Actualizacion catalogo $fecha ($($records.Count) discos)" }

    # Las paginas de coleccion salen de $COLECCIONES_TITULO (generar-hubs.ps1),
    # no de una lista fija: antes, una coleccion nueva ("Promo") se generaba
    # pero no se subia, y su chip en la portada llevaba a una pagina inexistente.
    $colecciones = @($COLECCIONES_TITULO | ForEach-Object { "$($_.slug).html" } |
                     Where-Object { Test-Path (Join-Path $SITE_FOLDER $_) })
    $aSubir = @('data/records.json', 'data/vendidos.json', 'd', 'disco', 'artista', 'decada',
                'index.html', 'sitemap.xml', 'sitemap-paginas.xml', 'sitemap-discos.xml',
                'sitemap-hubs.xml') + $colecciones + $LANDINGS_CON_TOTAL
    if (Test-Path $SUBG_LIBRETA) { $aSubir += 'data/subgeneros.json' }
    if (Test-Path $PORTADA_JSON) { $aSubir += 'data/portada.json' }
    if (Test-Path $TURNOS_JSON) { $aSubir += 'data/portada-turnos.json' }
    git add -- $aSubir | Out-Null
    git commit -m $mensaje | Out-Null

    if ($LASTEXITCODE -eq 0) {
        Write-OK "Commit creado: $mensaje"
    } else {
        Write-Host "    (Sin cambios desde la ultima actualizacion)" -ForegroundColor Yellow
    }

    git push origin main
    if ($LASTEXITCODE -ne 0) {
        git push --set-upstream origin main
    }

    if ($LASTEXITCODE -eq 0) {
        Write-OK "Push exitoso a GitHub"
    } else {
        Write-Err "No se pudo subir a GitHub. Revisa la conexion a internet y volve a correrlo."
        Pop-Location; Read-Host "`n  Presiona Enter para salir"; exit 1
    }
} finally {
    Pop-Location
}

# -- Listo --------------------------------------------------------------------
Write-Host ""
Write-Host "  ================================================" -ForegroundColor Green
Write-Host "     CATALOGO ACTUALIZADO CON EXITO              " -ForegroundColor Green
Write-Host "  ================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  El sitio estara disponible en ~1 minuto." -ForegroundColor White
Write-Host "  Verificar en: https://respiraventas.com.ar" -ForegroundColor Gray
Write-Host ""

# Resumen: queda a la vista al final, con el subgenero que quedo en cada uno.
$entraron = @(if ($cambios) { $cambios.Entran.ToArray() })
$idsNuevos = @{}
foreach ($x in $entraron) { $idsNuevos["$($x.url)"] = $true }
$resumen = @(if ($Agregar) { $discosAgregados } else { $entraron })
Write-Host "  ------------------------------------------------" -ForegroundColor Cyan
if ($Agregar) {
    $resumen = @($resumen | Sort-Object { -not $idsNuevos.ContainsKey("$($_.url)") }, { "$($_.artista)" })
    Write-Host "  RESUMEN - Agregaste $($entraron.Count) discos nuevos  |  Actualizaste $($resumen.Count - $entraron.Count) que ya estaban" -ForegroundColor Cyan
} else {
    Write-Host "  RESUMEN - Entraron: $($entraron.Count)  |  Salieron: $(if ($cambios) { $cambios.Salen.Count } else { 0 })" -ForegroundColor Cyan
}
foreach ($x in ($resumen | Select-Object -First 200)) {
    $estado = if (-not $Agregar) { '' } elseif ($idsNuevos.ContainsKey("$($x.url)")) { ' (nuevo)' } else { ' (ya estaba)' }
    Write-Host "     + $($x.artista) - $($x.album)$estado" -ForegroundColor Green -NoNewline
    if ($x.subgenero) { Write-Host "  ->  $($x.subgenero)" -ForegroundColor White }
    else { Write-Host "  ->  sin subgenero" -ForegroundColor Yellow }
}
if ($resumen.Count -gt 200) { Write-Host "     ... y $($resumen.Count - 200) mas" -ForegroundColor Gray }
Write-Host "  Total en el catalogo: $($records.Count) discos" -ForegroundColor White
Write-Host "  ------------------------------------------------" -ForegroundColor Cyan
Write-Host ""

# Aviso final: los discos que salieron en esta corrida. No frena nada, es para
# mirar. Drapi a veces baja una publicacion de menos sin avisar, y para el
# programa eso es igual que una venta: el unico que sabe que se vendio es Poli.
if ($cambios -and $cambios.Salen.Count -gt 0) {
    Write-Host "  ------------------------------------------------" -ForegroundColor Yellow
    Write-Host "  Se marcaron como VENDIDOS (ya no estan en el Excel):" -ForegroundColor Yellow
    $cambios.Salen | Select-Object -First 40 | ForEach-Object {
        Write-Host "     - $($_.artista) - $($_.album)" -ForegroundColor White
    }
    if ($cambios.Salen.Count -gt 40) { Write-Host "     ... y $($cambios.Salen.Count - 40) mas" -ForegroundColor White }
    Write-Host ""
    Write-Host "  Si alguno NO lo vendiste ni lo pausaste: bajalo con Drapi," -ForegroundColor Yellow
    Write-Host "  guardalo como AGREGAR... .xlsx y hace doble clic en agregar.bat" -ForegroundColor Yellow
    Write-Host "  ------------------------------------------------" -ForegroundColor Yellow
    Write-Host ""
}

Read-Host "  Presiona Enter para cerrar"