// One address, two pages (index.htm): loads the scripts of the one that is there. Each is its own bundle, so phones never
// download the 3D scene. If a page's scripts fail to load, its markup still works.
if (document.documentElement.classList.contains('is-desktop')) import('./desktop.js');
else import('./phone/index.js');
