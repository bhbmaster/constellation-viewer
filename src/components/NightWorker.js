// Keep the map animating while the next set of rise, set and peak times is calculated.
import { SolarSystem } from './SolarSystem.js';
import { planNight } from './NightPlan.js';

const solarSystem = new SolarSystem();
self.onmessage = ({ data: { place, time } }) => {
    self.postMessage({ time, plan: planNight(solarSystem, place, new Date(time)) });
};
