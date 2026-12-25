// One address, three pages (index.htm): loads the scripts of the one that is there. Each is its own bundle, so phones and tablets
// never download the 3D scene. If a page's scripts fail to load, its markup still works.
const { classList } = document.documentElement;
if (classList.contains('is-desktop')) import('./desktop.js');
else if (classList.contains('is-tablet')) import('./tablet/index.js');
else import('./phone/index.js');
