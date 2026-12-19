# Electron-Installationsdiagnose – Tasse AI 0.2.7

## Wahrscheinlicher konkreter Fehler

Die bisherige Funktion `binaryLooksInstalled()` prüfte unter Windows auf `electron.dll`. Das ist für die offizielle Electron-Windows-x64-Distribution 45.8.2 falsch. Das exakte, versionsgebundene offizielle Manifest listet `electron.exe` und `electron_wer.dll`, aber keine `electron.dll`.

Quelle für exakt Electron v45.8.2:
https://raw.githubusercontent.com/electron/electron/v45.8.2/script/zip_manifests/dist_zip.win.x64.manifest

## Neue Prüfung

Die Prüfung erwartet jetzt:

- `dist/electron.exe` (zusätzlich separat mit `--version` gestartet)
- `dist/electron_wer.dll`
- `dist/icudtl.dat`
- `dist/resources.pak`
- `dist/resources/default_app.asar`
- `dist/locales/en-US.pak`

Das entspricht der offiziellen Distribution. `electron.dll` wird nicht mehr erwartet.

## Neuer Installationsaufruf

Das offizielle npm-Paket `electron` ordnet den Befehl `install-electron` der Datei `install.js` zu. Tasse AI ruft jetzt diese Datei direkt mit dem aktiven Node-Prozess auf:

`node node_modules/electron/install.js --no`

Damit entfällt die Windows-CMD-`.cmd`-Shim-Aufrufschicht.

Quellen:
- https://github.com/electron/electron/blob/v45.8.2/npm/package.json
- https://www.electronjs.org/docs/latest/tutorial/installation

## Was noch auf dem PC zu testen ist

Der Node-seitige Fix ist syntaktisch und durch Regressionstests geprüft. Die echte Windows-Installation, der Download von GitHub Releases und der Electron-Fensterstart müssen auf dem PC des Nutzers bestätigt werden.
