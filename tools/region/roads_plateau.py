"""PLATEAU の道路（tran、LOD1 の面）から、道路の中心線・幅・交差点を取り出す。

OpenStreetMap を使えないときの代わりの方法。面をまとめて塗り、細線化（スケルトン）して中心線にする。
分かること：道路の位置・形・全体の幅（歩道を含む道路の敷地）・つながり方
分からないこと：車線数・一方通行・信号・規制・道路の名前 → 幅から決める（推定）か、設定の roadCorrections・regulations で直す
"""
import collections
import glob
import math
import os
import re

import cv2
import numpy as np
from skimage.morphology import skeletonize

from regionlib import poslist

RES = 0.5  # 1画素 = 0.5m


def read_polys(src, proj):
    out = []
    for f in sorted(glob.glob(os.path.join(src, 'udx', 'tran', '*.gml'))):
        s = open(f, encoding='utf-8').read()
        for r in re.findall(r'<tran:Road .*?</tran:Road>', s, re.S):
            gid = re.search(r'gml:id="([^"]*)"', r).group(1); m = re.search(r'<tran:lod1MultiSurface>(.*?)</tran:lod1MultiSurface>', r, re.S)
            if m:
                for q in re.findall(r'<gml:Polygon.*?</gml:Polygon>', m.group(1), re.S):
                    out.append((gid, [poslist(t, proj) for t in re.findall(r'<gml:posList[^>]*>([^<]*)', q)]))
    return out


def inside(poly, x, z):
    c = False
    for i in range(len(poly)):
        a, b = poly[i - 1], poly[i]
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def mask_of(polys, zone, corr, pad):
    x0, z0, x1, z1 = zone; W, H = int((x1 - x0 + 2 * pad) / RES), int((z1 - z0 + 2 * pad) / RES); m = np.zeros((H, W), np.uint8); px = lambda P: np.round(np.array([((p[0] - x0 + pad) / RES, (p[1] - z0 + pad) / RES) for p in P]) * 16).astype(np.int32)
    for gid, R in polys:
        if gid in corr.get('excludeIds', []):
            continue
        t = np.zeros_like(m); cv2.fillPoly(t, [px(r) for r in R], 255, cv2.LINE_8, 4); m |= t
    for a in corr.get('fill', []):
        cv2.fillPoly(m, [px(a)], 255, cv2.LINE_8, 4)
    for a in corr.get('exclude', []):
        cv2.fillPoly(m, [px(a)], 0, cv2.LINE_8, 4)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    if corr.get('area'):
        t = np.zeros_like(m); cv2.fillPoly(t, [px(corr['area'])], 255, cv2.LINE_8, 4); m &= t
    # 道路に囲まれた小さなすき間（分離帯・交通島）は道路の一部とみなす
    n, lab, st, _ = cv2.connectedComponentsWithStats(255 - m, connectivity=4)
    for i in range(1, n):
        if st[i, 4] * RES * RES < corr.get('fillHoles', 900):
            m[lab == i] = 255
    return m


