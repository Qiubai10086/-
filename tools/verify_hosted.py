"""Run only after permission to send school credentials to the named Meoo site.

Reads credentials as one JSON line from stdin; never writes them or cookies.
Reports complete period counts and serial/two-request timing, not secrets.
"""
import json
import sys
import time
import threading
import uuid
from getpass import getpass
from concurrent.futures import ThreadPoolExecutor
import requests

ORIGIN = 'https://classroom.example.invalid'


def call(client, path, body=None, timeout=65):
    if body is None:
        response = client.get(ORIGIN + path, timeout=(8, timeout))
    else:
        response = client.post(ORIGIN + path, json=body, headers={'Origin': ORIGIN}, timeout=(8, timeout))
    data = response.json()
    if not response.ok or data.get('error'):
        if data.get('diagnostic'):
            print(json.dumps({'diagnostic':data['diagnostic']},ensure_ascii=False),flush=True)
        raise RuntimeError(f"{data.get('code', response.status_code)}: {data.get('error', 'Request failed')}")
    return data


def main():
    print('Awaiting one JSON line on stdin; only use after explicit cloud credential permission.', flush=True)
    credentials = json.loads(getpass('School credentials JSON (hidden): ') if sys.stdin.isatty() else sys.stdin.readline())
    client = requests.Session()
    try:
        call(client, '/api/config')
        started = time.monotonic()
        try:
            config = call(client, '/api/connect', credentials, timeout=150)
        finally:
            credentials.clear()
        print(json.dumps({'loginSeconds': round(time.monotonic() - started, 2), 'schoolDate': config['schoolDate']}), flush=True)
        # A new client has no server-process memory, only this browser-like cookie state.
        resumed = requests.Session()
        resumed.cookies.update(client.cookies)
        restored = call(resumed, '/api/config')
        resumed.close()
        if not restored.get('connected'):
            raise RuntimeError('Encrypted browser session did not restore')
        building = next((b['value'] for b in config['buildings'] if b['value'] == '07'), config['buildings'][0]['value'])
        selected = {'date': config['schoolDate'], 'building': building}
        pace_lock = threading.Lock()
        next_start = [0.0]

        def period(number):
            with pace_lock:
                now = time.monotonic()
                slot = max(now, next_start[0])
                next_start[0] = slot + .3
            time.sleep(max(0, slot - time.monotonic()))
            with requests.Session() as worker:
                worker.cookies.update(client.cookies)
                value = call(worker, '/api/period', {**selected, 'period': number})
            if value.get('complete') is not True or value.get('period') != number:
                raise RuntimeError('Incomplete or mismatched period')
            print(json.dumps({'p': number, 'rooms': value['total'], 'pages': value['pages'], 'sec': value['elapsedSeconds']}), flush=True)
            return number, value

        serial = None
        if '--compare-day' not in sys.argv:
            started = time.monotonic()
            serial = dict(period(n) for n in range(1, 13))
            serial_seconds = time.monotonic() - started
            print(json.dumps({'serialSeconds': round(serial_seconds, 2)}), flush=True)
        started = time.monotonic()
        with ThreadPoolExecutor(max_workers=2) as pool:
            parallel = dict(pool.map(period, range(1, 13)))
        parallel_seconds = time.monotonic() - started
        print(json.dumps({'twoRequestSeconds': round(parallel_seconds, 2)}), flush=True)
        if '--compare-day' in sys.argv:
            started = time.monotonic()
            result = call(client, '/api/day', {**selected, 'queryId': str(uuid.uuid4())}, timeout=105)
            if result.get('complete') is not True or len(result.get('periods', {})) != 12:
                raise RuntimeError('Whole day result is incomplete')
            print(json.dumps({'wholeDaySeconds': round(time.monotonic() - started, 2)}), flush=True)
            serial = parallel
            parallel = {int(n): value for n, value in result['periods'].items()}
        differences = [n for n in range(1, 13) if {r['code'] for r in serial[n]['rooms']} != {r['code'] for r in parallel[n]['rooms']}]
        print(json.dumps({'periodsComplete': len(parallel), 'changedPeriods': differences}), flush=True)
        print(json.dumps({'encryptedSessionRestored': True}), flush=True)
    finally:
        credentials.clear()
        client.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Avoid traceback/request objects that could retain authentication material.
        print(json.dumps({'event': 'verification_stopped', 'type': type(exc).__name__, 'message': str(exc)[:200]}), flush=True)
        sys.exit(1)
