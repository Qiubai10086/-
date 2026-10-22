"""One normal login diagnostic; no credentials, cookie values or page HTML logged."""
import json
import time
from getpass import getpass
from school_auth import authenticate, AuthError


if __name__ == '__main__':
    values = json.loads(getpass('School credentials JSON (hidden): '))
    session = None
    try:
        session, config = authenticate(values['account'], values['vpnPassword'], values['jwPassword'])
        print(json.dumps({'connected':config['connected'],'schoolDate':config['schoolDate'],
                          'cookieExpirySeconds':[round(c.expires-time.time()) for c in session.cookies if c.expires]}),flush=True)
    except AuthError as exc:
        print(json.dumps({'message':str(exc),'diagnostic':exc.diagnostic},ensure_ascii=False),flush=True)
    except Exception as exc:
        print(json.dumps({'stopped':type(exc).__name__}),flush=True)
    finally:
        values.clear()
        if session:
            session.close()
