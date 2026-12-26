// Small helpers for building the page

/**
 * Create an element
 * @param {string} tag - Tag, with classes after dots: 'p.muted'
 * @param {Object} [options] - Attributes. Functions become event listeners, `text` the text, true and false switch an attribute.
 * @param {...(Node|string)} children - Content. null and false are skipped.
 */
export function el(tag, options = {}, ...children) {
    const [name, ...classes] = tag.split('.');
    const element = document.createElement(name);
    element.classList.add(...classes);
    for (const [key, value] of Object.entries(options)) {
        if (value === undefined || value === null || value === false) continue;
        if (typeof value === 'function') element.addEventListener(key, value);
        else if (key === 'text') element.textContent = value;
        else element.setAttribute(key, value === true ? '' : value);
    }
    element.append(...children.filter(child => child !== null && child !== undefined && child !== false));
    return element;
}

/** Create an SVG element, with nested ones as [tag, attributes, ...children] */
export function svg(tag, attributes = {}, ...children) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    for (const child of children) element.append(Array.isArray(child) ? svg(...child) : child);
    return element;
}

/** Windows as small as a phone, and those of them that are held upright (the same as in main.css) */
export const SMALL = '(max-width: 768px), (max-height: 500px)';
export const UPRIGHT = '(max-width: 768px) and (min-height: 501px)';

/** Whether the window is as small as a phone, upright or on its side */
export const isSmall = () => window.matchMedia?.(SMALL)?.matches ?? false;

/** Fold the options on small screens, where they would cover what was just chosen in them */
export function foldOptions() {
    const options = document.querySelector('.controls');
    if (options && isSmall()) options.open = false;
}
