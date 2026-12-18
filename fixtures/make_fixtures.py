"""Shared constants for the fictional case files. The case folders are built by make_cases.py.

Every person, cause number and event in the sample data is made up, and every page carries the
FICTIONAL footer below so nothing can pass for a real record.

Run: python fixtures/make_fixtures.py   (same as `pnpm fixtures`: rebuilds every folder and answer key)
"""
import os
import sys

FOOTER = 'FICTIONAL TEST DOCUMENT - Expunction AI sample data - not a real record'


def wrap(text, n):
    out, cur = [], ''
    for w in text.split():
        if len(cur) + len(w) + 1 > n:
            out.append(cur)
            cur = w
        else:
            cur = (cur + ' ' + w).strip()
    if cur:
        out.append(cur)
    return out


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from make_cases import main
    main(sys.argv[1:])
