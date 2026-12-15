"""Stufe 4 (Design-Pruefung): Kopie von stufe2/sim_stufe2.py mit weicher Bremse (SOFT_N) und Faustregel-Spieler (policy=speed).
Sonnensegel - unabhaengige Wirtschaftssimulation, Stufe 2 (Gameplay-Pruefung).

Eigenes Skript, nur aus 01-gameplay.md (Fassung 2) abgeleitet, NICHT aus sim_stufe1.py.
Andere Kaufstrategie als Stufe 1: zielorientiert. Der Spieler hat immer ein Ziel
(naechstes Projekt bzw. naechste Phase-5-Verbesserung) und kauft nur, was die Zeit bis
zu diesem Ziel verkuerzt (inklusive der Kosten des Kaufs selbst).

Aufruf:  python3 sim_stufe2.py            (Bericht fuer Stern 1 und alle 7 Sterne)
"""
import math, sys

GROW = 1.15
FLUX1 = 9100.0           # W/m2 auf der Merkurbahn
AREA1 = 4.2e22           # m2 Kugel Merkurbahn
MERKUR = 3.3e20          # t
VORMERKEN = True
RING_DYN = False
KAL_CAP = False
HOLD11 = False
SCALE_AB = False
HUB_E = 3e7               # J je Tonne (Stern 7, Vorschlag)
REP_CAP = 0.8            # hoechster Anteil der Leistung fuer Replikation
REP_E = 0.0              # J je replizierter Fabrik (0 = Fassung 2)
RING11_AKT = False       # Stufe 4: Schlussakt beginnt automatisch mit Ring 11
KF_KLUG = False
ZERFALL_DECKEL = False
AKT5 = False             # Stufe 4: Schlussakt = Ring 11 geschlossen UND Rest bei 0 % in 5 min (auch fuer feste Regler)
KOPIERFEHLER = 0.0       # Stufe 4 Variante C: Anteil fehlerhafter Kopien = k * 0.7^rk * Regler^2
PATCH_F0 = False
TAP12 = False
THIN_AUTO = False      # Kernkorrektur M3: vorgemerkte Merkurbahn kauft Duennfilm mit (auch offline)
TRACE = False
SOFT_N = 0               # 0 = harte 80-%-Bremse (Fassung 3), >0 = weiche Bremse (Stufe 4)
RING1 = 2.4e6             # m2 Flaeche nach Ring 1
ERZ, ABB = 0.12, 2.0     # Fassung 2; Vorschlag Stufe 2 siehe 02-pruefung.md

# Gebaeude: name, kosten J, kosten t, Leistung W, Phase
GEN = [("Solarzelle", 10, 0, 1, 1), ("Paneelfluegel", 120, 0, 6, 1), ("Kleinsatellit", 1500, 0, 35, 1),
       ("Stationsmodul", 2e4, 0, 200, 2), ("Spiegelsegel", 3e5, 0, 1200, 2),
       ("Mondkraftwerk", 5e6, 300, 8e3, 3)]
MAS = [("Regolith-Rover", 1.5e5, 0.05, 3), ("Massentreiber", 3e6, 0.8, 3),
       ("Erzschlepper", 8e7, ERZ, 4), ("Abbauschwarm", 2.5e9, ABB, 4)]
FAB = (5e7, 5e3)
KAL = (1e8, 2e4)
# Verbesserungen: name, J, t, phase, art, wert, auto-Stufe (0 = keine)
UPG = [("Antireflexschicht", 2e3, 0, 1, "emul", 2), ("Mehrfachzellen", 1.5e5, 0, 2, "emul", 2),
       ("Wartungsdrohne", 1e6, 0, 2, "auto", 1),
       ("Diamantbohrer", 3e7, 0, 3, "mmul", 2), ("Supraleiter", 2e8, 0, 3, "emul", 2),
       ("Stationsleitstand", 5e7, 0, 3, "auto", 2),
       ("Fertigung II", 5e9, 0, 4, "fmul", 3), ("Fusionsantrieb", 2e10, 0, 4, "mmul", 3),
       ("Duennfilm", 5e10, 0, 4, "rho", 0.004), ("Logistik-KI", 1e10, 0, 4, "auto", 3)]
