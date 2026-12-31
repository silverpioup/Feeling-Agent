"""Fetch pinned inference assets, resume partials and verify before use."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import threading
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

HERE = Path(__file__).resolve().parent
HOME = HERE.parent / 'engines'
MANIFEST = json.loads((HERE / 'local-files.json').read_text(encoding='utf8'))
CONNECTIONS = threading.BoundedSemaphore(6)


class NoRanges(Exception):
    pass


def parts(item, target, part):
    """Resume a whole-file prefix. Fetch the rest in bounded parallel ranges.

    Keep range names absolute so retrying after a crash during the join is
    safe. No range or provisional file is ever used by an engine.
    """
    size = item['size']
    width = 64 * 1024**2
    prefix = part.stat().st_size if part.exists() else 0
    if size - prefix <= width or size < 512 * 1024**2:
        return
    cache = part.with_name(target.name + '.ranges')
    cache.mkdir(parents=True, exist_ok=True)
    print('Resume', item['target'], prefix, '/', size, flush=True)

    def pull(start):
        end = min(start + width, size)
        path = cache / f'{start:012d}'
        failures = 0
        while failures < 16:
            offset = start + (path.stat().st_size if path.exists() else 0)
            try:
                if offset == end:
                    return path
                headers = {'Accept-Encoding': 'identity', 'Range': f'bytes={offset}-{end - 1}'}
                url = item['url']
                if failures and url.startswith('https://huggingface.co/') and '?' not in url:
                    url += '?download=true'
                with CONNECTIONS, httpx.stream('GET', url, follow_redirects=True,
                                               timeout=70, headers=headers) as result:
                    result.raise_for_status()
                    if result.status_code != 206:
                        raise NoRanges()
                    if result.headers.get('Content-Range') != f'bytes {offset}-{end - 1}/{size}':
                        raise NoRanges()
                    with path.open('ab') as out:
                        for block in result.iter_bytes(chunk_size=512 * 1024):
                            out.write(block)
                if path.stat().st_size == end - start:
                    print('Range', item['target'], start, end, flush=True)
                    return path
            except httpx.HTTPError as exc:
                # A dropped connection on a slow link still counts as progress.
                # Retry from the saved boundary. Never log signed redirect URLs.
                resumed = start + (path.stat().st_size if path.exists() else 0)
                failures = 1 if resumed > offset else failures + 1
                code = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
                print('Retry', item['target'], resumed, code, failures, flush=True)
                time.sleep(min(30, 2 ** (failures - 1)))
        raise RuntimeError('Cannot resume range for ' + item['target'])

    parallel = 3 if size > 4 * 1024**3 else 2 if size > 1024**3 else 1
    with ThreadPoolExecutor(max_workers=parallel) as pool:
        blocks = list(pool.map(pull, range(prefix, size, width)))
    with part.open('ab') as joined:
        for path in blocks:
            with path.open('rb') as source:
                shutil.copyfileobj(source, joined, length=2 * 1024**2)
            joined.flush()
            path.unlink()
    if not any(cache.iterdir()):
        cache.rmdir()


def checked(path, item):
    if not path.is_file() or path.stat().st_size != item['size']:
        return False
    h = hashlib.sha256() if 'sha256' in item else hashlib.sha1(
        b'blob %d\0' % item['size'], usedforsecurity=False)
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 ** 2), b''):
            h.update(block)
    return h.hexdigest() == item.get('sha256', item.get('git_id'))


def fetch(item):
    target = HOME / item['target']
    if checked(target, item):
        print('Verified', target.name, flush=True)
        return target
    part = target.with_name(target.name + '.part')
    target.parent.mkdir(parents=True, exist_ok=True)
    size = item['size']
    try:
        parts(item, target, part)
    except NoRanges:
        print('Falling back to single stream', item['target'], flush=True)
    with httpx.Client(follow_redirects=True, timeout=75, headers={'Accept-Encoding': 'identity'}) as client:
        for attempt in range(9):
            try:
                offset = part.stat().st_size if part.exists() else 0
                if offset < size:
                    headers = {'Range': f'bytes={offset}-'} if offset else {}
                    print('Fetching', item['target'], offset, '/', size, flush=True)
                    with CONNECTIONS, client.stream('GET', item['url'], headers=headers) as response:
                        response.raise_for_status()
                        if response.status_code == 206:
                            if not response.headers['Content-Range'].startswith(f'bytes {offset}-'):
                                raise ValueError('Server returned wrong byte range')
                        else:
                            offset = 0
                        with part.open('ab' if offset else 'wb') as f:
                            for block in response.iter_bytes(chunk_size=512 * 1024):
                                f.write(block)
                if checked(part, item):
                    part.replace(target)
                    print('Ready', item['target'], flush=True)
                    return target
                if part.stat().st_size >= size:
                    part.unlink()
                    raise ValueError('Integrity mismatch')
            except (ValueError, httpx.HTTPError) as e:
                # Signed redirects should not end up in logs.
                code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) else type(e).__name__
                print(item['target'], code, flush=True)
                time.sleep(min(30, 2 ** attempt))
    raise RuntimeError('Failed to fetch or verify ' + item['target'])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify', action='store_true', help='Only check the local files, without network activity.')
    parser.add_argument('packs', nargs='*', help='downloads, chat, speech or listen. Default all.')
    args = parser.parse_args()
    selected = [f for f in MANIFEST if not args.packs or f['target'].split('/')[0] in args.packs]
    if not selected:
        parser.error('Look up the pack names with --help')
    if args.verify:
        failures = [f['target'] for f in selected if not checked(HOME / f['target'], f)]
        if failures:
            raise SystemExit('Missing or mismatched files: ' + ', '.join(failures))
        print('Verified', len(selected), 'files', flush=True)
        return
    with ThreadPoolExecutor(max_workers=5) as pool:
        for path in pool.map(fetch, selected):
            if path.suffix != '.zip':
                continue
            with zipfile.ZipFile(path) as z:
                for info in z.infolist():
                    if info.is_dir():
                        continue
                    dest = HOME / 'llama' / Path(info.filename).name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    data = z.read(info)
                    if not dest.exists() or dest.read_bytes() != data:
                        dest.write_bytes(data)


if __name__ == '__main__':
    main()