def graph(m, min_w):
    """細線 → 節点と辺。幅が min_w 未満の所は使わない"""
    m = (cv2.GaussianBlur(m, (0, 0), 3) > 127).astype(np.uint8); D = cv2.distanceTransform(m, cv2.DIST_L2, 5) * RES * 2; sk = skeletonize(m > 0); sk &= D >= min_w * 0.7; ys, xs = np.nonzero(sk); S = set(zip(xs.tolist(), ys.tolist()))
    nb = lambda p: [(p[0] + i, p[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1) if (i or j) and (p[0] + i, p[1] + j) in S]
    deg = {p: len(nb(p)) for p in S}; J = {p for p in S if deg[p] > 2}; lab = {}; cl = []
    for p in J:  # つながった分かれ目の画素は、1つの節点にする
        if p in lab:
            continue
        q = [p]; lab[p] = len(cl); C = []
        while q:
            a = q.pop(); C.append(a)
            for b in nb(a):
                if b in J and b not in lab:
                    lab[b] = len(cl); q.append(b)
        cl.append((sum(a[0] for a in C) / len(C), sum(a[1] for a in C) / len(C)))
    for p in S:
        if deg[p] == 1:
            lab[p] = len(cl); cl.append(p)
    E = []; used = set()
    for p in lab:
        for b in nb(p):
            if b in lab and lab[b] == lab[p] or (p, b) in used:
                continue
            path = [p, b]; used.add((p, b))
            while path[-1] not in lab:
                c = [q for q in nb(path[-1]) if q not in path[-3:]]
                far = [q for q in c if q in lab and lab[q] != lab[p]] or c
                if not far:
                    break
                path.append(far[0])
            if path[-1] in lab:
                used.add((path[-1], path[-2])); E.append([lab[p], lab[path[-1]], path])
    seen = set(); out = []
    for a, b, P in E:
        k = (min(a, b), max(a, b), len(P), tuple(sorted((P[len(P) // 2],))))
        if k not in seen:
            seen.add(k); out.append([a, b, P])
    return cl, out, D


def dp(P, eps):
    if len(P) < 3:
        return list(P)
    a, b = P[0], P[-1]; L = math.dist(a, b); best = (-1, 0)
    for i in range(1, len(P) - 1):
        p = P[i]; d = abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L if L > 1e-9 else math.dist(p, a); best = max(best, (d, i))
    return dp(P[:best[1] + 1], eps)[:-1] + dp(P[best[1]:], eps) if best[0] > eps else [a, b]


def centerlines(cfg, src, proj, log=print):
    """返り値：[{pts, width}]（座標は m。交差点では、端の座標がぴったり一致する）"""
    corr = cfg['roadCorrections']; zone = cfg['zone']; pad = 40; polys = read_polys(src, proj); m = mask_of(polys, zone, corr, pad); min_w = cfg['roads'].get('minWidth', 7)
    nodes, E, D = graph(m, min_w); log(f'道路の面 {len(polys)} 枚 → 節点 {len(nodes)}、辺 {len(E)}')
    x0, z0 = zone[0] - pad, zone[1] - pad; wat = lambda p: float(D[min(D.shape[0] - 1, max(0, int(p[1]))), min(D.shape[1] - 1, max(0, int(p[0])))])
    # 角から伸びる短いひげを消す → 2本だけになった節点は通り抜けにする。くり返す
    def med(P):
        q = sorted(wat(p) for p in P[len(P) // 5: max(len(P) // 5 + 1, len(P) * 4 // 5)]); return q[len(q) // 2]
    A = np.full(D.shape, 255, np.uint8); A[:2] = A[-2:] = 0; A[:, :2] = A[:, -2:] = 0
    if corr.get('area'):
        t = np.zeros_like(A); cv2.fillPoly(t, [np.array([((q[0] - x0) / RES, (q[1] - z0) / RES) for q in corr['area']], np.int32)], 255); A &= t
    F = cv2.distanceTransform(A, cv2.DIST_L2, 5) * RES; forced = set(); rim = lambda p: any(math.dist(nodes[v], p) < 1 for v in forced) or F[min(F.shape[0] - 1, max(0, int(p[1]))), min(F.shape[1] - 1, max(0, int(p[0])))] < 0.8 * wat(p) + 6  # 範囲の端で切れている道路（地図の出入口）
    for _ in range(16):
        inc = collections.defaultdict(list)
        for e in E:
            inc[e[0]].append(e); inc[e[1]].append(e)
        ch = False
        for v, Q in list(inc.items()):  # 範囲の端の広い切り口では、細線が両方の角へ二股に分かれる → 二股を消して、まっすぐ端まで延ばす
            T = [e for e in Q if any(len(inc[u]) == 1 and rim(nodes[u]) for u in e[:2]) and len(e[2]) * RES < 1.05 * wat(nodes[v])]
            if len(Q) > 2 and len(T) >= len(Q) - 1 >= 2:
                for e in T:
                    E.remove(e)
                forced.add(v); ch = True
        for e in list(E):
            L = len(e[2]) * RES; tip = [v for v in e[:2] if len(inc[v]) == 1]; root = [v for v in e[:2] if len(inc[v]) > 1]; edge = lambda v: rim(nodes[v])
            if e[0] == e[1] and L < 60 or tip and root and not edge(tip[0]) and L < max(cfg['roads'].get('minStub', 30), wat(nodes[root[0]]) * 0.9):
                E.remove(e); inc[e[0]].remove(e); inc[e[1]].remove(e); ch = True
        for v, L in list(inc.items()):
            L = [e for e in L if e in E]
            if len(L) == 2 and L[0] is not L[1]:
                a, b = L; wa, wb = med(a[2]), med(b[2])
                if abs(wa - wb) > 5 and min(len(a[2]), len(b[2])) * RES > 60:
                    continue
                P = a[2] if a[1] == v else a[2][::-1]; Q = b[2] if b[0] == v else b[2][::-1]; n = [a[0] if a[1] == v else a[1], b[1] if b[0] == v else b[0], P + Q[1:]]; E.remove(a); E.remove(b); E.append(n); ch = True
                inc = collections.defaultdict(list)
                for e in E:
                    inc[e[0]].append(e); inc[e[1]].append(e)
        # 幅の広い道路どうしの交差は、細線では2つの丁字路に割れる → 近い節点は1つにまとめる
        for e in list(E):
            a, b, P = e; L = math.dist(nodes[a], nodes[b]) * RES
            if a != b and all(sum(1 for q in E if v in q[:2]) > 2 for v in (a, b)) and L < max(9, 0.8 * min(wat(nodes[a]), wat(nodes[b]))):
                E.remove(e); nodes[a] = tuple((nodes[a][i] + nodes[b][i]) / 2 for i in (0, 1))
                for q in E:
                    q[0] = a if q[0] == b else q[0]; q[1] = a if q[1] == b else q[1]
                ch = True
        if _ == 5:  # 全体として狭い道はここで除く（途中が一時的に狭いだけの道は残す）
            E = [e for e in E if med(e[2]) >= min_w]
        elif not ch and _ > 5:
            break
    # 交差点の近く（細線が曲がる範囲）を切り落とし、直線を延ばして交点を節点にする
    sm = []; tips = {v for e in E for v in e[:2] if sum(1 for q in E if v in q[:2]) == 1 and rim(nodes[v])}
    for a, b, P in E:
        w = med(P); X = []; tip = [sum(1 for q in E if v in q[:2]) == 1 and rim(nodes[v]) for v in (a, b)]
        for i in range(0, len(P), 4):
            q = P[max(0, i - 8): i + 9]; X.append((sum(p[0] for p in q) / len(q), sum(p[1] for p in q) / len(q)))
        X.append(P[-1]); r = [min(0.75 * wat(nodes[v]) / RES, len(P) * 0.3) if sum(1 for q in E if v in q[:2]) > 2 else 0 for v in (a, b)]; r = [min(w * 1.1 / RES, len(P) * 0.5) if t else k for t, k in zip(tip, r)]
        C = [p for p in X if math.dist(p, nodes[a]) >= r[0] and math.dist(p, nodes[b]) >= r[1]]; C = C if len(C) > 1 else [X[len(X) // 3], X[len(X) * 2 // 3]]; C = dp(C, 1.4 / RES)
        for t, k in ((tip[1], 1), (tip[0], 0)):  # 範囲の端：細線は面の角へ曲がるので、手前の向きのまま端まで延ばす
            if t:
                C = C if k else C[::-1]; p, q = C[-2], C[-1]; l = math.dist(p, q) or 1; d = ((q[0] - p[0]) / l, (q[1] - p[1]) / l); s = 0
                while s < 2.4 * w / RES and 0 <= q[0] + d[0] * s < m.shape[1] and 0 <= q[1] + d[1] * s < m.shape[0] and m[int(q[1] + d[1] * s), int(q[0] + d[0] * s)]:
                    s += 1
                e2 = (q[0] + d[0] * s, q[1] + d[1] * s); C = C[:-1] + [e2]; nodes[b if k else a] = e2; C = C if k else C[::-1]
        sm.append([a, b, C, w])
    ln = collections.defaultdict(list)
    for a, b, C, w in sm:
        ln[a].append((C[0], C[1], w)); ln[b].append((C[-1], C[-2], w))
    pos = {}
    for v, L in ln.items():
        n0 = nodes[v]
        if len(L) < 3:
            pos[v] = L[0][0] if len(L) == 1 else n0; continue
        A = np.zeros((2, 2)); B = np.zeros(2)
        for p, q, w in L:
            d = np.array([p[0] - q[0], p[1] - q[1]], float); l = np.hypot(*d) or 1; d /= l; M = (np.eye(2) - np.outer(d, d)) * min(l, 120) * w; A += M; B += M @ np.array(p, float)
        A += np.eye(2) * 20; B += np.array(n0) * 20; s = np.linalg.solve(A, B); pos[v] = tuple(s) if math.dist(s, n0) * RES < 14 else n0
    G = lambda p: (round(p[0] * RES + x0, 2), round(p[1] * RES + z0, 2)); out = []
    for a, b, C, w in sm:
        P = [pos[a]] + C + [pos[b]]; P = [P[0]] + [p for p in P[1:-1] if math.dist(p, P[0]) > max(6 / RES, 0.35 * wat(pos[a]) / RES) and math.dist(p, P[-1]) > max(6 / RES, 0.35 * wat(pos[b]) / RES)] + [P[-1]]; P = [P[0]] + dp(P, 1.6 / RES)[1:-1] + [P[-1]]
        L = sum(math.dist(p, q) for p, q in zip(P, P[1:])) * RES
        if a != b and L > 12:
            out.append({'pts': [G(p) for p in P], 'width': round(w, 1), 'rim': [v in tips for v in (a, b)]})
    return out, m
