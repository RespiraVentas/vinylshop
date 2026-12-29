# =============================================================================
#  CORREGIR UN SUBGENERO
#  Uso: doble clic en "CORREGIR UN SUBGENERO.bat".
#  Abre una pagina con buscador para cambiarle el subgenero a un disco que ya
#  esta. Solo toca la libreta (data\subgeneros.json): NO publica nada. Sale en
#  el sitio la proxima vez que se corre actualizar.bat.
# =============================================================================
$ErrorActionPreference = "Stop"
$SITIO   = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$LIBRETA = Join-Path $SITIO "data\subgeneros.json"
. (Join-Path $PSScriptRoot "subgeneros.ps1")

Write-Host ""
Write-Host "  ================================================" -ForegroundColor Red
Write-Host "     CORREGIR UN SUBGENERO                       " -ForegroundColor Red
Write-Host "  ================================================" -ForegroundColor Red
try {
    $lib = Read-Libreta $LIBRETA
    $records = $SUBG_JSON.DeserializeObject([IO.File]::ReadAllText((Join-Path $SITIO "data\records.json"), [Text.Encoding]::UTF8).TrimStart([char]0xFEFF))
    $porId = @{}
    $discos = New-Object System.Collections.Generic.List[object]
    foreach ($r in $records) {
        $id = Get-SubgId $r
        if (-not $id) { continue }
        $x = $lib[$id]
        $sub = if ($x -and (Get-SubgClave $x.genero) -eq (Get-SubgClave $r.genero)) { $x.subgenero } else { '' }
        $imgs = @($r.imagenes)
        $d = @{ id = $id; artista = [string]$r.artista; album = [string]$(if ($r.album) { $r.album } else { $r.titulo }); anio = [string]$r.anio
                genero = [string]$r.genero; foto = [string]$(if ($imgs.Count) { $imgs[0] } else { '' }); sub = [string]$sub }
        $porId[$id] = $d; $discos.Add($d)
    }
    $xClave = Get-SubgListas $lib
    $listas = @{}
    foreach ($d in $discos) { if (-not $listas.ContainsKey($d.genero)) { $listas[$d.genero] = [string[]]@($xClave[(Get-SubgClave $d.genero)] | Where-Object { $_ }) } }
    $total = @{}
    [void](Show-PaginaSubgeneros (Join-Path $PSScriptRoot "subgeneros-pagina.html") @{ modo = 'corregir'; discos = $discos.ToArray(); listas = $listas } {
        param($e)
        $actual = Read-Libreta $LIBRETA
        $cambios = @{}
        foreach ($id in $e.Keys) {
            $d = $porId[$id]
            if ($d) { $cambios[$id] = New-SubgEntrada $actual[$id] $d.artista $d.genero $e[$id] 'mano' }
        }
        Save-Libreta $LIBRETA $cambios
        foreach ($id in $cambios.Keys) {
            Write-Host "    OK $($porId[$id].artista) - $($porId[$id].album): $($cambios[$id].subgenero)" -ForegroundColor Green
            $total[$id] = 1
        }
        $false
    } "Para cerrar: apreta N.")
    Write-Host ""
    if ($total.Count) { Write-Host "  Corregidos: $($total.Count). Salen en el sitio la proxima vez que corras actualizar.bat." -ForegroundColor Green }
    else { Write-Host "  No se cambio nada." -ForegroundColor Yellow }
} catch {
    Write-Host "`n  ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "  No se publico nada. Avisale a Claude." -ForegroundColor Yellow
}
Read-Host "`n  Presiona Enter para cerrar"
