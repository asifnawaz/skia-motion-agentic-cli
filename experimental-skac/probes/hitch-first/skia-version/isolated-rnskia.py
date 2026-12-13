"""Rebuild only the QA Skia bridge, never a project dependency or Gradle output."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shlex
import shutil
import subprocess
import tempfile

p = argparse.ArgumentParser()
p.add_argument('variant', choices=['control', 'o2'])
p.add_argument('--dry-run', action='store_true', help='validate output paths without compiling')
p.add_argument('--pacing', choices=('hold','decline'), default='hold')
p.add_argument('--build-id',required=True,help='Local CMake Debug build subdirectory')
args = p.parse_args()
if not args.build_id.isalnum():
    p.error('Use the alphanumeric CMake build ID, not a path')
version = Path(__file__).resolve().parent
qa = version.parent.parent
src = version / 'package'
cmake = src / 'android/.cxx/Debug' / args.build_id / 'arm64-v8a'
out = Path(tempfile.mkdtemp(prefix=f'isolated-rnskia-{args.variant}-', dir=version))
print(out, flush=True)
compile_src = src
if args.pacing == 'decline':
    # Mirror only source includes and Android C++ sources. No shared package,
    # pnpm cache, flags, or device system settings are modified.
    compile_src = out / 'source'
    shutil.copytree(src / 'cpp', compile_src / 'cpp')
    shutil.copytree(src / 'android/cpp', compile_src / 'android/cpp')
    header = compile_src / 'cpp/rnskia/RNSkPacingPolicy.h'
    policy = header.read_text()
    a = '#if defined(__ANDROID__)\n    made.waitForPreviousWork = Scheduler::WaitForPreviousWork::kBeforePresent;'
    b = a.replace('kBeforePresent','kBeforeSubmit')
    assert policy.count(a)==1
    header.write_text(policy.replace(a,b))
old_src = str(qa / 'node_modules/react-native-skia')
assert json.loads((src / 'package.json').read_text())['version'] == '3.14.0'
cache = (cmake / 'CMakeCache.txt').read_text()
ninja = next(line.split('=', 1)[1] for line in cache.splitlines()
             if line.startswith('CMAKE_MAKE_PROGRAM:'))
rules = subprocess.check_output([ninja, '-t', 'commands', 'rnskia'], cwd=cmake, text=True)
rules = [shlex.split(line.replace(old_src, str(compile_src))) for line in rules.splitlines()]
objects = set()
tasks = []
for cmd in rules[:-1]:
    assert Path(cmd[0]).name == 'clang++' and '-c' in cmd and '-o' in cmd
    dest = Path(cmd[cmd.index('-o') + 1])
    assert dest.parts[0] == 'CMakeFiles' and '..' not in dest.parts
    assert Path(cmd[cmd.index('-c') + 1]).is_relative_to(compile_src)
    dependency = Path(cmd[cmd.index('-MF') + 1])
    assert dependency == Path(str(dest) + '.d')
    (out / dest).parent.mkdir(parents=True, exist_ok=True)
    objects.add(str(dest))
    assert not any(word.startswith('-O') for word in cmd)
    tasks.append(cmd + (['-O2'] if args.variant == 'o2' else []))

link = rules[-1]
assert link[:2] == [':', '&&'] and link[-2:] == ['&&', ':']
link = link[2:-2]
assert not any('wrap=' in word or 'probe' in word.lower() for word in link)
i = link.index('-o') + 1
assert Path(link[i]).name == 'librnskia.so'
link[i] = str(out / 'librnskia.so')
for i, word in enumerate(link):
    if word.startswith('..'):
        target = (cmake / word).resolve()
        assert target.is_relative_to(src / 'android/build/binaries') and target.is_file()
        link[i] = str(target)
    elif word.endswith('.o'):
        assert word in objects
    elif word.startswith('-Wl,-rpath,'):
        prefix = '-Wl,-rpath,'
        paths = word[len(prefix):].split(':')
        link[i] = prefix + ':'.join(str((cmake / path).resolve()) if path.startswith('..') else path for path in paths)
(out / 'commands.json').write_text(json.dumps([*tasks, link], indent=2))
if args.dry_run:
    raise SystemExit(0)
def run(cmd):
    subprocess.run(['nice', '-n', '10', *cmd], cwd=out, check=True)
with ThreadPoolExecutor(max_workers=2) as pool:
    list(pool.map(run, tasks))
run(link)
print('Bridge compiled without modifying the original build directory.', flush=True)
