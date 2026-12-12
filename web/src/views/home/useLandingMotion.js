import gsap from 'gsap';
import { animateHero } from './heroMotion.js';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

// Measure layout before the panel and cards translate, even during a resize mid-animation.
function evidenceTrigger(element, viewportEdge) {
  const section = element.closest('.sn-evidence');
  return {
    trigger: section,
    start: () => {
      let offset = 0;
      for (let node = element; node && node !== section; node = node.offsetParent) {
        offset += node.offsetTop;
      }
      return 'top+=' + offset + ' ' + viewportEdge;
    },
    toggleActions: 'play none none reset',
  };
}

function animateRainfall(find) {
  const flow = find('.sn-flow')[0];
  const drops = flow.querySelectorAll('line');
  const trace = flow.querySelector('.sn-threshold-trace polyline');
  const length = trace.getTotalLength();
  const pin = flow.querySelector('.sn-risk-pin');
  const [rainPulse, riskPulse] = flow.querySelectorAll('i b');

  gsap.from(flow.children, {
    y: 14,
    opacity: 0,
    duration: 0.48,
    stagger: 0.1,
    ease: 'power3.out',
    scrollTrigger: evidenceTrigger(flow, '88%'),
  });

  gsap.set(trace, { strokeDasharray: length, strokeDashoffset: -length });
  const cycle = gsap.timeline({
    repeat: -1,
    repeatDelay: 1.1,
    scrollTrigger: {
      ...evidenceTrigger(flow, '88%'),
      end: () => '+=' + (window.innerHeight * 0.88 + flow.offsetHeight),
      toggleActions: 'play pause resume pause',
    },
  });
  function sendPulse(pulse) {
    cycle
      .set(pulse, { xPercent: -100, opacity: 1 })
      .to(pulse, { xPercent: 0, duration: 0.6, ease: 'none' })
      .to(pulse, { opacity: 0, duration: 0.18 });
  }

  cycle
    .to(drops, { y: 3, opacity: 0, duration: 0.3, stagger: 0.085, ease: 'power1.in' }, 0.45)
    .set(drops, { y: -1.5 })
    .to(drops, { y: 0, opacity: 1, duration: 0.25, stagger: 0.07 });
  sendPulse(rainPulse);
  cycle
    .set(trace.ownerSVGElement, { opacity: 1 }, '<')
    .to(trace, { strokeDashoffset: 0, duration: 0.62, ease: 'sine.inOut' }, '<')
    .to(trace.ownerSVGElement, { opacity: 0, duration: 0.25 });
  sendPulse(riskPulse);
  cycle
    .to(pin, { y: -6, scale: 1.13, duration: 0.25, ease: 'power2.out' }, '<-0.2')
    .to(pin, { y: 0, scale: 1, duration: 0.58, ease: 'elastic.out(1, 0.55)' });
}

function animateEvidence(find, small) {
  gsap.from('.sn-evidence-panel', {
    y: () => Math.min(120, window.innerHeight * 0.16),
    ease: 'power1.out',
    scrollTrigger: {
      trigger: '#accuracy',
      start: 'top bottom',
      end: 'top 48%',
      scrub: 0.42,
      invalidateOnRefresh: true,
    },
  });
  gsap.from('.sn-evidence .sn-centered > *', {
    opacity: 0,
    y: 26,
    stagger: 0.1,
    duration: 0.72,
    ease: 'power3.out',
    scrollTrigger: evidenceTrigger(find('.sn-evidence .sn-centered')[0], '89%'),
  });

  const cards = find('.sn-bento article');
  const reveal = {
    opacity: 0,
    y: small ? 34 : 56,
    scale: 0.97,
    duration: 0.86,
    ease: 'power3.out',
  };
  if (small) {
    cards.forEach((card) => {
      gsap.from(card, { ...reveal, scrollTrigger: evidenceTrigger(card, '99%') });
    });
  } else {
    gsap.from(cards, {
      ...reveal,
      stagger: 0.18,
      scrollTrigger: evidenceTrigger(find('.sn-bento')[0], '94%'),
    });
  }
  animateRainfall(find);
}

