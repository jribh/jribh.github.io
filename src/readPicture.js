// For a moment after Safari says that a picture has come and is decoded, a canvas gets nothing of it, and what is read from it is empty (on a
// project's page opened by its own address, about every second time: its bar was plain dark).
/** Waits until something of the picture can be read (2 s at most). */
export async function readable(img) {
  if (!img?.naturalWidth) return;
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = 1;
  for (let i = 0; i < 25; i++) {
    x.drawImage(img, 0, 0, 1, 1);
    if (x.getImageData(0, 0, 1, 1).data[3]) return;
    await new Promise((r) => setTimeout(r, 80));
  }
}
