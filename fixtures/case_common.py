"""Shared pieces for make_cases.py: dates, the per-client Case (file names, papers, facts) and pens."""
import os
import random
from datetime import date, timedelta

from case_data import ALIASES, sid, trn
from case_paper import BLACK, BLUE, Pen

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
          'November', 'December']


def d(iso):
    return date.fromisoformat(iso)


def mdy(iso):
    x = d(iso)
    return '%02d/%02d/%04d' % (x.month, x.day, x.year)


def long_date(iso):
    x = d(iso)
    return '%s %d, %d' % (MONTHS[x.month - 1], x.day, x.year)


def ordinal(n):
    return '%d%s' % (n, 'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th'))


def plus(iso, n):
    return (d(iso) + timedelta(days=n)).isoformat()


def last_first(name):
    parts = name.split()
    return '%s, %s' % (parts[-1].upper(), ' '.join(parts[:-1]).upper())


def short_statute(s):
    """'Penal Code § 31.03(e)(2)(A)' -> 'PC 31.03(e)(2)(A)', as officers and DPS write it."""
    s = s.replace('Health and Safety Code § ', 'HSC ').replace('Penal Code § ', 'PC ')
    return s


class Case:
    def __init__(self, c, root, plan):
        self.c = c
        self.id = c['id']
        self.dir = os.path.join(root, c['folder'], c['id'])
        self.plan = plan
        self.sid = sid(self.id)
        self.aliases = ALIASES.get(self.id)
        self.papers = []
        self._used = {}

    def rnd(self, *key):
        return random.Random(':'.join([self.id] + [str(k) for k in key]))

    def trn(self, k):
        return trn(self.id, k)

    def fname(self, base, ext='.pdf'):
        n = self._used.get(base, 0) + 1
        self._used[base] = n
        return base + ('' if n == 1 else '-%d' % n) + ext

    def path(self, file):
        return os.path.join(self.dir, file)

    def add(self, file, pages, doc_type, title, facts):
        self.papers.append({'file': file, 'pages': list(range(1, pages + 1)), 'docType': doc_type, 'title': title,
                            'facts': facts})

    def pen(self, role, k=0, caps=None):
        """The same person writes the same way on every paper of this client."""
        r = self.rnd('pen', role, k)
        hands = {'officer': ['ink', 'bradley', 'print', 'lucida'], 'jailer': ['print', 'ink', 'bradley', 'lucida'],
                 'magistrate': ['script', 'bradley', 'lucida', 'ink'], 'sign': ['mistral', 'script']}[role]
        hand = r.choice(hands)
        ink = r.choice([BLUE, BLACK]) if role != 'sign' else r.choice([BLUE, BLACK, BLUE])
        if caps is None:
            caps = role in ('officer', 'jailer') and hand != 'script'
        return Pen(hand, ink, self.id + role + str(k), slant=r.uniform(-0.05, 0.2), caps=caps, size=r.uniform(0.92, 1.08))


def fact(field, value, group=1, illegible=False):
    f = {'field': field, 'value': '' if illegible else value}
    if group != 1:
        f['group'] = group
    if illegible:
        f['illegible'] = True
    return f
