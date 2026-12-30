# Adaptive native booth UI — validation checklist

This change is a responsiveness pass, not device-certified visual perfection.
No Android emulator or physical device was available in the coding workspace.

## Window matrix (React Native layout units, not screenshot pixels)

- Phone: 360×800, 390×844, 412×915 and each rotated.
- Portrait tablet: 600×960, 800×1280.
- Landscape tablet baseline: 1024×768, 1280×800.
- Kiosk: 1920×1080 and 1080×1920.

## Every guest-flow screen

1. Cold launch in both orientations; rotate without losing session/input/selection.
2. Check safe areas, gesture navigation, three-button navigation and cutouts.
3. Check standard and enlarged system text; long event/template/org names.
4. Reach all actions by scrolling; keyboard must not trap login/payment inputs.
5. Verify template aspect ratio, slot geometry, selected state, price and filters.
6. Capture: portrait phone prioritizes viewfinder over decorative shot reel.
7. Selection/customization: ensure photo gestures and nested lists still receive touches.
8. Check loading, offline, error, empty templates, payment pending and QR success.
9. Compare tablet-landscape screenshots against the existing release.

## Implementation boundaries

- Main shell uses stable scroll containers (no orientation-based component swap),
  scrollable on phones/portrait and bounded on large landscape windows.
- Existing tablet layout remains the baseline; shared sizing now has floor/caps,
  so physical screenshot comparison is still required before release.
- A few legacy static StyleSheets still compute scale values at module import.
  Screen-specific live overrides update on rotation, but a full conversion of all
  static scale calls remains future work; do not claim complete rotation parity.
- No APK/AAB produced by this change.