# Phase 5 (Kosten x Leuchtkraft des Sterns)
UPG5 = [("Selbstreplikation", 8e10, "rep", 1), ("Fertigung III", 2e11, "fmul", 3),
        ("Replikator II", 8e11, "rk", 1), ("Schwarmsteuerung", 1e12, "auto", 4),
        ("Bessere Zellen", 1e15, "eta", 0.35), ("Replikator III", 1e16, "rk", 1),
        ("Replikator IV", 1e19, "rk", 1), ("Graphenfolie", 1e19, "rho", 0.0015),
        ("Fertigung IV", 1e21, "fmul", 3), ("Replikator V", 1e22, "rk", 1),
        ("Bessere Zellen II", 1e23, "eta", 0.5)]
PROJ = {1: (1.5e5, 0), 2: (6e7, 0), 3: (8e8, 5e4), 4: (1.2e11, 3e5)}

# Sterne: L, Fluss W/m2, Materialquelle t, Sonderregel
STARS = {
    1: dict(name="Sonne", L=1, flux=FLUX1, src=MERKUR, rule=None),
    2: dict(name="Roter Zwerg", L=0.04, flux=FLUX1, src=1e20, rule="fackeln"),
    3: dict(name="Oranger Zwerg", L=0.3, flux=FLUX1, src=3e19, rule=None),
    4: dict(name="Doppelstern", L=2.0, flux=FLUX1, src=6e20, rule=None),
    5: dict(name="Weisser Stern", L=25, flux=FLUX1 / 4, src=3e22, rule=None),
    6: dict(name="Blauer Riese", L=1000, flux=FLUX1, src=3e23, rule="verschleiss"),
    7: dict(name="Roter Riese", L=3000, flux=FLUX1, src=2e24, rule="hub"),
}


def ms(n):
    b = sum(1 for t in (10, 25, 50, 100) if n >= t)
    if n >= 150: b += (n - 100) // 50
    return 2 ** b


