// Phones (index.htm, html.is-phone): the desktop's page, its words, layout, cards, reveals and form, with the head as footage
// in place of the live 3D scene (scene.js). So this is desktop.js's list without the scene, the cursor and the cards' moving
// drawings, which phones get as pictures. The order matters: smoothScroll.js first, projectRouter.js last.
import '../smoothScroll.js';
import '../gridToggle.js';
import '../textReveal.js';
import '../textAnimations.js';
import '../bigCatsReveal.js';
import '../workCardsAnimation.js';
import '../workCardTitles.js';
import '../contactCopy.js';
import '../contactForm.js';
import '../gsapButtonFlair.js';
import '../beyondSvgAnim.js';
import '../eyeCandyAnim.js';
import '../contactArrowAnimation.js';
import '../curtainsDown.js';
import './pictures.js';
import { PHONE_KIT } from './kit.js';
import { begin } from './begin.js';
import '../index.js';
import '../projectRouter.js';

begin(PHONE_KIT);