// Each card starts at a different distance and angle and meets around the white
// district card. A line then cuts every other card in two, the halves part and
// fade, and the district card stays, slightly larger. The scroll ends on a hold.
function assembleSignals(timeline, grid, small) {
  const spread = () => Math.min(
    (grid.parentElement.clientWidth - grid.offsetWidth) / 2 - 12,
    grid.offsetWidth * 0.96,
  );
  // Horizontal spread, vertical offset in card heights (%), tilt, arrival delay.
  const poses = [
    [-0.55,  10, -14, 0.09], [-0.14, -9,  9, 0.02], [0.70,   8,  15, 0.13],
    [-1.00,  -5,   8, 0.15], [ 0.00,  0,  0, 0.00], [0.97,   3,  -9, 0.07],
    [-0.61, -10, -10, 0.04], [ 0.12,  8,  7, 0.11], [0.48,   4, -13, 0.00],
  ];
  Array.from(grid.children).forEach((tile, i) => {
    const [x, yPercent, rotation, delay] = poses[i];
    const core = tile.classList.contains('core-tile');
    timeline.fromTo(tile, {
      x: () => x * spread(),
      yPercent,
      rotation,
      scale: core ? 0.94 : small ? 0.76 : 0.86,
    }, {
      x: 0, yPercent: 0, rotation: 0, scale: 1,
      duration: 0.65,
      ease: 'power2.inOut',
    }, delay);
  });
  timeline.fromTo(grid.querySelector('.core-tile svg'),
    { scale: 1 },
    { scale: 1.18, yoyo: true, repeat: 1, duration: 0.15, ease: 'sine.inOut' },
    0.7,
  );

  grid.querySelectorAll('.signal-tile').forEach((tile, i) => {
    const at = 1 + i * 0.03;
    const line = tile.querySelector('.tile-cut');
    const part = (half, side) => timeline.fromTo(tile.querySelector(half),
      { xPercent: 0, yPercent: 0, rotation: 0, opacity: 1 },
      { xPercent: side * 5, yPercent: side * 20, rotation: side * 5, duration: 0.3, ease: 'power2.in' },
      at + 0.13,
    ).to(tile.querySelector(half), { opacity: 0, duration: 0.2, ease: 'power1.in' }, at + 0.23);
    timeline.fromTo(line,
      { rotation: -6.84, scaleX: 0, opacity: 1, transformOrigin: '0% 50%' },
      { scaleX: 1, duration: 0.13, ease: 'power2.inOut' },
      at,
    ).to(line, { opacity: 0, duration: 0.14 }, at + 0.17);
    // The shadow belongs to the whole card, so it goes as soon as the card is cut.
    timeline.fromTo(tile,
      { boxShadow: '0px 10px 24px -16px rgba(5, 46, 22, 0.4)' },
      { boxShadow: '0px 10px 24px -16px rgba(5, 46, 22, 0)', duration: 0.12 },
      at + 0.1,
    );
    part('.tile-half.top', -1);
    part('.tile-half.bottom', 1);
  });
  timeline.fromTo(grid.querySelector('.core-tile'),
    { scale: 1 },
    { scale: small ? 1.3 : 1.4, duration: 0.4, ease: 'power2.inOut', immediateRender: false },
    1.28,
  ).to({}, { duration: 0.2 });
}

