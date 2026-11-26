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

### Nikon D5600 troubleshooting

`ConnectDevice failed: 179` with `id=4294967295` / `productId=0`, or
`Nikon SDK sees a camera but no usable USB handle`, means the SDK sees a cached camera name but not a
usable USB handle. The bridge now re-enumerates for a few seconds before failing and prints `id`,
`available`, and `productId` for each device. The D5600 has no separate USB-mode menu, so check:

- camera Wi-Fi and Bluetooth are **off** (SnapBridge can block USB),
- a memory card is inserted and the camera is awake (not auto-powered-off),
- the cable is a **data** cable (UC-E20 or equivalent), not charge-only,
- no other app (NX Tether, Camera Control Pro, Nikon Transfer, Windows Camera) has it open,
- Windows Device Manager lists the D5600 under **Portable devices / WPD** with Microsoft drivers. A
  `winusb.sys` entry is normal inside that Microsoft MTP stack; the bad case is a separate
  *Universal Serial Bus devices / WinUSB Device* entry installed by Zadig,
- the Windows Image Acquisition service (`stisvc`) is running.

Then unplug/replug USB and press **Retry camera**. If the device is missing or has a driver warning,
install Nikon NX Studio or NX Tether once to install the camera drivers, reboot, and reconnect. If it
still appears as mass storage under *Portable Devices*, remove that device entry in Device Manager and
re-enumerate it. If the error
persists, send the whole `Detected:` line: `id=4294967295` is a stale SDK handle, while a real `id`
with `available=false` points to a camera/driver session that is still busy. The bridge now uses the
device list returned by `InitializeSDK` as its primary source, because `EnumDevices` can report the
cached D5600 model with that sentinel handle instead of the live USB handle. If both lists show the
sentinel, check the startup log line: `D5600 profile=yes|no`.

The checked-in SDK profiles are the unified Z-series set and have **no D5600 profile**. Nikon's
2026 unified Remote Module SDK v2 covers Z-series bodies; D5600 uses the older body-specific Remote
SDK. Download the **D5600 Remote SDK** from Nikon's SDK download service, extract it, and set
`HAPPYPIX_NIKON_SDK_DIR` to the extracted folder containing `ControlServiceLayer.dll` and the three
`.config` files. Restart the booth app and confirm the log says `D5600 profile=yes`. NX Studio only
installs camera drivers; it does not replace this SDK package.

Do not substitute Nikon's **Type0016 Module SDK** (`Type0016.md3`, `NkdPTP.dll`, `NkRoyalmile.dll`,
`dnssd.dll`) for the Remote SDK. It also lists D5600 support, but it exports `MAIDEntryPoint` for a
separate MAID client; it has no `ControlServiceLayer.dll`, so pointing
`HAPPYPIX_NIKON_SDK_DIR` at that folder cannot boot this app's bridge.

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
