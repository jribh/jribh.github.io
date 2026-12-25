// The home page's layouts, as the scripts need to know them. Each matches a breakpoint in styles.css: keep them
// in step.
//
// PHONE: the phone layout, one column throughout (≤768px).
// COVER: section 2 is set like a magazine's cover, its words in one line across the top and the head in front of their
//   feet: portrait phones, and portrait tablets, where the words either side of the head were mostly behind it (an
//   iPad's 820-1024px wide portrait screen).
// WHOLE_GLASS: the glass covers the whole scene rather than its left half: phones either way up, and those tablets.
// ONE_COLUMN: About and contact are a single column (≤1024px), so their copy lies over the head: the head stays
//   in the middle at contact and the scene steps back behind both.
// IS_PHONE: a phone, either way up (index.htm): the head is footage there (src/phone/) in place of the live 3D scene.
// IS_TABLET: a tablet, either way up. Its layouts are the wide screen's, side by side (landscape) or in one column (portrait), never
//   the phones' (index.htm widens a small one's page a little to keep it so); the head is footage too (src/tablet/).
// FILMED: either of them.
// STAGE: tablets where Contact is one column: LET'S TALK and the head have the screen to themselves and the form comes below, as on
//   phones (tablet.css). In landscape the form stands beside the head.
const root = document.documentElement.classList;
export const IS_PHONE = root.contains('is-phone');
export const IS_TABLET = root.contains('is-tablet');
export const FILMED = IS_PHONE || IS_TABLET;
export const STAGE = matchMedia('(orientation: portrait), (width <= 1024px)');
export const PHONE = matchMedia('(width <= 768px)');
export const COVER = matchMedia('(width <= 1100px) and (orientation: portrait)');
export const WHOLE_GLASS = matchMedia('(width <= 768px), (width <= 1100px) and (orientation: portrait)');
export const ONE_COLUMN = matchMedia('(width <= 1024px)');
