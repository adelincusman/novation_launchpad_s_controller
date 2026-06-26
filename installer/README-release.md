# Launchpad S Control — Instalare

Aplicație de fundal cu iconiță în system tray, pornire automată la login.
Instalare per-utilizator, fără drepturi de administrator. Windows only.

## Instalare / Actualizare

1. Dezarhivează `LaunchpadSControl.zip`.
2. Click dreapta pe `install.ps1` → „Run with PowerShell".
   Sau dintr-un terminal: `pwsh -ExecutionPolicy Bypass -File .\install.ps1`

Instalează în `%LOCALAPPDATA%\LaunchpadSControl` și pornește automat la login
(minimizat în tray). Rularea din nou **actualizează** binarele și **păstrează**
profilurile/maparile/animațiile din `%APPDATA%\launchpad-s-control`.

## Dezinstalare

`pwsh -ExecutionPolicy Bypass -File .\uninstall.ps1`

Păstrează configurările implicit. Pentru ștergere completă:
`pwsh -ExecutionPolicy Bypass -File .\uninstall.ps1 -PurgeConfig`

## Utilizare

Iconiță în tray: click pentru a arăta/ascunde fereastra; meniu contextual cu
„Deschide" și „Ieșire". Închiderea ferestrei o ascunde în tray (app-ul rămâne
pornit). Ieșire reală din meniul tray.