def run(star=1, bonus=1.0, profil="aktiv", policy="auto", f_fix=0.95, switch_s=300,
        rueckbau="masse", visit=600, tmax=72 * 3600, karte=(), wind=0.6, log=False, erst=600):
    st = STARS[star]; L = st["L"]; flux = st["flux"]
    target = L * FLUX1 * AREA1 / flux            # Flaeche bei gleichem Fluss ~ L
    rq = (target / RING1) ** (1 / 11)
    rings = [target * rq ** (k - 11) for k in range(12)]
    src = st["src"]
    rbon = math.sqrt(bonus)
    E = M = A = 0.0; ph = 1; F = 0.0; nF = 0; kal = 0; Fmass = 0.0; mined = 0.0
    gn = [1, 0, 0, 0, 0, 0]; mn = [0, 0, 0, 0]
    emul = mmul = fmul = 1.0; rho = 0.010; eta = 0.25; rep = False; rk = 0; auto = 0; f = 0.0
    hebe = 0
    own = set(); t = 0; tph = {1: 0}; tring = []; buys = []; flare_until = -1
    if "schnellstart" in karte: ph = 3; tph[3] = 0; gn = [10, 10, 10, 10, 10, 0]
    if "drohnen" in karte: auto = 2
    if "folie" in karte: rho = 0.004
    act_until = 0 if profil == "aktiv" else erst  # gelegentlich: erste Sitzung aktiv
    rbk_done = False
    dyn_set = False
    if policy == "auto":
        policy, f_fix = ("balance", 0.9) if REP_E > 0 else ("schalten", 0.95)
    holding = False

    def Pgen(g=None, em=None):
        g = g or gn; em = em or emul
        return sum(GEN[i][3] * g[i] * ms(g[i]) for i in range(6)) * em * bonus

    def Pswarm(a=None, k=None):
        a = A if a is None else a; k = kal if k is None else k
        if KAL_CAP: return a * flux * min(0.5, eta * (1 + 0.05 * k))   # Wirkungsgrad nie ueber 50 %
        return a * flux * eta * (1 + 0.05 * k)

    def PM(m=None, mm=None):
        m = m or mn; mm = mm or mmul
        return sum(MAS[i][2] * m[i] * ms(m[i]) for i in range(4)) * mm * bonus

    def fr():
        return fmul * bonus  # m2/s je Fabrik

    while t < tmax:
        active = profil == "aktiv" or t < act_until or (profil == "gelegentlich" and t % visit == 0)
        P = Pgen() + Pswarm()
        mult = 1.0
        if profil == "aktiv" or t < act_until:
            per = 150 if st["rule"] == "fackeln" else 300
            if t >= 120 and (t - 120) % per == 0: flare_until = t + 15
            if t < flare_until: mult = 10 if st["rule"] == "fackeln" else 7
        if st["rule"] == "puls" and ph == 5:
            mult *= 1 + 0.3 * math.sin(2 * math.pi * t / 60)
        tap = 3 * (0.25 + 0.01 * P) if (t < 1200 and (not TAP12 or ph <= 2) and (profil == "aktiv" or t < act_until)) else 0
        E += P * mult + tap
        M += PM()
        # Fabriken
        holding = (not active) and (A >= target * 0.999 or (HOLD11 and ph == 5 and A >= rings[10]))
        if ph >= 4 and F > 0 and not holding:
            out = F * fr()
            if ph == 4:
                need = out * rho
                k = min(1.0, M / need) if need > 0 else 0
                M -= need * k; A += out * k
            else:
                ff = f if rep else 0.0
                w = 120 * 0.7 ** rk
                sail = out * (1 - ff)
                newF = F * 1.0 * ff * rbon / w
                if KOPIERFEHLER:                    # Stufe 4, Variante C: Kopierfehler steigen mit dem Regler
                    newF *= max(0.0, 1 - KOPIERFEHLER * 0.7 ** rk * ff * ff)
                if REP_E > 0 and newF > 0:          # Vorschlag: neue Fabriken kosten Energie aus der laufenden Leistung
                    need_e = newF * REP_E
                    B = REP_CAP * P * mult
                    if SOFT_N:                      # Stufe 4: weiche Bremse, glattes Minimum
                        sp = (1 + (need_e / B) ** SOFT_N) ** (-1 / SOFT_N) if B > 0 else 0.0
                        newF *= sp; need_e *= sp
                    elif need_e > B:
                        newF = B / REP_E; need_e = B
                    E -= need_e
                kg = sail * rho + newF * w * rho
                cap = src - mined
                if st["rule"] == "nachschub":
                    cap = min(cap, PM() * 1000 * 100 ** hebe)
                if kg > cap and kg > 0:
                    s = cap / kg; sail *= s; newF *= s; kg = cap
                if st["rule"] == "hub" and kg > 0:    # Stern 7: Material aus dem Gasriesen kostet Energie
                    afford = max(0.0, E) / HUB_E
                    if kg > afford:
                        sc = afford / kg; sail *= sc; newF *= sc; kg = afford
                    E -= kg * HUB_E
                mined += kg; F += newF; Fmass += newF * w * rho
                A += sail
                if st["rule"] == "wind": A -= A * wind / 60
                if st["rule"] == "verschleiss" and F > nF and rep and f > 0 and not holding:
                    # Stern 6: replizierte Fabriken zerfallen, solange repliziert wird; ihr Material kehrt zurueck
                    lost = min(F - nF, F * wind / 60)
                    if ZERFALL_DECKEL:                 # Stufe 4: Zerfall nie mehr als die Haelfte der neu replizierten Fabriken
                        lost = min(lost, 0.5 * newF)
                    F -= lost; mined = max(0.0, mined - lost * 120 * 0.7 ** rk * rho)
        # Ring 12 nie offline
        if not active and A >= target * 0.999:   # Ring 12 schliesst nie offline
            A = target * 0.999
        if HOLD11 and active and ph == 5 and len(tring) >= 11 and act_until < t:
            act_until = t + 900                   # Besuch nach Ring 11: Spieler bleibt fuer den Schlussakt
        if HOLD11 and not active and ph == 5 and len(tring) >= 11 and A > rings[10] * 1.0001:
            A = rings[10] * 1.0001
        if RING_DYN and ph == 5 and not dyn_set:    # Vorschlag: Ring 1 = 10-fache Startflaeche der Phase 5
            dyn_set = True; r1 = max(10 * A, 1e5); rq = (target / r1) ** (1 / 11)
            rings = [target * rq ** (k - 11) for k in range(12)]
            tring = []
        while len(tring) < 12 and A >= rings[len(tring)] * (1 - 1e-12):
            tring.append(t)
        if A >= target:
            return res(locals())
        # Rueckbau: wenn Quelle leer und noch nicht fertig
        cap_left = src - mined
        if ph == 5 and rep and cap_left <= src * 1e-9 and not rbk_done and A < target and active:
            if rueckbau == "masse":
                A += Fmass / rho
            elif rueckbau == "baukosten":
                A += F * 120 * 0.7 ** rk
            else:
                return res(locals(), stuck=True)
            F = 0; Fmass = 0; rbk_done = True
            if A >= target:
                A = target; tring += [t] * (12 - len(tring)); return res(locals())
        if rbk_done and A < target and F == 0:
            return res(locals(), stuck=True)
        # Regler
        if rep and (active or (PATCH_F0 and f == 0.0 and policy == 'fix')):
            if policy == "fix":
                f = 0.0 if (RING11_AKT and len(tring) >= 11) or (AKT5 and len(tring) >= 11 and F * fr() * 300 >= target - A) else f_fix
            elif policy == "speed" and REP_E > 0:
                # Faustregel-Spieler: Regler so hoch, dass die Replikationsgeschwindigkeit f_fix nicht unterschreitet
                w = 120 * 0.7 ** rk
                B = REP_CAP * (Pgen() + Pswarm())
                n = SOFT_N or 50
                # s = (1+(D/B)^n)^(-1/n) >= f_fix  <=>  D/B <= (f_fix^-n - 1)^(1/n)
                x = (f_fix ** (-n) - 1) ** (1 / n)
                if (switch_s and F * fr() * switch_s >= target - A and (not AKT5 or len(tring) >= 11)) or (RING11_AKT and len(tring) >= 11):   # Schlussakt
                    x = 0.0
                f = min(0.95, round(x * B * w / max(F * rbon * REP_E, 1e-9) / 0.05) * 0.05)
                if KOPIERFEHLER and KF_KLUG:       # kluger Spieler: nie ueber das Fehler-Optimum 1/sqrt(3k)
                    f = min(f, round((3 * KOPIERFEHLER * 0.7 ** rk) ** -0.5 / 0.05) * 0.05)
                f = max(0.05, f) if x > 0 else 0.0
            elif policy == "balance" and REP_E > 0:
                # Spieler stellt den Regler so, dass die Replikation einen Anteil 'f_fix' der Leistung nutzt
                w = 120 * 0.7 ** rk
                rest = target - A
                if F * fr() * switch_s >= rest:
                    f = 0.0
                else:
                    f = min(0.95, f_fix * (Pgen() + Pswarm()) * w / max(F * rbon * REP_E, 1e-9))
            else:
                rest = target - A
                need_mat = rest * rho
                if F * fr() * switch_s >= rest or (src - mined) < need_mat * 1.05:
                    f = 0.0
                else:
                    f = 0.95
        elif rep and auto >= 4 and policy in ("schalten", "balance"):
            rest = target - A
            if F * fr() * switch_s >= rest: f = 0.0
        # Kaeufe
        if active or auto > 0:
            n = 0
            while n < 200:
                n += 1
                did = shop(locals(), active)
                if not did: break
                # Rueckschreiben (shop veraendert dict)
                (E, M, ph, gn, mn, F, nF, kal, emul, mmul, fmul, rho, eta, rep, rk, auto, f, hebe, Fmass) = did
                buys.append(t)
                if ph not in tph: tph[ph] = t
        if TRACE and ph==5 and t % 600 == 0 and t < 6*3600+7200: print('py t=%.2fh F=%.3g A=%.3g E=%.3g P=%.3g M=%.3g f=%.2f rep=%s own5=%s fmul=%g rk=%d auto=%d'%(t/3600,F,A,E,Pgen()+Pswarm(),M,f,rep,sorted(o for o in own if o in [u[0] for u in UPG5]),fmul,rk,auto))
        t += 1
    return res(locals(), stuck=True)


