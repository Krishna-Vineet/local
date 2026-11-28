# HappyPix Booth (Electron)

Electron kiosk for Windows, macOS and Linux. The React renderer handles the guest flow; privileged
camera, printing, device identity and persistence live in the main process behind the preload IPC
boundary. Camera and printer capabilities are platform-specific; source presence is not physical
hardware certification.

## Current implementation

- Persistent installation/device identity, backend bootstrap and heartbeat, cached session setup,
  capture/composition, print, upload and guest-download flows.
- Host camera through Electron media APIs, with a secondary Canon CCAPI network path.
- Windows Nikon Remote SDK integration through the Electron main-process `NikonAdapter` and
  `resources/nikon/NikonBridge.ps1`; live view, capture/transfer and camera-setting IPC are provided
  by the Nikon service modules. The Nikon SDK path is Windows-only.
- Local HTTP Print Bridge on port `9123` for print status/dispatch and Nikon status/live-view/capture
  access from a tablet on the same LAN. The bridge has no application authentication; keep it on a
  trusted, firewalled LAN and do not port-forward it.
- Windows spooler printing and CUPS-based printing paths where the host OS and printer driver support
  them. Verify the exact printer and camera rig before an event.

### Nikon D5600 — Type0016 SDK setup

The D5600-specific Nikon download is **Type0016 Module SDK**. It does **not** contain
`ControlServiceLayer.dll`. Previous instructions to search for that DLL or require a
`D5600 profile=yes` line were incorrect for this SDK.

The bridge now selects the MAID implementation automatically when `Type0016.md3` exists
in the selected SDK directory. The unified ControlServiceLayer implementation is retained
for other packages; it is not the D5600 integration.

The matching **Type0016 Module SDK Revision 13 x64 binaries are bundled** in
`electron/resources/nikon/type0016/x64` (Nikon redistribution authorized by the project owner).
They stay separate from the older unified SDK DLLs. A SHA-256/size manifest and the original
Nikon ReadMe are included; `npm run verify:nikon-bundle` checks integrity and x64 PE headers.

SDK selection order:
1. Explicit `HAPPYPIX_NIKON_SDK_DIR` (or `NIKON_SDK_DIR`) override, if set.
2. Bundled `resources/nikon/type0016/x64` — works in source and in installed app resources.
3. Legacy Type0016 directly beside the scripts, then the old `C:\NikonD5600SDK` discovery,
   then the unified SDK fallback. These are compatibility paths, not new-install requirements.

No C-drive SDK extraction is needed. Remove old environment overrides if you want the bundled
copy; an explicit missing override deliberately errors rather than silently switching SDKs.
The runtime log records the selected path. After updating, confirm it ends in
`resources\nikon\type0016\x64` before removing your old external SDK folder.

#### Build / distribute on Windows

```cmd
cd electron
npm ci
npm run dist:win
```

Build on Windows x64. The `beforePack` hook verifies the bundled Nikon package and downloads
Microsoft's Visual C++ x64 redistributable from its official Microsoft endpoint, checking its
Authenticode signature. It is cached under `resources/runtime/VC_redist.x64.exe` (not committed).
A cached file must still pass signature verification. **The build machine needs internet on the
first build; downloaded prerequisites are included in the resulting installer and ZIP.**

The NSIS installer runs that prerequisite automatically, handles already-installed/newer versions
and reboot-required outcomes, and reports failures. Windows may ask for administrator approval.
The ZIP distribution does not run an installer: run
`resources\resources\runtime\Install-runtime.cmd` once if the runtime is absent.
For source development, run `npm run setup:windows-runtime`, then
`resources\runtime\Install-runtime.cmd` once before `npm run dev` on a fresh Windows PC.
Windows PowerShell 5.1/.NET Framework and Windows USB support remain OS prerequisites;
printer-specific drivers and non-Nikon SDKs are not added by this change.

#### Pairing and state

All pairing, identity, settings-cache and state-management **code** already lives in Electron.
Each new PC pairs through the normal login flow and creates its own device identity and writable
state in `%APPDATA%\HappyPix Booth`. Updates keep the existing installation state. Credentials,
device tokens, guest photos, upload queues, logs, and your machine's actual saved state are **not**
installer assets and must not be copied into source/resources. Never clone a booth identity to a
friend's PC. Keep the user-data folder; removing the old external SDK does not remove pairing.

