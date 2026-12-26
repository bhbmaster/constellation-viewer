// Meteor showers that return every year.
// Rounded values as published by the International Meteor Organization (https://www.imo.net). The peaks they give
// agree with the calendar of the American Meteor Society to about a day.
// sun: ecliptic longitude of the Sun at the peak (J2000, degrees), which is the same every year.
// rate: meteors an hour under a perfect sky with the radiant overhead. days: how quickly the rate halves around the peak.
export const SHOWERS = [
    { name: 'Quadrantids', sun: 283.15, ra: 15.33, dec: 49, rate: 80, speed: 41, days: 0.25, from: 'asteroid 2003 EH1' },
    { name: 'Lyrids', sun: 32.32, ra: 18.07, dec: 34, rate: 18, speed: 49, days: 1, from: 'Comet Thatcher' },
    { name: 'Eta Aquariids', sun: 45.5, ra: 22.53, dec: -1, rate: 50, speed: 66, days: 4, from: 'Halley\'s Comet' },
    { name: 'Southern Delta Aquariids', sun: 128, ra: 22.67, dec: -16, rate: 25, speed: 41, days: 5, from: 'Comet Machholz' },
    { name: 'Perseids', sun: 140, ra: 3.2, dec: 58, rate: 100, speed: 59, days: 1.5, from: 'Comet Swift-Tuttle' },
    { name: 'Orionids', sun: 208, ra: 6.33, dec: 16, rate: 20, speed: 66, days: 4, from: 'Halley\'s Comet' },
    { name: 'Leonids', sun: 235.27, ra: 10.13, dec: 22, rate: 12, speed: 71, days: 1.5, from: 'Comet Tempel-Tuttle' },
    { name: 'Geminids', sun: 262.2, ra: 7.47, dec: 33, rate: 150, speed: 35, days: 0.8, from: 'asteroid Phaethon' },
    { name: 'Ursids', sun: 270.7, ra: 14.47, dec: 76, rate: 10, speed: 33, days: 0.6, from: 'Comet Tuttle' }
];