export function useLandingMotion(root, setHint, setActive) {
  useGSAP(
    () => {
      const page = root.current;
      const find = gsap.utils.selector(page);
      const nav = find('.sn-nav')[0];
      const media = gsap.matchMedia();
      const guide = find('.sn-guide')[0];
      const tips = [
        ['.sn-portal', 'Follow one reading from the hillside to the map.'],
        ['.sn-workflow', 'Scroll to see each step on the tablet.'],
        ['#platform', 'The district API shows the rain behind a warning.'],
        ['#accuracy', 'Check the threshold and the model’s test results.'],
        ['#use-cases', 'Try the photo slider on the road blockage card.'],
        ['#live', 'Select a district to open its monitor.'],
        ['.sn-signals', 'Bring the maps and field reports together.'],
        ['#faq', 'Open a question to see the answer.'],
      ];
      tips.forEach(([selector, message]) => {
        const section = find(selector)[0];
        ScrollTrigger.create({
          trigger: section,
          start: 'top 75%',
          end: 'bottom 75%',
          onToggle: (self) => {
            if (self.isActive) {
              guide.dataset.tone = section.dataset.tone;
              setHint(message);
            }
          },
        });
      });
      const setTone = (tone) => {
        nav.dataset.tone = tone;
      };
      find('section[data-tone], footer[data-tone]').forEach((section) => {
        ScrollTrigger.create({
          trigger: section,
          start: 'top 48px',
          endTrigger: section.id === 'platform' ? '#accuracy' : section,
          end: section.id === 'platform' ? 'top 48px' : 'bottom 48px',
          onToggle: (self) => {
            if (self.isActive) setTone(section.dataset.tone);
          },
        });
      });
      ScrollTrigger.create({
        trigger: '.sn-portal',
        start: 'top 75%',
        endTrigger: '.sn-close',
        end: 'top 75%',
        toggleClass: { targets: find('.sn-float,.sn-guide'), className: 'available' },
      });
      media.add(
        {
          desktop: '(min-width: 768px)',
          stack: '(min-width: 768px) and (min-height: 651px)',
          small: '(max-width: 767px)',
          motion: '(min-height: 540px)',
        },
        (context) => {
          if (!context.conditions.motion) return;
          const small = context.conditions.small;
          const scrub = (trigger, smoothing = true) =>
            gsap.timeline({
              defaults: { ease: 'none' },
              scrollTrigger: {
                trigger,
                start: 'top top',
                end: 'bottom bottom',
                scrub: smoothing,
                invalidateOnRefresh: true,
              },
            });
          const disposeHero = animateHero(find('.sn-hero')[0], small, setActive);
          ScrollTrigger.create({
            trigger: '.sn-hero',
            start: 'top top',
            end: 'bottom bottom',
            onUpdate: (self) => {
              if (self.isActive || self.progress === 0)
                setTone(self.progress > 0.46 ? 'white' : 'mist');
            },
          });
          // Scroll adds rotation while the lettering keeps turning at a steady pace.
          const portal = scrub('.sn-portal', 0.65);
          portal
            .to('.portal-ring', { rotation: 150, duration: 1 }, 0)
            .to('.portal-copy', { autoAlpha: 0, y: -45, duration: 0.3 }, 0.3)
            .to('.portal-halo', { scale: 18, duration: 0.5, ease: 'power2.in' }, 0.5)
            .to(
              '.portal-disc',
              { y: () => -window.innerHeight * 0.14, duration: 0.52, ease: 'sine.inOut' },
              0.48,
            )
            .to('.portal-ring', { autoAlpha: 0, duration: 0.25, ease: 'sine.inOut' }, 0.7)
            .to('.portal-disc b', { scale: 1.3, duration: 0.35, ease: 'sine.inOut' }, 0.65);
          const workflow = scrub('.sn-workflow');
          for (let i = 1; i <= 2; i++) {
            const pos = i === 1 ? 0.28 : 0.64;
            workflow
              .to('.wf-step-' + (i - 1), { opacity: 0.45, duration: 0.08 }, pos)
              .to(
                '.wf-step-' + (i - 1) + ' > div',
                { gridTemplateRows: '0fr', opacity: 0, duration: 0.08 },
                pos,
              )
              .to('.wf-step-' + i, { opacity: 1, duration: 0.08 }, pos)
              .to(
                '.wf-step-' + i + ' > div',
                { gridTemplateRows: '1fr', opacity: 1, duration: 0.12 },
                pos,
              )
              .to('.wf-' + i, { opacity: 1, duration: 0.12 }, pos);
          }
          workflow.to('.wf-tablet', { y: -9, duration: 0.15 }, 0.85);
          gsap.to('.sn-contours', {
            yPercent: 17,
            rotation: 18,
            ease: 'none',
            scrollTrigger: {
              trigger: '#platform',
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          });
          find(
            '.sn-pad:not(.sn-evidence-panel) h2,.sn-layers article,.sn-stats > div,.sn-faq details,.sn-entry,.sn-banner',
          ).forEach((el) => {
            gsap.from(el, {
              y: 26,
              opacity: 0.15,
              duration: 0.55,
              ease: 'power2.out',
              scrollTrigger: { trigger: el, start: 'top 94%', once: true },
              clearProps: 'opacity,transform',
            });
          });
          if (context.conditions.stack)
            find('.sn-case')
              .slice(0, -1)
              .forEach((card, i) => {
                gsap
                  .timeline({
                    defaults: { ease: 'none', duration: 1 },
                    scrollTrigger: {
                      trigger: find('.sn-case')[i + 1],
                      start: 'top 85%',
                      end: 'top 18%',
                      scrub: true,
                    },
                  })
                  .to(card, { scale: 0.92 }, 0)
                  .to(card.children, { opacity: 0.48 }, 0);
              });
          assembleSignals(scrub('.sn-signals', 0.55), find('.sn-tiles')[0], small);
          return disposeHero;
        },
      );
      media.add(
        {
          motion: 'all',
          small: '(max-width: 767px)',
        },
        ({ conditions }) => {
          if (!conditions.motion) return;
          animateEvidence(find, conditions.small);
          gsap.from('.sn-signature span', {
            yPercent: 26,
            opacity: 0.25,
            ease: 'power1.out',
            scrollTrigger: {
              trigger: '.sn-signature',
              start: 'top bottom',
              end: 'clamp(bottom 91%)',
              scrub: 0.45,
            },
          });
        },
      );
      let disposed = false;
      const refresh = () => {
        if (!disposed) ScrollTrigger.refresh();
      };
      document.fonts?.ready.then(refresh);
      const observer = new ResizeObserver(refresh);
      observer.observe(page);
      return () => {
        disposed = true;
        observer.disconnect();
        media.revert();
      };
    },
    { scope: root },
  );
}
