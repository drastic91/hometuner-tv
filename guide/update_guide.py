#!/usr/bin/env python3
"""Safely refresh the official HDHomeRun guide using the existing converter."""
import gzip
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

BASE = Path(__file__).resolve().parent
TUNER = 'http://' + os.environ.get('HDHR_IP', 'YOUR-HDHOMERUN-IP')
TARGET = BASE / 'guide_hdhomerun.json'
XML = BASE / 'hdhomerun_guide.xml'
CONVERTER = BASE / 'convert_guide.py'

def get_json(url):
    with urllib.request.urlopen(url, timeout=25) as response:
        return json.load(response)

def main():
    BASE.mkdir(parents=True, exist_ok=True)
    if not CONVERTER.is_file():
        raise RuntimeError('Missing convert_guide.py')
    device = get_json(TUNER + '/discover.json')
    auth = device.get('DeviceAuth')
    if not auth:
        raise RuntimeError('DeviceAuth missing from HDHomeRun discover.json')
    url = 'https://api.hdhomerun.com/api/xmltv?' + urllib.parse.urlencode({'DeviceAuth': auth})
    req = urllib.request.Request(url, headers={'Accept-Encoding': 'gzip', 'User-Agent': 'HomeTunerTV/1.0'})
    with urllib.request.urlopen(req, timeout=120) as response:
        data = response.read()
        if response.headers.get('Content-Encoding', '').lower() == 'gzip' or data[:2] == b'\x1f\x8b':
            data = gzip.decompress(data)
    root = ET.fromstring(data)
    if root.tag != 'tv':
        raise RuntimeError('Unexpected XMLTV response')
    channel_count = len(root.findall('channel'))
    program_count = len(root.findall('programme'))
    if channel_count < 1 or program_count < 1:
        raise RuntimeError('Downloaded guide unexpectedly small: %d channels, %d programs' % (channel_count, program_count))
    with tempfile.TemporaryDirectory(dir=str(BASE), prefix='.guide_update_') as temp:
        temp = Path(temp)
        xml_temp = temp / 'hdhomerun_guide.xml'
        json_temp = temp / 'guide_hdhomerun.json'
        xml_temp.write_bytes(data)
        result = subprocess.run([sys.executable, str(CONVERTER), '--xml', str(xml_temp), '--lineup', TUNER + '/lineup.json', '--output', str(json_temp)], cwd=str(BASE), text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        if result.returncode:
            raise RuntimeError('Converter failed: ' + result.stderr[-1500:])
        guide = json.loads(json_temp.read_text(encoding='utf-8'))
        matches = sum(c.get('match_status') == 'verified' for c in guide.get('channels', []))
        programs = sum(len(c.get('programmes', [])) for c in guide.get('channels', []))
        if matches < 1 or programs < 1:
            raise RuntimeError('Converted guide failed validation: %d matched channels, %d programs' % (matches, programs))
        # Only publish after download, conversion and validation all succeed.
        if TARGET.exists():
            shutil.copy2(TARGET, str(TARGET) + '.bak')
        if XML.exists():
            shutil.copy2(XML, str(XML) + '.bak')
        os.replace(str(xml_temp), str(XML))
        os.replace(str(json_temp), str(TARGET))
        print('SUCCESS: %d guide channels downloaded, %d listings; %d tuner channels matched, %d current/future listings.' % (channel_count, program_count, matches, programs))
        print('Updated:', TARGET)

if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('ERROR: Guide not updated: ' + str(exc), file=sys.stderr)
        sys.exit(1)
