"""Copy reviewed runtime files without history or credentials."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
target = root / 'web'
vendor = target / 'vendor'
vendor.mkdir(exist_ok=True)
for name in ('school_auth.py', 'school_protocol.py', 'classroom_client.py', 'timetable_client.py', 'exams_client.py', 'grades_client.py'):
    (vendor / name).write_bytes((root / 'tools' / name).read_bytes())
(target / 'core.mjs').write_bytes((root / 'src/core.mjs').read_bytes())
print('Reviewed school runtime prepared; no credentials or access code copied')
