# =============================================================================
#  SUBGENEROS (la "libreta" de Respira)
#
#  ML no guarda subgeneros: el Excel baja siempre sin ellos. Por eso viven en
#  data\subgeneros.json, un archivo de Respira que ningun Excel pisa. Por cada
#  disco (Id de ML) guarda artista, genero y subgenero.
#
#  Lo usan actualizar.ps1 (discos nuevos) y corregir-subgenero.ps1.
#  Regla: el genero lo manda ML; el subgenero cuelga de ese genero.
#  El programa NUNCA elige: sugiere al costado y decide Pablo. Que un artista este
#  en un subgenero no dice nada del disco nuevo (pedido suyo, 27/12/2026).
#  Los discos vendidos NO se borran de la libreta: si vuelven, ya lo tienen.
# =============================================================================

Add-Type -AssemblyName System.Web.Extensions
$SUBG_JSON = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$SUBG_JSON.MaxJsonLength = [int]::MaxValue

# Generos que Pablo unifico o renombro: nombre viejo (en clave) -> actual. Un
# Excel viejo todavia puede traerlos. Sirve solo para saber que lista mostrar.
$GENEROS_VIEJOS = @{
    'rock' = 'Rock - Pop'; 'electronica' = 'Disco y Electrónica'; 'folclore' = 'Folklore'
    'banda de sonido' = 'Cine y tv'; 'banda de sonido de tv' = 'Cine y tv'
    'humor' = 'Humor - Recitados - Deportes'; 'humor y recitados' = 'Humor - Recitados - Deportes'
    'recitado' = 'Humor - Recitados - Deportes'; 'deportes' = 'Humor - Recitados - Deportes'
}

function Get-SubgId($rec) {
    if ("$($rec.url)" -match 'MLA-?(\d+)') { return $Matches[1] }
    return ''
}

# Clave para comparar nombres sin mirar tildes, mayusculas ni puntuacion.
function Get-SubgClave([string]$s) {
    if (-not $s) { return '' }
    $n = [regex]::Replace($s.Normalize([Text.NormalizationForm]::FormD), '\p{Mn}', '').ToLowerInvariant()
    return [regex]::Replace($n, '[^a-z0-9]+', ' ').Trim()
}

# Los compilados no dicen nada del subgenero: nunca se completan por artista.
function Test-SubgVarios([string]$claveArtista) {
    return (-not $claveArtista) -or ($claveArtista -match '^(varios|various|artistas varios)\b')
}

# Devuelve @{ id = @{artista;genero;subgenero;origen;antes} }. Si el archivo
# falta o esta roto tira error: el que llama decide, y nunca se lo pisa.
function Read-Libreta([string]$ruta) {
    $crudo = $SUBG_JSON.DeserializeObject([IO.File]::ReadAllText($ruta, [Text.Encoding]::UTF8))
    if (-not $crudo -or -not $crudo.ContainsKey('discos')) { throw "La libreta de subgeneros no tiene el formato esperado." }
    $lib = @{}
    foreach ($id in $crudo['discos'].Keys) {
        $x = $crudo['discos'][$id]
        $antes = @{}
        if ($x.ContainsKey('antes')) { foreach ($g in $x['antes'].Keys) { $antes[$g] = [string]$x['antes'][$g] } }
        $lib[$id] = @{ artista = [string]$x['artista']; genero = [string]$x['genero']
                       subgenero = [string]$x['subgenero']; origen = [string]$x['origen']; antes = $antes }
    }
    return $lib
}

