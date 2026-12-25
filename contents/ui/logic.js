.pragma library

function finiteNumber(value, fallback) {
    return (typeof value === "number" && isFinite(value)) ? value : fallback
}

function validMode(value) {
    if (
        value === "pin" ||
        value === "ac" ||
        value === "default" ||
        value === "battery" ||
        value === "power-save" ||
        value === "emergency" ||
        value === "firmware" ||
        value === "error" ||
        value === "off"
    ) {
        return value
    }
    return "off"
}

function validCurve(name) {
    if (name === "power-save" || name === "aggressive") {
        return name
    }
    return "auto"
}

function validInput(name) {
    if (name === "max-core" || name === "avg-core" || name === "package") {
        return name
    }
    return "max-all"
}

function curveDisplayLabel(curve) {
    if (curve === "auto") {
        return "Balanced"
    }
    if (curve === "power-save") {
        return "Power Save"
    }
    if (curve === "aggressive") {
        return "Aggressive"
    }
    return (typeof curve === "string" && curve.length > 0) ? curve : ""
}

function healthWarningText(mode, sensorOk, writeOk, watchdogOk) {
    if (!sensorOk) {
        return mode === "firmware"
            ? "Sensor unavailable · firmware control"
            : "Sensor unavailable"
    }
    if (!writeOk) {
        return "Fan write failed"
    }
    if (!watchdogOk) {
        return "Watchdog refresh failed"
    }
    return ""
}

function modeDisplayLabel(stale, mode, pinnedNow, writeOk) {
    if (stale) {
        return "STALE"
    }
    if (mode === "emergency") {
        return "MAX"
    }
    if (mode === "error" || !writeOk) {
        return "ERR"
    }
    if (mode === "firmware") {
        return "AUTO"
    }
    if (pinnedNow) {
        return "PIN"
    }
    if (mode === "ac") {
        return "AC"
    }
    if (mode === "default" || mode === "battery") {
        return "BAT"
    }
    if (mode === "power-save") {
        return "PWR"
    }
    if (mode === "off") {
        return "OFF"
    }
    return String(mode).toUpperCase()
}

function sanitizeCurvesMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return null
    }
    var out = {}
    var keys = ["ac", "default", "power-save"]
    var found = false
    for (var i = 0; i < keys.length; ++i) {
        var k = keys[i]
        if (typeof raw[k] === "string" && raw[k].trim().length > 0 && raw[k].indexOf("\n") < 0) {
            out[k] = raw[k].trim()
            found = true
        }
    }
    return found ? out : null
}

function parseStateSnapshot(text, nowSec) {
    if (!text || text.trim().length === 0) {
        return { "stale": true }
    }

    var state
    try {
        state = JSON.parse(text)
    } catch (error) {
        return { "stale": true }
    }

    if (!state || typeof state !== "object" || Array.isArray(state)) {
        return { "stale": true }
    }

    var updated = finiteNumber(state.updated, 0)
    var poll = finiteNumber(state.poll, 2)
    if (poll <= 0) {
        poll = 2
    }
    var staleAfter = Math.max(15, poll * 3)
    var now = (typeof nowSec === "number" && isFinite(nowSec)) ? nowSec : Math.floor(Date.now() / 1000)
    if (updated <= 0 || Math.abs(now - updated) > staleAfter) {
        return { "stale": true }
    }

    var mode = validMode(state.mode)
    var temp = finiteNumber(state.temp, -1)
    var control = finiteNumber(state.control, temp)
    var maxLevel = Math.max(0, Math.min(7, Math.round(finiteNumber(state.max, 7))))
    var sensorOk = state.sensor_ok !== false
    var writeOk = state.write_ok !== false
    var watchdogOk = state.watchdog_ok !== false

    return {
        "stale": false,
        "level": finiteNumber(state.level, -1),
        "mode": mode,
        "curve": (typeof state.curve === "string") ? state.curve : "",
        "state": (typeof state.state === "string")
            ? state.state
            : (mode === "power-save" ? "power-save" : (state.ac === true ? "ac" : "default")),
        "temp": temp,
        "control": control,
        "commanded": finiteNumber(state.commanded, -1),
        "appliedMin": finiteNumber(state.min, -1),
        "maxLevel": maxLevel,
        "watchdog": finiteNumber(state.watchdog, -1),
        "pin": finiteNumber(state.pin, -1),
        "input": (typeof state.input === "string") ? state.input : "",
        "poll": poll,
        "curves": sanitizeCurvesMap(state.curves),
        "sensorOk": sensorOk,
        "writeOk": writeOk,
        "watchdogOk": watchdogOk,
        "healthWarning": healthWarningText(mode, sensorOk, writeOk, watchdogOk),
        "updated": updated
    }
}

