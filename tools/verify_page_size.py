"""Compare supported pagination sizes using normal school login, RAM only."""
import json
import sys
import time
from getpass import getpass
from school_auth import authenticate
from classroom_client import fetch_all


def main():
    credentials = json.loads(getpass('School credentials JSON (hidden): '))
    session = None
    try:
        try:
            session, config = authenticate(credentials['account'], credentials['vpnPassword'], credentials['jwPassword'])
        finally:
            credentials.clear()
        chosen = {**config['defaults'], 'lh': '07', 'zcd': str(2 ** (config['week'] - 1)),
                  'xqj': str(config['weekday']), 'jcd': str(2 ** 11)}
        values = {}
        for size in (15, 100):
            started = time.monotonic()
            values[size] = fetch_all(session, chosen, page_size=size)
            print(json.dumps({'size': size, 'pages': values[size]['pages'], 'rooms': values[size]['total'],
                              'seconds': round(time.monotonic() - started, 2)}), flush=True)
        matched = {r['code'] for r in values[15]['rooms']} == {r['code'] for r in values[100]['rooms']}
        print(json.dumps({'sizesReturnIdenticalCompleteRoomSets': matched}), flush=True)
        if not matched:
            sys.exit(1)
    finally:
        credentials.clear()
        if session:
            session.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(json.dumps({'stopped': type(exc).__name__, 'message': str(exc)[:160]}), flush=True)
        sys.exit(1)