def res(d, stuck=False):
    return dict(t=d["t"], tph=d["tph"], rings=d["tring"], buys=d["buys"], stuck=stuck,
                cov=d["A"] / d["target"], mined=d["mined"] / d["src"], F=d["F"])


def shop(d, active):
    """Ein Kauf nach Zielregel. Gibt neuen Zustand zurueck oder None."""
    E, M, ph = d["E"], d["M"], d["ph"]
    gn, mn = list(d["gn"]), list(d["mn"])
    F, nF, kal = d["F"], d["nF"], d["kal"]
    emul, mmul, fmul, rho, eta = d["emul"], d["mmul"], d["fmul"], d["rho"], d["eta"]
    rep, rk, auto, f, hebe, Fmass = d["rep"], d["rk"], d["auto"], d["f"], d["hebe"], d["Fmass"]
    own, bonus, L, A, flux, star = d["own"], d["bonus"], d["L"], d["A"], d["flux"], d["star"]
    st = STARS[star]
    Pgen, Pswarm, PM = d["Pgen"], d["Pswarm"], d["PM"]
    P = Pgen() + Pswarm(); pm = PM()
    state = lambda: (E, M, ph, gn, mn, F, nF, kal, emul, mmul, fmul, rho, eta, rep, rk, auto, f, hebe, Fmass)

    def allowed(kind, phase_of=None):
        if active: return True
        if kind == "proj": return True                       # vorgemerkt
        if VORMERKEN and ph < 5: return False                # vorgemerktes Projekt sperrt Auto-Kaeufe
        if kind == "gen": return auto >= 2 or (auto >= 1 and phase_of == 1)
        if kind in ("mas", "fab", "kal"): return auto >= 3
        if kind in ("upg", "upg5", "hebe"): return auto >= 4
        return False

    # --- Phase 5: alle Verbesserungen der Reihe nach, sobald bezahlbar
    if ph == 5:
        for nm, c, kind, v in UPG5:
            if nm in own: continue
            if not (SCALE_AB and c < 1e15): c = c * L   # Vorschlag: erste vier Phase-5-Kaeufe nicht skalieren
            if E >= c and (allowed("upg5") or (PATCH_F0 and kind == "rep")):
                E -= c; own.add(nm)
                if kind == "rep": rep = True
                elif kind == "fmul": fmul *= v
                elif kind == "rk": rk += 1
                elif kind == "auto": auto = max(auto, v)
                elif kind == "eta": eta = v
                elif kind == "rho": rho = v
                return state()
            break  # nur die naechste in Kostenreihenfolge
        if st["rule"] == "nachschub" and hebe < 6:
            c = 1e14 * 1000 ** hebe
            if E >= c and allowed("hebe"):
                E -= c; hebe += 1; return state()
        # Kalibrierstation als Nebenkauf
        cE, cM = KAL[0] * GROW ** kal, KAL[1] * GROW ** kal
        if E >= cE and M >= cM and cE < 0.05 * E and allowed("kal"):
            E -= cE; M -= cM; kal += 1; return state()
        # Masse-Gebaeude nur fuer Kalibrierstationen bzw. Nachschub (Stern 7)
        if st["rule"] == "nachschub" or (cM > M and active):
            best = None
            for i, (nm, c, r, p) in enumerate(MAS):
                cc = c * GROW ** mn[i]
                if E >= cc and cc < 0.02 * E:
                    best = i; break
            if best is not None and allowed("mas"):
                E -= MAS[best][1] * GROW ** mn[best]; mn[best] += 1; return state()
        return None

    # --- Phasen 1-4: Ziel = Projekt
    gE, gM = PROJ[ph]
    if ph == 4 and "Duennfilm" not in own:
        gE += 5e10
    mcons = F * fmul * bonus * rho if ph == 4 else 0.0

    def T(E_, M_, P_, pm_):
        te = max(0.0, gE - E_) / max(P_, 1e-12)
        net = pm_ - mcons
        tm = 0.0 if M_ >= gM else ((gM - M_) / net if net > 1e-12 else 1e12)
        return max(te, tm)

    T0 = T(E, M, P, pm)
    if THIN_AUTO and not active and ph == 4 and "Duennfilm" not in own and E >= 3e10:
        E -= 3e10; own.add("Duennfilm"); rho = 0.004
        return state()
    # Projekt selbst
    if E >= PROJ[ph][0] and M >= PROJ[ph][1] and (ph != 4 or "Duennfilm" in own):
        E -= PROJ[ph][0]; M -= PROJ[ph][1]; ph += 1
        return state()
    horizon = min(T0, 1800)
    cands = []
    for i, (nm, c, cm, w, p) in enumerate(GEN):
        if p > ph: continue
        cE, cM = c * GROW ** gn[i], cm * GROW ** gn[i]
        if E < cE or M < cM or not allowed("gen", p): continue
        g2 = list(gn); g2[i] += 1
        cands.append((T(E - cE, M - cM, Pgen(g2) + Pswarm(), pm), "g", i, cE, cM))
    for i, (nm, c, r, p) in enumerate(MAS):
        if p > ph: continue
        cE = c * GROW ** mn[i]
        if E < cE or not allowed("mas"): continue
        m2 = list(mn); m2[i] += 1
        cands.append((T(E - cE, M, P, PM(m2)), "m", i, cE, 0))
    for j, (nm, c, cm, p, kind, v) in enumerate(UPG):
        if nm in own or p > ph or E < c or not allowed("upg"): continue
        if kind == "emul": Tn = T(E - c, M, Pgen(None, emul * v) + Pswarm(), pm)
        elif kind == "mmul": Tn = T(E - c, M, P, PM(None, mmul * v))
        elif kind == "fmul": Tn = T(E - c, M, P + F * fmul * (v - 1) * bonus * flux * eta * horizon / 2, pm) if F > 0 else 1e18
        elif kind == "rho": Tn = T(E - c + 5e10, M, P, pm) if c <= E else 1e18  # Pflicht, Ziel enthaelt es
        elif kind == "auto": Tn = T0 * 1.1 if c < 0.3 * max(E, 1) else 1e18  # Komfort, kleiner Aufpreis ok
        cands.append((Tn, "u", j, c, 0))
    if ph >= 4:
        cE, cM = FAB[0] * GROW ** nF, FAB[1] * GROW ** nF
        if E >= cE and M >= cM and allowed("fab"):
            gain = fmul * bonus * flux * eta * horizon / 2
            cands.append((T(E - cE, M - cM, P + gain, pm - fmul * bonus * rho), "f", 0, cE, cM))
        cE, cM = KAL[0] * GROW ** kal, KAL[1] * GROW ** kal
        if E >= cE and M >= cM and allowed("kal"):
            cands.append((T(E - cE, M - cM, P + 0.05 * Pswarm(None, 0), pm), "k", 0, cE, cM))
    if not cands: return None
    cands.sort(key=lambda c: c[0])
    pick = None
    for Tn, kind, i, cE, cM in cands:
        if not active and kind != "u":   # Automatisierung: nur wenn Preis <= 10 % des Vorrats
            if cE > 0.1 * E: continue
        elif kind == "u" and UPG[i][4] in ("auto", "rho"):
            if Tn > T0 * 1.1 + 1: continue
        elif Tn >= T0 * 0.999:
            continue
        pick = (Tn, kind, i, cE, cM); break
    if pick is None: return None
    Tn, kind, i, cE, cM = pick
    E -= cE; M -= cM
    if kind == "g": gn[i] += 1
    elif kind == "m": mn[i] += 1
    elif kind == "f": F += 1; nF += 1; Fmass += 120 * rho
    elif kind == "k": kal += 1
    else:
        nm, c, cm, p, k2, v = UPG[i]; own.add(nm)
        if k2 == "emul": emul *= v
        elif k2 == "mmul": mmul *= v
        elif k2 == "fmul": fmul *= v
        elif k2 == "rho": rho = v
        elif k2 == "auto": auto = max(auto, v)
    return state()