#### Hardware acceptance

Set D5600 image quality to JPEG, extend a retractable lens, choose P/S/A/M exposure mode and
connect USB. Confirm the SDK-loaded log says **Type0016 MAIDEntryPoint, 64-bit process**, with
the bundled folder. Test preview, repeated countdown/capture, disconnect/reconnect and saved
JPEGs before an event. No stale photo is substituted; preview stops for capture and resumes
afterwards. RAW and camera-setting controls are not implemented by this bridge.

If the camera reports `LiveViewProhibit=0x80000000`, Nikon's Type0016 header defines
that as **SCENE exposure mode** (bit 31, `ExpModeScene`). Turn the physical camera mode
dial to **P** (or S/A/M), then retry camera/live view. This is not a Windows driver or
SDK installation problem. The bridge now explains that flag in the displayed error.

`MAID result 137` is Nikon's **OutOfFocus** result, not a USB disconnect. The D5600 can
refuse a shot if autofocus cannot lock, even when preview and other captures work. Aim at
a well-lit face/textured target rather than a blank or reflective screen, stay beyond the
lens's minimum focusing distance, and retry. For a fixed-distance booth, focus on a subject
at the guest position first, then switch lens/camera focus to **MF** and keep that distance.
MF is **not** the exposure-mode dial's M setting. The app keeps already captured photos and
retries the missing shot; it does not force release, discard successful shots, or substitute
an old JPEG after a focus error.

**Validation boundary:** this implementation requires physical Windows/D5600 verification.
Linux typechecks and protocol checks cannot certify Nikon USB behavior. On Windows, test C#
compilation and native structure sizes independently of the camera with:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\resources\nikon\Type0016Bridge.ps1 -SelfTest
```

If Windows reports LoadLibrary error 126, keep all x64 dependencies together and install the
Microsoft Visual C++ 2015–2022 **x64** Redistributable (the Nikon sample specifies VS 2017).
A D5600 listed as healthy WPD is normal; `winusb.sys` inside Microsoft's MTP stack is normal.
Do not change that driver merely because it includes WinUSB. Do not use NX Studio as an SDK fix.

Other notes:

- Cloudinary-backed photo delivery is implemented in the backend services; Electron's offline queue
  and local cache remain client-side session mechanisms.

The current implementation snapshot is commit `d0ba133` on 2026-11-06. See
[`HARDWARE_SDK_REPORT.md`](HARDWARE_SDK_REPORT.md) and the hardware pages of the docs site
for platform limits and test record requirements.

## Development and verification

```bash
npm ci
npm run dev                 # Vite renderer + Electron
npm run typecheck
npm run lint
npm test
npm run transpile:electron
npm run build:react
npm run verify              # all checks above in the package's configured sequence
```

The Electron `verify` script runs typecheck, lint, Vitest, Electron transpilation and renderer build.
Nikon camera tests require Windows, PowerShell and an attached compatible camera; a Linux build cannot
validate that hardware path.

## Real backend mode

Create `.env.local` inside this directory and configure the API URL:

```env
VITE_BOOTH_API_URL=https://<your-backend-host>
```

Do not use demo mode as evidence that real API, storage or payment paths are working.

## Packaging

```bash
npm run dist:win
npm run dist:mac
npm run dist:linux
```

`electron-builder.json` copies `resources/` into the packaged app. The Nikon PowerShell SDK is only
started on Windows. Confirm SDK distribution rights, code signing, notarization and release contents
before publishing; verify the actual installer after packaging.

## Security boundary

- `contextIsolation: true`, `nodeIntegration: false`, sandboxed renderer.
- Narrow preload IPC; renderer does not load the Nikon SDK directly.
- Runtime navigation and popup restrictions.
- The local Print Bridge uses permissive CORS and no app-level authentication. Restrict network access
  to the event LAN and never expose port `9123` to the public internet.
- Templates are bundled allow-listed components or validated design data; executable JSX is not
  downloaded from the backend.