# Guarda SOLO los discos que cambiaron, sobre lo que haya en el archivo en ese
# momento. Escribe aparte y despues reemplaza: un corte no la deja a medias.
function Save-Libreta([string]$ruta, $cambios) {
    if ($cambios.Count -eq 0) { return }
    $lib = Read-Libreta $ruta
    foreach ($id in $cambios.Keys) { $lib[$id] = $cambios[$id] }
    $lineas = New-Object System.Collections.Generic.List[string]
    foreach ($id in ($lib.Keys | Sort-Object { [long]$_ })) {
        $x = $lib[$id]
        $o = New-Object 'System.Collections.Generic.Dictionary[string,object]'
        $o['artista'] = [string]$x.artista; $o['genero'] = [string]$x.genero; $o['subgenero'] = [string]$x.subgenero; $o['origen'] = [string]$x.origen
        if ($x.antes.Count) {
            $a = New-Object 'System.Collections.Generic.Dictionary[string,object]'
            foreach ($g in ($x.antes.Keys | Sort-Object)) { $a[$g] = [string]$x.antes[$g] }
            $o['antes'] = $a.psobject.BaseObject
        }
        $lineas.Add('"' + $id + '": ' + $SUBG_JSON.Serialize($o))
    }
    $texto = "{`n`"version`": 1,`n`"discos`": {`n" + ($lineas -join ",`n") + "`n}`n}`n"
    $tmp = "$ruta.nuevo"
    [IO.File]::WriteAllText($tmp, $texto, (New-Object Text.UTF8Encoding($false)))
    [void](Read-Libreta $tmp)
    for ($i = 1; $i -le 10; $i++) {
        try { Move-Item -LiteralPath $tmp -Destination $ruta -Force -ErrorAction Stop; return }
        catch { if ($i -eq 10) { throw }; Start-Sleep -Milliseconds (150 * $i) }
    }
}

# Subgeneros que ya se usan en cada genero, del mas usado al menos usado.
function Get-SubgListas($lib) {
    $cuenta = @{}
    foreach ($x in $lib.Values) {
        if (-not $x.subgenero) { continue }
        $g = Get-SubgClave $x.genero
        if (-not $cuenta.ContainsKey($g)) { $cuenta[$g] = @{} }
        $cuenta[$g][$x.subgenero] = 1 + [int]$cuenta[$g][$x.subgenero]
    }
    $listas = @{}
    foreach ($g in $cuenta.Keys) {
        $c = $cuenta[$g]
        $listas[$g] = [string[]]@($c.Keys | Sort-Object @{ Expression = { $c[$_] }; Descending = $true }, @{ Expression = { $_ } })
    }
    return $listas
}

# Recomendado para cuando el artista no alcanza (artista nuevo, compilado o con
# varios subgeneros): compara las palabras del artista y del titulo, y la
# decada, con los discos del mismo genero. Es una estimacion: medido sobre los
# 4.201 discos acierta 55% con artistas nuevos y 76% con compilados.
$SUBG_NEUTRAS = @{}
foreach ($w in 'de la el los las y en con the of and su sus vol lp vinilo disco para por del un una'.Split(' ')) { $SUBG_NEUTRAS[$w] = $true }
function Get-SubgRasgos($r) {
    $f = @{}
    $t = "$($r.album)"; if (-not $t) { $t = "$($r.titulo)" }
    foreach ($w in ([regex]::Split((Get-SubgClave "$($r.artista) $t"), '[^a-z0-9]+'))) {
        if ($w.Length -gt 1 -and -not $SUBG_NEUTRAS.ContainsKey($w)) { $f["w:$w"] = $true }
    }
    if ("$($r.anio)" -match '(\d{3})\d') { $f["d:$($Matches[1])"] = $true }
    return $f
}
function Set-SubgEstimados($pendientes, $records, $ok) {
    $faltan = @($pendientes | Where-Object { -not $_.actual -and -not $_.sugerido })
    if (-not $faltan.Count) { return }
    $gs = @{}
    foreach ($p in $faltan) { $gs[(Get-SubgClave $p.genero)] = @{ n = 0; subs = @{}; pal = @{} } }
    foreach ($r in $records) {
        $m = $gs[(Get-SubgClave $r.genero)]
        if (-not $m) { continue }
        $s = $ok[(Get-SubgId $r)]
        if (-not $s) { continue }
        $m.n++; $m.subs[$s] = 1 + [int]$m.subs[$s]
        foreach ($w in (Get-SubgRasgos $r).Keys) {
            if (-not $m.pal.ContainsKey($w)) { $m.pal[$w] = @{ total = 0; s = @{} } }
            $c = $m.pal[$w]; $c.total++; $c.s[$s] = 1 + [int]$c.s[$s]
        }
    }
    foreach ($p in $faltan) {
        $m = $gs[(Get-SubgClave $p.genero)]
        $mejor = ''; $max = [double]::NegativeInfinity
        $rasgos = @((Get-SubgRasgos $p).Keys | Where-Object { $m.pal.ContainsKey($_) })
        foreach ($s in ($m.subs.Keys | Sort-Object)) {
            $z = [Math]::Log($m.subs[$s])
            foreach ($w in $rasgos) {
                $c = $m.pal[$w]; $base = $c.total / $m.n
                $z += [Math]::Log(([int]$c.s[$s] + 5 * $base) / ($m.subs[$s] + 5) / $base)
            }
            if ($z -gt $max) { $max = $z; $mejor = $s }
        }
        $p.estimado = [string]$mejor
    }
}

