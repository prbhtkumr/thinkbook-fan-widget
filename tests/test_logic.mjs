import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const logicPath = path.resolve(import.meta.dirname, "../contents/ui/logic.js");
const source = fs.readFileSync(logicPath, "utf8").replace(/^\.pragma\s+library\s*\n/, "");

const sandbox = {};
vm.runInNewContext(source, sandbox, { filename: logicPath });

const NOW = 1800000000;

// 1. 0.2.1 backward-compatible snapshot (no health/max/curves fields)
{
  const snap = sandbox.parseStateSnapshot(
    JSON.stringify({
      level: 3,
      mode: "ac",
      curve: "auto",
      state: "ac",
      min: 3,
      input: "max-all",
      temp: 45,
      control: 44,
      ac: true,
      pin: null,
      commanded: 3,
      watchdog: 60,
      poll: 2,
      updated: NOW - 2,
    }),
    NOW
  );
  assert.equal(snap.stale, false);
  assert.equal(snap.level, 3);
  assert.equal(snap.maxLevel, 7);
  assert.equal(snap.writeOk, true);
  assert.equal(snap.sensorOk, true);
  assert.equal(snap.watchdogOk, true);
  assert.equal(snap.healthWarning, "");
  assert.equal(sandbox.modeDisplayLabel(snap.stale, snap.mode, false, snap.writeOk), "AC");
}

// 2. 0.3.0 degraded health snapshots (write failure + sensor loss)
{
  const writeFail = sandbox.parseStateSnapshot(
    JSON.stringify({
      level: null,
      mode: "ac",
      write_ok: false,
      sensor_ok: true,
      watchdog_ok: true,
      max: 5,
      updated: NOW - 1,
    }),
    NOW
  );
  assert.equal(writeFail.stale, false);
  assert.equal(writeFail.maxLevel, 5);
  assert.equal(writeFail.writeOk, false);
  assert.equal(writeFail.healthWarning, "Fan write failed");
  assert.equal(sandbox.modeDisplayLabel(false, writeFail.mode, false, writeFail.writeOk), "ERR");

  const sensorLoss = sandbox.parseStateSnapshot(
    JSON.stringify({
      level: null,
      mode: "firmware",
      write_ok: true,
      sensor_ok: false,
      watchdog_ok: true,
      updated: NOW - 1,
    }),
    NOW
  );
  assert.equal(sensorLoss.stale, false);
  assert.equal(sensorLoss.sensorOk, false);
  assert.equal(sensorLoss.healthWarning, "Sensor unavailable · firmware control");
  assert.equal(sandbox.modeDisplayLabel(false, sensorLoss.mode, false, sensorLoss.writeOk), "AUTO");
}

// 3. Invalid / null / stale / non-finite snapshots
{
  assert.equal(sandbox.parseStateSnapshot("", NOW).stale, true);
  assert.equal(sandbox.parseStateSnapshot("null", NOW).stale, true);
  assert.equal(sandbox.parseStateSnapshot("[]", NOW).stale, true);
  assert.equal(
    sandbox.parseStateSnapshot(JSON.stringify({ updated: NOW - 20, poll: 2 }), NOW).stale,
    true
  );
  // Scaled poll=10 -> staleAfter=30 -> 20s old is still fresh
  assert.equal(
    sandbox.parseStateSnapshot(JSON.stringify({ updated: NOW - 20, poll: 10, mode: "ac" }), NOW).stale,
    false
  );
  const infSnap = sandbox.parseStateSnapshot(
    `{"updated":${NOW},"level":1e999,"temp":1e999,"mode":"ac"}`,
    NOW
  );
  assert.equal(infSnap.stale, false);
  assert.equal(infSnap.level, -1);
  assert.equal(infSnap.temp, -1);
}

// 4. Single-state curve merge preserves custom CLI curves on other power states
{
  const merged = sandbox.mergeCurveFile(
    { ac: "auto", default: "custom-eco", "power-save": "quiet-custom" },
    { ac: "auto", default: "auto", "power-save": "power-save" },
    "ac",
    "aggressive"
  );
  assert.equal(merged, "ac=aggressive\ndefault=custom-eco\npower-save=quiet-custom\n");
  assert.equal(sandbox.curveDisplayLabel("custom-eco"), "custom-eco");
  assert.equal(sandbox.curveDisplayLabel("auto"), "Balanced");
}

// 5. Atomic write command builder uses mktemp, EXIT trap, and mv -fT
{
  const cmd = sandbox.buildAtomicWriteCommand("pin", "5");
  assert.match(cmd, /mktemp/);
  assert.match(cmd, /trap/);
  assert.match(cmd, /mv -fT/);
}

// 6. On-disk curve updates preserve custom CLI curves & sequential multi-field Apply (even on 0.2.1)
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tbf-widget-"));
  try {
    const curvesPath = path.join(tmpDir, "curves");
    // No trailing newline and spaces around '=' — must match daemon parser.
    fs.writeFileSync(curvesPath, "ac = auto\ndefault = custom-eco\npower-save = quiet-cli");
    const fallback = { ac: "auto", default: "auto", "power-save": "power-save" };

    // Simulate 0.2.1 daemon (activeCurves = null) + back-to-back AC then default Apply:
    const cmd1 = sandbox.buildCurveUpdateCommand("ac", "aggressive", fallback, null, curvesPath);
    const cmd2 = sandbox.buildCurveUpdateCommand("default", "power-save", fallback, null, curvesPath);
    execSync(cmd1);
    execSync(cmd2);
    const finalText = fs.readFileSync(curvesPath, "utf8");
    assert.equal(finalText, "ac=aggressive\ndefault=power-save\npower-save=quiet-cli\n");
    const lockFile = path.join(tmpDir, ".curves.lock");
    assert.equal(fs.existsSync(lockFile), true);
    assert.equal(fs.statSync(lockFile).mode & 0o777, 0o664);

    // Symlink at .curves.lock must be rejected via O_NOFOLLOW without altering target.
    fs.unlinkSync(lockFile);
    const victim = path.join(tmpDir, "victim");
    fs.writeFileSync(victim, "KEEP", { mode: 0o600 });
    fs.symlinkSync(victim, lockFile);
    assert.throws(() => execSync(cmd1, { stdio: "pipe" }));
    assert.equal(fs.readFileSync(victim, "utf8"), "KEEP");
    assert.equal(fs.statSync(victim).mode & 0o777, 0o600);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log("logic.js tests ok");
