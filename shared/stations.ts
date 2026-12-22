// The eight stations. Client, server and map all read this one list.
export interface Station {
  id: string;
  name: string;
  freq: number;          // position on the dial, MHz
  x: number; z: number;  // broadcast centre
  radius: number;        // how far the signal carries
  color: string;
  channel: string;       // SomaFM channel id
  show: string;          // SomaFM channel title
  genre: string;
  blurb: string;         // back of the QSL card
  hidden?: boolean;      // off the dial until someone finds it
  nightOnly?: boolean;   // on air 22:00–05:00 city time
}

export const STATIONS: Station[] = [
  { id: 'pirate', name: 'Pirate Radio', freq: 88.3, x: -50, z: 35, radius: 15, color: '#ff5a4d',
    channel: 'beatblender', show: 'Beat Blender', genre: 'Late-night deep house', hidden: true,
    blurb: 'One boat, one mast, no licence. If you can hear this, you are already in the basin.' },
  { id: 'rain', name: 'Rain Station', freq: 90.6, x: 0, z: -33, radius: 19, color: '#74c7e6',
    channel: 'dronezone', show: 'Drone Zone', genre: 'Slow atmospheric ambient',
    blurb: 'It has rained on platform one since the platform was built. The train is on time.' },
  { id: 'cafe', name: 'Jazz Café', freq: 93.2, x: -42, z: -30, radius: 18, color: '#ffb454',
    channel: 'sonicuniverse', show: 'Sonic Universe', genre: 'Jazz, bent a little',
    blurb: 'The kitchen closed years ago. Somebody still sets the tables.' },
  { id: 'lofi', name: 'Lo-Fi Laundry', freq: 95.8, x: -43, z: 0, radius: 18, color: '#9ddc7e',
    channel: 'fluid', show: 'Fluid', genre: 'Instrumental hip-hop',
    blurb: 'Warm air, one odd sock, forty minutes left on the dryer.' },
  { id: 'neon', name: 'Neon Arcade', freq: 98.5, x: 43, z: -31, radius: 19, color: '#ff6fb8',
    channel: 'groovesalad', show: 'Groove Salad', genre: 'Downtempo and ambient grooves',
    blurb: 'Every high score belongs to the same three letters.' },
  { id: 'desert', name: 'Desert Radio', freq: 101.4, x: 43, z: 0, radius: 19, color: '#f6d35b',
    channel: 'secretagent', show: 'Secret Agent', genre: 'Spy jazz and lounge',
    blurb: 'The dish has listened for thirty years. Last night something hummed back.' },
  { id: 'mall', name: 'Vaporwave Mall', freq: 104.2, x: 0, z: 31, radius: 20, color: '#6fe3cf',
    channel: 'vaporwaves', show: 'Vaporwaves', genre: 'Vaporwave, all of it',
    blurb: 'All shops closed. Fountain open. Please enjoy the escalator.' },
  { id: 'midnight', name: 'The Midnight Hour', freq: 107.1, x: 43, z: 31, radius: 18, color: '#a79bff',
    channel: 'illstreet', show: 'Illinois Street Lounge', genre: 'Vintage lounge and exotica', nightOnly: true,
    blurb: 'A ruin by day. After ten the lamps light themselves and the band is already playing.' },
];

export const stationById = (id: string | null) => STATIONS.find((s) => s.id === id) ?? null;