function mergeCurveFile(activeCurves, fallbackCurves, targetState, newCurve) {
    var base = {
        "ac": (activeCurves && activeCurves["ac"]) ? activeCurves["ac"] : validCurve(fallbackCurves["ac"]),
        "default": (activeCurves && activeCurves["default"]) ? activeCurves["default"] : validCurve(fallbackCurves["default"]),
        "power-save": (activeCurves && activeCurves["power-save"]) ? activeCurves["power-save"] : validCurve(fallbackCurves["power-save"])
    }
    if (targetState && (targetState === "ac" || targetState === "default" || targetState === "power-save") && newCurve) {
        base[targetState] = validCurve(newCurve)
    }
    return "ac=" + base["ac"] + "\ndefault=" + base["default"] + "\npower-save=" + base["power-save"] + "\n"
}

function shellQuote(value) {
    return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

function buildAtomicWriteCommand(name, content) {
    var dest = "/run/thinkbook-fan/" + name
    var template = "/run/thinkbook-fan/." + name + ".XXXXXX"
    return (
        "sh -c 'tmp=$(mktemp \"$1\") || exit 1; " +
        "trap \"rm -f \\\"$tmp\\\"\" EXIT; " +
        "chmod 664 \"$tmp\" 2>/dev/null || true; " +
        "printf \"%s\" \"$2\" > \"$tmp\" && mv -fT \"$tmp\" \"$3\"' _ " +
        shellQuote(template) + " " + shellQuote(content) + " " + shellQuote(dest)
    )
}

function buildCurveUpdateCommand(targetState, newCurve, fallbackCurves, activeCurves, destOverride) {
    var dest = destOverride || "/run/thinkbook-fan/curves"
    var slash = dest.lastIndexOf("/")
    var dir = slash >= 0 ? dest.slice(0, slash) : "."
    var lockPath = dir + "/.curves.lock"
    var fbAc = (activeCurves && activeCurves["ac"]) ? activeCurves["ac"] : validCurve(fallbackCurves["ac"])
    var fbDef = (activeCurves && activeCurves["default"]) ? activeCurves["default"] : validCurve(fallbackCurves["default"])
    var fbPs = (activeCurves && activeCurves["power-save"]) ? activeCurves["power-save"] : validCurve(fallbackCurves["power-save"])
    var safeTarget = (targetState === "ac" || targetState === "default" || targetState === "power-save") ? targetState : ""
    var safeCurve = validCurve(newCurve)
    var script = [
        "import fcntl, os, stat, sys, tempfile",
        "fb_ac, fb_def, fb_ps, target, val, dest, lock = sys.argv[1:8]",
        "lfd = os.open(lock, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o664)",
        "try:",
        "    if not stat.S_ISREG(os.fstat(lfd).st_mode):",
        "        raise OSError('lock is not a regular file')",
        "    try:",
        "        os.fchmod(lfd, 0o664)",
        "    except OSError:",
        "        pass",
        "    fcntl.flock(lfd, fcntl.LOCK_EX)",
        "    curves = {'ac': fb_ac, 'default': fb_def, 'power-save': fb_ps}",
        "    try:",
        "        rfd = os.open(dest, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)",
        "        try:",
        "            info = os.fstat(rfd)",
        "            if stat.S_ISREG(info.st_mode) and info.st_size <= 4096:",
        "                with os.fdopen(rfd, 'rb') as rh:",
        "                    rfd = -1",
        "                    raw = rh.read(4097)",
        "                if len(raw) <= 4096:",
        "                    for line in raw.decode('utf-8', 'replace').splitlines():",
        "                        k, sep, v = line.partition('=')",
        "                        k, v = k.strip(), v.strip()",
        "                        if sep and k in curves and v:",
        "                            curves[k] = v",
        "        finally:",
        "            if rfd >= 0:",
        "                os.close(rfd)",
        "    except OSError:",
        "        pass",
        "    if target in curves:",
        "        curves[target] = val",
        "    tfd, tname = tempfile.mkstemp(prefix='.curves.', dir=os.path.dirname(dest) or '.')",
        "    try:",
        "        os.fchmod(tfd, 0o664)",
        "        with os.fdopen(tfd, 'w', encoding='utf-8') as wh:",
        "            tfd = -1",
        "            wh.write(''.join(f'{k}={curves[k]}\\n' for k in ('ac', 'default', 'power-save')))",
        "            wh.flush()",
        "            os.fsync(wh.fileno())",
        "        os.replace(tname, dest)",
        "    except BaseException:",
        "        try:",
        "            os.unlink(tname)",
        "        except OSError:",
        "            pass",
        "        raise",
        "    finally:",
        "        if tfd >= 0:",
        "            os.close(tfd)",
        "finally:",
        "    os.close(lfd)"
    ].join("\n")
    return (
        "python3 -P -c " +
        shellQuote(script) + " " +
        shellQuote(fbAc) + " " +
        shellQuote(fbDef) + " " +
        shellQuote(fbPs) + " " +
        shellQuote(safeTarget) + " " +
        shellQuote(safeCurve) + " " +
        shellQuote(dest) + " " +
        shellQuote(lockPath)
    )
}
