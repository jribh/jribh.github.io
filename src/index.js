// Navbar interaction logic

function setActive(key) {
	// Update bottom navbar links
	const links = document.querySelectorAll('.navbar__link');
	links.forEach((a) => a.classList.toggle('is-active', a.dataset.nav === key));
	
	// Update navbar state (Primary vs Secondary)
	updateNavbarState(key);
}

function updateNavbarState(key) {
	const navbar = document.querySelector('.navbar');
	if (!navbar) return;
	
	// Primary state (no background) for 'home' section, Secondary state for all others
	if (key === 'home') {
		navbar.classList.remove('navbar--secondary');
	} else {
		navbar.classList.add('navbar--secondary');
	}
}

function initNavbar() {
	const links = document.querySelectorAll('.navbar__link');
	if (!links.length) return;

	links.forEach((a) => {
		a.addEventListener('click', (e) => {
			// allow anchor default behavior but update active state
			const key = a.dataset.nav;
			setActive(key);
		});
		a.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				setActive(a.dataset.nav);
				a.click();
			}
		});
	});

	// Add click handler for center logo to scroll to top
	const logo = document.querySelector('.navbar__logo');
	if (logo) {
		logo.style.cursor = 'pointer';
		logo.tabIndex = 0; // Make focusable
		logo.addEventListener('click', () => {
			if (window.smoothScroll && typeof window.smoothScroll.scrollTo === 'function') {
				window.smoothScroll.scrollTo(0, 800);
			} else {
				window.scrollTo({ top: 0, behavior: 'smooth' });
			}
			setActive('home');
		});
		logo.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				logo.dispatchEvent(new MouseEvent('click', { bubbles: true })); // (an SVG has no click())
			}
		});
	}

	// set active from hash if present
	const hash = location.hash.replace('#', '');
	if (hash) {
		const match = Array.from(links).find((a) => a.getAttribute('href') === `#${hash}`);
		if (match) setActive(match.dataset.nav);
	} else {
		// Initialize navbar state on page load (starts at home/Primary state)
		updateNavbarState('home');
	}
}

