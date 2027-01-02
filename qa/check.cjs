'use strict';
// Use the release bundle in place. Only the output folder picker is automated.
// Keep reports in a temporary directory and emit only status and counts.
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { execFileSync } = require('node:child_process');

let phase = 'Electron start';
const failures = [];
function log(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + message + '\n');
}
function check(label, ok) {
  log((ok ? 'PASS ' : 'FAIL ') + label);
  if (!ok) failures.push(label);
}

async function run() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-test-'));
  const executablePath = path.resolve(process.env.BUNDLE, 'Contents/MacOS/Electron');
  let client;
  try {
    client = await _electron.launch({ executablePath, timeout: 50000, args: ['--mute-audio'] });
    phase = 'Window creation';
    const page = await client.firstWindow({ timeout: 40000 });
    const errors = [];
    page.on('pageerror', () => errors.push('script'));
    page.on('crash', () => errors.push('crash'));
    page.on('request', r => { if (/^https?:/i.test(r.url())) errors.push('network'); });
    page.setDefaultTimeout(18000);
    await client.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false);
    });
    phase = 'Initial scan';
    await page.waitForFunction(() => typeof state !== 'undefined' && state.ready && !scanBusy && state.live, null, { timeout: 80000 });
    await page.waitForFunction(() => Number.isFinite(state.live.cpu), null, { timeout: 12000 });
    const observed = await page.evaluate(() => ({
      platform: window.pro?.platform, arch: window.pro?.arch,
      isolated: typeof window.require === 'undefined',
      inventory: Object.keys(state.errors),
      batteryError: !state.errors.Battery ? 'none' : /incomplete device data/i.test(String(state.errors.Battery)) ? 'empty or incomplete device data' : /could not read/i.test(String(state.errors.Battery)) ? 'command failed' : 'other',
      screen: !!state.screens?.length,
      model: !!state.sys?.machine?.Model,
      cpu: !!state.sys?.cpus?.length && state.live.cpu >= 0 && state.live.cpu <= 100,
      ram: state.live.ram, free: state.live.free,
      version: state.sys?.os?.Caption,
      diskCount: state.storage?.disks?.length,
      healthCount: storageList().filter(d => d.passed != null || d.health != null).length,
      battery: !!state.battery?.live?.present,
      interfaces: state.per?.adapters?.length
    }));
    const macVersion = execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
    check('Native macOS architecture and OS version', observed.platform === 'darwin' && observed.arch === process.arch && observed.version === 'macOS ' + macVersion);
    check('Isolated renderer', observed.isolated);
    check('Machine, processor and live CPU load', observed.model && observed.cpu);
    check('Display enumeration', observed.screen);
    check('Memory matches host', observed.ram === os.totalmem() && observed.free <= observed.ram && observed.free > 0);
    for (const key of ['System', 'Connectivity', 'Battery', 'Storage']) {
      check(key + ' scan completed', !observed.inventory.includes(key));
    }
    log('Drives enumerated ' + observed.diskCount + ', with SMART evidence ' + observed.healthCount +
        ', battery detected ' + observed.battery + ', network adapters ' + observed.interfaces +
        '. Virtual devices cannot validate physical health.');
    try {
      const independent = JSON.parse(execFileSync('python3', [path.join(__dirname, 'inventory.py')], { stdio: ['ignore', 'pipe', 'ignore'] }));
      log('AppleSmartBattery result: ' + independent.registry + '. Control for an absent device: ' + independent.control +
          '. pmset reports an internal battery: ' + independent.pmset + '. App battery error: ' + observed.batteryError + '.');
      check('Physical drive count matches diskutil', observed.diskCount === independent.drives);
      check('Battery presence matches I/O Registry and pmset', !observed.inventory.includes('Battery') &&
            observed.battery === independent.battery && independent.battery === independent.pmset);
      if (independent.status_available) check('Drive health available where diskutil reports SMART', observed.healthCount >= independent.status_available);
      else log('No comparable SMART results from diskutil on this host.');
    } catch {
      check('Independent diskutil and I/O Registry cross-check', false);
    }
    phase = 'Memory scan';
    const click = selector => page.locator(selector).click();
    await click('#full');
    await page.waitForFunction(() => document.querySelector('#modal[open] #mt')?.textContent.includes('complete'), null, { timeout: 90000 });
    check('32 MiB memory check', await page.evaluate(() => status('memory') === 'good' &&
      historyLog.some(item => item.component === 'memory' && item.detail.includes('0 mismatches'))));
    phase = 'Guided navigation';
    await click('#yes');
    for (const section of ['display', 'camera', 'mic', 'speakers', 'keyboard', 'mouse']) {
      phase = 'Guided navigation to ' + section;
      await page.waitForFunction(name => current === name, section);
      await click('[data-act=skip]');
    }
    await page.waitForFunction(() => current === 'report');
    log('PASS six guided screens and skip controls. No physical media tests were performed.');
    phase = 'Export setup';
    await client.evaluate(({ dialog }, folder) => {
      dialog.showSaveDialog = async (_, options) => ({
        canceled: false, filePath: folder + '/result.' + options.filters[0].extensions[0]
      });
    }, directory);
    for (const type of ['json', 'txt', 'html', 'csv', 'pdf']) {
      phase = 'Local ' + type + ' export';
      const file = path.join(directory, 'result.' + type);
      await click('#export');
      await click('[data-act="fmt' + type + '"]');
      for (let i = 0; i < 180 && (!fs.existsSync(file) || fs.statSync(file).size < 1000); i++) await delay(100);
      const data = fs.readFileSync(file);
      check(type + ' report created', data.length > 1000 && (type === 'pdf' ?
        data.subarray(0, 5).toString() === '%PDF-' : data.toString().includes('Inspection')));
      if (type === 'json') {
        const { rows } = JSON.parse(data);
        check('Report records memory result and excludes serial number fields',
          rows.some(r => r.section === 'Test log' && r.value.includes('mismatches')) && !rows.some(r => r.name === 'Serial number'));
      }
    }
    for (const section of ['system', 'cpu', 'gpu', 'memory', 'battery', 'storage', 'links', 'sensors', 'keyboard', 'mouse', 'camera', 'mic', 'speakers', 'display', 'report', 'home']) {
      phase = 'Open ' + section;
      await click('#nav-' + section);
      await page.waitForFunction(name => current === name, section);
      if (section === 'home') continue;
      await page.locator('#main h1').first().waitFor();
      if (section === 'cpu' || section === 'gpu') check(section + ' stress locked without thermal data', await page.locator('#' + section + 'Start').isDisabled());
      if (section === 'keyboard') {
        check('Mac key layout', await page.locator('#layout').inputValue() === 'laptop' && (await page.locator('#main').innerText()).includes('⌘'));
        await page.keyboard.down('ShiftLeft');
        await page.keyboard.down('KeyA');
        check('Keyboard simulation', await page.locator('kbd.held').count() === 2);
        await page.keyboard.up('KeyA');
        await page.keyboard.up('ShiftLeft');
      }
      if (section === 'storage') {
        check('No unsupported disk write or elevation controls', await page.locator('[data-tab=tests], [data-act=elevate]').count() === 0);
        check('Drive cards match inventory', await page.locator('[data-disk]').count() === observed.diskCount);
      }
      if (section === 'mouse') {
        await page.locator('#mousePad').dblclick();
        await page.locator('#mousePad').click({ button: 'right' });
        check('Pointer simulation', await page.locator('#mouseTasks .seen').count() >= 2);
      }
    }
    log('PASS opened all 16 sections');
    phase = 'Rescan and reset';
    await click('#theme');
    await click('#reset');
    await click('#yes');
    await page.waitForFunction(() => state.ready && !scanBusy && !historyLog.length, null, { timeout: 80000 });
    log('PASS reset cleared the test log and completed a rescan');
    check('Rescan has no device reader errors', await page.evaluate(() => Object.keys(state.errors).length === 0));
    check('No renderer exceptions or outgoing web requests observed', errors.length === 0);
  } finally {
    if (client) await client.close().catch(() => {});
    fs.rmSync(directory, { recursive: true, force: true });
  }
}
run().then(() => { if (failures.length) process.exitCode = 1; }).catch(error => {
  const kind = error.name === 'TimeoutError' ? 'timeout' : 'exception';
  log('FAIL ' + phase + ' (' + kind + ')');
  const line = String(error.stack).match(/check\.cjs:\d+:\d+/);
  if (line) console.log(line[0]);
  process.exitCode = 1;
});
