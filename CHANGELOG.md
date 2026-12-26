# Changelog

## 0.3.0 - 2026-12-25

- Size the popup to keep manual levels and health warnings visible when
  the Unpin button appears
- Extract state decoding, health summaries, curve merging, and atomic writers
  into `contents/ui/logic.js` with Node.js unit tests in CI
- Share `.curves.lock` via descriptor-based `O_NOFOLLOW` + `fchmod` + `flock`
  for curve updates, preserving custom CLI curves on untouched power states
  (including against 0.2.1 daemons)
- Display degraded daemon health (`ERR` / `AUTO`, popup warning banner, tooltip,
  and active panel status on write, sensor, or watchdog failures)
- Respect daemon-published `max` level, keep the popup open on write errors,
  clear pins only after curve writes succeed, and replace page dots with
  Control / Graph tabs

## 0.2.1 - 2026-12-08

- Describe hardware support as any ThinkPad or ThinkBook the service supports,
  tested on a ThinkBook 15 G2 ITL
- Document the fixed state directory and that widget curve changes replace
  custom curves selected with the CLI
- Say the service runs the fan at maximum at the emergency temperature,
  not near a safety limit
- Use exclusive `mktemp` temporary files and `mv -fT` for all control file
  writes, with cleanup on failure
- Do not write control files at panel start so service configuration defaults
  remain in effect until an explicit user change
- Apply minimum-level changes on Apply/OK instead of immediately on spinbox
  edits, and follow the daemon's applied minimum level in the popup
- Make clicking a curve preset always write the curve file even when the
  saved widget setting already matches
- Scale state staleness with the daemon's `poll` field, handle JSON `null`
  safely, and keep the Unpin control visible during emergency override when a
  pin is still present

## 0.2.0 - 2026-11-16

- Add an Unpin button to the popup while a level is pinned
- Write control files atomically with a temporary file and rename
- Only create missing control files at panel start instead of overwriting CLI
  or service choices
- Show minimum-level write errors in the Fan settings page
- Show `MAX` when the emergency temperature override is active
- Mark the state stale after 15 seconds and show `STALE` and `N/A` instead
  of old values
- Validate state field types and cap the status file read

## 0.1.0 - 2026-11-14

- Dual ring level gauge with full circle and arc shapes
- Optional level number, level segments, and temperature arc
- Selectable gauge colors and curve-based level coloring
- Popup with swipeable Control and Graph pages
- Graph line styles, raw and smoothed visibility, guides, peak line, legend,
  fill, and color pickers
- Three settings pages: Fan, Appearance, Graph
- Minimum fan level 0 to 7 across the widget and service
- Minimum-level changes written directly from settings
- Level text, status, temperature, icon, and gauge toggles
- Decoupled from the standalone `thinkbook-fan` service
- Removed the unused RPM and EC read-back display
