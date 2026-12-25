import './hero.css';
import FieldStory from './FieldStory.jsx';
import React from 'react';
import { districts } from './terrain.js';
import {
  IconMapPin,
  IconCloudRain,
  IconDroplet,
  IconMountain,
  IconLayers,
  IconCamera,
  IconRoad,
  IconHistory,
  IconFileText,
} from '../../components/icons.jsx';

export const homeAssets = (import.meta.env.BASE_URL || '/') + 'home/';
export const media = homeAssets + 'motion-assets/';

export function jump(id, behavior = 'smooth') {
  const target = id === 'field-reporting' && window.matchMedia('(max-height: 539px)').matches
    ? document.querySelector('.sn-field-act')
    : document.getElementById(id);
  target?.scrollIntoView({ behavior });
}

export function ArrowUpRight() {
  return (
    <svg className="sn-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 19 19 5M6.5 5H19v12.5" />
    </svg>
  );
}

export function Action({ children, onClick, secondary = false }) {
  return (
    <button className={'sn-action' + (secondary ? ' light' : '')} onClick={onClick}>
      {children}
      <span><ArrowUpRight /></span>
    </button>
  );
}

function Loops() {
  return (
    <div className="sn-loops" aria-hidden="true">
      <svg viewBox="0 0 300 850">
        <path
          pathLength="1"
          d="M-166 58C49 102 191 264 148 419C117 529 -35 504 -16 408C7 298 194 424 70 596Q10 682 -104 744"
        />
      </svg>
      <svg viewBox="0 0 300 850">
        <path
          pathLength="1"
          d="M378 -78C145 22 49 248 156 380C239 483 340 362 242 300C145 239 133 475 347 565"
        />
      </svg>
    </div>
  );
}

const steps = [
  [
    'Read the rainfall',
    'Hourly rainfall and soil moisture readings put changing conditions on the district map.',
    'hillside-hero-wide.webp',
  ],
  [
    'Find the slopes at risk',
    'Compare accumulated rain with the published threshold for each monitored hillside.',
    'risk-map-overview.webp',
  ],
  [
    'Check the road',
    'A field photo adds ground evidence. The analysis marks passable road and debris.',
    'kentucky-road-analysis.webp',
  ],
];

export function Tablet({ children, label, className = '' }) {
  return (
    <div className={('sn-tablet ' + className).trim()} role="group" aria-label={label}>
      <div className="sn-bezel">
        <span className="sn-camera" aria-hidden="true" />
        <div className="sn-screen">{children}</div>
      </div>
    </div>
  );
}

function WorkflowTablet() {
  return (
    <Tablet className="wf-tablet" label="Three views of the SANKET workflow">
      {steps.map(([title, , file], i) => (
        <img
          key={file}
          className={'wf-image wf-' + i}
          src={media + file}
          alt={title}
          loading="lazy"
        />
      ))}
    </Tablet>
  );
}

