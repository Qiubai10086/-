"""Export the reviewed web tree only; bind the unchanged production origin."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://yqj4mzcwa94s.meoo.info'
ALLOWED = {'.dockerignore', 'README.md', 'account-book.mjs', 'account-sidebar.mjs', 'app.mjs',
           'classrooms-data.mjs', 'classrooms.mjs', 'connectivity.py', 'core.mjs',
           'diagnostics.html', 'exam-calendar.mjs', 'exams.mjs', 'grade-model.mjs', 'grade-view.mjs', 'grades.css', 'icon.svg', 'index.html', 'fonts/geist-latin-variable.woff2', 'fonts/OFL.txt',
           'manifest.webmanifest', 'mise.lock', 'mise.toml', 'odometer.mjs',
           'requirements.txt', 'schedule-axis.mjs', 'query-cache.mjs', 'query-refresh.mjs', 'server.py', 'style.css',
           'theme.js', 'timetable-changes.mjs', 'timetable.mjs', 'vendor/classroom_client.py',
           'vendor/exams_client.py', 'vendor/grades_client.py', 'vendor/school_auth.py',
           'vendor/school_protocol.py', 'vendor/timetable_client.py'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ref', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    target = Path(args.output).resolve()
    if not target.is_relative_to((ROOT / '.local/tmp').resolve()) or target.exists():
        raise SystemExit('Use a new directory inside this project .local/tmp')
    commit = subprocess.check_output(['git', 'rev-parse', '--verify',
                                      args.ref + '^{commit}'], cwd=ROOT, text=True).strip()
    names = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only',
                                     commit, 'web'], cwd=ROOT, text=True).splitlines()
    # Native school clients are bundled into the APK, never served/deployed by
    # the website. Keep its explicit resource allowlist unchanged.
    names = [name for name in names if not name.startswith('web/native/')]
    relative = [name.removeprefix('web/') for name in names]
    if not set(relative).issubset(ALLOWED) or 'server.py' not in relative:
        raise SystemExit('Unexpected web files; review before exporting')
    target.mkdir(parents=True)
    manifest = {'sourceCommit': commit, 'origin': ORIGIN, 'files': []}
    for name, rel in zip(names, relative):
        data = subprocess.check_output(['git', 'show', f'{commit}:{name}'], cwd=ROOT)
        if rel == 'server.py':
            placeholder = b"PUBLIC_ORIGIN = 'https://classroom.example.invalid'"
            production = ("PUBLIC_ORIGIN = '" + ORIGIN + "'").encode()
            if data.count(placeholder) == 1:
                data = data.replace(placeholder, production)
            elif data.count(production) != 1:
                raise SystemExit('Unreviewed server origin binding')
        dest = target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        manifest['files'].append({'path': rel, 'bytes': len(data),
                                  'sha256': hashlib.sha256(data).hexdigest()})
    manifest['configurationOnly'] = 'PUBLIC_ORIGIN bound to the same domain as v14; no school/API logic change'
    target.with_name(target.name + '-manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'commit': commit, 'files': len(names), 'output': str(target)},
                     ensure_ascii=False))


if __name__ == '__main__':
    main()
