"""The four files that differ between this repository and system/ in the website's repository."""
import re, sys
here, there = sys.argv[1], sys.argv[2]
read = lambda p: open(p, encoding='utf-8').read()
def write(p, s): open(p, 'w', encoding='utf-8', newline='').write(s)
def swap(s, a, b):
    assert s.count(a) == 1, f'expected once: {a}'
    return s.replace(a, b)
# The website must not type-check the system's files.
ts = read(f'{there}/tsconfig.json')
if '"system"' not in ts: write(f'{there}/tsconfig.json', swap(ts, '"exclude": ["node_modules"]', '"exclude": ["node_modules", "system"]'))
# Checks run from the root of a repository, for changes to the system only.
ci = read(f'{here}/.github/workflows/ci.yml')
ci = swap(ci, 'name: Checks', 'name: System checks')
ci = re.sub(r'# Runs on.*\non: .*', "# Render deploys the system only after these pass. Changes to the website alone do not run them.\non:\n  pull_request: { paths: [system/**, .github/workflows/system.yml] }\n  push: { branches: [main, claude/kbbf-system], paths: [system/**, .github/workflows/system.yml] }\n  workflow_dispatch: {}", ci, count=1)
ci = swap(ci, 'permissions: { contents: read }', 'permissions: { contents: read }\ndefaults: { run: { working-directory: system } }')
ci = ci.replace('cache: npm }', 'cache: npm, cache-dependency-path: system/package-lock.json }')
ci = swap(ci, 'run: docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:v8.24.3 git /repo', 'run: mkdir /tmp/scan && git archive HEAD . | tar x -C /tmp/scan && docker run --rm -v /tmp/scan:/repo -w /repo ghcr.io/gitleaks/gitleaks:v8.24.3 dir .')
write(f'{there}/.github/workflows/system.yml', ci)
r = read(f'{here}/render.yaml')
r = swap(r, '    runtime: node\n', '    runtime: node\n    rootDir: system\n    branch: main\n')
r = swap(r, '      - { key: DATABASE_URL', '      - { key: MAIN_SITE, value: https://www.iamkenyanbyblood.org }\n      - { key: DATABASE_URL')
write(f'{there}/system/render.yaml', r)
# The scan reads files here, not history, so known test passwords are named by file and line.
lines, out = read(f'{here}/.gitleaksignore').splitlines(), [ '# Invented passwords typed by the tests for invented people. Exact lines only, so anything new is still caught.' ]
known = ('mlima-kenya-theluji-4', 'samaki-mchele-jua-9', 'tembo-anaruka-juu-5', 'ndizi-tamu-barabara')
for f in sorted({l.split(':')[1] for l in lines if not l.startswith('#')}):
    out += [f'{f}:generic-api-key:{n}' for n, t in enumerate(read(f'{there}/system/{f}').splitlines(), 1) if any(k in t for k in known)]
write(f'{there}/system/.gitleaksignore', '\n'.join(out) + '\n')
