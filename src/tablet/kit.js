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
  // As the live scene framed it there (main.js updateOrthoFrustum).
  view: (upright) => (upright ? { span: 44.8, low: 1, tall: 1 } : { span: 32, low: 1, tall: 1 }),
  stage: () => STAGE.matches,
  // (At 2 an M1 iPad Pro kept 60 frames a second cool and 46 warm; at 1.35, both.)
  densities: [1.4, 1.2, 1],
};