function New-SubgEntrada($vieja, [string]$artista, [string]$genero, [string]$sub, [string]$origen) {
    $antes = @{}
    if ($vieja) {
        foreach ($g in $vieja.antes.Keys) { $antes[$g] = $vieja.antes[$g] }
        if ($vieja.subgenero -and (Get-SubgClave $vieja.genero) -ne (Get-SubgClave $genero)) { $antes[$vieja.genero] = $vieja.subgenero }
    }
    return @{ artista = $artista; genero = $genero; subgenero = $sub; origen = $origen; antes = $antes }
}

# Compara el catalogo con la libreta. No escribe nada.
#  Ok        id -> subgenero, los que ya lo tienen
#  Pendientes  lo que hay que mostrar: nuevos, sin elegir y cambiados de genero
#  Cambios   entradas para guardar sin preguntar (genero renombrado entero, etc.)
#  $mostrar (agregar.bat): ids que se muestran siempre, aunque ya lo tengan.
function Resolve-Subgeneros($records, $lib, $idsPrevios, $mostrar = @{}) {
    $cambios = @{}
    $renombrados = New-Object System.Collections.Generic.List[string]

    # Un genero renombrado ENTERO (paso con "Rock" -> "Rock - Pop") no son
    # cientos de cambios: se pasa todo junto y se avisa una sola vez.
    $hoy = @{}; $destinos = @{}
    foreach ($r in $records) {
        $g = Get-SubgClave $r.genero; $hoy[$g] = $true
        $x = $lib[(Get-SubgId $r)]
        if ($x) {
            $v = Get-SubgClave $x.genero
            if ($v -ne $g) {
                if (-not $destinos.ContainsKey($v)) { $destinos[$v] = @{} }
                $destinos[$v][$g] = @{ n = 1 + [int]$destinos[$v][$g].n; nombre = "$($r.genero)"; viejo = $x.genero }
            }
        }
    }
    $conocidos = @{}
    foreach ($x in $lib.Values) { $conocidos[(Get-SubgClave $x.genero)] = $true }
    foreach ($v in @($destinos.Keys)) {
        if ($hoy.ContainsKey($v) -or $destinos[$v].Count -ne 1) { continue }
        $g = @($destinos[$v].Keys)[0]; $d = $destinos[$v][$g]
        if ($conocidos.ContainsKey($g) -or $d.n -lt 5) { continue }
        foreach ($id in @($lib.Keys)) {
            $x = $lib[$id]
            if ((Get-SubgClave $x.genero) -eq $v) { $x.genero = $d.nombre; $cambios[$id] = $x }
        }
        $renombrados.Add("$($d.viejo) -> $($d.nombre)")
    }

    $listas = Get-SubgListas $lib
    $porArtista = @{}
    foreach ($x in $lib.Values) {
        $a = Get-SubgClave $x.artista
        if ((Test-SubgVarios $a) -or -not $x.subgenero) { continue }
        $k = $a + '|' + (Get-SubgClave $x.genero)
        if (-not $porArtista.ContainsKey($k)) { $porArtista[$k] = @{} }
        $porArtista[$k][$x.subgenero] = $true
    }

    $ok = @{}
    $pend = New-Object System.Collections.Generic.List[object]
    foreach ($r in $records) {
        $id = Get-SubgId $r
        if (-not $id) { continue }
        $x = $lib[$id]; $g = Get-SubgClave $r.genero; $a = Get-SubgClave $r.artista
        if ($x -and $x.subgenero -and (Get-SubgClave $x.genero) -eq $g) {
            $ok[$id] = $x.subgenero
            if ($x.artista -cne "$($r.artista)" -or $x.genero -cne "$($r.genero)") {
                $x.artista = "$($r.artista)"; $x.genero = "$($r.genero)"; $cambios[$id] = $x
            }
            if (-not $mostrar.ContainsKey($id)) { continue }
        }
        # Genero con nombre viejo: se busca con el actual, para poder sugerir.
        $viejo = Get-GeneroActual $r.genero $listas
        if ($viejo) { $g = Get-SubgClave $viejo }
        $varios = Test-SubgVarios $a
        $delArtista = @()
        if (-not $varios) { $y = $porArtista["$a|$g"]; if ($y) { $delArtista = @($y.Keys | Sort-Object) } }
        $sug = ''; $motivo = ''; $tipo = 'nuevo'; $detalle = ''
        if ($ok.ContainsKey($id)) { $tipo = 'tiene' }
        elseif ($x -and $x.subgenero) {
            $tipo = 'cambio'; $detalle = "$($x.genero) › $($x.subgenero)"
            if ((Get-SubgClave $x.genero) -eq $g) { $sug = $x.subgenero; $motivo = 'mismo' }
            foreach ($ga in $x.antes.Keys) { if (-not $sug -and (Get-SubgClave $ga) -eq $g) { $sug = $x.antes[$ga]; $motivo = 'antes' } }
            if (-not $sug -and @($listas[$g]) -ccontains $x.subgenero) { $sug = $x.subgenero; $motivo = 'mismo' }
        } elseif ($idsPrevios -and $idsPrevios.ContainsKey($id)) { $tipo = 'pendiente' }
        if ($tipo -ne 'tiene' -and -not $sug -and $delArtista.Count -eq 1) { $sug = $delArtista[0]; $motivo = 'artista' }
        $foto = ''
        $imgs = @($r.imagenes)
        if ($imgs.Count) { $foto = "$($imgs[0])" }
        $pend.Add(@{ id = $id; artista = "$($r.artista)"; album = $(if ($r.album) { "$($r.album)" } else { "$($r.titulo)" })
                     anio = "$($r.anio)"; genero = "$($r.genero)"; foto = $foto; clave = $a; varios = [bool]$varios
                     actual = [string]$ok[$id]; tipo = $tipo; detalle = $detalle; sugerido = [string]$sug; estimado = ''; motivo = $motivo
                     dudas = [string]$(if ($delArtista.Count -gt 1) { $delArtista -join ' / ' } else { '' }) })
    }
    return [pscustomobject]@{ Ok = $ok; Pendientes = $pend; Cambios = $cambios; Renombrados = $renombrados; Listas = $listas }
}

