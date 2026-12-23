// The opening's one timeline, shared by the page (opening.js) and the camera (tools/phone/film.mjs), so the sun on the
// page and its light on the filmed head stay together. t: 0..1 through the film.
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Keyframes [t, value], joined smoothly (monotone cubic: nothing overshoots). */
export function curve(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], u = (t - keys[i][0]) / h, a = keys[i][1], b = keys[i + 1][1];
    return (2 * u ** 3 - 3 * u ** 2 + 1) * a + (u ** 3 - 2 * u ** 2 + u) * h * m[i] + (-2 * u ** 3 + 3 * u ** 2) * b + (u ** 3 - u ** 2) * h * m[i + 1];
  };
}

// The sun: its middle (from the picture's foot) and radius, in heights of the film's picture.
const sunR = curve([[0.17, 0], [0.30, 0.24], [0.44, 0.33], [0.60, 1.25]]);
const sunY = curve([[0.17, 0.22], [0.36, 0.60]]);
/** { r, y, gone }: gone 0..1 as it climbs off the top. */
export function sunAt(t) {
  const gone = clamp01((t - 0.75) / 0.15);
  return { r: gone >= 1 ? 0 : sunR(t), y: sunY(t) + 2.7 * gone * gone, gone };
}
