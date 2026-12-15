// The home page's layouts, as the scripts need to know them. Each matches a breakpoint in styles.css: keep them
// in step.
//
// PHONE: the phone layout, one column throughout (≤768px).
// STACKED: section 2's words stand one over the other and the page shows them itself, in front of the scene, on
//   a whole pane of glass: phones, and portrait tablets, where side by side in the scene the head crowded them
//   out (an iPad's 820–1024px wide portrait screen).
// ONE_COLUMN: About and contact are a single column (≤1024px), so their copy lies over the head: the head stays
//   in the middle at contact and the scene steps back behind both.
export const PHONE = matchMedia('(width <= 768px)');
export const STACKED = matchMedia('(width <= 768px), (width <= 1100px) and (orientation: portrait)');
export const ONE_COLUMN = matchMedia('(width <= 1024px)');