function initScrollbar() {
	let scrollTimeout;
	let rafPending = false;

	const isTouchLike = (
		(window.smoothScroll && window.smoothScroll.isTouchDevice) ||
		(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
		('ontouchstart' in window) ||
		(navigator.maxTouchPoints > 0)
	);
	
	// Get scroll position from smooth scroll or fallback to window
	const getScrollPosition = () => {
		// On touch devices, rely on native scrollY (rAF can pause during scroll)
		if (isTouchLike) return window.scrollY;
		if (window.smoothScroll && window.smoothScroll.scrollCurrent !== undefined) {
			return window.smoothScroll.scrollCurrent;
		}
		return window.scrollY;
	};

	// (For the body's own scrollbar. On desktop the body doesn't scroll, so only touch devices need it.)
	const updateScrollingState = () => {
		const scrollY = getScrollPosition();

		document.body.classList.add('is-scrolling');
		clearTimeout(scrollTimeout);
		scrollTimeout = setTimeout(() => {
			document.body.classList.remove('is-scrolling');
		}, 150);

		updateNavbarOnScroll(scrollY);
	};

	// On touch devices, use the native scroll event (rAF loops can stall during scrolling on iOS)
	if (isTouchLike) {
		const onNativeScroll = () => {
			if (rafPending) return;
			rafPending = true;
			requestAnimationFrame(() => {
				rafPending = false;
				updateScrollingState();
			});
		};
		window.addEventListener('scroll', onNativeScroll, { passive: true });
		// Prime state
		updateScrollingState();
		return;
	}
	
	// Every frame the page moves; at rest, a few times a second, for what else it depends on (a resize, the layout).
	let lastY = NaN, lastAt = 0;
	const monitorScroll = (now) => {
		const y = getScrollPosition();
		if (y !== lastY || now - lastAt > 200) {
			lastY = y; lastAt = now;
			updateNavbarOnScroll(y);
		}
		
		// Continue monitoring
		requestAnimationFrame(monitorScroll);
	};
	
	// Start monitoring
	requestAnimationFrame(monitorScroll);
}

import { updateVeil } from './backgroundVeil.js';
import { setSceneCalmTarget } from './sceneCalm.js';
import { setRailContext, holdRail, releaseRail } from './sideRail.js';
import { homeRailContext } from './homeRail.js';
import { ONE_COLUMN, FILMED } from './layout.js';
import { contactTop } from './contactPlace.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const docTop = (node) => { let y = 0; for (let n = node; n; n = n.offsetParent) y += n.offsetTop || 0; return y; };

// Which nav item each section belongs to (sections are matched by element, not position, so their order can change).
function sectionKey(section) {
	if (section.id === 'home') return 'home';
	if (section.id === 'work' || section.dataset.section === '4') return 'work';
	if (section.id === 'contact') return 'contact';
	return 'about';
}

// Where the sections and the work cards are. Read from layout at most every 500 ms, and at once on a resize:
// on desktop this runs every frame, and reading offsetTop between other scripts' style writes made the browser
// lay the page out again mid-frame.
let navLayout = null;
function navbarLayout() {
	const now = performance.now();
	const w = window.innerWidth, h = window.innerHeight;
	if (navLayout && now - navLayout.at < 500 && navLayout.w === w && navLayout.h === h) return navLayout;
	const sections = [...document.querySelectorAll('.content-section')];
	const work = document.getElementById('work');
	const firstCard = work && work.querySelector('.work-card-link');
	navLayout = {
		at: now, w, h, sections,
		tops: sections.map((el) => el.offsetTop),
		heights: sections.map((el) => el.offsetHeight),
		cardTop: work && firstCard ? docTop(firstCard) : NaN,
		workBottom: work && firstCard ? docTop(work) + work.offsetHeight : NaN,
		navbar: document.querySelector('.navbar'),
		heroLogo: document.querySelector('.navbar__logo-hero'),
		smallLogo: document.querySelector('.navbar__logo'),
		darkOverlay: document.getElementById('dark-overlay'),
		links: document.querySelectorAll('.navbar__link'),
	};
	return navLayout;
}

// Inline styles written only when they change.
function setStyle(el, prop, value) {
	if (el && el.style[prop] !== String(value)) el.style[prop] = value;
}

function updateNavbarOnScroll(scrollY = null) {
	if (window.__projectOverlayOpen) return;
	const layout = navbarLayout();
	const { navbar, heroLogo, smallLogo, darkOverlay, links, sections } = layout;
	if (!navbar) return;

	if (scrollY === null) {
		scrollY = window.smoothScroll && window.smoothScroll.scrollCurrent !== undefined
			? window.smoothScroll.scrollCurrent
			: window.scrollY;
	}
	const vh = window.innerHeight;

	// The section under the middle of the screen.
	const mid = scrollY + vh / 2;
	let current = sections[0];
	sections.forEach((section, i) => {
		const top = layout.tops[i];
		if (mid >= top && mid < top + layout.heights[i]) current = section;
	});
	const currentSection = sectionKey(current);
	const isHome = current === sections[0];

	// Primary navbar state only at the very top.
	navbar.classList.toggle('navbar--secondary', !isHome);
	// html.scene-veiled: Work is under the middle of the screen (light mode's veil is pale too, so no style uses it now).
	const veiled = current.id === 'work';
	if (veiled !== updateNavbarOnScroll._veiled) {
		updateNavbarOnScroll._veiled = veiled;
		document.documentElement.classList.toggle('scene-veiled', veiled);
	}
	setStyle(heroLogo, 'visibility', isHome ? 'visible' : 'hidden'); setStyle(heroLogo, 'pointerEvents', isHome ? 'auto' : 'none');
	setStyle(smallLogo, 'visibility', isHome ? 'hidden' : 'visible'); setStyle(smallLogo, 'pointerEvents', isHome ? 'none' : 'auto');

	// Where copy sits over the 3D scene, the scene steps back rather than being blacked out: it racks out of
	// focus (calm, drawn in the scene: sceneCalm.js; phones also settle its highlights a little), and a light scrim,
	// shaded more behind the middle of the screen than at its edges (#dark-overlay), keeps the copy legible.
	// Intro and eye candy: clear. About: on phones, where the copy covers the head. Work: everywhere (it sits
	// under the blur). The empty stretch after Work: clear, so leaving Work racks the head back into focus (the glass
	// still covers it there for a while: main.js). Contact: where it is one column (phones, tablets in portrait,
	// ≤1024px: layout.js ONE_COLUMN), for the form, which lies over the head there; About too. On phones and tablets the
	// head stands clear at Contact, with the form below it or beside it (phone/phone.css, tablet/tablet.css).
	{
		const oneColumn = ONE_COLUMN.matches;
		let calm = 0, scrim = 0;
		// Phones keep it light (main.js also eases the scene's own settling there): mostly the focus pull.
		if (current.id === 'about') { calm = oneColumn ? 1 : 0; scrim = oneColumn ? 0.15 : 0; }
		else if (current.id === 'work') calm = 1; // (its own dark rises there: backgroundVeil.js)
		else if (current.id === 'contact' && !FILMED) { calm = oneColumn ? 1 : 0; scrim = oneColumn ? 0.35 : 0; }
		setSceneCalmTarget(calm);
		if (darkOverlay) {
			darkOverlay.classList.toggle('is-visible', scrim > 0);
			setStyle(darkOverlay, 'opacity', scrim);
		}
	}

	// Progressive blur to black behind the work cards. It rises a quarter to a third of a screen ahead of the first
	// card, so the scene falls away under "Case Studies" before the card arrives, and lifts again the same way as
	// the end of the section (the big cats) leaves. It starts with the card still a fifth of a screen below the
	// bottom edge, about when the last of About's copy is in view.
	if (Number.isFinite(layout.cardTop)) {
		const cardTop = layout.cardTop - scrollY;
		const workBottom = layout.workBottom - scrollY;
		const enter = clamp01((vh * 1.2 - cardTop) / vh);
		const exit = clamp01((vh - workBottom) / (vh * 0.9));
		updateVeil(enter, exit);
	}

	links.forEach((a) => a.classList.toggle('is-active', a.dataset.nav === currentSection));
}

function initContactButton() {
	const contactButton = document.querySelector('.enterprise-buttons button');
	if (!contactButton) return;

	contactButton.addEventListener('click', () => {
		const contactSection = document.getElementById('contact');
		if (contactSection) {
			// Set flag to indicate we arrived via the contact button
			window.__arrivedViaContactButton = true;
			
			// Reset the clicked state to allow button to show again
			if (window.contactReturnButton) {
				window.contactReturnButton.hasBeenClicked = false;
			}
			
			const targetPosition = contactTop();
			if (window.smoothScroll && typeof window.smoothScroll.scrollTo === 'function') {
				window.smoothScroll.scrollTo(targetPosition, 1200);
			} else {
				window.scrollTo({ top: targetPosition, behavior: 'smooth' });
			}
			setActive('contact');
		}
	});
}

const start = () => {
	initNavbar();
	setRailContext(homeRailContext());
	// The intro reveals the strips with the rest of the navigation (main.js calls __siteRail.release()).
	if (!window.__startupDone) {
		holdRail();
		// Safety net: whatever path the intro takes, the strips come in once it's done.
		window.addEventListener('portfolio:startup-done', () => releaseRail(400), { once: true });
	}
	initContactButton();
	initScrollbar();
	// Initial check for navbar state on page load
	setTimeout(() => {
		updateNavbarOnScroll();
	}, 100);
};
// (The page's scripts can come in after DOMContentLoaded: boot.js. Then once they are all in.)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else setTimeout(start, 0);
