/* ============================================================================
     * 10 · GEOMETRY AND DEFORMATION HELPERS
     * ============================================================================ */
    const tp = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    function affineFromTriangles(s1, s2, s3, d1, d2, d3) {
        const x1 = s1[0], y1 = s1[1], x2 = s2[0], y2 = s2[1], x3 = s3[0], y3 = s3[1];
        const den = x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2);
        if (Math.abs(den) < 1e-8)
            return null;
        const u1 = d1[0], u2 = d2[0], u3 = d3[0], v1 = d1[1], v2 = d2[1], v3 = d3[1];
        const a = (u1 * (y2 - y3) + u2 * (y3 - y1) + u3 * (y1 - y2)) / den;
        const c = (u1 * (x3 - x2) + u2 * (x1 - x3) + u3 * (x2 - x1)) / den;
        const e = (u1 * (x2 * y3 - x3 * y2) + u2 * (x3 * y1 - x1 * y3) + u3 * (x1 * y2 - x2 * y1)) / den;
        const b = (v1 * (y2 - y3) + v2 * (y3 - y1) + v3 * (y1 - y2)) / den;
        const d = (v1 * (x3 - x2) + v2 * (x1 - x3) + v3 * (x2 - x1)) / den;
        const f = (v1 * (x2 * y3 - x3 * y2) + v2 * (x3 * y1 - x1 * y3) + v3 * (x1 * y2 - x2 * y1)) / den;
        return [a, b, c, d, e, f];
    }
    const triArea = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    function renderMeshFrame(ctx, anim, t, S, o, F, G) {
        if (!mesh || !mesh.vertices.length || !mesh.tris.length || !bones.length) {
            ctx.setTransform(...mul(F, G));
            ctx.drawImage(textureSpr || spr, 0, 0);
            return;
        }
        const M = [], contactAngles = solveContactConstraints(boneAngles(anim, t, o));
        const get = b => M[b] || (M[b] = mul(bones[b].p < 0 ? G : get(bones[b].p), rotAbout(contactAngles[b], bones[b].h)));
        const posed = new Array(mesh.vertices.length), base = new Array(mesh.vertices.length);
        for (let i = 0; i < mesh.vertices.length; i++) {
            const q = mesh.vertices[i];
            let px = 0, py = 0;
            for (const inf of q.inf) {
                const p = tp(get(inf.b), q.x, q.y);
                px += p[0] * inf.w;
                py += p[1] * inf.w;
            }
            posed[i] = tp(F, px, py);
            base[i] = tp(F, q.x, q.y);
        }
        // Soft fold-over guard: pull only unstable triangles gently toward the rest pose.
        for (let pass = 0; pass < 4; pass++) {
            let changed = false;
            for (const tri of mesh.tris) {
                const ia = tri[0], ib = tri[1], ic = tri[2], a = posed[ia], b = posed[ib], c = posed[ic], ba = base[ia], bb = base[ib], bc = base[ic];
                const ref = triArea(ba, bb, bc), now = triArea(a, b, c);
                if (ref * now <= Math.abs(ref) * Math.abs(ref) * .025) {
                    for (const id of tri) {
                        const p = posed[id], r = base[id];
                        p[0] = p[0] * .55 + r[0] * .45;
                        p[1] = p[1] * .55 + r[1] * .45;
                    }
                    changed = true;
                }
            }
            if (!changed)
                break;
        }
        const tex = textureSpr || spr, expand = 0.35;
        for (const tri of mesh.tris) {
            const ids = tri, srcPts = ids.map(i => [mesh.vertices[i].x, mesh.vertices[i].y]), dstPts = ids.map(i => posed[i]);
            if (Math.abs(triArea(dstPts[0], dstPts[1], dstPts[2])) < .02)
                continue;
            const mat = affineFromTriangles(srcPts[0], srcPts[1], srcPts[2], dstPts[0], dstPts[1], dstPts[2]);
            if (!mat)
                continue;
            // Slightly expand the clip to avoid hairline seams between adjacent triangles.
            const cx = (dstPts[0][0] + dstPts[1][0] + dstPts[2][0]) / 3, cy = (dstPts[0][1] + dstPts[1][1] + dstPts[2][1]) / 3;
            const ex = dstPts.map(p => [p[0] + (p[0] - cx) * expand / Math.max(1, Math.hypot(p[0] - cx, p[1] - cy)), p[1] + (p[1] - cy) * expand / Math.max(1, Math.hypot(p[0] - cx, p[1] - cy))]);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.beginPath();
            ctx.moveTo(ex[0][0], ex[0][1]);
            ctx.lineTo(ex[1][0], ex[1][1]);
            ctx.lineTo(ex[2][0], ex[2][1]);
            ctx.closePath();
            ctx.clip();
            ctx.setTransform(...mat);
            ctx.drawImage(tex, 0, 0);
            ctx.restore();
        }
    }
