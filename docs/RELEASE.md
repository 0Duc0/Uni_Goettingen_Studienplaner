# Release-Handbuch

Dieses Dokument beschreibt den reproduzierbaren Build der Desktop-Installer.
Öffentliche Releases entstehen ausschließlich aus einem unveränderten
Git-Tag. Die Workflows liegen unter `.github/workflows/`.

## 1. Version und Metadaten

Dieselbe semantische Version muss an drei Stellen stehen:

- `package.json` → `version`;
- `src-tauri/Cargo.toml` → `package.version`;
- `src-tauri/tauri.conf.json` → `version`.

Die Prüfung erfolgt ohne Build:

```bash
npm run check:release
```

Vor einem Release außerdem ausführen:

```bash
npm ci
npm run check
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

`package-lock.json` und `src-tauri/Cargo.lock` gehören in den Release-Commit.
Abhängigkeiten dürfen während eines Release-Builds nicht ungeprüft aktualisiert
werden.

## 2. GitHub-Secrets für macOS

Für die Verteilung außerhalb des App Stores wird ein Zertifikat vom Typ
**Developer ID Application** benötigt. Das exportierte `.p12` wird Base64-
codiert hinterlegt.

| Secret | Inhalt |
| --- | --- |
| `APPLE_CERTIFICATE` | Base64-kodierte `.p12`-Datei |
| `APPLE_CERTIFICATE_PASSWORD` | Exportpasswort der `.p12` |
| `KEYCHAIN_PASSWORD` | zufälliges Passwort für den temporären CI-Keychain |
| `APPLE_ID` | Apple-ID für die Notarisierung |
| `APPLE_PASSWORD` | App-spezifisches Apple-Passwort |
| `APPLE_TEAM_ID` | Team-ID des Apple-Developer-Kontos |

Der Workflow importiert das Zertifikat in einen temporären Keychain, ermittelt
die Developer-ID automatisch und baut eine universelle DMG für Apple Silicon
und Intel. Tauri aktiviert die Hardened Runtime, übermittelt das Ergebnis zur
Notarisierung und stapelt das Ticket. Danach werden `codesign`, `stapler` und
`spctl` ausgeführt.

## 3. GitHub-Secrets für Windows

| Secret/Variable | Inhalt |
| --- | --- |
| `WINDOWS_CERTIFICATE` | Base64-kodierte PFX-Datei mit privatem Schlüssel |
| `WINDOWS_CERTIFICATE_PASSWORD` | PFX-Passwort |
| `WINDOWS_TIMESTAMP_URL` | optionale Repository-Variable; Standard ist DigiCert |

Das Zertifikat wird nur im temporären Zertifikatsspeicher des Runners
installiert. Thumbprint, SHA-256-Digest und Timestamp-URL werden über eine
temporäre Tauri-Konfiguration gesetzt. Der fertige NSIS-Installer wird mit
`Get-AuthenticodeSignature` geprüft.

Viele seit Juni 2023 ausgestellte OV-/EV-Zertifikate verwenden Cloud- oder
Hardware-Schlüssel und lassen sich nicht als PFX exportieren. In diesem Fall
muss gemäß Zertifikatsanbieter ein Tauri-`signCommand` für Azure Artifact
Signing, Key Vault oder das jeweilige HSM eingerichtet werden. Ein privater
Schlüssel darf nicht zur Umgehung dieser Vorgabe exportiert werden.

## 4. Build und Veröffentlichung

1. Alle Änderungen auf `main` integrieren und den Quality-Workflow abwarten.
2. Versionen und Release-Notizen prüfen.
3. Einen signierten Tag erstellen und übertragen:

   ```bash
   git tag -s v11.0.0 -m "Studienplaner 11.0.0"
   git push origin v11.0.0
   ```

4. Der Workflow `Desktop release` baut parallel:
   - `Studienplaner … .dmg` als macOS Universal Binary;
   - `Studienplaner … setup.exe` als Windows-x64-NSIS-Installer;
   - je eine `.sha256`-Datei.
5. Der Publish-Job verweigert Dateien mit `UNSIGNED_BUILD.txt` und erstellt
   anschließend einen **Entwurf** des GitHub Releases.
6. Entwurf, generierte Notizen, Dateinamen und Installationen auf frischen
   Testsystemen prüfen; erst danach den Release veröffentlichen.

Ein manueller Workflow-Lauf kann mit `allow_unsigned=true` interne
Testartefakte erzeugen. Diese enthalten eine deutliche Markierungsdatei, werden
nur 14 Tage aufbewahrt und dürfen nicht veröffentlicht werden. Tag-Builds
erlauben diesen Modus grundsätzlich nicht.

## 5. Manuelle Verifikation

macOS:

```bash
codesign --verify --deep --strict --verbose=2 /Applications/Studienplaner.app
spctl --assess --type execute --verbose=2 /Applications/Studienplaner.app
xcrun stapler validate Studienplaner_11.0.0_universal.dmg
shasum -a 256 -c Studienplaner_11.0.0_universal.dmg.sha256
```

Windows PowerShell:

```powershell
Get-AuthenticodeSignature .\Studienplaner_11.0.0_x64-setup.exe | Format-List
Get-FileHash .\Studienplaner_11.0.0_x64-setup.exe -Algorithm SHA256
```

Zusätzlich mindestens prüfen: Neuinstallation, Upgrade von der letzten Version,
Start ohne Netzwerk, Anlegen/Speichern/Wiederherstellen eines Plans sowie
Import und Export über die nativen Dateidialoge.

## 6. Nach dem Release

- GitHub-Entwurf veröffentlichen und Installer-Links testen;
- prüfen, dass ausschließlich DMG, EXE und ihre Prüfsummen angehängt sind;
- bei Zertifikatswarnungen den Release zurückziehen und Ursache klären;
- niemals ein fehlerhaftes Artefakt unter demselben Versions-Tag ersetzen;
- für Korrekturen eine neue Patchversion veröffentlichen.
