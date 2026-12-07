/* ============================================================================
     * 09 · MOTION GENERATION
     *    Motion curves, pose-aware per-bone motion, and contact solvers.
     * ============================================================================ */
    const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const jmp = t => { const u = (t - .26) / .48, cr = t < .18 ? ease(t / .18) : t < .26 ? 1 - ease((t - .18) / .08) : t >= .74 && t < .84 ? .9 * ease((t - .74) / .1) : t >= .84 ? .9 * (1 - ease((t - .84) / .16)) : 0; return [cr, t >= .26 && t <= .74 ? 4 * u * (1 - u) : 0]; };
    const atk = t => t < .3 ? -.5 * ease(t / .3) : t < .36 ? -.5 : t < .5 ? -.5 + 1.65 * (1 - Math.pow(1 - (t - .36) / .14, 3)) : t < .62 ? 1.15 - .15 * ease((t - .5) / .12) : 1 - ease((t - .62) / .38);
    const hit = t => t < .12 ? ease(t / .12) : Math.exp(-(t - .12) * 3.2) * Math.cos((t - .12) * 9);
    function rang(r, a, t, ph) {
        const pi = Math.PI, p = t * 2 * pi, pp = p - ph * 2 * pi, s = Math.sin(pp), c = Math.cos(pp), cp = Math.cos(ph * 2 * pi);
        if (a === 'idle')
            return ({ body: .02 * s, head: -.04 * Math.sin(pp - .9), arm: .05 * Math.sin(pp - .9), arm2: .05 * Math.sin(pp - .9), leg: .01 * s, knee: .01 * (1 + s), elbow: -(.12 + .05 * (1 + s) / 2), wave: .12 * s, flap: .15 * s })[r] || 0;
        if (a === 'walk' || a === 'run') {
            const R = a === 'run', Q = R ? .8 : .45, K = R ? 1.5 : .85, Q2 = R ? 1 : .5, ln = (R ? .16 : .03) + .03 * Math.sin(p), kc = Math.pow(Math.max(0, Math.cos(pp + .35)), 1.2);
            return ({ body: ln, head: -ln * .6, arm: Q2 * s, arm2: Q2 * s, leg: -Q * s, knee: K * kc, elbow: -((R ? .9 : .3) + (R ? .4 : .5) * Math.max(0, -c)), wave: (R ? .4 : .25) * s, flap: (R ? .8 : .5) * s })[r] || 0;
        }
        if (a === 'jump') {
            const [cr, ar] = jmp(t);
            return ({ body: .12 * cr - .05 * ar, head: -.05 * ar, arm: .6 * cr - 2.4 * ar, arm2: .6 * cr - 2.4 * ar, leg: -.5 * cr - .4 * ar, knee: .95 * cr + .7 * ar, elbow: -.5 * ar - .2 * cr, wave: -.3 * ar + .15 * s, flap: .9 * ar * Math.sin(p * 3 - ph * 6.28) })[r] || 0;
        }
        if (a === 'attack') {
            const q = atk(t), f = Math.max(0, q);
            return ({ body: .3 * q, head: -.1 * q, arm: -2.2 * q, arm2: -.5 * q, leg: -.5 * f * cp, knee: .4 * f, elbow: -.7 * (1 - Math.min(1, f)), wave: .3 * q, flap: -.5 * q })[r] || 0;
        }
        const h = hit(t);
        return ({ body: -.35 * h, head: -.4 * h, arm: -h, arm2: .8 * h, leg: .25 * h * cp, knee: .3 * h, elbow: -.4 * h, wave: -.4 * h, flap: -.6 * h })[r] || 0;
    }
    function glob(a, t, m, lk) {
        const p = t * 6.2832, s = Math.sin(p);
        let x = 0, y = 0, sx = 1, sy = 1, fl = 0, lock = 1;
        if (a === 'idle') {
            sy = 1 + .014 * s;
            sx = 1 - .007 * s;
        }
        else if (a === 'walk' || a === 'run') {
            if (!lk)
                y = -(a === 'run' ? .05 : .022) * (1 - Math.abs(s));
            x = (a === 'run' ? .012 : .006) * s;
        }
        else if (a === 'jump') {
            const [cr, ar] = jmp(t);
            y = -ar * .4 + (lk ? 0 : .05 * cr);
            sy = 1 - .12 * cr + .08 * ar;
            sx = 1 / sy;
            lock = 1 - ar;
        }
        else if (a === 'attack') {
            const q = atk(t);
            x = .15 * q;
            sx = 1 + .05 * Math.max(0, q);
        }
        else {
            const h = hit(t);
            x = -.12 * h;
            fl = Math.max(0, 1 - t * 3);
        }
        return { x: x * m, y: y * m, sx: 1 + (sx - 1) * m, sy: 1 + (sy - 1) * m, fl, lock };
    }
    /* Per-bone angle with drag: head/forearm/tail lag behind their parent's motion.
       v5.2: angles pass through the safe swing window when "قيّد الحركة" is on. */
    function adaptivePoseScale(b, anim) {
        const c = b.poseClass || 'free';
        if (c === 'tucked/contact')
            return anim === 'hurt' ? .20 : .11;
        if (c === 'crossed')
            return anim === 'idle' ? .18 : .24;
        if (c === 'raised')
            return ({ idle: .32, walk: .52, run: .58, jump: .48, attack: .38, hurt: .55 })[anim] || .45;
        return b.poseMobility ?? 1;
    }
    function boneAngles(anim, t, o) {
        const base = tt => bones.map((b, i) => {
            let q = rang(b.r, anim, tt, b.ph) * b.a * o.amp;
            q *= Math.max(0, Math.min(1.8, (b.mobility ?? 1))) * adaptivePoseScale(b, anim);
            const lim = b.poseSwingLimit ?? .85;
            q = Math.max(-lim, Math.min(lim, q));
            return clampSwing(i, q);
        }), a0 = base(t), out = a0.slice();
        if (o.sec > 0) {
            const a1 = base(((t - .07) % 1 + 1) % 1), FL = { head: .35, elbow: .45, wave: .5, flap: .25 };
            bones.forEach((b, i) => { const f = FL[b.r]; if (f && b.p >= 0)
                out[i] += f * o.sec * (a1[b.p] - a0[b.p]); });
        }
        return out;
    }
    function solveContactConstraints(angles) {
        let solved = 0, failed = 0;
        for (let ci = 0; ci < bones.length; ci++) {
            const child = bones[ci];
            if (!child.contactLock || child.p < 0 || child.p >= bones.length)
                continue;
            const pi = child.p, parent = bones[pi], kind = boneKind(child), pk = boneKind(parent);
            if (!['forearm', 'generic'].includes(kind) || !['arm', 'generic'].includes(pk))
                continue;
            const A0 = parent.h, T0 = child.contactPoint || child.t, L1 = Math.max(1, parent.restLength || Math.hypot(parent.t[0] - parent.h[0], parent.t[1] - parent.h[1])), L2 = Math.max(1, child.restLength || Math.hypot(child.t[0] - child.h[0], child.t[1] - child.h[1]));
            const dx = T0[0] - A0[0], dy = T0[1] - A0[1], d = Math.hypot(dx, dy);
            if (d < 1 || d > L1 + L2 - .01 || d < Math.abs(L1 - L2) + .01) {
                failed++;
                continue;
            }
            const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, L1 * L1 - along * along));
            const ux = dx / d, uy = dy / d, mx = A0[0] + ux * along, my = A0[1] + uy * along;
            const candidates = [[mx - uy * hh, my + ux * hh], [mx + uy * hh, my - ux * hh]];
            const ra = parent.restAngle ?? Math.atan2(parent.t[1] - parent.h[1], parent.t[0] - parent.h[0]);
            const rb = child.restAngle ?? Math.atan2(child.t[1] - child.h[1], child.t[0] - child.h[0]);
            const curA = ra + (angles[pi] || 0), curE = [A0[0] + Math.cos(curA) * L1, A0[1] + Math.sin(curA) * L1];
            let E = candidates[0];
            if (Math.hypot(candidates[1][0] - curE[0], candidates[1][1] - curE[1]) < Math.hypot(E[0] - curE[0], E[1] - curE[1]))
                E = candidates[1];
            const aParent = wrapAngle(Math.atan2(E[1] - A0[1], E[0] - A0[0]) - ra);
            // The target rotates with the torso/parent's parent, but not with the upper arm.
            const ca = Math.cos(-aParent), sa = Math.sin(-aParent), tx = T0[0] - A0[0], ty = T0[1] - A0[1];
            const T2 = [A0[0] + ca * tx - sa * ty, A0[1] + sa * tx + ca * ty];
            const aChild = wrapAngle(Math.atan2(T2[1] - child.h[1], T2[0] - child.h[0]) - rb);
            angles[pi] = aParent;
            angles[ci] = aChild;
            solved++;
        }
        solveContactConstraints.lastSolved = solved;
        solveContactConstraints.lastFailed = failed;
        return angles;
    }
