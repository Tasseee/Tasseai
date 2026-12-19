# Tasse AI 0.2.7 – Electron-Installationskorrektur

## Fehlerursache im bisherigen Prüfschritt

Die bisherige Windows-Prüfung verlangte `node_modules/electron/dist/electron.dll`. Die offizielle Windows-x64-Electron-Distribution enthält jedoch `electron.exe` und `electron_wer.dll`, nicht `electron.dll`. Dadurch wurde eine gültige Installation fälschlich als unvollständig bewertet.

## Korrekturen

- Prüft jetzt `electron.exe`, `electron_wer.dll`, `icudtl.dat`, `resources.pak`, `resources/default_app.asar` und `locales/en-US.pak`.
- Führt das offizielle `node_modules/electron/install.js --no` direkt über `process.execPath` aus.
- Umgeht dadurch den zusätzlichen Windows-CMD-Aufruf und die fehleranfällige `.cmd`-Shim-Quoting-Schicht.
- Behält zwei Installationsversuche, 15-Minuten-Zeitlimit, Versionsprüfung und separates Log bei.
- Fehlermeldungen nennen jetzt den tatsächlichen letzten Installationsfehler.

## Quellen

- Electron-Paket-Bin-Zuordnung: https://github.com/electron/electron/blob/main/npm/package.json
- Offizielle Installationsanleitung: https://www.electronjs.org/docs/latest/tutorial/installation
- Offizielles Windows-x64-Distributionsmanifest: https://github.com/electron/electron/blob/main/script/zip_manifests/dist_zip.win.x64.manifest
