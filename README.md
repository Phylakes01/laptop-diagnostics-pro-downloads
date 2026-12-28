# Laptop Diagnostics Pro

Portable hardware tests for Windows x64 by Jeremiah Temporado. Check a laptop’s battery report, storage health, display, keyboard, camera and audio. Review readings locally and export a diagnostic report.

[Download for Windows and check the SHA-256](https://laptop-diagnostics-pro.onrender.com/download.html) · [All releases](https://github.com/Phylakes01/laptop-diagnostics-pro-downloads/releases) · [User guide](https://laptop-diagnostics-pro.onrender.com/docs.html)

## Choose a file

- **Portable EXE** — Open the standalone app without installing it. Allow space for the temporary runtime.
- **USB ZIP** — Extract the full folder and launch `Laptop Diagnostics Pro.exe` at its root. Keep the supporting files together.
- **Release records** — Check the version, file size, signature status and hashes in `release-manifest.json`. Read `CHANGELOG.md` for changes in that version.

Each version has its own download URL. Existing filenames remain unchanged. The initial v1.1.1 was ZIP-only. GitHub’s automatic source archives contain the contents of this distribution repository. Third-party source packages cover bundled components.

## Check before opening

In PowerShell, run `Get-FileHash -Algorithm SHA256` followed by the path to the downloaded file. Compare all 64 characters with the matching entry in that version’s `SHA256SUMS.txt`. Stop if they differ.

Unsigned files can trigger Microsoft Defender SmartScreen. A matching hash confirms a file matches the published bytes. It does not verify a publisher or guarantee safety. Keep Windows protections enabled. If Defender names a threat, stop and report the version, hash and detection name to [Jeremiah Temporado](mailto:jeremiahtemporado@gmail.com). Leave out personal data and device serial numbers.

[Security and testing](https://laptop-diagnostics-pro.onrender.com/security.html) · [License and signing policy](https://laptop-diagnostics-pro.onrender.com/license.html)
