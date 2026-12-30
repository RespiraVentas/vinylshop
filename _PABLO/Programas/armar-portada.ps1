# =============================================================================
#  ARMAR LA PORTADA
#  Uso: doble clic en "ARMAR LA PORTADA.bat".
#  Abre una pagina para elegir los bloques de la portada. Solo toca
#  data\portada.json y data\portada-turnos.json: NO publica nada. Sale en el
#  sitio la proxima vez que se corre actualizar.bat.
# =============================================================================
$ErrorActionPreference = "Stop"
$SITIO   = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PORTADA = Join-Path $SITIO "data\portada.json"
$TURNOS  = Join-Path $SITIO "data\portada-turnos.json"
. (Join-Path $PSScriptRoot "subgeneros.ps1")
. (Join-Path $PSScriptRoot "portada.ps1")

Write-Host ""
Write-Host "  ================================================" -ForegroundColor Red
Write-Host "     ARMAR LA PORTADA                            " -ForegroundColor Red
Write-Host "  ================================================" -ForegroundColor Red
try {
    $records = $SUBG_JSON.DeserializeObject([IO.File]::ReadAllText((Join-Path $SITIO "data\records.json"), [Text.Encoding]::UTF8).TrimStart([char]0xFEFF))
    $discos = New-Object System.Collections.Generic.List[object]
    foreach ($r in $records) {
        $id = Get-SubgId $r
        if (-not $id) { continue }
        $imgs = @($r.imagenes)
        $discos.Add(@{ id = $id; artista = [string]$r.artista; album = [string]$(if ($r.album) { $r.album } else { $r.titulo }); anio = [string]$r.anio
                       genero = [string]$r.genero; sub = [string]$r.subgenero; origen = [string]$r.origen; tipos = [string[]]@($r.tipos | Where-Object { $_ })
                       visitas = [int]$r.visitas; fecha = [string]$r.fecha; precio = [double]$r.precio; foto = [string]$(if ($imgs.Count) { $imgs[0] } else { '' }) })
    }
    $bloques = @()
    if (Test-Path -LiteralPath $PORTADA) { $bloques = (Get-PortadaBloques (Read-PortadaJson $PORTADA)).ToArray() }
    $rotacion = $null
    if (Test-Path -LiteralPath $TURNOS) { $rotacion = Read-PortadaJson $TURNOS }
    $hecho = @{ n = 0 }
    $datos = @{ discos = $discos.ToArray(); bloques = $bloques; turnos = $rotacion; lunes = (Get-LunesDe (Get-Date)).ToString('yyyy-MM-dd') }
    [void](Show-PaginaSubgeneros (Join-Path $PSScriptRoot "portada-pagina.html") $datos {
        param($e)
        Save-Portada $PORTADA (Get-PortadaBloques $e)
        [void](Sync-Turnos $records $PORTADA $TURNOS)
        $hecho.n++
        Write-Host "    OK Portada guardada" -ForegroundColor Green
        $false
    } "Para cerrar: apreta N." -TalCual)
    Write-Host ""
    if ($hecho.n) { Write-Host "  Guardado. Sale en el sitio la proxima vez que corras actualizar.bat." -ForegroundColor Green }
    else { Write-Host "  No se cambio nada." -ForegroundColor Yellow }
} catch {
    Write-Host "`n  ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "  No se publico nada. Avisale a Claude." -ForegroundColor Yellow
}
Read-Host "`n  Presiona Enter para cerrar"
