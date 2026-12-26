# ThinkBook Fan Widget

[![qml](https://github.com/prbhtkumr/thinkbook-fan-widget/actions/workflows/qml.yml/badge.svg)](https://github.com/prbhtkumr/thinkbook-fan-widget/actions/workflows/qml.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Plasma 6 panel widget for the standalone `thinkbook-fan` service on Lenovo
ThinkPad and ThinkBook laptops that use the `thinkpad_acpi` fan interface.
Tested on a ThinkBook 15 G2 ITL.

![Settings](docs/settings.png)

The widget shows the current fan level as a dual ring gauge and shows whether the service is on AC, on battery, or pinned. The inner segmented ring is the fan level, the outer arc is temperature, and a dot marks a pinned level. Click it to open the level menu. Scroll over it to move one level. Middle click or Unpin releases a pinned level and returns to the AC/battery curve.

## Requirements

- Plasma 6
- The [thinkbook-fan](https://github.com/prbhtkumr/thinkbook-fan) service,
  installed and running

Hardware support is decided by the service. See its
[compatibility notes](https://github.com/prbhtkumr/thinkbook-fan/blob/main/docs/COMPATIBILITY.md).

## Install

### Service

This widget is a client for the [standalone thinkbook-fan service](https://github.com/prbhtkumr/thinkbook-fan).
Install and configure that project first, then enable its service. The two
exchange state through `/run/thinkbook-fan`, so the widget does not bundle a
daemon.

Stop and disable any older fan service before starting the new one.

### Widget

```bash
kpackagetool6 --type Plasma/Applet --install .
```

Open the panel context menu, choose Add Widgets, and search for ThinkBook Fan.
For an existing installation, use `kpackagetool6 --type Plasma/Applet --upgrade .`.
Log out and back in if the panel still shows the previous version.

## Use

- Left click: open the popup. Swipe or scroll horizontally between the Control and Graph pages.
- Scroll up or down over the widget: change the fan level one step.
- Middle click: release the pinned level and resume the active curve.
- Pick 0 to 7: pin that level. An Unpin button appears under the curve buttons.
- Pick a curve: follow that curve and remove any pin.

When a level is pinned, the curve buttons lose their highlight and an Unpin button appears below them. The pinned level is the only active control until you unpin or pick a curve.

The popup status card shows level, mode, and temperature. The tooltip adds the commanded level, applied minimum, and watchdog when the service provides them. If the service has not written the status file for at least 15 seconds (or three times the daemon's poll interval), the widget shows `STALE` and `N/A` instead of old values.

The compact title can show the icon, level gauge, level text, status, and temperature. The gauge is on by default and the level text is off, so the title starts with just the graphic level indicator. Enable Level text in Appearance to show `L3` as well. The gauge shows the level inside the center and fills the inner ring with the same curve color. It fills the available compact height with no widget padding, so a thicker panel gives a larger gauge and a thinner panel scales it down. The center number and the filled level lines are neutral on Balanced, amber on Aggressive, and green on Power save. The outer ring runs from blue at 30 C to red at 100 C. The gauge shape can be a full circle, which starts at the bottom and runs clockwise, or an arc with an open bottom. The level lines, number, and temperature line can each be turned off. When one is off, the remaining parts get thicker, and the number gets larger and bold when the level line is off. The tooltip shows the selected temperature in the selected unit.

## Curves

Three presets are available:

- Balanced: balanced response
- Power Save: quieter, with higher temperature thresholds
- Aggressive: earlier ramp and higher levels

In Settings, choose which preset applies to each power state:

- On AC power
- Default, meaning on battery
- On power save, meaning the platform profile is low-power or the battery is at or below 20 percent

The active curve is shown in the popup and tooltip. The popup curve buttons change the curve for the current power state and remove any manual pin. The compact display shows the status as `AC`, `BAT`, `PWR`, or `MAX` when status is enabled. `MAX` means the emergency temperature override is active, and it takes priority over a pin.

## Graph

![Graph](docs/graph.png)

The Graph page shows the configured history window. The default is 60 seconds. The dim line is the raw reading and the highlighted line is the smoothed value used by the curve. Either line can be hidden, and each can be solid, dashed, or dotted. The guide lines, peak line, legend, and an area fill under the smoothed line can also be turned off or on. The history resets when you change the input.

## Settings

![Appearance](docs/appearance.png)

Right click the widget and choose Configure. The settings are grouped into pages:

- Fan: minimum fan level, 0 to 7, temperature input, and the curve preset for AC power, Default, and Power save. The minimum level clamps manual pins and every curve. Level 0 stops the fan; the service still runs it at maximum at the emergency temperature.
- Appearance: temperature unit, gauge visibility, shape, parts, and colors, Show and Bold options for the title text, and the icon visibility and source.
- Graph: history duration, Show and line style for the raw and smoothed lines, overlays, and color pickers for the lines, fill, peak, and guides.

The temperature input selects what the curve and graph use:

- Maximum core: highest individual core.
- Average core: average of all core sensors.
- Package: package sensor.
- Maximum of all sensors: highest of cores, package, and TCPU. This is the default.

The temperature unit defaults to the system locale. A changed unit is saved.

The widget writes the minimum level to `/run/thinkbook-fan/min-level`, the curve selection to `/run/thinkbook-fan/curves`, and the input selection to `/run/thinkbook-fan/input` when you apply a change. Each write uses an exclusive temporary file and atomic rename. At panel start, the widget does not write control files, so values set from the CLI or by the service configuration remain in effect until you change them. The service reads changes within one poll interval. If a write fails, the widget shows the error in the popup.

## How it works

The service writes `/run/thinkbook-fan/state` every 2 seconds. The widget reads that file with the Plasma executable data engine. Changing the level writes `/run/thinkbook-fan/pin`. The service reads the pin file and writes the level to `/proc/acpi/ibm/fan`.

The curve file contains one line per power state:

```text
ac=auto
default=auto
power-save=power-save
```

Balanced is stored as `auto` in this file.

By default the service takes the median of the last three temperature samples and steps one level per poll within the configured limits. Pins, raised minimums and emergency overrides apply on the next poll. The graph uses the raw and smoothed values reported by the service.

The widget keeps samples for the configured graph duration. The default is 60 seconds.

The service creates `/run/thinkbook-fan` as group writable. Set `paths.state_group` in the service configuration if your desktop user is not in the `users` group. The widget always uses `/run/thinkbook-fan`, so keep the service's default `paths.state_dir`.

The widget's curve settings support the three presets. Changing a curve for one power state merges with the daemon's current curve assignments, preserving custom curves set for other power states with the CLI.

## Notes

- Fan RPM and actual EC level read-back are not exposed on this machine. The service and widget are write-only for fan control.
- Stopping the service writes `level auto` back to the EC.
- If the pin file cannot be written, the widget shows the error in the popup.

## Popup regression check

In an isolated Plasma session with a temporary state directory mounted at
`/run/thinkbook-fan`, open the installed widget with
`plasmawindowed io.github.prbhtkumr.thinkbookfan`. At the smallest allowed
window size, use a fresh snapshot with `mode` set to `pin`, `pin` and `level`
set to 5, and `watchdog_ok` set to false. Check that Unpin, the full row of
manual levels and the watchdog warning are visible together. Switch to Graph
and back and check that the tabs remain reachable.

## Uninstall

```bash
kpackagetool6 --type Plasma/Applet --remove io.github.prbhtkumr.thinkbookfan
```

Disable and remove the service from the `thinkbook-fan` project if you no
longer need it.

## License

MIT
