import { describe, expect, it } from "vitest";
import { contourOffcuts, cutSequence, sawOffcuts } from "./cutplan";
import { optimize } from "./optimizer/engine";
import type { Material, Piece } from "./types";

const P = (x: number, y: number, w: number, h: number) => ({ x, y, w, h, pieceId: "a", label: "P1", rotated: false });
const tailles = (rs: { w: number; h: number }[]) => rs.map((r) => `${r.w}x${r.h}`).sort();

describe("chutes a la scie = ce que laisse la sequence de coupe", () => {
  it("2 pieces 300 x 900 sur 1250 x 1000 : 946 x 596 restent, pas 904 x 696", () => {
    expect(tailles(sawOffcuts([P(0, 0, 300, 900), P(304, 0, 900, 300)], 1250, 1000, 4))).toEqual(["1250x96", "42x300", "946x596"]);
  });
  it("une piece de la taille du panneau, ou un reste plus fin que la lame : aucune chute", () => {
    expect(sawOffcuts([P(0, 0, 1250, 1000)], 1250, 1000, 4)).toEqual([]);
    expect(sawOffcuts([P(0, 0, 1248, 1000)], 1250, 1000, 4)).toEqual([]);
  });
});

describe("chutes en coupe libre : la lame est retiree autour des pieces et entre les chutes", () => {
  it("chute au-dessus d'une piece et a cote d'une autre chute", () => {
    expect(tailles(contourOffcuts([P(0, 0, 300, 900), P(0, 904, 900, 300)], 2500, 1250, 4))).toContain("596x900");
  });
});

describe("projets varies : aucune chute recoupee, rien ne se chevauche", () => {
  let g = 20261224;
  const alea = (a: number, b: number) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.round((a + (g / 2147483648) * (b - a)) / 50) * 50; };
  for (const cutType of ["guillotine", "free"] as const) for (const trim of [0, 10]) it(`${cutType}, delignage ${trim}`, () => {
    const m = { id: "m", name: "T", thickness: 15, kerf: 4, trim, grainLocked: false, cutType, supply: { mode: "single", width: 2500, length: 1250 } } as unknown as Material;
    for (let k = 0; k < 20; k++) {
      const pieces = Array.from({ length: 1 + (k % 4) }, (_, i) => ({ id: `P${i}`, label: `P${i}`, materialId: "m", width: alea(250, 1200), height: alea(250, 1000), quantity: 1 + ((k + i) % 5), canRotate: true })) as Piece[];
      const r = optimize({ materials: [m], pieces, options: { objective: "sheets", intensive: false } });
      expect(r.errors).toEqual([]);
      const b = r.total.balance;
      expect(b.pieces + b.reusable + b.losses + b.trim).toBeCloseTo(b.purchased, 3);
      expect(b.losses).toBeGreaterThanOrEqual(-1e-6);
      for (const s of r.materials[0]!.sheets) {
        // Entre une chute et tout le reste (pieces, autres chutes) : au moins la largeur de la lame
        const tout = [...s.placements, ...s.offcuts];
        for (const o of s.offcuts) for (const q of tout) {
          if (o === q) continue;
          const ecart = Math.max(q.x - (o.x + o.w), o.x - (q.x + q.w), q.y - (o.y + o.h), o.y - (q.y + q.h));
          expect(ecart).toBeGreaterThanOrEqual(4 - 1e-6);
        }
        if (cutType === "guillotine") for (const c of cutSequence(s.placements, s.usableW, s.usableL, 4, trim)) for (const o of s.offcuts) {
          const [a, l, d, e] = c.dir === "h" ? [o.y, o.h, o.x, o.w] : [o.x, o.w, o.y, o.h];
          expect(c.pos > a - 3.99 && c.pos < a + l - 0.01 && c.from < d + e - 0.01 && c.to > d + 0.01).toBe(false);
        }
      }
    }
  });
});