function DistrictReading({ live, active, setActive }) {
  const district = districts[active];
  const data = live.byId[district.id];
  const rain = data?.governing_window;
  const confidence = data?.confidence;
  const status = data?.weather_status;
  const stale = live.error || status === 'stale';
  return (
    <div className="sn-act act-touch">
      <h2>
        Tap a district.<sup>✦</sup>
      </h2>
      <p className="sn-touch-copy">
        Select a pin to see the rainfall and model confidence for that district.
      </p>
      <div className="sn-static-controls">
        {districts.map((d, i) => (
          <button key={d.id} aria-pressed={active === i} onClick={() => setActive(i)}>
            {d.name}
          </button>
        ))}
      </div>
      <div className="sn-reading" aria-live="polite" aria-atomic="true">
        <div className="sn-reading-heading">
          <strong>{district.name}</strong>
          {data && <span data-level={data.level}>{data.level || 'Unknown'}</span>}
        </div>
        {data ? (
          <>
            <dl>
              <div>
                <dt>Model confidence</dt>
                <dd>{Number.isFinite(confidence) ? Math.round(confidence * 100) + '%' : '—'}</dd>
              </div>
              <div>
                <dt>Rain{rain?.hours ? ' · ' + rain.hours + ' h' : ''}</dt>
                <dd>{Number.isFinite(rain?.rain_mm) ? rain.rain_mm + ' mm' : '—'}</dd>
              </div>
              <div>
                <dt>Rain / threshold</dt>
                <dd>{Number.isFinite(data.ratio) ? data.ratio.toFixed(2) + '×' : '—'}</dd>
              </div>
            </dl>
            <small>
              {status === 'unavailable'
                ? 'Weather unavailable'
                : stale
                  ? 'Last available readings'
                  : 'District readings'}
              {live.data?.updated_at &&
                ' · ' +
                  new Date(live.data.updated_at).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
            </small>
          </>
        ) : (
          <p>{live.loading ? 'Checking district conditions…' : 'District readings unavailable.'}</p>
        )}
      </div>
    </div>
  );
}

export function Hero({ onDashboard, live, active, setActive, goTo }) {
  return (
    <section id="start" className="sn-hero sn-track" data-tone="mist" aria-labelledby="sn-title">
      <div id="field-reporting" aria-hidden="true" />
      <div className="sn-stage">
        <div className="sn-wash" />
        <Loops />
        <h1 id="sn-title" className="sn-poster">
          <span>
            <span>One slope.</span>
          </span>
          <span>
            <span>One signal.</span>
          </span>
        </h1>
        <img
          className="hero-print print-left"
          src={media + 'field-teams.webp'}
          alt="Field team inspecting a hillside"
        />
        <img
          className="hero-print print-right"
          src={media + 'hillside-hero-wide.webp'}
          alt="A hairpin bend on a forested mountain road"
        />
        <div className="sn-object">
          <div className="sn-ground" />
          <div className="sn-hardware">
            <canvas
              className="sn-model"
              role="img"
              aria-label="SANKET tablet showing the north-western Himalayas in relief, followed by a road analysis and a 3D field reporting example"
            />
            <div className="sn-standin">
              <div>
                <canvas
                  className="sn-basemap"
                  data-source={media + 'himalaya.u8'}
                  aria-label="Himalayan relief map"
                />
                <img
                  className="device-road"
                  src={media + 'kentucky-road-before.webp'}
                  alt="Kentucky Route 8 sample"
                />
                <img
                  className="device-mask"
                  src={media + 'kentucky-road-analysis.webp'}
                  alt="Model overlay on the road"
                />
                <canvas className="sn-report-fallback" aria-hidden="true" />
              </div>
            </div>
            <img
              className="sn-relief"
              src={media + 'terrain-relief.webp'}
              fetchPriority="high"
              alt="Cutaway of a forested hillside and road"
            />
          </div>
          <div className="sn-pin-layer" role="group" aria-label="Select a district on the map">
            {districts.map(({ id, name }, i) => (
              <button
                className="sn-location"
                key={id}
                aria-label={name}
                aria-pressed={i === active}
              >
                <i aria-hidden="true" />
                <span>{name}</span>
              </button>
            ))}
          </div>
          <img className="sn-hand" src={media + 'field-tap.webp'} alt="" aria-hidden="true" />
          <button className="sn-field-hit" type="button" hidden />
        </div>
        <div className="sn-intro">
          <p>
            Landslide early warning for India. Track rainfall, spot slopes at risk and check road
            conditions.
          </p>
        </div>
        <div className="sn-hero-actions">
          <button className="sn-text" onClick={() => jump('how')}>
            How it works
          </button>
          <Action onClick={onDashboard}>Open dashboard</Action>
        </div>
        <div className="sn-act act-map">
          <h2>Watch the slope.</h2>
          <p>
            Rain builds over the hillside. SANKET compares it with a regional threshold and brings
            the risk into focus on the district map.
          </p>
          <img
            className="sn-static-frame"
            src={media + 'risk-map-overview.webp'}
            alt="District map snapshot"
            loading="lazy"
          />
        </div>
        <DistrictReading {...{ live, active, setActive }} />
        <div className="sn-act act-road">
          <h2>
            Read the road.<sup>✦</sup>
          </h2>
          <p>
            A field photo reveals what the map can’t see. The model marks the road and the debris
            blocking it.
          </p>
          <span className="sn-result">✓ &nbsp; Route 8 sample · 67% blocked</span>
          <img
            className="sn-static-frame"
            src={media + 'kentucky-road-analysis.webp'}
            alt="Road blockage model overlay"
            loading="lazy"
          />
        </div>
        <FieldStory media={homeAssets + 'reporting/'}>
          <Action onClick={() => goTo('field-officer')}>Open field tools</Action>
        </FieldStory>
      </div>
    </section>
  );
}

const ringText = 'WATCH THE SLOPE · CHECK THE ROAD · ';

export function Workflow() {
  return (
    <>
      <section className="sn-portal sn-track" id="how" data-tone="white">
        <div className="sn-stage">
          <div className="portal-copy">
            <span className="sn-label">✦ &nbsp; How it works</span>
            <h2>
              From rainfall.
              <br />
              To a field decision.
            </h2>
            <p>Follow a reading from the hillside to the people who respond.</p>
          </div>
          <div className="portal-disc">
            <div className="portal-halo" />
            <div className="portal-ring" aria-hidden="true">
              <div className="portal-lettering">
                {ringText.split('').map((letter, i) => (
                  <span key={i} style={{ '--angle': (i * 360) / ringText.length + 'deg' }}>
                    {letter}
                  </span>
                ))}
              </div>
            </div>
            <b>
              <IconMapPin />
            </b>
          </div>
        </div>
      </section>
      <section
        id="workflow"
        className="sn-workflow sn-track"
        data-tone="mist"
        aria-label="Monitoring workflow"
      >
        <div className="sn-stage">
          <ol>
            {steps.map(([title, body], i) => (
              <li key={title} className={'wf-step wf-step-' + i}>
                <h3>{title}</h3>
                <div>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <WorkflowTablet />
        </div>
      </section>
    </>
  );
}

const signals = [
  ['Rain charts', IconCloudRain],
  ['Soil logs', IconDroplet],
  ['Slope maps', IconMountain],
  ['Elevation data', IconLayers],
  ['District view', IconMapPin],
  ['Photo folders', IconCamera],
  ['Road surveys', IconRoad],
  ['Event records', IconHistory],
  ['Field reports', IconFileText],
];
export function SignalGrid() {
  return (
    <section className="sn-signals sn-track" data-tone="green">
      <div className="sn-stage">
        <div className="sn-centered">
          <h2>One district. Every signal.</h2>
          <p>
            Skip the search through separate maps and files. Review weather, terrain and field
            reports together.
          </p>
        </div>
        <div className="sn-tiles">
          {signals.map(([name, Icon], i) =>
            i === 4 ? (
              <div className="core-tile" key={name}>
                <Icon aria-hidden="true" />
                <b>{name}</b>
              </div>
            ) : (
              // Two clipped copies that read as one tile until the scroll cuts them apart.
              <div className="signal-tile" key={name}>
                {['top', 'bottom'].map((half) => (
                  <div className={'tile-half ' + half} key={half} aria-hidden={half === 'bottom' || undefined}>
                    <Icon aria-hidden="true" />
                    <b>{name}</b>
                  </div>
                ))}
                <i className="tile-cut" aria-hidden="true" />
              </div>
            ),
          )}
        </div>
      </div>
    </section>
  );
}
