// Where satellites are: the SGP4 model, for which their published orbits are made.
// After Hoots and Roehrich, Spacetrack Report 3, with the corrections of Vallado et al., "Revisiting Spacetrack Report 3" (2006).
// Orbits longer than 225 minutes would also need the pull of the Moon and Sun. They are only drawn, so they do without.

const RAD = Math.PI / 180;
const TURN = 2 * Math.PI;
const RADIUS = 6378.135; // km, of the Earth in this model
const XKE = 60 / Math.sqrt(RADIUS ** 3 / 398600.8);
const J2 = 0.001082616;
const J3 = -0.00000253881;
const J4 = -0.00000165597;
const RATIO = J3 / J2;
const DEEP = 225; // minutes

export class Orbit {
    /**
     * @param {Object} elements - {name, id, epoch (ms), motion (turns per day), eccentricity, inclination, node, perigee, anomaly (degrees), drag}
     */
    constructor({ name, id, epoch, motion, eccentricity: e, inclination, node, perigee, anomaly, drag }) {
        this.name = name;
        this.id = id;
        this.epoch = epoch;
        this.period = 1440 / motion; // minutes
        this.e = e;
        this.inclination = inclination * RAD;
        this.node = node * RAD;
        this.perigee = perigee * RAD;
        this.anomaly = anomaly * RAD;
        this.isDeep = this.period >= DEEP;
        this.drag = this.isDeep ? 0 : drag;
        this.prepare(motion * TURN / 1440);
    }

    prepare(kozai) {
        const { e, inclination, perigee, anomaly, drag } = this;
        const cos = Math.cos(inclination);
        const sin = Math.sin(inclination);
        const cos2 = cos * cos;
        const cos4 = cos2 * cos2;
        const round = 1 - e * e;
        const root = Math.sqrt(round);
        const con41 = 3 * cos2 - 1;
        const con42 = 1 - 5 * cos2;

        // The published motion includes a part of the flattening. Take it out.
        const first = (XKE / kozai) ** (2 / 3);
        const d1 = 0.75 * J2 * con41 / (root * round);
        let del = d1 / (first * first);
        const adjusted = first * (1 - del * del - del * (1 / 3 + 134 * del * del / 81));
        del = d1 / (adjusted * adjusted);
        const n = kozai / (1 + del);
        const a = (XKE / n) ** (2 / 3);
        const p = a * round;
        const lowest = a * (1 - e);

        // Air at the height of the perigee
        const height = (lowest - 1) * RADIUS;
        let s = 78;
        if (height < 156) s = height < 98 ? 20 : height - 78;
        const q = ((120 - s) / RADIUS) ** 4;
        s = s / RADIUS + 1;
        const tsi = 1 / (a - s);
        const eta = a * e * tsi;
        const eta2 = eta * eta;
        const eeta = e * eta;
        const psi = Math.abs(1 - eta2);
        const coef = q * tsi ** 4;
        const coef1 = coef / psi ** 3.5;
        const x1mth2 = 1 - cos2;
        const c2 = coef1 * n * (a * (1 + 1.5 * eta2 + eeta * (4 + eta2)) + 0.375 * J2 * tsi / psi * con41 * (8 + 3 * eta2 * (8 + eta2)));
        const c1 = drag * c2;
        const c3 = e > 1e-4 ? -2 * coef * tsi * RATIO * n * sin / e : 0;
        const c4 = 2 * n * coef1 * a * round * (eta * (2 + 0.5 * eta2) + e * (0.5 + 2 * eta2) - J2 * tsi / (a * psi) * (
            -3 * con41 * (1 - 2 * eeta + eta2 * (1.5 - 0.5 * eeta)) + 0.75 * x1mth2 * (2 * eta2 - eeta * (1 + eta2)) * Math.cos(2 * perigee)
        ));
        const c5 = 2 * coef1 * a * round * (1 + 2.75 * (eta2 + eeta) + eeta * eta2);

        const pinv2 = 1 / (p * p);
        const t1 = 1.5 * J2 * pinv2 * n;
        const t2 = 0.5 * t1 * J2 * pinv2;
        const t3 = -0.46875 * J4 * pinv2 * pinv2 * n;
        const nodeStep = -t1 * cos;
        Object.assign(this, {
            n, a, cos, sin, con41, x1mth2, x7thm1: 7 * cos2 - 1, eta, c1, c4, c5, s,
            anomalyRate: n + 0.5 * t1 * root * con41 + 0.0625 * t2 * root * (13 - 78 * cos2 + 137 * cos4),
            perigeeRate: -0.5 * t1 * con42 + 0.0625 * t2 * (7 - 114 * cos2 + 395 * cos4) + t3 * (3 - 36 * cos2 + 49 * cos4),
            nodeRate: nodeStep + (0.5 * t2 * (4 - 19 * cos2) + 2 * t3 * (3 - 7 * cos2)) * cos,
            omgcof: drag * c3 * Math.cos(perigee), xmcof: e > 1e-4 ? -2 / 3 * coef * drag / eeta : 0,
            nodecf: 3.5 * round * nodeStep * c1, t2cof: 1.5 * c1,
            xlcof: -0.25 * RATIO * sin * (3 + 5 * cos) / Math.max(1 + cos, 1.5e-12), aycof: -0.5 * RATIO * sin,
            delmo: (1 + eta * Math.cos(anomaly)) ** 3, sinAnomaly: Math.sin(anomaly), isSimple: lowest < 220 / RADIUS + 1 || this.isDeep
        });
        if (this.isSimple) return;
        const c1s = c1 * c1;
        const d2 = 4 * a * tsi * c1s;
        const temp = d2 * tsi * c1 / 3;
        const d3 = (17 * a + s) * temp;
        const d4 = 0.5 * temp * a * tsi * (221 * a + 31 * s) * c1;
        Object.assign(this, {
            d2, d3, d4, t3cof: d2 + 2 * c1s, t4cof: 0.25 * (3 * d3 + c1 * (12 * d2 + 10 * c1s)),
            t5cof: 0.2 * (3 * d4 + 12 * c1 * d3 + 6 * d2 * d2 + 15 * c1s * (2 * d2 + c1s))
        });
    }

