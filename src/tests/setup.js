// Jest setup file. jsdom provides a real DOM but no canvas, so only the canvas is faked.
import { jest } from '@jest/globals';

const createContext = () => new Proxy({ measureText: text => ({ width: text.length * 6 }) }, {
    get(target, property) {
        target[property] ??= jest.fn();
        return target[property];
    }
});

HTMLCanvasElement.prototype.getContext = jest.fn(type => (type === '2d' ? createContext() : null)) // no WebGL in jsdom;
