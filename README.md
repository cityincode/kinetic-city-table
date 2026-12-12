# Kinetic City: table

[![Still from the film](film/poster.jpg)](https://cityincode.github.io/kinetic-city-table/)

**[Open it live](https://cityincode.github.io/kinetic-city-table/)** in a browser or on a Quest. **[Watch the film](film/film-web.mp4)**, shot in a simulated room.

Central to The Peak, Hong Kong, as a true-scale model on your own table. Slide along the front edge and the city builds itself from 1948 to today, with new buildings in pink. At "today" the cars switch on, as many as Kinetic City's live traffic feed is counting.

Designed for Quest in mixed reality. Tested in Meta's Quest simulator (IWER), not yet on a headset.

## Run

```sh
npm install
npm run dev
```

- **Browser:** drag the pink slider, click a building for its name, drag elsewhere to look around.
- **Simulated headset:** press the button. `?room=home_office`, `kitchen`, `bedroom` and others pick the room, and `?clean` hides the simulator controls.
- **Quest:** open the page in the Quest browser over https. It looks for a table or desk in your scanned room and fits the model to it. Touch the slider or a building with a fingertip, or point and pinch. With no table, the model floats at table height.

## Data

- **Buildings and ground:** Lands Department, HKSAR, via DATA.GOV.HK. 5,058 surveyed outlines with heights, and the 5 m terrain model.
- **Years:** the occupation permit, known for 3,515 buildings. 161 podiums take the year of the earliest tower standing on them. Two IFC has no permit in the data, so its year (2003) was added by hand. Buildings with no year are always shown, in a quieter grey.
- **What the years mean:** these are buildings that still stand today. Ones that were demolished are not in the data, so the early city looks emptier than it was. The ground and coastline are today's too.
- **Traffic:** four Transport Department counters. The number of cars follows the count. Where each car drives is invented, and they move faster than real ones.
- **Roads:** OpenStreetMap contributors (ODbL).

`python tools/build_city.py` rebuilds `public/city.json`. It needs the source files from [Kinetic City](https://github.com/cityincode/kinetic-city), expected in a folder next to this one called `superstructure`.

## Film

`film.html?shot=slide` plays one shot in the simulator and `scripts/film.cjs` renders it frame by frame. Shots are in `src/shots.js`. The hand model is from the WebXR Input Profiles project (MIT).

## Licence

Code: MIT. The data keeps its own terms: DATA.GOV.HK terms of use, and ODbL for OpenStreetMap roads. JetBrains Mono: SIL Open Font License.
