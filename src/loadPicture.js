import * as THREE from 'three';

// A texture from a picture's address, decoded off the main thread where the browser can (createImageBitmap): an <img>
// is decoded as it is handed to the GPU, on the main thread, 30 ms for the hair's. `flipY` has no effect on a bitmap;
// it is made the way up a texture with flipY off wants it.
const AS_IT_IS = { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

export async function loadPicture(url) {
  let picture;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    picture = await createImageBitmap(await res.blob(), AS_IT_IS);
  } catch {
    picture = new Image(); // (older Safari takes no options)
    picture.src = url;
    await picture.decode();
  }
  const tex = new THREE.Texture(picture);
  tex.needsUpdate = true;
  return tex;
}