# El nombre actual de un genero viejo, solo si el viejo ya no se usa y el
# actual si. Si no corresponde, devuelve ''.
function Get-GeneroActual([string]$genero, $listas) {
    $g = Get-SubgClave $genero
    $nuevo = $GENEROS_VIEJOS[$g]
    if ($nuevo -and -not $listas.ContainsKey($g) -and $listas.ContainsKey((Get-SubgClave $nuevo))) { return $nuevo }
    return ''
}

function Limpiar-Subg([string]$s) {
    $t = [regex]::Replace($s, '[\x00-\x1f\s]+', ' ').Trim()
    if ($t.Length -gt 60) { $t = $t.Substring(0, 60).Trim() }
    return $t
}

# Abre la pagina en el navegador y espera. La pagina existe solo en esta
# compu (localhost) y solo mientras el programa espera.
#  $alGuardar recibe lo elegido (id -> subgenero) y devuelve $true si termino.
#  Con -TalCual recibe lo que mando la pagina, tal cual (lo usa armar-portada.ps1).
# Devuelve $true si se guardo, $false si se siguio sin elegir.
function Show-PaginaSubgeneros([string]$plantilla, $datos, [scriptblock]$alGuardar, [string]$textoN, [switch]$TalCual) {
    $html = [IO.File]::ReadAllText($plantilla, [Text.Encoding]::UTF8).Replace('/*DATOS*/null', $SUBG_JSON.Serialize($datos))
    $token = [guid]::NewGuid().ToString('N')
    $srv = $null
    foreach ($puerto in (Get-Random -InputObject (8700..8990) -Count 15)) {
        $srv = New-Object Net.HttpListener
        $srv.Prefixes.Add("http://localhost:$puerto/$token/")
        try { $srv.Start(); break } catch { $srv.Close(); $srv = $null }
    }
    if (-not $srv) { throw "No se pudo abrir la pagina de subgeneros." }
    $url = "http://localhost:$puerto/$token/"
    $teclas = -not [Console]::IsInputRedirected
    try {
        if ($env:RESPIRA_PRUEBA_URL) { [IO.File]::WriteAllText($env:RESPIRA_PRUEBA_URL, $url) } else { Start-Process $url }
        Write-Host ""
        Write-Host "  Se abrio una pagina en tu navegador. Esta ventana espera." -ForegroundColor Yellow
        if ($teclas) {
            Write-Host "     Si la cerraste sin querer: apreta A y se abre de nuevo." -ForegroundColor Gray
            Write-Host "     $textoN" -ForegroundColor Gray
            while ([Console]::KeyAvailable) { [void][Console]::ReadKey($true) }
        }
        $espera = $srv.GetContextAsync()
        while ($true) {
            if (-not $espera.Wait(250)) {
                if ($teclas -and [Console]::KeyAvailable) {
                    $t = [Console]::ReadKey($true).Key
                    if ($t -eq 'A') { Start-Process $url }
                    if ($t -eq 'N') { return $false }
                }
                continue
            }
            $ctx = $espera.Result
            $fin = $false; $salir = $false; $codigo = 200; $tipo = 'application/json'; $cuerpo = '{"ok":true}'
            try {
                $accion = $ctx.Request.Url.AbsolutePath.Substring($token.Length + 2)
                if ($ctx.Request.HttpMethod -eq 'GET' -and $accion -eq '') {
                    $tipo = 'text/html'; $cuerpo = $html
                } elseif ($ctx.Request.HttpMethod -eq 'POST' -and $accion -eq 'guardar') {
                    $lector = New-Object IO.StreamReader($ctx.Request.InputStream, [Text.Encoding]::UTF8)
                    $crudo = $SUBG_JSON.DeserializeObject($lector.ReadToEnd())
                    $elegidos = @{}
                    foreach ($id in $(if (-not $TalCual) { $crudo.Keys })) {
                        $v = Limpiar-Subg ([string]$crudo[$id])
                        if ($id -match '^\d+$' -and $v) { $elegidos[$id] = $v }
                    }
                    if ($TalCual) { $elegidos = $crudo }
                    $fin = [bool](& $alGuardar $elegidos)
                } elseif ($ctx.Request.HttpMethod -eq 'POST' -and $accion -eq 'terminar') { $salir = $true }
                else { $codigo = 404 }
            } catch {
                $codigo = 500; $cuerpo = '{"ok":false}'
                Write-Host "    No se pudo guardar: $($_.Exception.Message)" -ForegroundColor Red
            }
            try {
                $b = [Text.Encoding]::UTF8.GetBytes($cuerpo)
                $ctx.Response.StatusCode = $codigo
                $ctx.Response.ContentType = "$tipo; charset=utf-8"
                $ctx.Response.Headers['Cache-Control'] = 'no-store'
                $ctx.Response.ContentLength64 = $b.Length
                $ctx.Response.OutputStream.Write($b, 0, $b.Length)
                $ctx.Response.Close()
            } catch { }
            if ($fin -or $salir) { Start-Sleep -Milliseconds 300; return $fin }
            $espera = $srv.GetContextAsync()
        }
    } finally { $srv.Stop(); $srv.Close() }
}

