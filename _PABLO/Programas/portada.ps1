# =============================================================================
#  PORTADA POR BLOQUES
#
#  data\portada.json          los bloques que arma Pablo (la regla, no los discos)
#  data\portada-turnos.json   en que anda la rotacion de cada bloque
#
#  Lo usan actualizar.ps1 (cada vez que cambia el catalogo) y armar-portada.ps1.
#  Regla de Pablo (30/12/2026): cada lunes, los 8 siguientes por visitas, sin
#  repetir los que ya salieron. Al terminar todos, vuelve a empezar.
#
#  Por bloque se guarda: "cola" (los 8 de la semana "lunes" y despues los que
#  faltan salir, por visitas), "salieron" y "vuelta" (los de esta semana que ya
#  son de la vuelta siguiente, cuando quedaban menos de 8 para terminar). El sitio solo cuenta los lunes que
#  pasaron y avanza de a 8 en cola + salieron. Ventas, discos nuevos y visitas
#  entran al correr Sync-Turnos, que corre junto con cada cambio del catalogo.
#  Necesita subgeneros.ps1 cargado antes ($SUBG_JSON, Get-SubgId, Limpiar-Subg).
# =============================================================================
$PORTADA_MODOS = @('rota', 'visitas', 'nuevos', 'barato', 'caro')
$PORTADA_CANT  = 8

function Get-LunesDe([datetime]$dia) {
    return $dia.Date.AddDays(-((([int]$dia.DayOfWeek) + 6) % 7))
}

function Read-PortadaJson([string]$ruta) {
    return $SUBG_JSON.DeserializeObject([IO.File]::ReadAllText($ruta, [Text.Encoding]::UTF8).TrimStart([char]0xFEFF))
}

