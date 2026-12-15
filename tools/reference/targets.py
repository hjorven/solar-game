"""Golden targets for tests/balance/golden.test.ts from the corrected reference script.
sim_ref.py = sim/stufe4/sim_stufe4.py plus the fixes found in the core review (bau/kernpruefung.md):
PATCH_F0 (replication unlocked offline, dial set at once), TAP12 (taps only in phases 1-2),
THIN_AUTO (queued Mercury project buys Thin Film, also offline).
Run: python3 tools/reference/targets.py   (about 30 s)"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim_ref as s

s.fassung(3); s.AKT5 = True; s.ZERFALL_DECKEL = True; s.TAP12 = True; s.PATCH_F0 = True; s.THIN_AUTO = True


def ende(r):
    akt = (r['t'] - r['rings'][10]) / 60 if len(r['rings']) > 10 else 0
    return r['t'] / 60 + max(0.0, 5 - akt)  # minimum act of 5 min


m = lambda x: round(x / 60, 1)
r = s.run(1, 1, 'aktiv', policy='fix', f_fix=0.65)
print('star 1 active 65 %%: end %.1f min' % ende(r), 'phases', {k: m(v) for k, v in r['tph'].items()},
      'rings', [m(x) for x in r['rings']], 'Mercury %.3f' % r['mined'])
for f in (0.7, 0.95):
    print('casual dial', f, '%.1f min' % ende(s.run(1, 1, 'gelegentlich', policy='fix', f_fix=f)))
for f in (0.5, 0.7):
    r = s.run(1, 1, 'gelegentlich', policy='fix', f_fix=f, visit=10800, erst=1200, tmax=72 * 3600)
    print('daily dial', f, '%.2f h' % (r['t'] / 3600), 'ring 11 %.2f h' % (r['rings'][10] / 3600))
GRID = [round(0.30 + 0.05 * i, 2) for i in range(14)]
print('bonus x8 best', min((ende(s.run(1, 8.0, 'aktiv', policy='fix', f_fix=f)), f) for f in GRID))
seeds = 0
for st in range(1, 8):
    bon = 1 + 0.1 * seeds; seeds += 12
    b = min((ende(s.run(st, bon, 'aktiv', policy='fix', f_fix=f)), f) for f in GRID)
    sp = ende(s.run(st, bon, 'aktiv', policy='speed', f_fix=0.99))
    print('star', st, 'best %.1f min at %.2f' % b, '| rule of thumb %.1f min' % sp, '(star 4 = one star L 2 in the script)' if st == 4 else '')