# Todo el paso para actualizar.ps1: resuelve, pregunta si hace falta, guarda la
# libreta y le pone "subgenero" a cada disco.
#  $idsExcel (agregar.bat): los discos de ese Excel, para mostrar solo esos.
#  El genero no se toca nunca: lo maneja Pablo en su Excel.
function Sync-Subgeneros($records, $previos, [string]$rutaLibreta, [string]$plantilla, $idsExcel = @()) {
    $lib = Read-Libreta $rutaLibreta
    $idsPrevios = @{}
    foreach ($p in $previos) { $i = Get-SubgId $p; if ($i) { $idsPrevios[$i] = $true } }
    $mostrar = @{}
    foreach ($i in $idsExcel) { if ($i) { $mostrar["$i"] = $true } }
    $res = Resolve-Subgeneros $records $lib $idsPrevios $mostrar
    foreach ($t in $res.Renombrados) { Write-OK "Genero renombrado: $t (los subgeneros se conservan)" }
    $cambios = $res.Cambios
    $elegidosFin = @{}
    # agregar.bat muestra solo los discos de su Excel; el resto de los pendientes
    # aparece en la proxima actualizacion.
    if ($mostrar.Count) { foreach ($p in $res.Pendientes.ToArray()) { if (-not $mostrar.ContainsKey($p.id)) { [void]$res.Pendientes.Remove($p) } } }
    if ($res.Pendientes.Count) {
        Set-SubgEstimados $res.Pendientes $records $res.Ok
        $porId = @{}
        foreach ($p in $res.Pendientes) { $porId[$p.id] = $p }
        $listas = @{}
        foreach ($p in $res.Pendientes) { $act = Get-GeneroActual $p.genero $res.Listas; $listas[$p.genero] = [string[]]@($res.Listas[(Get-SubgClave $(if ($act) { $act } else { $p.genero }))] | Where-Object { $_ }) }
        Write-Host "    Discos para mirar el subgenero: $($res.Pendientes.Count)" -ForegroundColor White
        $datos = @{ modo = 'nuevos'; agregar = [bool]$mostrar.Count; discos = $res.Pendientes.ToArray(); listas = $listas }
        $recibido = @{ v = $null }
        $guardado = Show-PaginaSubgeneros $plantilla $datos { param($e) $recibido.v = $e; $true } "Para seguir sin elegir: apreta N (te los muestra la proxima)."
        # Si siguio sin elegir no se completa nada: quedan para la proxima.
        if ($guardado) { $elegidosFin = $recibido.v }
        foreach ($id in @($elegidosFin.Keys)) {
            $p = $porId[$id]
            if (-not $p -or $p.actual -ceq $elegidosFin[$id]) { $elegidosFin.Remove($id); continue }
            $cambios[$id] = New-SubgEntrada $lib[$id] $p.artista $p.genero $elegidosFin[$id] 'mano'
        }
    }
    Save-Libreta $rutaLibreta $cambios
    $sin = 0
    foreach ($r in $records) {
        $id = Get-SubgId $r
        $s = if ($elegidosFin.ContainsKey($id)) { $elegidosFin[$id] } elseif ($res.Ok.ContainsKey($id)) { $res.Ok[$id] } else { '' }
        if (-not $s) { $sin++ }
        $r.subgenero = [string]$s
    }
    Write-OK "Subgeneros: $($res.Ok.Count) ya lo tenian  |  $($elegidosFin.Count) guardados ahora  |  $sin sin subgenero"
}
