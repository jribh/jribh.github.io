// Tablets (index.htm, html.is-tablet): the desktop's page in its two tablet layouts, landscape and portrait, with the head as footage
// (../phone/scene.js, with footage and framing of its own: kit.js). The live 3D scene ran at 46 frames a second on an M1 iPad Pro
// while the page scrolled, and at 27 once it was warm; this holds 60. The order matters: smoothScroll.js first, projectRouter.js last.
import '../smoothScroll.js';
import '../gridToggle.js';
import '../textReveal.js';
import '../textAnimations.js';
import '../bigCatsReveal.js';
import '../workCardsAnimation.js';
import '../workCardArt.js';
import '../workCardTitles.js';
import '../contactCopy.js';
import '../contactForm.js';
import '../gsapButtonFlair.js';
import '../beyondSvgAnim.js';
import '../eyeCandyAnim.js';
import '../contactReturnBtn.js';
import '../contactArrowAnimation.js';
import '../curtainsDown.js';
import { TABLET_KIT } from './kit.js';
import { begin } from '../phone/begin.js';
import { playMusic } from './music.js';
import '../index.js';
import '../projectRouter.js';

begin(TABLET_KIT);
playMusic();
