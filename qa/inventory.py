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
batteries = capture('/usr/sbin/ioreg', '-a', '-r', '-c', 'AppleSmartBattery', '-d', '1')
print(json.dumps({
    'drives': len(whole),
    'status_available': sum(d.get('SMARTStatus') in ('Verified', 'Failing') for d in whole),
    'battery': any(b.get('BatteryInstalled', True) for b in batteries)
}))
