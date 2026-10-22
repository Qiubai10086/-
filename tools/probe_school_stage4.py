"""Live pagination and multi-period semantics checks, using a memory-only session."""
import importlib
import json
from datetime import datetime, timezone
from pathlib import Path
from classroom_client import fetch_all, mask


def run(session, page_response, base, evidence):
    # Force multiple pages for the exact same first-period query already observed.
    paginated = fetch_all(session, base, page_size=2)
    first_codes = {r['cdbh'] for r in evidence['response']['rooms']}
    if first_codes != {r['code'] for r in paginated['rooms']}:
        raise RuntimeError('Forced pagination disagrees with the original complete single page')
    print('PAGINATION_VERIFIED', paginated['pages'], paginated['total'], flush=True)
    periods = {}
    for period in range(1, 13):
        conditions = {**base, 'jcd': str(mask([period], 12))}
        result = fetch_all(session, conditions)
        periods[str(period)] = {**result, 'fetchedAt': datetime.now(timezone.utc).isoformat()}
        print('PERIOD_OK', period, result['total'], 'pages', result['pages'], flush=True)
    a, b = 1, 3
    A = {r['code'] for r in periods[str(a)]['rooms']}
    B = {r['code'] for r in periods[str(b)]['rooms']}
    combined = fetch_all(session, {**base, 'jcd': str(mask([a, b], 12))})
    C = {r['code'] for r in combined['rooms']}
    comparison = {'periods': [a, b], 'individualCounts': [len(A), len(B)], 'combinedCount': len(C),
                  'equalsIntersection': C == A & B, 'equalsUnion': C == A | B,
                  'distinguishingSample': A != B,
                  'note': 'Single live comparison; observations were taken sequentially.'}
    print('MULTI_PERIOD_COMPARISON', json.dumps(comparison), flush=True)
    result = {'schoolDate': evidence['schoolDate'], 'week': evidence['schoolWeek'],
              'weekday': evidence['schoolWeekday'], 'year': base['xnm'], 'term': base['xqm'],
              'campus': base['xqh_id'], 'building': base['lh'], 'buildingName': '知行楼',
              'source': 'school-live-query', 'lastSuccessAt': datetime.now(timezone.utc).isoformat(),
              'complete': True, 'periods': periods, 'multiPeriodComparison': comparison,
              'paginationVerification': {'pageSize': 2, 'pages': paginated['pages'],
                                         'total': paginated['total'], 'matchesOriginal': True}}
    path = Path(__file__).resolve().parents[1] / 'docs' / 'evidence' / 'verified-day.json'
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print('VERIFIED_DAY_SAVED', flush=True)
    print('STAGE4_READY: waiting for app continuation', flush=True)
    if input().strip() == 'continue':
        importlib.import_module('probe_school_stage5').run(session, page_response, base, result)