    /**
     * Position and velocity at a time
     * @param {number} time - ms
     * @returns {Object|null} {position (km), velocity (km/s)}, with the axes of the equator and equinox of that day. null once it has fallen down
     */
    at(time) {
        const t = (time - this.epoch) / 60000;
        const { n, drag, eta, con41, x1mth2, cos, sin } = this;
        const mean = this.anomaly + this.anomalyRate * t;
        let perigee = this.perigee + this.perigeeRate * t;
        let anomaly = mean;
        const node = this.node + this.nodeRate * t + this.nodecf * t * t;
        let tempa = 1 - this.c1 * t;
        let tempe = drag * this.c4 * t;
        let templ = this.t2cof * t * t;
        if (!this.isSimple) {
            const change = this.omgcof * t + this.xmcof * ((1 + eta * Math.cos(mean)) ** 3 - this.delmo);
            anomaly = mean + change;
            perigee -= change;
            const [t2, t3, t4] = [t * t, t ** 3, t ** 4];
            tempa -= this.d2 * t2 + this.d3 * t3 + this.d4 * t4;
            tempe += drag * this.c5 * (Math.sin(anomaly) - this.sinAnomaly);
            templ += this.t3cof * t3 + t4 * (this.t4cof + t * this.t5cof);
        }
        const a = this.a * tempa * tempa;
        const e = Math.max(1e-6, this.e - tempe);
        if (!(a > 0.95) || e >= 1) return null;
        const motion = XKE / a ** 1.5;
        anomaly += n * templ;

        // Slow waves in the orbit, then where it is on the ellipse
        const axn = e * Math.cos(perigee);
        const inverse = 1 / (a * (1 - e * e));
        const ayn = e * Math.sin(perigee) + inverse * this.aycof;
        const u = (anomaly + perigee + inverse * this.xlcof * axn) % TURN;
        let eo = u;
        let [se, ce] = [0, 1];
        for (let i = 0; i < 10; i++) {
            se = Math.sin(eo);
            ce = Math.cos(eo);
            const step = (u - ayn * ce + axn * se - eo) / (1 - ce * axn - se * ayn);
            eo += Math.max(-0.95, Math.min(0.95, step));
            if (Math.abs(step) < 1e-12) break;
        }
        const ecose = axn * ce + ayn * se;
        const esine = axn * se - ayn * ce;
        const el2 = axn * axn + ayn * ayn;
        const pl = a * (1 - el2);
        if (pl < 0) return null;
        const r = a * (1 - ecose);
        const beta = Math.sqrt(1 - el2);
        const part = esine / (1 + beta);
        const sinu = a / r * (se - ayn - axn * part);
        const cosu = a / r * (ce - axn + ayn * part);
        const sin2u = 2 * cosu * sinu;
        const cos2u = 1 - 2 * sinu * sinu;
        const temp1 = 0.5 * J2 / pl;
        const temp2 = temp1 / pl;

        // Fast waves from the flattening
        const distance = r * (1 - 1.5 * temp2 * beta * con41) + 0.5 * temp1 * x1mth2 * cos2u;
        if (distance < 1) return null;
        const along = Math.atan2(sinu, cosu) - 0.25 * temp2 * this.x7thm1 * sin2u;
        const turned = node + 1.5 * temp2 * cos * sin2u;
        const tilt = this.inclination + 1.5 * temp2 * cos * sin * cos2u;
        const outward = Math.sqrt(a) * esine / r - motion * temp1 * x1mth2 * sin2u / XKE;
        const forward = Math.sqrt(pl) / r + motion * temp1 * (x1mth2 * cos2u + 1.5 * con41) / XKE;

        const [ss, cs, sn, cn, si, ci] = [Math.sin(along), Math.cos(along), Math.sin(turned), Math.cos(turned), Math.sin(tilt), Math.cos(tilt)];
        const way = [-sn * ci * ss + cn * cs, cn * ci * ss + sn * cs, si * ss];
        const next = [-sn * ci * cs - cn * ss, cn * ci * cs - sn * ss, si * cs];
        const speed = RADIUS * XKE / 60;
        return {
            position: way.map(v => v * distance * RADIUS),
            velocity: way.map((v, i) => (outward * v + forward * next[i]) * speed)
        };
    }
}

/** Read orbits from the CSV format of CelesTrak */
export function readOrbits(csv) {
    const [head, ...lines] = csv.trim().split(/\r?\n/).map(line => line.split(','));
    const column = Object.fromEntries((head ?? []).map((name, i) => [name, i]));
    if (!('MEAN_MOTION' in column)) return [];
    const orbits = [];
    for (const row of lines) {
        const value = name => Number(row[column[name]]);
        const elements = {
            name: row[column.OBJECT_NAME], id: value('NORAD_CAT_ID'), epoch: Date.parse(`${row[column.EPOCH]}Z`), motion: value('MEAN_MOTION'),
            eccentricity: value('ECCENTRICITY'), inclination: value('INCLINATION'), node: value('RA_OF_ASC_NODE'),
            perigee: value('ARG_OF_PERICENTER'), anomaly: value('MEAN_ANOMALY'), drag: value('BSTAR')
        };
        const { name, ...numbers } = elements;
        if (name && elements.motion > 0 && Object.values(numbers).every(Number.isFinite)) orbits.push(new Orbit(elements));
    }
    return orbits;
}
