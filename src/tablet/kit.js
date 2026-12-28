// Tablets' footage and how they frame it (../phone/scene.js). One film for both ways up: its frame is wide enough for landscape and
// tall enough for portrait. Shot by tools/phone/film.mjs --kit tablet, in the tablets' own rooms.
import { STAGE } from '../layout.js';
import film from '../assets/tablet/head.mp4';
import film264 from '../assets/tablet/head-h264.mp4';
import first from '../assets/tablet/head-first.webp';
import lids from '../assets/tablet/head-lids.webp';
import level from '../assets/tablet/head-unlit.webp';
import down from '../assets/tablet/head-unlit-down.webp';
import rise from '../assets/tablet/head-rise.mp4';
import rise264 from '../assets/tablet/head-rise-h264.mp4';
import fineDark from '../assets/tablet/head-fine-dark.mp4';
import fineRed from '../assets/tablet/head-fine-red.mp4';
import fineLight from '../assets/tablet/head-fine-light.mp4';
import fineTurned from '../assets/tablet/head-fine-turned.mp4';
import turn from '../assets/tablet/head-turn.mp4';
import turnLids from '../assets/tablet/head-lids-turned.webp';
import fineLids from '../assets/tablet/head-lids-fine.webp';
import rooms from '../assets/tablet/rooms.webp';
import roomsWide from '../assets/tablet/rooms-wide.webp';
import meta from '../assets/tablet/head.json';

export const TABLET_KIT = {
  meta, first, lids,
  film: [film, film264],
  moves: () => true,
  still: null,
  rooms: (upright) => (upright ? rooms : roomsWide),
  level: () => level,
  down: () => down,
  rise: () => [rise, rise264],
  // The head in each light, half as fine again, shown while the page rests (the last: turned, at Contact): the usual film has one pixel for each point of a 12.9" iPad's screen,
  // which has two, and the head looked soft there. (asks: what a device has to say it plays in hardware.)
  fine: { films: [fineDark, fineRed, fineLight, fineTurned], lids: fineLids, asks: { contentType: 'video/mp4; codecs="hvc1.1.6.L153.B0"', width: 1728, height: 2304, bitrate: 3e6, framerate: 30 } },
  // iPads on their side: the film for Contact, where the head turns toward the form, and its blink once turned (scene.js, TURN).
  turn: { film: turn, lids: turnLids },
  // As the live scene framed it there (main.js updateOrthoFrustum).
  view: (upright) => (upright ? { span: 44.8, low: 1, tall: 1 } : { span: 32, low: 1, tall: 1 }),
  stage: () => STAGE.matches,
  /** Safari's bar along the top takes the colour of the scene's upper edge (barColour.js). */
  bar: true,
  // (At 2 an M1 iPad Pro kept 60 frames a second cool and 46 warm; at 1.35, both. At rest it draws 30 a second: there, 2.)
  densities: [1.4, 1.2, 1],
  molten: false, // (section 2's words stay whole: their way in hasn't been measured on an iPad)
  rest: 2,
};
