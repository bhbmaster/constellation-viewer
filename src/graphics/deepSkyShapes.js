// Which picture each deep sky object gets
export const DEEP_SKY_KINDS = { galaxy: 0, nebula: 1, shell: 2, globular: 3, open: 4, dark: 5 };

// Shape of objects that differ from the default: flat is height/width, angle in radians
export const SHAPES = {
    M31: { flat: 0.32, angle: -0.9 }, M33: { flat: 0.7, angle: 0.4 }, M81: { flat: 0.55, angle: 1.0 },
    M82: { flat: 0.2, angle: -0.4 }, M51: { flat: 0.9, angle: 0.3 }, M104: { flat: 0.17, angle: 0.05 },
    M57: { kind: 'shell' }, M27: { kind: 'shell', angle: 0.5 }, M97: { kind: 'shell' },
    M76: { kind: 'shell', angle: 0.9 }, 'NGC 7293': { kind: 'shell' }
};
