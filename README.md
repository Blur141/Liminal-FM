# Liminal FM

A small city you tune by walking through it. Eight stations broadcast around one island. Get close and a station fades in; walk off and you're back in the static. Other people are out there too.

## What's here

- **A 3D city** drawn entirely in code: no sprites, no model files. About 0.25 MB to download.
- **Eight stations** streaming live from [SomaFM](https://somafm.com), with the current track on the dial. If a stream can't be reached, a built-in house band plays something in the same spirit, in sync for everyone.
- **Receivers**: eight radio heads, eight coats. They walk, run, sit, wave and dance, and their eyes glow in the colour of the station they're hearing.
- **Live multiplayer**: movement, chat, reactions, notes pinned at stations, private rooms by link.
- **Voice that fades with distance**: turn your mic on and people nearby hear you. The music dips while someone talks.
- **Horseplay**: jump, flip, high five, and punch. Three punches in four seconds is a knockdown; jumping dodges. Anyone can opt out in Settings.
- **Convertibles**: seven parked around the island. Drive one, take up to three friends, drift, honk, hop, and play car football. The car radio always holds the nearest station. An empty car finds its own way home after a few minutes.
- **Static the cat and Woofer the dog**: pet one and it follows you. Kick one and it comes back for you (jump!).
- **A football and a trampoline** in the plaza.
- **One shared clock**: a city day lasts 40 minutes, and everyone sees the same hour and weather. The Midnight Hour is only on air from 22:00 to 05:00 city time.
- **Postcards** for each station you hear. One station isn't on the dial.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run dev      # http://localhost:5173
```

As it runs in production:

```bash
npm run build
npm start        # http://localhost:3001
npm test         # server checks, after a build
```

## Put it online

It's one Node process that serves the page and the WebSocket on the same address, so there are no URLs or CORS settings to configure.

**Render (free):** push this folder to a GitHub repo, then in Render choose New > Blueprint, pick the repo and press Deploy Blueprint. `render.yaml` does the rest. A free service goes to sleep after 15 quiet minutes and takes about a minute to wake for the next visitor. Pinned notes are lost when it sleeps; a paid plan with a disk (`DATA_DIR`) keeps them.

**Anywhere with Docker:** `docker build -t liminal-fm . && docker run -p 3001:3001 -v liminal:/data liminal-fm`

Vercel won't do for this one: it needs a server that stays up and holds connections open.

| Variable | Default | |
|---|---|---|
| `PORT` | 3001 | |
| `DATA_DIR` | `./data` | where pinned notes are saved |
| `VOICE` | `on` | set to `off` to remove voice chat entirely |
| `ROOM_CAP` | 40 | people per room; the public city opens a second one when full |

## Voice chat

Voice goes through your own server, never directly between players, so nobody's IP address is shown to anyone else. It is sent only while someone is speaking, only to people within 13 steps, and is never stored. Each listener costs about 30 MB per hour of speech, which counts towards your host's bandwidth (Render's free plan includes 5 GB a month).

Internet calling is regulated in some countries. In the UAE it is allowed only through licensed services. Check the rules where you and your players are, and set `VOICE=off` if you'd rather not offer it.

## Rooms

- `/` is the public city.
- `/r/any-name` is a private room. Whoever has the link is in it.

## Controls

W A S D or click to walk, Shift to run, Space to jump (twice for a flip), Q to punch or kick, E to sit / read notes / pet / high five / get in or out of a car, V for the mic, F to dance, 1–6 to react, Enter to chat, M for the map, scroll to zoom. In a car: W and S to go and brake, A and D to steer, Q to honk, Space to hop. On a phone: drag to walk, tap to go somewhere, pinch to zoom.

## Where things live

```
shared/stations.ts     the eight stations: change one here and the dial, map and city follow
shared/world.ts        clock, weather, signal strength
shared/play.ts         punching, dodging and earshot rules
shared/cars.ts         where cars park and who sits where
shared/protocol.ts     messages between browser and server
server/index.ts        web server, rooms, notes, now-playing
src/world/city.ts      every building, by district
src/people/receiver.ts the characters
src/world/pets.ts      the cat and the dog
src/world/vehicle.ts   the cars and how they drive
src/audio/voice.ts     proximity voice
src/audio/radio.ts     streams, static, mixing
src/audio/band.ts      the house band
src/ui/, src/main.ts   interface
```

## Credits

Music by SomaFM, which is listener-supported: [give them something](https://somafm.com/support/) if a station stays with you. Type: Michroma and Instrument Sans. Built with three.js.

MIT licence.