def gaps(buys, lim=180):
    out = []
    for a, b in zip(buys, buys[1:]):
        if b - a >= lim: out.append((round(a / 60, 1), round((b - a) / 60, 1)))
    return out


def m(x): return None if x is None else round(x / 60, 1)


if __name__ == "__main__":
    for prof in ("aktiv", "gelegentlich"):
        r = run(1, 1.0, prof)
        print("Stern 1", prof, "Ende", m(r["t"]), "stuck", r["stuck"], "Phasen", {k: m(v) for k, v in r["tph"].items()},
              "Merkur %.0f%%" % (100 * r["mined"]))
        print("   Ringe", [m(x) for x in r["rings"]])
        print("   Pausen >=3 min (Start, Dauer)", gaps(r["buys"]))


def fassung(n):
    """2 = Werte aus 01-gameplay.md Fassung 2, 3 = Vorschlaege der Pruefung (Stufe 2)."""
    global RING1, REP_E, RING_DYN, SCALE_AB, KAL_CAP, HOLD11
    if n == 2:
        REP_E = 0.0; RING_DYN = False; SCALE_AB = False; KAL_CAP = False; HOLD11 = False
        MAS[2] = ("Erzschlepper", 8e7, 0.12, 4); MAS[3] = ("Abbauschwarm", 2.5e9, 2.0, 4)
        PROJ[4] = (1.2e11, 3e5); UPG[8] = ("Duennfilm", 5e10, 0, 4, "rho", 0.004)
        UPG5[0] = ("Selbstreplikation", 8e10, "rep", 1); RING1 = 2.4e6
    else:
        MAS[2] = ("Erzschlepper", 8e7, 5, 4); MAS[3] = ("Abbauschwarm", 2.5e9, 60, 4)
        PROJ[4] = (6e10, 3e5); UPG[8] = ("Duennfilm", 3e10, 0, 4, "rho", 0.004)
        UPG5[0] = ("Selbstreplikation", 0.0, "rep", 1); RING1 = 1e5
        REP_E = 1e8; RING_DYN = True; SCALE_AB = True; KAL_CAP = True; HOLD11 = True
