"""Compare counts only. Never include identifiers or raw host data in logs."""
import json
import plistlib
import subprocess

def capture(*args):
    return plistlib.loads(subprocess.check_output(args, stderr=subprocess.DEVNULL, timeout=25))

physical = capture('/usr/sbin/diskutil', 'list', '-plist', 'physical')
whole = []
for drive in physical.get('AllDisksAndPartitions', []):
    info = capture('/usr/sbin/diskutil', 'info', '-plist', drive['DeviceIdentifier'])
    if info.get('VirtualOrPhysical') != 'Virtual' and not info.get('DiskImage'):
        whole.append(info)
def registry(name):
    result = subprocess.run(['/usr/sbin/ioreg', '-a', '-r', '-c', name, '-d', '1'], capture_output=True, timeout=25)
    if result.returncode != 0:
        return None, 'exit ' + str(result.returncode)
    if not result.stdout.strip():
        return [], 'empty stdout'
    try:
        rows = plistlib.loads(result.stdout)
    except plistlib.InvalidFileException:
        return None, 'invalid plist'
    if not isinstance(rows, list):
        return None, 'unexpected root'
    return rows, 'array with ' + str(len(rows)) + ' entries'

batteries, battery_status = registry('AppleSmartBattery')
_, missing_status = registry('LDPAbsentDeviceClass')
power = subprocess.check_output(['/usr/bin/pmset', '-g', 'batt'], stderr=subprocess.DEVNULL, timeout=15)
print(json.dumps({
    'drives': len(whole),
    'status_available': sum(d.get('SMARTStatus') in ('Verified', 'Failing') for d in whole),
    'registry': battery_status,
    'control': missing_status,
    'pmset': b'InternalBattery' in power,
    'battery': None if batteries is None else any(b.get('BatteryInstalled', True) for b in batteries)
}))