# Escribe aparte y despues reemplaza: un corte no deja el archivo a medias.
function Write-PortadaJson([string]$ruta, [string]$texto) {
    [void]$SUBG_JSON.DeserializeObject($texto)
    $tmp = "$ruta.nuevo"
    [IO.File]::WriteAllText($tmp, $texto, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $ruta -Force -ErrorAction Stop
}

# Deja cada bloque con todos sus campos y nada raro.
function Get-PortadaBloques($crudo) {
    $salida = New-Object System.Collections.Generic.List[object]
    $vistos = @{}
    foreach ($b in @($crudo['bloques'])) {
        if (-not $b) { continue }
        $id = [string]$b['id']
        if ($id -cnotmatch '^[a-z0-9]{1,20}$' -or $vistos.ContainsKey($id)) { throw "Hay un bloque con un codigo invalido." }
        $vistos[$id] = $true
        $modo = [string]$b['modo']
        if ($PORTADA_MODOS -cnotcontains $modo) { throw "Hay un bloque con un orden desconocido." }
        $x = @{ id = $id; modo = $modo }
        foreach ($c in 'titulo', 'genero', 'decada', 'origen', 'tipo') { $x[$c] = Limpiar-Subg ([string]$b[$c]) }
        if (-not $x.titulo) { throw "Hay un bloque sin titulo." }
        foreach ($c in 'desde', 'hasta') {
            $x[$c] = [string]$b[$c]
            if ($x[$c] -and $x[$c] -notmatch '^\d{4}-\d\d-\d\d$') { throw "Hay una fecha mal escrita." }
        }
        $x.estilos = [string[]]@(@($b['estilos']) | Where-Object { $_ } | ForEach-Object { [string]$_ })
        $salida.Add($x)
    }
    return , $salida
}

function Save-Portada([string]$ruta, $bloques) {
    $lineas = foreach ($b in $bloques) {
        $o = New-Object 'System.Collections.Generic.Dictionary[string,object]'
        foreach ($c in 'id', 'titulo', 'genero') { $o[$c] = [string]$b[$c] }
        $o['estilos'] = [string[]]$b['estilos']
        foreach ($c in 'decada', 'origen', 'tipo', 'modo', 'desde', 'hasta') { $o[$c] = [string]$b[$c] }
        $SUBG_JSON.Serialize($o)
    }
    Write-PortadaJson $ruta ("{`n`"version`": 1,`n`"bloques`": [`n" + (@($lineas) -join ",`n") + "`n]`n}`n")
}

function Test-DiscoEnBloque($b, $r) {
    if ($b.genero -and "$($r.genero)" -cne $b.genero) { return $false }
    if ($b.origen -and "$($r.origen)" -cne $b.origen) { return $false }
    if ($b.estilos.Count -and $b.estilos -cnotcontains "$($r.subgenero)") { return $false }
    if ($b.tipo -and @($r.tipos) -cnotcontains $b.tipo) { return $false }
    if ($b.decada) {
        if ("$($r.anio)" -notmatch '^\s*(\d+)') { return $false }
        $y = [int]$Matches[1]; $d = [int]$b.decada
        if ($y -lt $d -or $y -ge $d + 10) { return $false }
    }
    return $true
}

# $orden: ids que cumplen el bloque, de mas a menos visitado.
# $viejo: @{cola;salieron} o $null. $semanas: lunes que pasaron desde entonces.
function Get-TurnoNuevo([string[]]$orden, $viejo, [int]$semanas) {
    $cumple = @{}; foreach ($i in $orden) { $cumple[$i] = $true }
    $ya = @{}; $actuales = @(); $vuelta = @()
    if ($viejo) {
        $cola = @($viejo.cola); $rueda = @($cola) + @($viejo.salieron); $n = $rueda.Count
        if ($n) {
            $dados = $semanas * $PORTADA_CANT
            $pos = $dados % $n
            $actuales = @(for ($k = 0; $k -lt [Math]::Min($PORTADA_CANT, $n); $k++) { $rueda[($pos + $k) % $n] })
            if ($dados -lt $cola.Count) {
                $vuelta = @(for ($k = $cola.Count - $pos; $k -lt $actuales.Count; $k++) { $actuales[$k] })
                if ($dados -eq 0) { $vuelta = @($viejo.vuelta) + $vuelta }
            }
            # Termino la vuelta: los que salieron son solo los de la vuelta nueva.
            if ($dados -lt $cola.Count) { $antes = @($viejo.salieron) + @($rueda | Select-Object -First $pos) }
            elseif ($pos -ge $cola.Count) { $antes = @($viejo.vuelta) + @($rueda | Select-Object -Skip $cola.Count -First ($pos - $cola.Count)) }
            else { $antes = @($rueda | Select-Object -First $pos) }
            foreach ($i in $antes) { if ($i) { $ya[$i] = $true } }
        }
    }
    $esActual = @{}
    $actuales = @($actuales | Where-Object { $cumple.ContainsKey($_) })
    foreach ($i in $actuales) { $esActual[$i] = $true }
    $resto    = @($orden | Where-Object { -not $esActual.ContainsKey($_) -and -not $ya.ContainsKey($_) })
    $salieron = @($orden | Where-Object { -not $esActual.ContainsKey($_) -and $ya.ContainsKey($_) })
    return @{ cola = [string[]]@($actuales + $resto); salieron = [string[]]$salieron
              vuelta = [string[]]@($vuelta | Where-Object { $_ -and $esActual.ContainsKey($_) }) }
}

function Sync-Turnos($records, [string]$rutaPortada, [string]$rutaTurnos, [datetime]$hoy = (Get-Date)) {
    $bloques = Get-PortadaBloques (Read-PortadaJson $rutaPortada)
    $lunes = Get-LunesDe $hoy
    $viejos = @{}; $semanas = 0
    if (Test-Path -LiteralPath $rutaTurnos) {
        $t = Read-PortadaJson $rutaTurnos
        $desde = [datetime]::ParseExact([string]$t['lunes'], 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)
        $semanas = [Math]::Max(0, [int][Math]::Round(($lunes - $desde).TotalDays / 7))
        if ($desde -gt $lunes) { $lunes = $desde }
        foreach ($id in $t['bloques'].Keys) {
            $viejos[$id] = @{ cola = [string[]]@($t['bloques'][$id]['cola']); salieron = [string[]]@($t['bloques'][$id]['salieron'])
                                vuelta = [string[]]@($t['bloques'][$id]['vuelta'] | Where-Object { $_ }) }
        }
    }
    $lineas = foreach ($b in $bloques) {
        if ($b.modo -ne 'rota') { continue }
        $lista = foreach ($r in $records) {
            if (Test-DiscoEnBloque $b $r) {
                $id = Get-SubgId $r
                if ($id) { [pscustomobject]@{ id = $id; v = [int]$r.visitas; n = [long]$id } }
            }
        }
        $orden = [string[]]@($lista | Sort-Object @{ Expression = 'v'; Descending = $true }, @{ Expression = 'n' } | ForEach-Object { $_.id })
        $x = Get-TurnoNuevo $orden $viejos[$b.id] $semanas
        $o = New-Object 'System.Collections.Generic.Dictionary[string,object]'
        $o['cola'] = $x.cola; $o['salieron'] = $x.salieron; $o['vuelta'] = $x.vuelta
        '"' + $b.id + '": ' + $SUBG_JSON.Serialize($o)
    }
    Write-PortadaJson $rutaTurnos ("{`n`"version`": 1,`n`"lunes`": `"$($lunes.ToString('yyyy-MM-dd'))`",`n`"bloques`": {`n" + (@($lineas) -join ",`n") + "`n}`n}`n")
    return $bloques.Count
}
