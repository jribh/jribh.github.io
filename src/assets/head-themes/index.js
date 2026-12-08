// Made by npm run head:build from blender_head/head_v2.blend (tools/head/themes.py): don't edit by hand.
// Each baked theme: its textures (shown unlit, as baked) and the colours of its eyes and collar.
import lightFace from './light/Face.webp';
import lightHair from './light/Hair.webp';
import lightSweater from './light/Sweater.webp';
import lightEyes from './light/Eyes.webp';

export default {
  light: { maps: { Face: lightFace, Hair: lightHair, Sweater: lightSweater, Eyes: lightEyes }, eye: "#fffcf6", black: "#595965" },
};
