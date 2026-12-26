// Guided tours. Each stop is a place with a caption.
// close: how near to fly, as a share of the usual distance. rate: how fast time runs there. turn: how fast to circle.
const planet = (name, caption, more) => ({ at: { name, type: 'planet' }, caption, ...more });
const moon = (name, caption, more) => ({ at: { name, type: 'moon' }, caption, ...more });
const hole = (name, caption, more) => ({ at: { name, type: 'blackhole' }, caption, ...more });
const sun = (caption, more) => ({ at: { name: 'Sun', type: 'sun' }, caption, ...more });
const thing = (name, caption, more) => ({ at: { name }, caption, ...more }); // stars, nebulae and galaxies, found by name

export const TOURS = [
    {
        id: 'center', title: 'Earth to the center of the galaxy',
        text: 'From home to the black hole that everything turns around, 26,700 light years away.',
        stops: [
            planet('Earth', 'Home. Light could circle this ball seven times in one second. Remember that speed, because it will soon feel slow.'),
            moon('Moon', 'The Moon. Light needs 1.3 seconds to get here from Earth. The Apollo astronauts needed three days.'),
            sun('The Sun, 8 minutes away at the speed of light. It holds more than 99 percent of everything in the solar system.'),
            planet('Neptune', 'Neptune, the last planet, 4 hours away for light. Voyager 2 took 12 years. The Sun is only a bright dot from here.'),
            thing('Rigil Kentaurus', 'Alpha Centauri, the nearest star system. Light takes more than 4 years, Voyager would take over 70,000. From here our Sun is one more star in Cassiopeia.'),
            thing('M8', 'The Lagoon Nebula, 4,100 light years from home. Gas falls together here and lights up as new stars.', { close: 0.8 }),
            thing('M16', 'The Eagle Nebula, 5,700 light years away. The famous Pillars of Creation stand inside it.', { close: 0.8 }),
            hole('Sagittarius A*', 'Sagittarius A*, the center of the galaxy. 4.3 million Suns are packed into this darkness. Our Sun takes about 230 million years to go around it once.'),
            hole('Sagittarius A*', 'Closer. The arch above the shadow is the far side of the disk. Gravity bends its light up and over the black hole.', { close: 0.42, turn: 2, calm: true }),
            thing('Milky Way', 'And back out. This is our galaxy, about 100,000 light years wide. Nearly every star you can see at night belongs to one small spot halfway to its edge.')
        ]
    },
    {
        id: 'planets', title: 'Grand tour of the planets',
        text: 'The Sun and its eight planets, one after the other.',
        stops: [
            sun('The Sun. 109 Earths would fit side by side across it.'),
            planet('Mercury', 'Mercury has almost no air to keep warmth in. The days reach 430 °C, the nights drop to −180 °C.'),
            planet('Venus', 'Venus is the hottest planet, about 465 °C everywhere. It turns so slowly that its day is longer than its year.'),
            planet('Earth', 'Earth, the only place we know with life.', { rate: 1500 }),
            planet('Mars', 'Mars has the tallest volcano in the solar system. Olympus Mons is about two and a half times as high as Mount Everest.', { rate: 1500 }),
            planet('Jupiter', 'Jupiter weighs more than all other planets together, and still turns once in under 10 hours. Its Great Red Spot is a storm wider than Earth.', { rate: 2400 }),
            planet('Saturn', 'The rings of Saturn are 280,000 km wide, and in most places only about 10 meters thick.', { rate: 1200 }),
            planet('Uranus', 'Uranus lies on its side. Each pole has about 42 years of sunlight and then 42 years of night.'),
            planet('Neptune', 'On Neptune the wind blows at up to 2,000 km/h. One year here lasts 165 years on Earth.', { rate: 1500 })
        ]
    },
    {
        id: 'moons', title: 'Worlds of ice and fire',
        text: 'Nine moons, each stranger than the last.',
        stops: [
            moon('Moon', 'Our Moon. It always shows Earth the same face, and moves away from us by about 4 cm a year.'),
            moon('Phobos', 'Phobos is a lump only 27 km long. It circles Mars three times a day and sinks a little lower each time.'),
            moon('Io', 'Io has hundreds of active volcanoes. Jupiter kneads it like dough, and that heats it from within.'),
            moon('Europa', 'Under the ice of Europa lies an ocean, probably with more water than all seas on Earth.'),
            moon('Ganymede', 'Ganymede is the largest moon in the solar system, larger than the planet Mercury.'),
            moon('Enceladus', 'Enceladus is only 500 km wide. It sprays salty water into space, and that feeds one of the rings of Saturn.'),
            moon('Titan', 'Titan has air thicker than ours, with rain, rivers and lakes. But they are made of liquid methane, at −180 °C.'),
            moon('Miranda', 'Miranda looks as if it was broken and put back together. One of its cliffs may be 20 km high.'),
            moon('Triton', 'Triton circles Neptune the wrong way around. It was probably a dwarf planet that Neptune caught.')
        ]
    },
    {
        id: 'star', title: 'The life of a star',
        text: 'Birth, youth, old age and what remains.',
        stops: [
            thing('M42', 'It begins in a cloud like the Orion Nebula. Gas falls together until its middle is hot enough to burn. Thousands of stars have just been born here.', { close: 0.8 }),
            thing('M45', 'The Pleiades are young. When they lit up, about 100 million years ago, dinosaurs walked on Earth.'),
            sun('The Sun is in its middle years. It has been shining for 4.6 billion years and has fuel for about 5 billion more.'),
            thing('Betelgeuse', 'Betelgeuse is near its end. It has swollen to several hundred times the width of the Sun, and will explode some time in the next 100,000 years or so.'),
            thing('M57', 'A star like the Sun ends quietly. It breathes out its outer layers, and they glow for a while as a ring.'),
            thing('M1', 'A heavy star explodes. People saw this one in the year 1054, bright enough for daylight. The Crab Nebula is what is left.'),
            hole('Cygnus X-1', 'The heaviest leave a black hole. In Cygnus X-1, the mass of 21 Suns is locked up in a ball about 125 km across.'),
            hole('Cygnus X-1', 'What falls in never comes back out. But the gas that the explosions threw into space becomes new stars. So it begins again.', { close: 0.5, turn: 2, calm: true })
        ]
    },
    {
        id: 'far', title: 'How far is far?',
        text: 'From Earth to one of the heaviest black holes known, each step far longer than the one before.',
        stops: [
            planet('Earth', 'We start above Earth. Light needs 0.04 seconds from one side to the other.'),
            planet('Saturn', 'Saturn. More than an hour for light, seven years for the Cassini probe.'),
            thing('Sirius', 'Sirius, the brightest star in our night. Light takes 8.6 years. Many of the brightest stars are simply close.'),
            thing('Milky Way', 'The Milky Way. Light takes about 100,000 years from edge to edge.'),
            thing('M31', 'The Andromeda Galaxy. Its light set out 2.5 million years ago, before there were modern humans. You can see it without a telescope.'),
            thing('M104', 'The Sombrero Galaxy, about 30 million light years away. When this light left, there were no humans and no apes that walk upright.'),
            hole('M87*', 'M87*, more than 50 million light years away. In 2019 it was the first black hole in a photo. It weighs as much as 6.5 billion Suns.'),
            hole('TON 618', 'TON 618, with the mass of about 40 billion Suns. The light we receive from it is over 10 billion years old, older than the Sun and Earth.', { turn: 2 })
        ]
    }
];
